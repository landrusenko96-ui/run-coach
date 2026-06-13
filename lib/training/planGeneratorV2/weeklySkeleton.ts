import type {
  GoalFeasibilityV2,
  PhaseSummaryV2,
  PlanContextV2,
  PlanExplanationSeverityV2,
  PlanExplanationV2,
  WeeklySkeletonBuildInputV2,
  WeeklySkeletonBuildResultV2,
  WeeklySkeletonIntensitySummaryV2,
  WeeklySkeletonV2,
  WeeklyTargetPhaseV2,
  WeeklyTargetV2,
  WeeklyWorkoutCategoryV2,
  WeeklyWorkoutIntensityBucketV2,
  WeeklyWorkoutSlotPriorityV2,
  WeeklyWorkoutSlotV2,
} from "../../../types/planGeneratorV2.ts";

type SlotRole = "long" | "quality" | "support" | "easy";

type SlotDraft = WeeklyWorkoutSlotV2 & {
  role: SlotRole;
};

type BuildWeekInput = {
  context: PlanContextV2;
  feasibility: GoalFeasibilityV2;
  phaseSummary: PhaseSummaryV2 | null;
  week: WeeklyTargetV2;
  phaseWeekIndex: number;
  runCount: number;
  explanations: PlanExplanationV2[];
  warnings: string[];
};

type QualitySelection = {
  category: WeeklyWorkoutCategoryV2 | null;
  explanationCode: string;
  reasonCodes: string[];
};

const marathonRaceDistanceKm = 42.2;
const halfMarathonRaceDistanceKm = 21.1;

const subtypeHints: Record<WeeklyWorkoutCategoryV2, string[]> = {
  rest: ["rest"],
  easy: ["easy_base"],
  recovery: ["recovery"],
  long_run: ["long_easy", "long_steady_finish", "long_mp_blocks"],
  medium_long: ["medium_long_easy", "medium_long_steady"],
  steady: ["steady_aerobic"],
  threshold: ["cruise_intervals", "continuous_tempo", "broken_tempo"],
  race_pace: ["mp_steady", "long_mp_blocks", "hm_pace_blocks"],
  vo2: ["vo2_intervals"],
  hill: ["hill_repeats", "hill_strides"],
  strides: ["easy_strides", "hill_strides"],
  race_day: ["race_day"],
};

export function buildWeeklySkeletonV2(
  input: WeeklySkeletonBuildInputV2,
): WeeklySkeletonBuildResultV2 {
  const explanations: PlanExplanationV2[] = [];
  const warnings: string[] = [];
  const sortedWeeks = cloneAndSortWeeklyTargets(input.weeklyTargets);
  const phaseWeekIndexes = getPhaseWeekIndexes(sortedWeeks);
  const phaseSummary = input.phaseSummary ?? null;

  if (input.context.status === "blocked") {
    addWarning(
      warnings,
      "weekly_skeleton_blocked_context: Weekly skeleton was not built because plan context is blocked.",
    );
    addExplanation(explanations, {
      code: "weekly_skeleton_blocked_context",
      severity: "warning",
      message: "Weekly skeleton was not built because plan context is blocked.",
    });

    return {
      weeklySkeletons: [],
      explanations,
      warnings,
    };
  }

  if (sortedWeeks.length === 0) {
    addWarning(
      warnings,
      "weekly_skeleton_no_weekly_targets: Weekly skeleton was not built because no weekly targets were provided.",
    );
    addExplanation(explanations, {
      code: "weekly_skeleton_no_weekly_targets",
      severity: "warning",
      message: "Weekly skeleton was not built because no weekly targets were provided.",
    });

    return {
      weeklySkeletons: [],
      explanations,
      warnings,
    };
  }

  const weeklySkeletons = sortedWeeks.map((week) => {
    const weekWarnings: string[] = [];
    const runCount = getRunCount({
      context: input.context,
      week,
      warnings,
      weekWarnings,
      explanations,
    });

    return buildWeekSkeleton({
      context: input.context,
      feasibility: input.feasibility,
      phaseSummary,
      week,
      phaseWeekIndex: phaseWeekIndexes.get(week.weekNumber) ?? 1,
      runCount,
      explanations,
      warnings: weekWarnings,
    });
  });

  for (const skeleton of weeklySkeletons) {
    for (const warning of skeleton.warnings) {
      addWarning(warnings, warning);
    }
  }

  return {
    weeklySkeletons,
    explanations,
    warnings,
  };
}

function buildWeekSkeleton(input: BuildWeekInput): WeeklySkeletonV2 {
  const week = input.week;
  const slots = week.isRaceWeek
    ? buildRaceWeekSlots(input)
    : buildNormalWeekSlots(input);
  const durationCappedSlots = applyDurationCaps({
    slots,
    context: input.context,
    week,
    explanations: input.explanations,
    warnings: input.warnings,
  });
  const intensitySummary = summarizeSkeletonIntensity({
    slots: durationCappedSlots,
    context: input.context,
    feasibility: input.feasibility,
    week,
    warnings: input.warnings,
  });
  const qualitySessionCount = durationCappedSlots.filter(
    (slot) => slot.role === "quality" && isQualityCategory(slot.category),
  ).length;

  return {
    weekNumber: week.weekNumber,
    phase: week.phase,
    targetWeeklyKm: week.targetWeeklyKm,
    targetLongRunKm: week.targetLongRunKm,
    runCount: input.runCount,
    qualitySessionCount,
    hasLongRun: durationCappedSlots.some((slot) => slot.category === "long_run"),
    isCutbackWeek: week.isCutbackWeek,
    isTaperWeek: week.isTaperWeek,
    isRaceWeek: week.isRaceWeek,
    workoutSlots: durationCappedSlots.map(({ role: _role, ...slot }) => slot),
    intensitySummary,
    warnings: [...input.warnings],
    reasons: appendUniqueMany(week.reasons, [
      "weekly_skeleton_built",
      `weekly_skeleton_phase_${week.phase}`,
    ]),
  };
}

function buildRaceWeekSlots(input: BuildWeekInput): SlotDraft[] {
  const raceDistanceKm = getRaceDayDistanceKm(input.context);
  const remainingKm = Math.max(0, input.week.targetWeeklyKm - raceDistanceKm);
  const easyRunSlots = Math.min(
    Math.max(0, input.runCount - 1),
    remainingKm >= 9 ? 3 : remainingKm >= 5 ? 2 : remainingKm > 0 ? 1 : 0,
  );
  const slots: SlotDraft[] = [
    createSlot({
      weekNumber: input.week.weekNumber,
      slotIndex: 1,
      role: "long",
      category: "race_day",
      purpose: "Race day.",
      targetDistanceKm: raceDistanceKm,
      priority: "required",
      reasonCodes: ["race_week_race_day"],
    }),
  ];

  for (let index = 0; index < easyRunSlots; index += 1) {
    slots.push(
      createSlot({
        weekNumber: input.week.weekNumber,
        slotIndex: slots.length + 1,
        role: "easy",
        category: index === 0 && easyRunSlots > 1 ? "recovery" : "easy",
        purpose: "Short race-week aerobic support.",
        targetDistanceKm: null,
        priority: "recommended",
        reasonCodes: ["race_week_easy_support"],
      }),
    );
  }

  assignRemainingEasyDistance({
    slots,
    targetWeeklyKm: input.week.targetWeeklyKm,
    lockedDistanceKm: raceDistanceKm,
    minEasyKm: 2,
  });
  addExplanation(input.explanations, {
    code: "race_week_skeleton_reduced_training_load",
    severity: "info",
    message: "Race week skeleton keeps training load reduced around race day.",
    relatedWeekNumbers: [input.week.weekNumber],
    variables: {
      raceDistanceKm,
      easyRunSlots,
    },
  });

  return slots;
}

function buildNormalWeekSlots(input: BuildWeekInput): SlotDraft[] {
  const slots: SlotDraft[] = [
    createSlot({
      weekNumber: input.week.weekNumber,
      slotIndex: 1,
      role: "long",
      category: "long_run",
      purpose: "Weekly endurance long run.",
      targetDistanceKm: roundDistance(input.week.targetLongRunKm),
      priority: "required",
      reasonCodes: ["weekly_skeleton_long_run_added"],
    }),
  ];

  addExplanation(input.explanations, {
    code: "weekly_skeleton_long_run_added",
    severity: "info",
    message: "A normal non-race week receives exactly one long-run slot.",
    relatedWeekNumbers: [input.week.weekNumber],
  });

  const longRunShare =
    input.week.targetWeeklyKm > 0
      ? input.week.targetLongRunKm / input.week.targetWeeklyKm
      : 0;
  const qualitySelection = selectQualityCategory(input, longRunShare);

  if (qualitySelection.category) {
    slots.push(
      createSlot({
        weekNumber: input.week.weekNumber,
        slotIndex: slots.length + 1,
        role: "quality",
        category: qualitySelection.category,
        purpose: getPurposeForCategory(qualitySelection.category),
        targetDistanceKm: null,
        priority: "recommended",
        reasonCodes: qualitySelection.reasonCodes,
      }),
    );
    addExplanation(input.explanations, {
      code: qualitySelection.explanationCode,
      severity: "info",
      message: `Primary quality category selected: ${qualitySelection.category}.`,
      relatedWeekNumbers: [input.week.weekNumber],
      variables: {
        phase: input.week.phase,
        feasibilityRating: input.feasibility.rating,
      },
    });
  } else {
    addExplanation(input.explanations, {
      code: "weekly_skeleton_quality_omitted_base_phase",
      severity: "info",
      message: "Primary quality was omitted for this week.",
      relatedWeekNumbers: [input.week.weekNumber],
      variables: {
        phase: input.week.phase,
      },
    });
  }

  const supportCategory = selectSupportCategory(input);

  if (supportCategory) {
    slots.push(
      createSlot({
        weekNumber: input.week.weekNumber,
        slotIndex: slots.length + 1,
        role: "support",
        category: supportCategory,
        purpose: getPurposeForCategory(supportCategory),
        targetDistanceKm: null,
        priority: "recommended",
        reasonCodes: ["weekly_skeleton_medium_long_added"],
      }),
    );
    addExplanation(input.explanations, {
      code: "weekly_skeleton_medium_long_added",
      severity: "info",
      message: "A medium-long or steady support slot was added.",
      relatedWeekNumbers: [input.week.weekNumber],
      variables: {
        category: supportCategory,
      },
    });
  } else if (input.runCount <= 4) {
    addExplanation(input.explanations, {
      code: "weekly_skeleton_medium_long_omitted_low_frequency",
      severity: "info",
      message: "Medium-long support was omitted for lower-frequency weeks.",
      relatedWeekNumbers: [input.week.weekNumber],
      variables: {
        runCount: input.runCount,
      },
    });
  }

  while (slots.length < input.runCount) {
    const recoveryAlreadyAdded = slots.some((slot) => slot.category === "recovery");
    const category =
      (input.week.isCutbackWeek || input.week.isTaperWeek || input.runCount >= 5) &&
      !recoveryAlreadyAdded
        ? "recovery"
        : "easy";

    slots.push(
      createSlot({
        weekNumber: input.week.weekNumber,
        slotIndex: slots.length + 1,
        role: "easy",
        category,
        purpose: getPurposeForCategory(category),
        targetDistanceKm: null,
        priority: "recommended",
        reasonCodes: ["weekly_skeleton_easy_support_added"],
      }),
    );
  }

  normalizeStructureForLowVolume({
    slots,
    week: input.week,
    warnings: input.warnings,
    explanations: input.explanations,
  });
  assignSlotDistances({
    slots,
    week: input.week,
    warnings: input.warnings,
    explanations: input.explanations,
  });

  if (longRunShare > 0.45) {
    const code =
      longRunShare > 0.5 ? "long_run_share_very_high" : "long_run_share_high";

    addWarning(
      input.warnings,
      `${code}: Long-run share is high for week ${input.week.weekNumber}.`,
    );
    addExplanation(input.explanations, {
      code,
      severity: "warning",
      message: "Long-run share is high relative to weekly volume.",
      relatedWeekNumbers: [input.week.weekNumber],
      variables: {
        longRunShare: roundShare(longRunShare),
      },
    });
  }

  return orderSlots(slots);
}

function selectQualityCategory(
  input: BuildWeekInput,
  longRunShare: number,
): QualitySelection {
  const week = input.week;
  const raceDistance = input.context.raceDistance;
  const cautious = isCautiousContext(input);
  const targetRacePaceAllowed =
    input.context.goalMode === "target_time" &&
    (input.feasibility.rating === "credible" ||
      input.feasibility.rating === "stretch");

  if (week.isRaceWeek) {
    return {
      category: null,
      explanationCode: "race_week_skeleton_reduced_training_load",
      reasonCodes: ["race_week_no_quality"],
    };
  }

  if (week.isCutbackWeek) {
    addExplanation(input.explanations, {
      code: "cutback_week_quality_reduced",
      severity: "info",
      message: "Cutback week quality was reduced to a lighter category.",
      relatedWeekNumbers: [week.weekNumber],
    });

    return {
      category: week.phase === "base" ? "strides" : "steady",
      explanationCode: "cutback_week_quality_reduced",
      reasonCodes: ["cutback_week_quality_reduced"],
    };
  }

  if (week.isTaperWeek || week.phase === "taper") {
    addExplanation(input.explanations, {
      code: "taper_week_quality_reduced",
      severity: "info",
      message: "Taper week quality was reduced to light rhythm only.",
      relatedWeekNumbers: [week.weekNumber],
    });

    return {
      category: targetRacePaceAllowed && input.runCount >= 4 ? "race_pace" : "strides",
      explanationCode: "taper_week_quality_reduced",
      reasonCodes: ["taper_week_quality_reduced"],
    };
  }

  if (longRunShare > 0.5) {
    return {
      category: week.phase === "base" ? "strides" : "steady",
      explanationCode: "long_run_share_very_high",
      reasonCodes: ["long_run_share_very_high"],
    };
  }

  if (week.phase === "base") {
    if (
      input.runCount >= 4 &&
      input.phaseWeekIndex > 1 &&
      week.targetWeeklyKm >= 24
    ) {
      return {
        category: "strides",
        explanationCode: "weekly_skeleton_quality_strides_base",
        reasonCodes: ["base_phase_light_strides"],
      };
    }

    return {
      category: null,
      explanationCode: "weekly_skeleton_quality_omitted_base_phase",
      reasonCodes: ["base_phase_no_hard_quality"],
    };
  }

  if (week.phase === "build") {
    if (raceDistance === "half_marathon" && !cautious) {
      return {
        category: "threshold",
        explanationCode: "weekly_skeleton_quality_threshold_build",
        reasonCodes: ["build_phase_threshold_half_marathon"],
      };
    }

    if (raceDistance === "marathon" && !cautious && week.targetWeeklyKm >= 45) {
      return {
        category: "threshold",
        explanationCode: "weekly_skeleton_quality_threshold_build",
        reasonCodes: ["build_phase_threshold_marathon"],
      };
    }

    return {
      category: "steady",
      explanationCode: "weekly_skeleton_quality_steady_cautious",
      reasonCodes: ["build_phase_steady_cautious"],
    };
  }

  if (week.phase === "specific" || week.phase === "peak") {
    if (canUseVo2(input)) {
      return {
        category: "vo2",
        explanationCode: "weekly_skeleton_vo2_allowed_half_marathon",
        reasonCodes: ["vo2_allowed_half_marathon_strict_conditions"],
      };
    }

    if (raceDistance === "marathon" && input.runCount >= 5 && week.phase === "peak") {
      addExplanation(input.explanations, {
        code: "weekly_skeleton_vo2_suppressed_marathon",
        severity: "info",
        message: "VO2 was suppressed for marathon weekly skeletons.",
        relatedWeekNumbers: [week.weekNumber],
      });
    }

    if (targetRacePaceAllowed) {
      return {
        category: "race_pace",
        explanationCode: "weekly_skeleton_quality_race_pace_specific",
        reasonCodes: ["specific_phase_race_pace_supported"],
      };
    }

    if (input.feasibility.rating === "not_credible") {
      addWarning(
        input.warnings,
        `not_credible_goal_race_pace_suppressed: Goal race pace suppressed in week ${week.weekNumber}.`,
      );
      addExplanation(input.explanations, {
        code: "not_credible_goal_race_pace_suppressed",
        severity: "warning",
        message: "Goal race-pace quality was suppressed because the target is not credible.",
        relatedWeekNumbers: [week.weekNumber],
      });

      return {
        category: raceDistance === "half_marathon" ? "threshold" : "steady",
        explanationCode: "not_credible_goal_race_pace_suppressed",
        reasonCodes: ["not_credible_goal_race_pace_suppressed"],
      };
    }

    if (input.feasibility.rating === "unknown") {
      addWarning(
        input.warnings,
        `unknown_performance_precise_quality_limited: Precise quality limited in week ${week.weekNumber}.`,
      );
      addExplanation(input.explanations, {
        code: "unknown_performance_precise_quality_limited",
        severity: "warning",
        message: "Precise race-pace quality was limited because performance context is unknown.",
        relatedWeekNumbers: [week.weekNumber],
      });

      return {
        category: "steady",
        explanationCode: "unknown_performance_precise_quality_limited",
        reasonCodes: ["unknown_performance_precise_quality_limited"],
      };
    }

    return {
      category:
        raceDistance === "half_marathon" && !cautious ? "threshold" : "steady",
      explanationCode:
        raceDistance === "half_marathon" && !cautious
          ? "weekly_skeleton_quality_threshold_build"
          : "weekly_skeleton_quality_steady_cautious",
      reasonCodes: ["specific_phase_current_effort_quality"],
    };
  }

  return {
    category: null,
    explanationCode: "weekly_skeleton_quality_omitted_base_phase",
    reasonCodes: ["phase_no_quality"],
  };
}

function selectSupportCategory(input: BuildWeekInput): WeeklyWorkoutCategoryV2 | null {
  if (
    input.week.isRaceWeek ||
    input.week.isTaperWeek ||
    input.week.isCutbackWeek ||
    input.week.phase === "base" ||
    input.week.phase === "taper" ||
    input.runCount < 4
  ) {
    return null;
  }

  if (
    input.runCount >= 5 &&
    (input.week.phase === "build" ||
      input.week.phase === "specific" ||
      input.week.phase === "peak") &&
    input.week.targetWeeklyKm >= 35
  ) {
    return "medium_long";
  }

  if (
    input.runCount === 4 &&
    input.context.raceDistance === "marathon" &&
    (input.week.phase === "specific" || input.week.phase === "peak") &&
    input.week.targetWeeklyKm >= 50
  ) {
    return "steady";
  }

  return null;
}

function normalizeStructureForLowVolume(input: {
  slots: SlotDraft[];
  week: WeeklyTargetV2;
  warnings: string[];
  explanations: PlanExplanationV2[];
}) {
  if (hasEnoughMinimumVolume(input.slots, input.week.targetWeeklyKm)) {
    return;
  }

  const qualitySlot = input.slots.find((slot) => slot.role === "quality");

  if (qualitySlot && qualitySlot.category !== "easy") {
    qualitySlot.category = "easy";
    qualitySlot.purpose = getPurposeForCategory("easy");
    qualitySlot.intensityBucket = "easy";
    qualitySlot.mayBecomeWorkoutSubtypeLater = subtypeHints.easy;
    qualitySlot.reasonCodes = appendUnique(
      qualitySlot.reasonCodes,
      "weekly_volume_too_low_for_full_structure",
    );
  }

  if (!hasEnoughMinimumVolume(input.slots, input.week.targetWeeklyKm)) {
    const supportSlot = input.slots.find((slot) => slot.role === "support");

    if (supportSlot && supportSlot.category !== "easy") {
      supportSlot.category = "easy";
      supportSlot.purpose = getPurposeForCategory("easy");
      supportSlot.intensityBucket = "easy";
      supportSlot.mayBecomeWorkoutSubtypeLater = subtypeHints.easy;
      supportSlot.reasonCodes = appendUnique(
        supportSlot.reasonCodes,
        "weekly_volume_too_low_for_full_structure",
      );
    }
  }

  if (!hasEnoughMinimumVolume(input.slots, input.week.targetWeeklyKm)) {
    const easySlot = input.slots.find((slot) => slot.role === "easy");

    if (easySlot) {
      easySlot.category = "recovery";
      easySlot.purpose = getPurposeForCategory("recovery");
      easySlot.intensityBucket = "easy";
      easySlot.mayBecomeWorkoutSubtypeLater = subtypeHints.recovery;
      easySlot.reasonCodes = appendUnique(
        easySlot.reasonCodes,
        "weekly_volume_too_low_for_full_structure",
      );
    }
  }

  addWarning(
    input.warnings,
    `weekly_volume_too_low_for_full_structure: Weekly volume is low for full structure in week ${input.week.weekNumber}.`,
  );
  addExplanation(input.explanations, {
    code: "weekly_volume_too_low_for_full_structure",
    severity: "warning",
    message: "Weekly volume was too low for the full preferred skeleton structure.",
    relatedWeekNumbers: [input.week.weekNumber],
    variables: {
      targetWeeklyKm: input.week.targetWeeklyKm,
    },
  });
}

function assignSlotDistances(input: {
  slots: SlotDraft[];
  week: WeeklyTargetV2;
  warnings: string[];
  explanations: PlanExplanationV2[];
}) {
  const longSlot = input.slots.find((slot) => slot.category === "long_run");
  const longDistance = longSlot?.targetDistanceKm ?? 0;
  const specialSlots = input.slots.filter(
    (slot) => slot.role === "quality" || slot.role === "support",
  );
  const easySlots = input.slots.filter((slot) => slot.role === "easy");
  let fixedDistance = longDistance;

  for (const slot of specialSlots) {
    const proposedDistance = getProposedSpecialDistance({
      slot,
      week: input.week,
      longDistance,
    });

    slot.targetDistanceKm = proposedDistance;
    fixedDistance += proposedDistance;
  }

  const remainingDistance = roundDistance(
    Math.max(0, input.week.targetWeeklyKm - fixedDistance),
  );

  distributeEasyDistance({
    slots: easySlots,
    remainingDistance,
  });

  const totalDistance = getSlotDistanceTotal(input.slots);
  const difference = roundDistance(input.week.targetWeeklyKm - totalDistance);

  if (Math.abs(difference) > 0.5 && easySlots.length > 0) {
    const adjustableSlot = [...easySlots]
      .sort((left, right) => {
        const leftDistance = left.targetDistanceKm ?? 0;
        const rightDistance = right.targetDistanceKm ?? 0;

        return rightDistance - leftDistance || left.slotKey.localeCompare(right.slotKey);
      })[0];

    adjustableSlot.targetDistanceKm = roundDistance(
      Math.max(3, (adjustableSlot.targetDistanceKm ?? 0) + difference),
    );
  }
}

function applyDurationCaps(input: {
  slots: SlotDraft[];
  context: PlanContextV2;
  week: WeeklyTargetV2;
  explanations: PlanExplanationV2[];
  warnings: string[];
}): SlotDraft[] {
  const easyPaceSecPerKm = getEasyPaceSecPerKm(input.context);
  let removedDistanceKm = 0;
  const cappedSlots = input.slots.map((slot) => ({ ...slot }));

  for (const slot of cappedSlots) {
    if (slot.targetDistanceKm === null || slot.targetDistanceKm <= 0) {
      continue;
    }

    const capMinutes =
      slot.category === "long_run" || slot.category === "race_day"
        ? input.context.maxWeekendSessionDurationMinutes
        : input.context.maxWeekdaySessionDurationMinutes;

    if (capMinutes === null || capMinutes <= 0) {
      continue;
    }

    const capDistanceKm = floorDistance((capMinutes * 60) / easyPaceSecPerKm);

    if (slot.targetDistanceKm <= capDistanceKm || slot.category === "race_day") {
      continue;
    }

    removedDistanceKm += slot.targetDistanceKm - capDistanceKm;
    slot.targetDistanceKm = capDistanceKm;
    slot.reasonCodes = appendUnique(
      slot.reasonCodes,
      "duration_cap_reduced_weekly_skeleton",
    );
  }

  if (removedDistanceKm <= 0) {
    return cappedSlots;
  }

  const redistributedKm = redistributeCappedDistance({
    slots: cappedSlots,
    removedDistanceKm,
    context: input.context,
    easyPaceSecPerKm,
  });
  const unassignedKm = roundDistance(removedDistanceKm - redistributedKm);

  if (unassignedKm > 0.15) {
    addWarning(
      input.warnings,
      `duration_cap_reduced_weekly_skeleton: Duration caps reduced skeleton distance in week ${input.week.weekNumber}.`,
    );
    addExplanation(input.explanations, {
      code: "duration_cap_reduced_weekly_skeleton",
      severity: "warning",
      message:
        "Duration caps reduced one or more skeleton slot distances for this week.",
      relatedWeekNumbers: [input.week.weekNumber],
      variables: {
        unassignedKm,
      },
    });
  }

  return cappedSlots;
}

function redistributeCappedDistance(input: {
  slots: SlotDraft[];
  removedDistanceKm: number;
  context: PlanContextV2;
  easyPaceSecPerKm: number;
}): number {
  let remainingKm = input.removedDistanceKm;
  const easySlots = input.slots.filter(
    (slot) =>
      (slot.category === "easy" || slot.category === "recovery") &&
      slot.targetDistanceKm !== null,
  );

  for (const slot of easySlots) {
    if (remainingKm <= 0) {
      break;
    }

    const capMinutes = input.context.maxWeekdaySessionDurationMinutes;
    const currentDistance = slot.targetDistanceKm ?? 0;
    const capDistanceKm =
      capMinutes !== null && capMinutes > 0
        ? floorDistance((capMinutes * 60) / input.easyPaceSecPerKm)
        : currentDistance + remainingKm;
    const room = Math.max(0, capDistanceKm - currentDistance);
    const addition = roundDistance(Math.min(room, remainingKm));

    slot.targetDistanceKm = roundDistance(currentDistance + addition);
    remainingKm = roundDistance(remainingKm - addition);
  }

  return roundDistance(input.removedDistanceKm - remainingKm);
}

function summarizeSkeletonIntensity(input: {
  slots: SlotDraft[];
  context: PlanContextV2;
  feasibility: GoalFeasibilityV2;
  week: WeeklyTargetV2;
  warnings: string[];
}): WeeklySkeletonIntensitySummaryV2 {
  const weeklyVolumeKm = input.week.targetWeeklyKm;
  const thresholdCapKm = roundDistance(weeklyVolumeKm * 0.1);
  const vo2CapKm = roundDistance(weeklyVolumeKm * 0.08);
  const repetitionCapKm = roundDistance(weeklyVolumeKm * 0.05);
  const nonEasyCapKm = roundDistance(
    weeklyVolumeKm * (isCautiousIntensity(input.context, input.feasibility) ? 0.2 : 0.25),
  );
  let totalRunKm = 0;
  let moderateKm = 0;
  let thresholdKm = 0;
  let vo2Km = 0;
  let repetitionKm = 0;

  for (const slot of input.slots) {
    const distanceKm = slot.targetDistanceKm ?? 0;

    totalRunKm += distanceKm;

    if (slot.intensityBucket === "moderate") {
      moderateKm += Math.min(distanceKm * 0.5, weeklyVolumeKm * 0.2);
    } else if (slot.intensityBucket === "threshold") {
      thresholdKm += Math.min(distanceKm * 0.45, weeklyVolumeKm * 0.1);
    } else if (slot.intensityBucket === "vo2") {
      vo2Km += Math.min(distanceKm * 0.35, weeklyVolumeKm * 0.08);
    } else if (slot.intensityBucket === "repetition") {
      repetitionKm += Math.min(distanceKm * 0.15, weeklyVolumeKm * 0.05);
    }
  }

  const nonEasyKm = moderateKm + thresholdKm + vo2Km + repetitionKm;
  const easyKm = Math.max(0, totalRunKm - nonEasyKm);
  const loadRiskFlags = getIntensityLoadRiskFlags({
    thresholdKm,
    vo2Km,
    repetitionKm,
    nonEasyKm,
    thresholdCapKm,
    vo2CapKm,
    repetitionCapKm,
    nonEasyCapKm,
  });

  for (const flag of loadRiskFlags) {
    addWarning(
      input.warnings,
      `${flag}: Weekly skeleton intensity cap exceeded in week ${input.week.weekNumber}.`,
    );
  }

  return {
    totalRunKm: roundDistance(totalRunKm),
    easyKm: roundDistance(easyKm),
    moderateKm: roundDistance(moderateKm),
    thresholdKm: roundDistance(thresholdKm),
    vo2Km: roundDistance(vo2Km),
    repetitionKm: roundDistance(repetitionKm),
    nonEasyKm: roundDistance(nonEasyKm),
    thresholdCapKm,
    vo2CapKm,
    repetitionCapKm,
    nonEasyCapKm,
    loadRiskFlags,
  };
}

function getIntensityLoadRiskFlags(input: {
  thresholdKm: number;
  vo2Km: number;
  repetitionKm: number;
  nonEasyKm: number;
  thresholdCapKm: number;
  vo2CapKm: number;
  repetitionCapKm: number;
  nonEasyCapKm: number;
}): string[] {
  const flags: string[] = [];

  if (input.thresholdKm > input.thresholdCapKm + 0.15) {
    flags.push("threshold_cap_exceeded");
  }

  if (input.vo2Km > input.vo2CapKm + 0.15) {
    flags.push("vo2_cap_exceeded");
  }

  if (input.repetitionKm > input.repetitionCapKm + 0.15) {
    flags.push("repetition_cap_exceeded");
  }

  if (input.nonEasyKm > input.nonEasyCapKm + 0.15) {
    flags.push("non_easy_cap_exceeded");
  }

  return flags;
}

function getRunCount(input: {
  context: PlanContextV2;
  week: WeeklyTargetV2;
  warnings: string[];
  weekWarnings: string[];
  explanations: PlanExplanationV2[];
}): number {
  const desiredRuns = input.context.runsPerWeek ?? 3;
  const availableCap =
    input.context.availableRunningDays.length > 0
      ? input.context.availableRunningDays.length
      : desiredRuns;
  const cappedRuns = Math.min(desiredRuns, availableCap);

  if (cappedRuns < desiredRuns) {
    const warning = `weekly_skeleton_run_count_reduced: Run count reduced by available days in week ${input.week.weekNumber}.`;

    addWarning(input.warnings, warning);
    addWarning(input.weekWarnings, warning);
    addExplanation(input.explanations, {
      code: "weekly_skeleton_run_count_reduced",
      severity: "warning",
      message: "Run count was reduced because available running days are limited.",
      relatedWeekNumbers: [input.week.weekNumber],
      variables: {
        desiredRuns,
        availableCap,
      },
    });
  }

  if (input.week.isRaceWeek) {
    const raceDistanceKm = getRaceDayDistanceKm(input.context);
    const remainingKm = Math.max(0, input.week.targetWeeklyKm - raceDistanceKm);
    const easyRuns =
      remainingKm >= 9 ? 3 : remainingKm >= 5 ? 2 : remainingKm > 0 ? 1 : 0;

    return Math.max(1, Math.min(cappedRuns, 1 + easyRuns));
  }

  if (input.context.generatedWeeks <= 3) {
    return Math.max(1, cappedRuns);
  }

  return Math.max(Math.min(3, availableCap), cappedRuns);
}

function createSlot(input: {
  weekNumber: number;
  slotIndex: number;
  role: SlotRole;
  category: WeeklyWorkoutCategoryV2;
  purpose: string;
  targetDistanceKm: number | null;
  priority: WeeklyWorkoutSlotPriorityV2;
  reasonCodes: string[];
}): SlotDraft {
  return {
    slotKey: `w${input.weekNumber}-${String(input.slotIndex).padStart(2, "0")}-${input.category}`,
    role: input.role,
    category: input.category,
    purpose: input.purpose,
    targetDistanceKm: input.targetDistanceKm,
    intensityBucket: getIntensityBucketForCategory(input.category),
    priority: input.priority,
    mayBecomeWorkoutSubtypeLater: getSubtypeHints(input.category),
    reasonCodes: [...input.reasonCodes],
  };
}

function canUseVo2(input: BuildWeekInput): boolean {
  if (
    input.context.raceDistance !== "half_marathon" ||
    input.week.phase !== "peak" ||
    input.week.isCutbackWeek ||
    input.week.isTaperWeek ||
    input.week.isRaceWeek ||
    input.runCount < 5 ||
    input.week.targetWeeklyKm < 35
  ) {
    return false;
  }

  const confidenceOk =
    input.context.performanceConfidence === "medium" ||
    input.context.performanceConfidence === "high";
  const feasibilityOk =
    input.feasibility.rating === "credible" ||
    input.feasibility.rating === "stretch";

  return confidenceOk && feasibilityOk;
}

function isCautiousContext(input: BuildWeekInput): boolean {
  return (
    input.context.riskLevel === "cautious" ||
    input.context.performanceConfidence === "none" ||
    input.context.performanceConfidence === "low" ||
    input.feasibility.rating === "finish" ||
    input.feasibility.rating === "unknown" ||
    input.feasibility.rating === "aggressive" ||
    input.feasibility.rating === "not_credible"
  );
}

function isCautiousIntensity(
  context: PlanContextV2,
  feasibility: GoalFeasibilityV2,
): boolean {
  return (
    context.riskLevel === "cautious" ||
    context.performanceConfidence === "none" ||
    context.performanceConfidence === "low" ||
    feasibility.rating === "finish" ||
    feasibility.rating === "unknown" ||
    feasibility.rating === "not_credible"
  );
}

function hasEnoughMinimumVolume(
  slots: SlotDraft[],
  targetWeeklyKm: number,
): boolean {
  const minimumTotal = slots.reduce(
    (total, slot) => total + getMinimumDistanceForCategory(slot.category),
    0,
  );

  return minimumTotal <= targetWeeklyKm + 0.5;
}

function getProposedSpecialDistance(input: {
  slot: SlotDraft;
  week: WeeklyTargetV2;
  longDistance: number;
}): number {
  const weeklyVolume = input.week.targetWeeklyKm;
  const nonLongWeeklyVolume = Math.max(0, weeklyVolume - input.longDistance);

  if (input.slot.category === "medium_long") {
    return roundDistance(
      clamp(
        weeklyVolume * 0.2,
        getMinimumDistanceForCategory("medium_long"),
        Math.max(getMinimumDistanceForCategory("medium_long"), input.longDistance * 0.75),
      ),
    );
  }

  if (input.slot.role === "support" && input.slot.category === "steady") {
    return roundDistance(
      clamp(weeklyVolume * 0.17, 5, Math.max(5, input.longDistance * 0.65)),
    );
  }

  if (input.slot.category === "strides") {
    return roundDistance(clamp(weeklyVolume * 0.14, 4, Math.max(4, nonLongWeeklyVolume)));
  }

  if (input.slot.category === "steady") {
    return roundDistance(clamp(nonLongWeeklyVolume * 0.24, 5, Math.max(5, input.longDistance * 0.65)));
  }

  if (input.slot.category === "threshold" || input.slot.category === "race_pace") {
    return roundDistance(clamp(nonLongWeeklyVolume * 0.23, 5, Math.max(5, input.longDistance * 0.65)));
  }

  if (input.slot.category === "vo2" || input.slot.category === "hill") {
    return roundDistance(clamp(weeklyVolume * 0.17, 5, Math.max(5, input.longDistance * 0.55)));
  }

  return roundDistance(clamp(nonLongWeeklyVolume * 0.2, 4, Math.max(4, input.longDistance * 0.65)));
}

function distributeEasyDistance(input: {
  slots: SlotDraft[];
  remainingDistance: number;
}) {
  if (input.slots.length === 0) {
    return;
  }

  const recoverySlots = input.slots.filter((slot) => slot.category === "recovery");
  const easySlots = input.slots.filter((slot) => slot.category !== "recovery");
  const weightedSlots = [
    ...recoverySlots.map((slot) => ({
      slot,
      weight: 0.75,
    })),
    ...easySlots.map((slot) => ({
      slot,
      weight: 1,
    })),
  ];
  const totalWeight = weightedSlots.reduce((total, item) => total + item.weight, 0);
  let assignedDistance = 0;

  weightedSlots.forEach((item, index) => {
    if (index === weightedSlots.length - 1) {
      item.slot.targetDistanceKm = roundDistance(
        Math.max(getMinimumDistanceForCategory(item.slot.category), input.remainingDistance - assignedDistance),
      );
      return;
    }

    const distance = roundDistance(
      Math.max(
        getMinimumDistanceForCategory(item.slot.category),
        (input.remainingDistance * item.weight) / totalWeight,
      ),
    );

    item.slot.targetDistanceKm = distance;
    assignedDistance += distance;
  });
}

function assignRemainingEasyDistance(input: {
  slots: SlotDraft[];
  targetWeeklyKm: number;
  lockedDistanceKm: number;
  minEasyKm: number;
}) {
  const easySlots = input.slots.filter((slot) => slot.role === "easy");
  const remainingDistance = Math.max(0, input.targetWeeklyKm - input.lockedDistanceKm);

  if (easySlots.length === 0) {
    return;
  }

  let assignedDistance = 0;

  easySlots.forEach((slot, index) => {
    if (index === easySlots.length - 1) {
      slot.targetDistanceKm = roundDistance(
        Math.max(input.minEasyKm, remainingDistance - assignedDistance),
      );
      return;
    }

    const distance = roundDistance(
      Math.max(input.minEasyKm, remainingDistance / easySlots.length),
    );

    slot.targetDistanceKm = distance;
    assignedDistance += distance;
  });
}

function getIntensityBucketForCategory(
  category: WeeklyWorkoutCategoryV2,
): WeeklyWorkoutIntensityBucketV2 {
  if (category === "threshold") {
    return "threshold";
  }

  if (category === "vo2") {
    return "vo2";
  }

  if (category === "strides" || category === "hill") {
    return "repetition";
  }

  if (
    category === "steady" ||
    category === "race_pace" ||
    category === "medium_long" ||
    category === "race_day"
  ) {
    return "moderate";
  }

  return "easy";
}

function getSubtypeHints(category: WeeklyWorkoutCategoryV2): string[] {
  if (category === "race_pace") {
    return [...subtypeHints.race_pace];
  }

  return [...subtypeHints[category]];
}

function getPurposeForCategory(category: WeeklyWorkoutCategoryV2): string {
  const purposes: Record<WeeklyWorkoutCategoryV2, string> = {
    rest: "No run planned.",
    easy: "Easy aerobic support.",
    recovery: "Short recovery run.",
    long_run: "Weekly endurance long run.",
    medium_long: "Medium-long aerobic support.",
    steady: "Controlled steady aerobic work.",
    threshold: "Controlled threshold development.",
    race_pace: "Race-specific rhythm practice.",
    vo2: "Carefully limited fast interval stimulus.",
    hill: "Hill-specific neuromuscular support.",
    strides: "Short relaxed speed and form support.",
    race_day: "Race day.",
  };

  return purposes[category];
}

function isQualityCategory(category: WeeklyWorkoutCategoryV2): boolean {
  return (
    category === "steady" ||
    category === "threshold" ||
    category === "race_pace" ||
    category === "vo2" ||
    category === "hill" ||
    category === "strides"
  );
}

function orderSlots(slots: SlotDraft[]): SlotDraft[] {
  const rank: Record<SlotRole, number> = {
    long: 1,
    quality: 2,
    support: 3,
    easy: 4,
  };

  return [...slots].sort(
    (left, right) =>
      rank[left.role] - rank[right.role] ||
      left.slotKey.localeCompare(right.slotKey),
  );
}

function getRaceDayDistanceKm(context: PlanContextV2): number {
  return context.raceDistance === "half_marathon"
    ? halfMarathonRaceDistanceKm
    : marathonRaceDistanceKm;
}

function getEasyPaceSecPerKm(context: PlanContextV2): number {
  if (context.easyPaceSecPerKm !== null && context.easyPaceSecPerKm > 0) {
    return context.easyPaceSecPerKm;
  }

  return context.raceDistance === "half_marathon" ? 390 : 405;
}

function getMinimumDistanceForCategory(category: WeeklyWorkoutCategoryV2): number {
  if (category === "recovery") {
    return 3;
  }

  if (category === "easy" || category === "strides") {
    return 4;
  }

  if (category === "medium_long") {
    return 7;
  }

  if (category === "long_run") {
    return 8;
  }

  if (category === "race_day") {
    return 0;
  }

  return 5;
}

function getPhaseWeekIndexes(weeks: WeeklyTargetV2[]): Map<number, number> {
  const phaseCounts = new Map<WeeklyTargetPhaseV2, number>();
  const result = new Map<number, number>();

  for (const week of weeks) {
    const nextCount = (phaseCounts.get(week.phase) ?? 0) + 1;

    phaseCounts.set(week.phase, nextCount);
    result.set(week.weekNumber, nextCount);
  }

  return result;
}

function cloneAndSortWeeklyTargets(weeks: WeeklyTargetV2[]): WeeklyTargetV2[] {
  return weeks
    .map((week, index) => ({
      week: {
        ...week,
        notes: [...week.notes],
        reasons: [...week.reasons],
      },
      index,
    }))
    .sort(
      (left, right) =>
        left.week.weekNumber - right.week.weekNumber || left.index - right.index,
    )
    .map((item) => item.week);
}

function getSlotDistanceTotal(slots: SlotDraft[]): number {
  return roundDistance(
    slots.reduce((total, slot) => total + (slot.targetDistanceKm ?? 0), 0),
  );
}

function appendUnique(values: string[], value: string): string[] {
  return values.includes(value) ? [...values] : [...values, value];
}

function appendUniqueMany(values: string[], additions: string[]): string[] {
  return additions.reduce((nextValues, value) => appendUnique(nextValues, value), [
    ...values,
  ]);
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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function roundDistance(distanceKm: number): number {
  return Math.round(distanceKm * 10) / 10;
}

function floorDistance(distanceKm: number): number {
  return Math.floor(distanceKm * 10) / 10;
}

function roundShare(value: number): number {
  return Math.round(value * 1000) / 1000;
}
