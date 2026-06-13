import type {
  GoalFeasibilityRatingV2,
  PhaseAssignmentInputV2,
  PhaseAssignmentResultV2,
  PhaseCountsV2,
  PhaseIntensityBiasV2,
  PhaseSpecificityBiasV2,
  PhaseSummaryV2,
  PlanExplanationSeverityV2,
  PlanExplanationV2,
  WeeklyTargetPhaseV2,
  WeeklyTargetV2,
} from "../../../types/planGeneratorV2.ts";
import type { RaceDistance } from "../../../types/training.ts";

type PhaseAllocation = {
  base: number;
  build: number;
  specific: number;
  peak: number;
};

type PhaseBias = {
  specificityBias: PhaseSpecificityBiasV2;
  intensityBias: PhaseIntensityBiasV2;
};

const zeroPhaseCounts: PhaseCountsV2 = {
  base: 0,
  build: 0,
  specific: 0,
  peak: 0,
  taper: 0,
  race_prep: 0,
};

export function assignPlanPhasesV2(
  input: PhaseAssignmentInputV2,
): PhaseAssignmentResultV2 {
  const warnings: string[] = [];
  const explanations: PlanExplanationV2[] = [];
  const sortedTargets = cloneAndSortWeeklyTargets(input.weeklyTargets);
  const totalWeeks = sortedTargets.length;
  const raceWeekNumber = sortedTargets.at(-1)?.weekNumber ?? null;
  const raceDistance = input.context.raceDistance;
  const taperWeeks = getPreRaceTaperWeeks({
    raceDistance,
    totalWeeks,
    warnings,
    explanations,
  });
  const availableTrainingWeeks = Math.max(0, totalWeeks - taperWeeks - 1);
  const bias = getBiasForFeasibility({
    rating: input.feasibility.rating,
    warnings,
    explanations,
  });
  let allocation = allocateTrainingPhases({
    availableTrainingWeeks,
    explanations,
    warnings,
  });

  allocation = applyRaceDistanceEmphasis({
    allocation,
    raceDistance,
    availableTrainingWeeks,
    specificityBias: bias.specificityBias,
    explanations,
  });
  allocation = applyFeasibilityAdjustment({
    allocation,
    rating: input.feasibility.rating,
    availableTrainingWeeks,
    explanations,
  });

  if (input.context.generatedWeeks !== totalWeeks) {
    addWarning(
      warnings,
      "phase_week_count_mismatch: Phase assignment used the weekly target count because it differs from context.generatedWeeks.",
    );
    addExplanation(explanations, {
      code: "phase_week_count_mismatch",
      severity: "warning",
      message:
        "Phase assignment used the weekly target count because it differs from context.generatedWeeks.",
      variables: {
        contextGeneratedWeeks: input.context.generatedWeeks,
        weeklyTargetCount: totalWeeks,
      },
    });
  }

  addExplanation(explanations, {
    code: "race_week_finalized",
    severity: "info",
    message: "The final generated week was normalized as the only race-prep week.",
    relatedWeekNumbers: raceWeekNumber === null ? [] : [raceWeekNumber],
  });

  if (allocation.peak > 0) {
    addExplanation(explanations, {
      code: "peak_phase_added",
      severity: "info",
      message: "Peak phase was assigned immediately before taper.",
      relatedWeekNumbers: getPhaseWeekNumbers({
        sortedTargets,
        allocation,
        phase: "peak",
      }),
    });
  } else {
    addExplanation(explanations, {
      code: "peak_phase_omitted_short_plan",
      severity: "info",
      message: "Peak phase was omitted because the plan is too short for a separate peak block.",
    });
  }

  const trainingPhaseSequence = buildPhaseSequence(allocation);
  const taperStartPosition = totalWeeks - taperWeeks;
  const updatedTargets = sortedTargets.map((target, index) => {
    const position = index + 1;
    const isRaceWeek = position === totalWeeks;
    const isTaperWeek =
      !isRaceWeek && taperWeeks > 0 && position >= taperStartPosition;
    const phase = getNormalizedPhase({
      position,
      isRaceWeek,
      isTaperWeek,
      trainingPhaseSequence,
    });

    return {
      ...target,
      phase,
      isRaceWeek,
      isTaperWeek,
      notes: [...target.notes],
      reasons: appendUnique(target.reasons, `phase_assigned_${phase}`),
    };
  });
  const phaseCounts = countPhases(updatedTargets);
  const phaseSummary: PhaseSummaryV2 = {
    totalWeeks,
    availableTrainingWeeks,
    taperWeeks,
    raceWeekNumber,
    phaseCounts,
    specificityBias: bias.specificityBias,
    intensityBias: bias.intensityBias,
    hasCompressedPhases:
      availableTrainingWeeks <= 3 || availableTrainingWeeks <= 0,
    hasPeakPhase: phaseCounts.peak > 0,
  };

  return {
    weeklyTargets: updatedTargets,
    phaseSummary,
    explanations,
    warnings,
  };
}

function cloneAndSortWeeklyTargets(
  weeklyTargets: WeeklyTargetV2[],
): WeeklyTargetV2[] {
  return weeklyTargets
    .map((target, originalIndex) => ({
      target: {
        ...target,
        notes: [...target.notes],
        reasons: [...target.reasons],
      },
      originalIndex,
    }))
    .sort(
      (left, right) =>
        left.target.weekNumber - right.target.weekNumber ||
        left.originalIndex - right.originalIndex,
    )
    .map((item) => item.target);
}

function getPreRaceTaperWeeks(input: {
  raceDistance: RaceDistance | null;
  totalWeeks: number;
  warnings: string[];
  explanations: PlanExplanationV2[];
}): number {
  if (!input.raceDistance) {
    addWarning(
      input.warnings,
      "unsupported_race_distance_phase_default: Race distance is unavailable, so no separate taper was assigned.",
    );
    addExplanation(input.explanations, {
      code: "unsupported_race_distance_phase_default",
      severity: "warning",
      message:
        "Race distance is unavailable, so phase assignment skipped separate taper weeks.",
    });

    return 0;
  }

  if (input.raceDistance === "half_marathon") {
    const taperWeeks =
      input.totalWeeks <= 3 ? 0 : input.totalWeeks <= 8 ? 1 : 2;
    const code =
      input.totalWeeks <= 8
        ? "taper_length_half_marathon_short_plan"
        : "taper_length_half_marathon_standard";

    addExplanation(input.explanations, {
      code,
      severity: "info",
      message: "Half-marathon taper length was selected from total plan length.",
      variables: {
        totalWeeks: input.totalWeeks,
        taperWeeks,
      },
    });

    return Math.min(taperWeeks, Math.max(0, input.totalWeeks - 1));
  }

  const taperWeeks = input.totalWeeks <= 3 ? 0 : input.totalWeeks <= 10 ? 2 : 3;
  const code =
    input.totalWeeks <= 10
      ? "taper_length_marathon_short_plan"
      : "taper_length_marathon_standard";

  addExplanation(input.explanations, {
    code,
    severity: "info",
    message: "Marathon taper length was selected from total plan length.",
    variables: {
      totalWeeks: input.totalWeeks,
      taperWeeks,
    },
  });

  return Math.min(taperWeeks, Math.max(0, input.totalWeeks - 1));
}

function getBiasForFeasibility(input: {
  rating: GoalFeasibilityRatingV2;
  warnings: string[];
  explanations: PlanExplanationV2[];
}): PhaseBias {
  if (input.rating === "finish") {
    addExplanation(input.explanations, {
      code: "phase_adjusted_finish_goal",
      severity: "info",
      message:
        "Finish-mode phase assignment uses lower specificity and cautious intensity.",
    });

    return {
      specificityBias: "low",
      intensityBias: "cautious",
    };
  }

  if (input.rating === "stretch") {
    return {
      specificityBias: "normal_to_high",
      intensityBias: "normal",
    };
  }

  if (input.rating === "aggressive") {
    addExplanation(input.explanations, {
      code: "phase_adjusted_aggressive_goal",
      severity: "info",
      message:
        "Aggressive target phase assignment keeps specificity and intensity cautious.",
    });

    return {
      specificityBias: "cautious",
      intensityBias: "cautious",
    };
  }

  if (input.rating === "not_credible") {
    addWarning(
      input.warnings,
      "target_goal_not_credible_specificity_limited: Target goal is not credible, so phase specificity was limited.",
    );
    addExplanation(input.explanations, {
      code: "phase_adjusted_not_credible_goal",
      severity: "warning",
      message:
        "Not-credible target phase assignment limits race specificity and keeps intensity cautious.",
    });

    return {
      specificityBias: "low",
      intensityBias: "cautious",
    };
  }

  if (input.rating === "unknown" || input.rating === "blocked") {
    addWarning(
      input.warnings,
      "performance_unknown_phase_specificity_limited: Performance context is unknown, so phase specificity was limited.",
    );
    addExplanation(input.explanations, {
      code: "phase_adjusted_unknown_goal",
      severity: "warning",
      message:
        "Unknown performance context limits race specificity and keeps intensity cautious.",
    });

    return {
      specificityBias: "cautious",
      intensityBias: "cautious",
    };
  }

  return {
    specificityBias: "normal",
    intensityBias: "normal",
  };
}

function allocateTrainingPhases(input: {
  availableTrainingWeeks: number;
  explanations: PlanExplanationV2[];
  warnings: string[];
}): PhaseAllocation {
  if (input.availableTrainingWeeks <= 0) {
    addWarning(
      input.warnings,
      "insufficient_weeks_for_full_phase_progression: There are no non-taper training weeks before race week.",
    );
    addExplanation(input.explanations, {
      code: "insufficient_weeks_for_full_phase_progression",
      severity: "warning",
      message:
        "There are not enough weeks for a full base/build/specific/peak progression.",
    });

    return {
      base: 0,
      build: 0,
      specific: 0,
      peak: 0,
    };
  }

  if (input.availableTrainingWeeks <= 3) {
    addWarning(
      input.warnings,
      "very_short_plan_phase_compressed: Phase progression was compressed for a very short plan.",
    );
    addExplanation(input.explanations, {
      code: "phase_allocation_short_plan",
      severity: "warning",
      message: "Very short plans use compressed build and specific phases.",
      variables: {
        availableTrainingWeeks: input.availableTrainingWeeks,
      },
    });

    return shortAllocation(input.availableTrainingWeeks);
  }

  if (input.availableTrainingWeeks <= 6) {
    addExplanation(input.explanations, {
      code: "phase_allocation_standard_plan",
      severity: "info",
      message: "Short plans use base/build/specific phases without peak.",
      variables: {
        availableTrainingWeeks: input.availableTrainingWeeks,
      },
    });

    return fourToSixWeekAllocation(input.availableTrainingWeeks);
  }

  if (input.availableTrainingWeeks <= 10) {
    addExplanation(input.explanations, {
      code: "phase_allocation_standard_plan",
      severity: "info",
      message: "Standard plans use base/build/specific phases without peak.",
      variables: {
        availableTrainingWeeks: input.availableTrainingWeeks,
      },
    });

    return sevenToTenWeekAllocation(input.availableTrainingWeeks);
  }

  addExplanation(input.explanations, {
    code: "phase_allocation_long_plan",
    severity: "info",
    message: "Long plans use base/build/specific/peak phase progression.",
    variables: {
      availableTrainingWeeks: input.availableTrainingWeeks,
    },
  });

  return longPlanAllocation(input.availableTrainingWeeks);
}

function shortAllocation(availableTrainingWeeks: number): PhaseAllocation {
  if (availableTrainingWeeks === 1) {
    return {
      base: 0,
      build: 0,
      specific: 1,
      peak: 0,
    };
  }

  if (availableTrainingWeeks === 2) {
    return {
      base: 0,
      build: 1,
      specific: 1,
      peak: 0,
    };
  }

  return {
    base: 0,
    build: 1,
    specific: 2,
    peak: 0,
  };
}

function fourToSixWeekAllocation(availableTrainingWeeks: number): PhaseAllocation {
  if (availableTrainingWeeks === 4) {
    return {
      base: 0,
      build: 2,
      specific: 2,
      peak: 0,
    };
  }

  if (availableTrainingWeeks === 5) {
    return {
      base: 1,
      build: 2,
      specific: 2,
      peak: 0,
    };
  }

  return {
    base: 2,
    build: 2,
    specific: 2,
    peak: 0,
  };
}

function sevenToTenWeekAllocation(
  availableTrainingWeeks: number,
): PhaseAllocation {
  const base = availableTrainingWeeks <= 8 ? 2 : 3;
  const build = availableTrainingWeeks <= 8 ? 3 : 4;

  return {
    base,
    build,
    specific: availableTrainingWeeks - base - build,
    peak: 0,
  };
}

function longPlanAllocation(availableTrainingWeeks: number): PhaseAllocation {
  const peak = Math.max(1, Math.round(availableTrainingWeeks * 0.15));
  const base = Math.max(2, Math.round(availableTrainingWeeks * 0.25));
  const build = Math.max(3, Math.round(availableTrainingWeeks * 0.35));
  let specific = availableTrainingWeeks - base - build - peak;
  let adjustedBase = base;
  let adjustedBuild = build;
  let adjustedPeak = peak;

  while (specific < 2 && adjustedPeak > 1) {
    adjustedPeak -= 1;
    specific += 1;
  }

  while (specific < 2 && adjustedBase > 2) {
    adjustedBase -= 1;
    specific += 1;
  }

  while (specific < 2 && adjustedBuild > 3) {
    adjustedBuild -= 1;
    specific += 1;
  }

  return {
    base: adjustedBase,
    build: adjustedBuild,
    specific: Math.max(2, specific),
    peak: adjustedPeak,
  };
}

function applyRaceDistanceEmphasis(input: {
  allocation: PhaseAllocation;
  raceDistance: RaceDistance | null;
  availableTrainingWeeks: number;
  specificityBias: PhaseSpecificityBiasV2;
  explanations: PlanExplanationV2[];
}): PhaseAllocation {
  const allocation = { ...input.allocation };

  if (input.raceDistance === "marathon") {
    if (input.availableTrainingWeeks >= 11 && allocation.specific > 2) {
      allocation.specific -= 1;
      allocation.build += 1;
    }

    if (input.availableTrainingWeeks >= 16 && allocation.peak < 3) {
      allocation.peak += 1;
      if (allocation.specific > 2) {
        allocation.specific -= 1;
      } else if (allocation.base > 2) {
        allocation.base -= 1;
      } else {
        allocation.build -= 1;
      }
    }

    addExplanation(input.explanations, {
      code: "marathon_phase_emphasis_durability",
      severity: "info",
      message:
        "Marathon phase assignment preserves durability-focused base and build work where possible.",
    });
  } else if (input.raceDistance === "half_marathon") {
    if (
      input.availableTrainingWeeks >= 9 &&
      allocation.base > 2 &&
      input.specificityBias !== "low" &&
      input.specificityBias !== "cautious"
    ) {
      allocation.base -= 1;
      allocation.specific += 1;
    }

    if (allocation.peak > 2) {
      allocation.specific += allocation.peak - 2;
      allocation.peak = 2;
    }

    addExplanation(input.explanations, {
      code: "half_marathon_phase_emphasis_threshold_specificity",
      severity: "info",
      message:
        "Half-marathon phase assignment allows threshold-specific work slightly earlier where appropriate.",
    });
  }

  return allocation;
}

function applyFeasibilityAdjustment(input: {
  allocation: PhaseAllocation;
  rating: GoalFeasibilityRatingV2;
  availableTrainingWeeks: number;
  explanations: PlanExplanationV2[];
}): PhaseAllocation {
  const allocation = { ...input.allocation };

  if (
    input.availableTrainingWeeks < 5 ||
    input.rating === "credible" ||
    input.rating === "stretch"
  ) {
    return allocation;
  }

  if (
    input.rating === "finish" ||
    input.rating === "aggressive" ||
    input.rating === "not_credible" ||
    input.rating === "unknown" ||
    input.rating === "blocked"
  ) {
    const shifted = shiftOneSpecificityWeek(allocation);

    if (shifted.changed) {
      addExplanation(input.explanations, {
        code:
          input.rating === "finish"
            ? "phase_adjusted_finish_goal"
            : input.rating === "aggressive"
              ? "phase_adjusted_aggressive_goal"
              : input.rating === "not_credible"
                ? "phase_adjusted_not_credible_goal"
                : "phase_adjusted_unknown_goal",
        severity:
          input.rating === "not_credible" || input.rating === "unknown"
            ? "warning"
            : "info",
        message:
          "One week of higher-specificity training was moved into build work for safer phase progression.",
      });
    }

    return shifted.allocation;
  }

  return allocation;
}

function shiftOneSpecificityWeek(allocation: PhaseAllocation): {
  allocation: PhaseAllocation;
  changed: boolean;
} {
  const shifted = { ...allocation };

  if (shifted.peak > 1) {
    shifted.peak -= 1;
    shifted.build += 1;
    return {
      allocation: shifted,
      changed: true,
    };
  }

  if (shifted.specific > 1) {
    shifted.specific -= 1;
    shifted.build += 1;
    return {
      allocation: shifted,
      changed: true,
    };
  }

  return {
    allocation,
    changed: false,
  };
}

function buildPhaseSequence(allocation: PhaseAllocation): WeeklyTargetPhaseV2[] {
  return [
    ...repeatPhase("base", allocation.base),
    ...repeatPhase("build", allocation.build),
    ...repeatPhase("specific", allocation.specific),
    ...repeatPhase("peak", allocation.peak),
  ];
}

function repeatPhase(
  phase: WeeklyTargetPhaseV2,
  count: number,
): WeeklyTargetPhaseV2[] {
  return Array.from({ length: count }, () => phase);
}

function getNormalizedPhase(input: {
  position: number;
  isRaceWeek: boolean;
  isTaperWeek: boolean;
  trainingPhaseSequence: WeeklyTargetPhaseV2[];
}): WeeklyTargetPhaseV2 {
  if (input.isRaceWeek) {
    return "race_prep";
  }

  if (input.isTaperWeek) {
    return "taper";
  }

  return input.trainingPhaseSequence[input.position - 1] ?? "specific";
}

function getPhaseWeekNumbers(input: {
  sortedTargets: WeeklyTargetV2[];
  allocation: PhaseAllocation;
  phase: WeeklyTargetPhaseV2;
}): number[] {
  const sequence = buildPhaseSequence(input.allocation);

  return sequence
    .map((phase, index) => ({
      phase,
      weekNumber: input.sortedTargets[index]?.weekNumber ?? null,
    }))
    .filter(
      (item): item is { phase: WeeklyTargetPhaseV2; weekNumber: number } =>
        item.phase === input.phase && item.weekNumber !== null,
    )
    .map((item) => item.weekNumber);
}

function countPhases(weeklyTargets: WeeklyTargetV2[]): PhaseCountsV2 {
  const counts = { ...zeroPhaseCounts };

  for (const target of weeklyTargets) {
    counts[target.phase] += 1;
  }

  return counts;
}

function appendUnique(values: string[], value: string): string[] {
  return values.includes(value) ? [...values] : [...values, value];
}

function addWarning(warnings: string[], warning: string) {
  if (!warnings.includes(warning)) {
    warnings.push(warning);
  }
}

function addExplanation(
  explanations: PlanExplanationV2[],
  explanation: {
    code: string;
    severity: PlanExplanationSeverityV2;
    message: string;
    relatedWeekNumbers?: number[];
    variables?: Record<string, string | number | boolean | null>;
  },
) {
  explanations.push({
    code: explanation.code,
    severity: explanation.severity,
    message: explanation.message,
    ...(explanation.relatedWeekNumbers
      ? { relatedWeekNumbers: [...explanation.relatedWeekNumbers] }
      : {}),
    ...(explanation.variables ? { variables: explanation.variables } : {}),
  });
}
