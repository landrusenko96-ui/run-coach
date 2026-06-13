import type {
  GoalFeasibilityRatingV2,
  GoalFeasibilityV2,
  PlanContextBuildInputV2,
  PlanContextBuildResultV2,
  PlanContextRiskLevelV2,
  PlanContextV2,
  PlanExplanationV2,
  WeeklyTargetPhaseV2,
  WeeklyTargetV2,
} from "../../../types/planGeneratorV2.ts";
import type {
  StravaPerformanceConfidence,
  StravaTrainingLoadDataQuality,
} from "../../../types/strava.ts";
import type { RaceDistance, TrainingDay } from "../../../types/training.ts";

const halfMarathonKm = 21.0975;
const marathonKm = 42.195;
const millisecondsPerDay = 24 * 60 * 60 * 1000;
const millisecondsPerWeek = 7 * millisecondsPerDay;

const dayOrder: TrainingDay[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

const beginnerFallbackKm: Record<RaceDistance, Record<3 | 4 | 5 | 6, number>> = {
  half_marathon: {
    3: 12,
    4: 16,
    5: 20,
    6: 24,
  },
  marathon: {
    3: 16,
    4: 20,
    5: 25,
    6: 30,
  },
};

const minimumStartingKm: Record<3 | 4 | 5 | 6, number> = {
  3: 9,
  4: 12,
  5: 15,
  6: 18,
};

const candidatePeakKm: Record<RaceDistance, Record<3 | 4 | 5 | 6, number>> = {
  half_marathon: {
    3: 32,
    4: 42,
    5: 52,
    6: 62,
  },
  marathon: {
    3: 44,
    4: 58,
    5: 70,
    6: 82,
  },
};

type RacePaceEstimate = {
  paceSecPerKm: number | null;
  confidence: StravaPerformanceConfidence;
  source: string;
};

type StartingVolumeResult = {
  startingWeeklyKm: number;
  sourceCode: string;
};

type PeakVolumeResult = {
  peakWeeklyKm: number;
  buildRate: number;
  buildWeeks: number;
  riskLevel: PlanContextRiskLevelV2;
};

export function buildPlanContextV2(
  input: PlanContextBuildInputV2,
): PlanContextBuildResultV2 {
  const audit = input.audit;
  const preview = audit.generator_inputs_preview;
  const explanations: PlanExplanationV2[] = [];
  const warnings: string[] = [];
  const referenceDate = toDateOnly(input.referenceDate ?? audit.reference_date);
  const raceDistance = preview.race_distance;
  const raceDistanceKm = getRaceDistanceKm(raceDistance);
  const runsPerWeek = normalizeRunsPerWeek(preview.desired_runs_per_week);
  const totalWeeksUntilRace = getWeeksUntilRace({
    auditWeeksUntilRace: preview.weeks_until_race,
    raceDate: preview.race_date,
    referenceDate,
  });
  const generatedWeeks =
    totalWeeksUntilRace !== null && totalWeeksUntilRace > 0
      ? Math.min(totalWeeksUntilRace, 52)
      : 0;

  addAuditWarnings({
    auditWarnings: audit.warnings,
    explanations,
    warnings,
  });

  const baseContext = buildBaseContext({
    audit,
    referenceDate,
    raceDistanceKm,
    totalWeeksUntilRace,
    generatedWeeks,
    runsPerWeek,
  });

  const blockingCodes = [...audit.blocking_reasons]
    .sort((left, right) => left.code.localeCompare(right.code))
    .map((reason) => reason.code);

  if (audit.readiness_status === "blocked" || blockingCodes.length > 0) {
    for (const reason of [...audit.blocking_reasons].sort((left, right) =>
      left.code.localeCompare(right.code),
    )) {
      addExplanation(explanations, `blocked_${reason.code}`, reason.message);
    }

    return {
      context: {
        ...baseContext,
        status: "blocked",
      },
      feasibility: {
        rating: "blocked",
        targetRacePaceSecPerKm: preview.target_pace_seconds_per_km ?? null,
        currentEstimatedRacePaceSecPerKm: null,
        paceGapPercent: null,
        confidence: "none",
        reasons: blockingCodes.length > 0 ? blockingCodes : ["audit_blocked"],
      },
      weeklyTargets: [],
      explanations,
      warnings,
    };
  }

  if (!raceDistance || raceDistanceKm === null) {
    return buildBlockedResult({
      baseContext,
      explanations,
      warnings,
      code: "unsupported_race_distance",
      message:
        "Plan Generator v2 Block 1 supports only half-marathon and marathon goals.",
      targetRacePaceSecPerKm: preview.target_pace_seconds_per_km ?? null,
    });
  }

  if (!runsPerWeek) {
    return buildBlockedResult({
      baseContext,
      explanations,
      warnings,
      code: "missing_desired_runs_per_week",
      message: "Desired runs per week must be 3, 4, 5, or 6.",
      targetRacePaceSecPerKm: preview.target_pace_seconds_per_km ?? null,
    });
  }

  if (totalWeeksUntilRace === null || totalWeeksUntilRace < 1) {
    return buildBlockedResult({
      baseContext,
      explanations,
      warnings,
      code: "weeks_until_race_less_than_one",
      message: "Race date must be at least one full week after the reference date.",
      targetRacePaceSecPerKm: preview.target_pace_seconds_per_km ?? null,
    });
  }

  addExplanation(explanations, "plan_length_from_audit_or_race_date", {
    message: `Generated ${generatedWeeks} weekly target${
      generatedWeeks === 1 ? "" : "s"
    } from ${totalWeeksUntilRace} full week${
      totalWeeksUntilRace === 1 ? "" : "s"
    } until race day.`,
    variables: {
      totalWeeksUntilRace,
      generatedWeeks,
    },
  });

  if (totalWeeksUntilRace <= 3) {
    addWarning(
      warnings,
      "Race is less than 4 weeks away, so only an emergency plan skeleton was built.",
    );
    addExplanation(
      explanations,
      "short_emergency_plan_warning",
      "Very short race timelines keep the weekly skeleton conservative.",
      {
        totalWeeksUntilRace,
      },
    );
  }

  if (totalWeeksUntilRace > 52) {
    addWarning(
      warnings,
      "Plan is longer than 52 weeks, so weekly targets were capped to 52 weeks for practicality.",
    );
    addExplanation(
      explanations,
      "plan_weeks_capped_52",
      "Very long plans are capped to 52 generated weekly targets.",
      {
        totalWeeksUntilRace,
        generatedWeeks,
      },
    );
  }

  if (audit.data_quality.strava_load_quality === "none") {
    addWarning(
      warnings,
      "No usable Strava training load data is available, so beginner fallback volume was used.",
    );
  } else if (audit.data_quality.strava_load_quality === "low") {
    addWarning(
      warnings,
      "Strava training load quality is low, so starting volume was estimated cautiously.",
    );
  }

  const durabilityRating = preview.long_run_durability_rating;
  const startingVolume = calculateStartingWeeklyKm({
    raceDistance,
    runsPerWeek,
    loadQuality: audit.data_quality.strava_load_quality,
    averageWeeklyKm: preview.average_weekly_km,
    medianWeeklyKm: preview.median_weekly_km,
    maxWeeklyKm: preview.max_weekly_km,
    recentRampCategory: preview.recent_ramp_category,
    trainingConsistency: preview.training_consistency,
    durabilityRating,
    explanations,
  });
  const easyPace = getEasyPaceSecPerKm({
    raceDistance,
    easyPaceEstimate:
      preview.easy_pace_estimate?.easy_pace_seconds_per_km_median ?? null,
    explanations,
  });
  const taperWeeks = getTaperWeeks({
    raceDistance,
    generatedWeeks,
  });
  const peakVolume = calculatePeakWeeklyKm({
    raceDistance,
    runsPerWeek,
    generatedWeeks,
    taperWeeks,
    startingWeeklyKm: startingVolume.startingWeeklyKm,
    loadQuality: audit.data_quality.strava_load_quality,
    performanceConfidence: preview.performance_confidence,
    trainingConsistency: preview.training_consistency,
    durabilityRating,
    recentRampCategory: preview.recent_ramp_category,
    maxWeekdaySessionDurationMinutes:
      preview.max_weekday_session_duration_minutes,
    maxWeekendSessionDurationMinutes:
      preview.max_weekend_session_duration_minutes,
    easyPaceSecPerKm: easyPace,
    explanations,
    warnings,
  });
  const currentRacePace = getCurrentRacePaceEstimate({
    raceDistance,
    raceDistanceKm,
    previewCurrentEstimateSeconds:
      raceDistance === "half_marathon"
        ? preview.current_half_marathon_estimate
        : preview.current_marathon_estimate,
    raceEstimateConfidence: preview.race_estimate_confidence,
    performanceConfidence: preview.performance_confidence,
    thresholdPaceSecPerKm:
      preview.threshold_pace_estimate?.threshold_pace_seconds_per_km ?? null,
    thresholdConfidence: preview.threshold_pace_estimate?.confidence ?? "none",
    thresholdSourceMethod:
      preview.threshold_pace_estimate?.source_method ?? "unavailable",
    easyPaceSecPerKm:
      preview.easy_pace_estimate?.easy_pace_seconds_per_km_median ?? null,
    explanations,
  });
  const feasibility = calculateFeasibility({
    raceDistance,
    goalMode: preview.goal_mode,
    generatedWeeks,
    targetRacePaceSecPerKm: preview.target_pace_seconds_per_km,
    currentRacePace,
    performanceConfidence: preview.performance_confidence,
    loadQuality: audit.data_quality.strava_load_quality,
    durabilityRating,
    startingWeeklyKm: startingVolume.startingWeeklyKm,
    explanations,
    warnings,
  });
  const weeklyTargets = buildWeeklyTargets({
    raceDistance,
    raceDistanceKm,
    generatedWeeks,
    taperWeeks,
    startingWeeklyKm: startingVolume.startingWeeklyKm,
    peakWeeklyKm: peakVolume.peakWeeklyKm,
    runsPerWeek,
    maxWeekendSessionDurationMinutes:
      preview.max_weekend_session_duration_minutes,
    easyPaceSecPerKm: easyPace,
    riskLevel: peakVolume.riskLevel,
    warnings,
  });

  return {
    context: {
      ...baseContext,
      status: "ready",
      easyPaceSecPerKm: easyPace,
      currentEstimatedRacePaceSecPerKm: currentRacePace.paceSecPerKm,
      startingWeeklyKm: startingVolume.startingWeeklyKm,
      peakWeeklyKm: peakVolume.peakWeeklyKm,
      buildRate: peakVolume.buildRate,
      buildWeeks: peakVolume.buildWeeks,
      taperWeeks,
      riskLevel: peakVolume.riskLevel,
    },
    feasibility,
    weeklyTargets,
    explanations,
    warnings,
  };
}

function buildBaseContext(input: {
  audit: PlanContextBuildInputV2["audit"];
  referenceDate: string;
  raceDistanceKm: number | null;
  totalWeeksUntilRace: number | null;
  generatedWeeks: number;
  runsPerWeek: 3 | 4 | 5 | 6 | null;
}): PlanContextV2 {
  const preview = input.audit.generator_inputs_preview;
  const goal = input.audit.goal ?? null;
  const environment = input.audit.environment ?? null;

  return {
    status: "ready",
    referenceDate: input.referenceDate,
    raceDistance: preview.race_distance,
    raceDistanceKm: input.raceDistanceKm,
    raceDate: preview.race_date,
    goalMode: preview.goal_mode,
    totalWeeksUntilRace: input.totalWeeksUntilRace,
    generatedWeeks: input.generatedWeeks,
    cappedAtWeeks:
      input.totalWeeksUntilRace !== null && input.totalWeeksUntilRace > 52
        ? 52
        : null,
    runsPerWeek: input.runsPerWeek,
    availableRunningDays: sortTrainingDays(preview.available_running_days),
    preferredLongRunDay: preview.preferred_long_run_day,
    maxWeekdaySessionDurationMinutes:
      preview.max_weekday_session_duration_minutes,
    maxWeekendSessionDurationMinutes:
      preview.max_weekend_session_duration_minutes,
    flatRouteAvailable: environment?.flat_route_available ?? null,
    hillsAvailable: environment?.hills_available ?? null,
    trackAvailable: environment?.track_available ?? null,
    treadmillAvailable: environment?.treadmill_available ?? null,
    hasFlatSpecificitySupport:
      environment?.has_flat_specificity_support ??
      preview.terrain_support?.has_flat_specificity_support ??
      null,
    hasHillSpecificitySupport:
      environment?.has_hill_specificity_support ??
      preview.terrain_support?.has_hill_specificity_support ??
      null,
    raceCourseProfile:
      goal?.race_course_profile ?? environment?.race_course_profile ?? null,
    surfaceMatchQuality:
      environment?.surface_match_quality ??
      preview.terrain_support?.surface_match_quality ??
      null,
    trainingLoadQuality: input.audit.data_quality.strava_load_quality,
    performanceConfidence: preview.performance_confidence,
    recentRampCategory: preview.recent_ramp_category,
    trainingConsistency: preview.training_consistency,
    durabilityRating: preview.long_run_durability_rating,
    easyPaceSecPerKm: null,
    thresholdPaceSecPerKm:
      preview.threshold_pace_estimate?.threshold_pace_seconds_per_km ?? null,
    currentEstimatedRacePaceSecPerKm: null,
    startingWeeklyKm: null,
    peakWeeklyKm: null,
    buildRate: null,
    buildWeeks: 0,
    taperWeeks: 0,
    riskLevel: null,
  };
}

function buildBlockedResult(input: {
  baseContext: PlanContextV2;
  explanations: PlanExplanationV2[];
  warnings: string[];
  code: string;
  message: string;
  targetRacePaceSecPerKm: number | null;
}): PlanContextBuildResultV2 {
  addExplanation(input.explanations, input.code, input.message);

  return {
    context: {
      ...input.baseContext,
      status: "blocked",
      generatedWeeks: 0,
      cappedAtWeeks: null,
    },
    feasibility: {
      rating: "blocked",
      targetRacePaceSecPerKm: input.targetRacePaceSecPerKm,
      currentEstimatedRacePaceSecPerKm: null,
      paceGapPercent: null,
      confidence: "none",
      reasons: [input.code],
    },
    weeklyTargets: [],
    explanations: input.explanations,
    warnings: input.warnings,
  };
}

function calculateStartingWeeklyKm(input: {
  raceDistance: RaceDistance;
  runsPerWeek: 3 | 4 | 5 | 6;
  loadQuality: StravaTrainingLoadDataQuality;
  averageWeeklyKm: number | null;
  medianWeeklyKm: number | null;
  maxWeeklyKm: number | null;
  recentRampCategory: string;
  trainingConsistency: number | null;
  durabilityRating: "high" | "medium" | "low" | "unknown";
  explanations: PlanExplanationV2[];
}): StartingVolumeResult {
  const averageWeeklyKm = positiveNumberOrNull(input.averageWeeklyKm);
  const medianWeeklyKm = positiveNumberOrNull(input.medianWeeklyKm);
  const maxWeeklyKm = positiveNumberOrNull(input.maxWeeklyKm);
  let startingWeeklyKm: number | null = null;
  let sourceCode = "starting_volume_from_beginner_fallback";

  if (
    (input.loadQuality === "medium" || input.loadQuality === "high") &&
    medianWeeklyKm !== null
  ) {
    startingWeeklyKm = medianWeeklyKm;
    sourceCode = "starting_volume_from_median_weekly_km";
  } else if (
    (input.loadQuality === "medium" || input.loadQuality === "high") &&
    averageWeeklyKm !== null
  ) {
    startingWeeklyKm = averageWeeklyKm;
    sourceCode = "starting_volume_from_average_weekly_km";
  } else if (input.loadQuality === "low") {
    if (averageWeeklyKm !== null && maxWeeklyKm !== null) {
      startingWeeklyKm = Math.min(averageWeeklyKm, maxWeeklyKm * 0.75);
    } else if (averageWeeklyKm !== null) {
      startingWeeklyKm = averageWeeklyKm;
    } else if (maxWeeklyKm !== null) {
      startingWeeklyKm = maxWeeklyKm * 0.75;
    }

    if (startingWeeklyKm !== null) {
      sourceCode = "starting_volume_from_low_quality_load";
    }
  }

  if (startingWeeklyKm === null) {
    startingWeeklyKm =
      beginnerFallbackKm[input.raceDistance][input.runsPerWeek];
  }

  addExplanation(
    input.explanations,
    sourceCode,
    "Starting weekly volume was selected from the best available load signal.",
    {
      startingWeeklyKm,
      loadQuality: input.loadQuality,
    },
  );

  if (input.recentRampCategory === "high_ramp") {
    startingWeeklyKm *= 0.85;
    addExplanation(
      input.explanations,
      "starting_volume_reduced_high_ramp",
      "Starting volume was reduced because recent training ramp is high.",
      {
        reductionPercent: 15,
      },
    );
  }

  if (
    input.trainingConsistency !== null &&
    input.trainingConsistency < 0.35
  ) {
    startingWeeklyKm *= 0.9;
    addExplanation(
      input.explanations,
      "starting_volume_reduced_low_consistency",
      "Starting volume was reduced because recent training consistency is low.",
      {
        reductionPercent: 10,
        trainingConsistency: input.trainingConsistency,
      },
    );
  }

  if (input.durabilityRating === "low") {
    startingWeeklyKm *= 0.95;
    addExplanation(
      input.explanations,
      "starting_volume_reduced_low_durability",
      "Starting volume was reduced because long-run durability is low.",
      {
        reductionPercent: 5,
      },
    );
  }

  startingWeeklyKm = roundToHalfKm(startingWeeklyKm);

  if (startingWeeklyKm < minimumStartingKm[input.runsPerWeek]) {
    startingWeeklyKm = minimumStartingKm[input.runsPerWeek];
    addExplanation(
      input.explanations,
      "starting_volume_minimum_applied",
      "Starting volume was raised to the minimum for the selected run frequency.",
      {
        minimumStartingKm: startingWeeklyKm,
        runsPerWeek: input.runsPerWeek,
      },
    );
  }

  return {
    startingWeeklyKm,
    sourceCode,
  };
}

function calculatePeakWeeklyKm(input: {
  raceDistance: RaceDistance;
  runsPerWeek: 3 | 4 | 5 | 6;
  generatedWeeks: number;
  taperWeeks: number;
  startingWeeklyKm: number;
  loadQuality: StravaTrainingLoadDataQuality;
  performanceConfidence: StravaPerformanceConfidence;
  trainingConsistency: number | null;
  durabilityRating: "high" | "medium" | "low" | "unknown";
  recentRampCategory: string;
  maxWeekdaySessionDurationMinutes: number | null;
  maxWeekendSessionDurationMinutes: number | null;
  easyPaceSecPerKm: number;
  explanations: PlanExplanationV2[];
  warnings: string[];
}): PeakVolumeResult {
  const buildWeeks = Math.max(
    0,
    input.generatedWeeks - Math.max(0, input.taperWeeks - 1) - 1,
  );
  const buildRate = getBuildRate({
    loadQuality: input.loadQuality,
    performanceConfidence: input.performanceConfidence,
    trainingConsistency: input.trainingConsistency,
    durabilityRating: input.durabilityRating,
  });
  const riskLevel = getRiskLevel({
    loadQuality: input.loadQuality,
    performanceConfidence: input.performanceConfidence,
    trainingConsistency: input.trainingConsistency,
    durabilityRating: input.durabilityRating,
    recentRampCategory: input.recentRampCategory,
  });
  const candidatePeak = candidatePeakKm[input.raceDistance][input.runsPerWeek];
  const reachablePeak =
    input.startingWeeklyKm * Math.pow(1 + buildRate, buildWeeks);
  let peakWeeklyKm = Math.min(candidatePeak, reachablePeak);

  addExplanation(
    input.explanations,
    "peak_candidate_from_race_and_frequency",
    "Candidate peak weekly volume was selected from race distance and runs per week.",
    {
      candidatePeak,
      raceDistance: input.raceDistance,
      runsPerWeek: input.runsPerWeek,
    },
  );
  addExplanation(
    input.explanations,
    getBuildRateExplanationCode(buildRate),
    "Average build rate was selected from data confidence, consistency, and durability.",
    {
      buildRate,
      buildWeeks,
    },
  );

  if (reachablePeak < candidatePeak) {
    addExplanation(
      input.explanations,
      "peak_capped_by_reachable_growth",
      "Peak weekly volume was capped by the amount of safe growth available before taper.",
      {
        reachablePeak: roundToHalfKm(reachablePeak),
        candidatePeak,
      },
    );
  }

  if (input.generatedWeeks >= 4 && peakWeeklyKm < input.startingWeeklyKm) {
    peakWeeklyKm = input.startingWeeklyKm;
    addExplanation(
      input.explanations,
      "peak_raised_to_starting_volume",
      "Peak weekly volume was kept at least as high as starting volume.",
      {
        startingWeeklyKm: input.startingWeeklyKm,
      },
    );
  }

  if (
    input.maxWeekdaySessionDurationMinutes !== null &&
    input.maxWeekendSessionDurationMinutes !== null
  ) {
    const nonLongRunDays = Math.max(0, input.runsPerWeek - 1);
    const availableMinutes =
      input.maxWeekdaySessionDurationMinutes * nonLongRunDays +
      input.maxWeekendSessionDurationMinutes;
    const practicalWeeklyKmCap =
      (availableMinutes * 60) / input.easyPaceSecPerKm;
    const targetCap = practicalWeeklyKmCap * 0.9;

    if (peakWeeklyKm > targetCap) {
      const cappedPeak = floorToHalfKm(targetCap);

      if (input.generatedWeeks >= 4 && cappedPeak < input.startingWeeklyKm) {
        addWarning(
          input.warnings,
          "Session duration caps are below the calculated starting volume, so peak volume was not reduced below the start.",
        );
        addExplanation(
          input.explanations,
          "peak_duration_cap_below_starting_volume",
          "Duration caps are too low to reduce peak below starting volume without contradicting the starting context.",
          {
            durationCapKm: cappedPeak,
            startingWeeklyKm: input.startingWeeklyKm,
          },
        );
      } else {
        peakWeeklyKm = cappedPeak;
        addExplanation(
          input.explanations,
          "peak_capped_by_duration",
          "Peak weekly volume was capped by available session duration.",
          {
            durationCapKm: cappedPeak,
            easyPaceSecPerKm: input.easyPaceSecPerKm,
          },
        );
      }
    }
  }

  return {
    peakWeeklyKm: roundToHalfKm(peakWeeklyKm),
    buildRate,
    buildWeeks,
    riskLevel,
  };
}

function calculateFeasibility(input: {
  raceDistance: RaceDistance;
  goalMode: string | null;
  generatedWeeks: number;
  targetRacePaceSecPerKm: number | null;
  currentRacePace: RacePaceEstimate;
  performanceConfidence: StravaPerformanceConfidence;
  loadQuality: StravaTrainingLoadDataQuality;
  durabilityRating: "high" | "medium" | "low" | "unknown";
  startingWeeklyKm: number;
  explanations: PlanExplanationV2[];
  warnings: string[];
}): GoalFeasibilityV2 {
  if (input.goalMode === "finish") {
    const reasons = ["finish_mode_goal"];

    addExplanation(
      input.explanations,
      "feasibility_finish_mode",
      "Finish-mode goals do not require target pace feasibility scoring.",
    );

    if (input.generatedWeeks <= 3) {
      reasons.push("finish_mode_short_plan_warning");
      addWarning(
        input.warnings,
        "Finish goal is allowed, but the race timeline is very short.",
      );
    }

    if (
      (input.raceDistance === "half_marathon" &&
        input.startingWeeklyKm < 15) ||
      (input.raceDistance === "marathon" && input.startingWeeklyKm < 25)
    ) {
      reasons.push("finish_mode_low_starting_volume_warning");
      addWarning(
        input.warnings,
        "Finish goal is allowed, but starting weekly volume is low for the selected race distance.",
      );
    }

    return {
      rating: "finish",
      targetRacePaceSecPerKm: null,
      currentEstimatedRacePaceSecPerKm: input.currentRacePace.paceSecPerKm,
      paceGapPercent: null,
      confidence: confidenceFromInputQuality({
        loadQuality: input.loadQuality,
        performanceConfidence: input.performanceConfidence,
      }),
      reasons,
    };
  }

  const targetRacePaceSecPerKm = positiveNumberOrNull(
    input.targetRacePaceSecPerKm,
  );

  if (targetRacePaceSecPerKm === null) {
    addWarning(
      input.warnings,
      "Target-time mode is missing target pace, so feasibility is unknown.",
    );
    addExplanation(
      input.explanations,
      "feasibility_missing_target_pace",
      "Target-time feasibility could not be scored without a target race pace.",
    );

    return {
      rating: "unknown",
      targetRacePaceSecPerKm: null,
      currentEstimatedRacePaceSecPerKm: input.currentRacePace.paceSecPerKm,
      paceGapPercent: null,
      confidence: "low",
      reasons: ["missing_target_pace"],
    };
  }

  if (input.currentRacePace.paceSecPerKm === null) {
    addWarning(
      input.warnings,
      "No current race estimate is available, so target-time feasibility is unknown.",
    );
    addExplanation(
      input.explanations,
      "feasibility_unknown_no_current_estimate",
      "Target-time feasibility could not be scored without a current race estimate.",
    );

    return {
      rating: "unknown",
      targetRacePaceSecPerKm,
      currentEstimatedRacePaceSecPerKm: null,
      paceGapPercent: null,
      confidence: "low",
      reasons: ["no_current_estimate"],
    };
  }

  const paceGapPercent =
    ((targetRacePaceSecPerKm - input.currentRacePace.paceSecPerKm) /
      input.currentRacePace.paceSecPerKm) *
    100;
  const rawRating = getTargetTimeRating(paceGapPercent);
  const downgradeReasons = getFeasibilityDowngradeReasons({
    raceDistance: input.raceDistance,
    generatedWeeks: input.generatedWeeks,
    performanceConfidence: input.performanceConfidence,
    loadQuality: input.loadQuality,
    durabilityRating: input.durabilityRating,
  });
  const rating =
    rawRating === "unknown"
      ? rawRating
      : downgradeReasons.length > 0
        ? downgradeFeasibility(rawRating)
        : rawRating;

  addExplanation(
    input.explanations,
    getFeasibilityExplanationCode(rawRating, paceGapPercent),
    "Target-time feasibility was scored by comparing target pace against current estimated race pace.",
    {
      paceGapPercent: roundToOneDecimal(paceGapPercent),
      currentEstimatedRacePaceSecPerKm: roundToOneDecimal(
        input.currentRacePace.paceSecPerKm,
      ),
      targetRacePaceSecPerKm: roundToOneDecimal(targetRacePaceSecPerKm),
    },
  );

  if (downgradeReasons.length > 0) {
    addExplanation(
      input.explanations,
      "feasibility_downgraded_for_context",
      "Feasibility was downgraded one level because context confidence is limited.",
      {
        downgradeReasonCount: downgradeReasons.length,
      },
    );
  }

  return {
    rating,
    targetRacePaceSecPerKm,
    currentEstimatedRacePaceSecPerKm: input.currentRacePace.paceSecPerKm,
    paceGapPercent,
    confidence: lowerConfidenceForContext({
      baseConfidence: input.currentRacePace.confidence,
      loadQuality: input.loadQuality,
      downgradeReasons,
    }),
    reasons: [
      `current_estimate_source_${input.currentRacePace.source}`,
      `feasibility_${rating}`,
      ...downgradeReasons,
    ],
  };
}

function buildWeeklyTargets(input: {
  raceDistance: RaceDistance;
  raceDistanceKm: number;
  generatedWeeks: number;
  taperWeeks: number;
  startingWeeklyKm: number;
  peakWeeklyKm: number;
  runsPerWeek: 3 | 4 | 5 | 6;
  maxWeekendSessionDurationMinutes: number | null;
  easyPaceSecPerKm: number;
  riskLevel: PlanContextRiskLevelV2;
  warnings: string[];
}): WeeklyTargetV2[] {
  const targets: WeeklyTargetV2[] = [];
  const nonRaceTaperWeeks = Math.max(0, input.taperWeeks - 1);
  const nonTaperWeekCount = Math.max(
    0,
    input.generatedWeeks - nonRaceTaperWeeks - 1,
  );
  const firstTaperWeek = input.generatedWeeks - nonRaceTaperWeeks;
  const maxIncrease =
    input.riskLevel === "low-risk"
      ? 0.1
      : input.riskLevel === "cautious"
        ? 0.05
        : 0.08;
  const cutbackMultiplier = input.riskLevel === "cautious" ? 0.82 : 0.85;

  for (let weekNumber = 1; weekNumber <= input.generatedWeeks; weekNumber += 1) {
    const previousWeeklyKm = targets.at(-1)?.targetWeeklyKm ?? null;
    const isRaceWeek = weekNumber === input.generatedWeeks;
    const isTaperWeek =
      !isRaceWeek &&
      nonRaceTaperWeeks > 0 &&
      weekNumber >= firstTaperWeek;
    const isCutbackWeek =
      !isTaperWeek &&
      !isRaceWeek &&
      weekNumber % 4 === 0 &&
      weekNumber < nonTaperWeekCount;
    const reasons: string[] = [];
    const notes: string[] = [];
    let targetWeeklyKm: number;

    if (isRaceWeek) {
      targetWeeklyKm = calculateRaceWeekVolume({
        raceDistance: input.raceDistance,
        raceDistanceKm: input.raceDistanceKm,
        peakWeeklyKm: input.peakWeeklyKm,
        previousWeeklyKm,
        reasons,
      });
    } else if (isTaperWeek) {
      const taperIndex = weekNumber - firstTaperWeek + 1;
      targetWeeklyKm = calculateTaperWeeklyKm({
        raceDistance: input.raceDistance,
        taperWeeks: input.taperWeeks,
        taperIndex,
        peakWeeklyKm: input.peakWeeklyKm,
        previousWeeklyKm,
        reasons,
      });
    } else if (weekNumber === 1 || previousWeeklyKm === null) {
      targetWeeklyKm = input.startingWeeklyKm;
      reasons.push("weekly_volume_starts_at_starting_volume");
    } else if (isCutbackWeek) {
      targetWeeklyKm = roundToHalfKm(previousWeeklyKm * cutbackMultiplier);
      reasons.push("weekly_volume_cutback");
    } else {
      targetWeeklyKm = calculateBuildWeeklyKm({
        weekNumber,
        nonTaperWeekCount,
        startingWeeklyKm: input.startingWeeklyKm,
        peakWeeklyKm: input.peakWeeklyKm,
        previousWeeklyKm,
        maxIncrease,
      });
      reasons.push("weekly_volume_smooth_build");
    }

    const targetLongRunKm = calculateLongRunKm({
      raceDistance: input.raceDistance,
      raceDistanceKm: input.raceDistanceKm,
      targetWeeklyKm,
      isRaceWeek,
      runsPerWeek: input.runsPerWeek,
      maxWeekendSessionDurationMinutes: input.maxWeekendSessionDurationMinutes,
      easyPaceSecPerKm: input.easyPaceSecPerKm,
      notes,
      reasons,
    });

    targets.push({
      weekNumber,
      phase: getWeeklyPhase({
        weekNumber,
        generatedWeeks: input.generatedWeeks,
        nonTaperWeekCount,
        isRaceWeek,
        isTaperWeek,
      }),
      targetWeeklyKm,
      targetLongRunKm,
      isCutbackWeek,
      isTaperWeek,
      isRaceWeek,
      notes,
      reasons,
    });
  }

  const highLongRunShareWeeks = targets.filter((target) => {
    if (target.isRaceWeek || input.runsPerWeek !== 3) {
      return false;
    }

    return target.targetLongRunKm / target.targetWeeklyKm > 0.42;
  });

  if (highLongRunShareWeeks.length >= 2) {
    addWarning(
      input.warnings,
      "Several 3-run weeks have long runs above 42% of weekly volume.",
    );
  }

  return targets;
}

function calculateBuildWeeklyKm(input: {
  weekNumber: number;
  nonTaperWeekCount: number;
  startingWeeklyKm: number;
  peakWeeklyKm: number;
  previousWeeklyKm: number;
  maxIncrease: number;
}): number {
  const progress =
    input.nonTaperWeekCount <= 1
      ? 1
      : (input.weekNumber - 1) / (input.nonTaperWeekCount - 1);
  const desiredWeeklyKm =
    input.startingWeeklyKm +
    (input.peakWeeklyKm - input.startingWeeklyKm) * progress;
  const cappedIncrease = input.previousWeeklyKm * (1 + input.maxIncrease);

  return roundToHalfKm(
    Math.min(
      input.peakWeeklyKm,
      cappedIncrease,
      Math.max(input.previousWeeklyKm, desiredWeeklyKm),
    ),
  );
}

function calculateTaperWeeklyKm(input: {
  raceDistance: RaceDistance;
  taperWeeks: number;
  taperIndex: number;
  peakWeeklyKm: number;
  previousWeeklyKm: number | null;
  reasons: string[];
}): number {
  let multiplier = 0.72;

  if (input.raceDistance === "marathon") {
    multiplier =
      input.taperWeeks >= 3
        ? input.taperIndex === 1
          ? 0.78
          : 0.6
        : 0.65;
  }

  let targetWeeklyKm = input.peakWeeklyKm * multiplier;

  if (input.previousWeeklyKm !== null && targetWeeklyKm >= input.previousWeeklyKm) {
    targetWeeklyKm = input.previousWeeklyKm * 0.9;
    input.reasons.push("taper_volume_limited_below_previous_week");
  }

  input.reasons.push("weekly_volume_taper");

  return roundToHalfKm(targetWeeklyKm);
}

function calculateRaceWeekVolume(input: {
  raceDistance: RaceDistance;
  raceDistanceKm: number;
  peakWeeklyKm: number;
  previousWeeklyKm: number | null;
  reasons: string[];
}): number {
  const raceWeekBase =
    input.raceDistance === "half_marathon"
      ? Math.max(input.raceDistanceKm + 5, input.peakWeeklyKm * 0.45)
      : Math.max(input.raceDistanceKm + 6, input.peakWeeklyKm * 0.65);
  let targetWeeklyKm = raceWeekBase;

  if (input.previousWeeklyKm !== null && targetWeeklyKm >= input.previousWeeklyKm) {
    const practicalCap = Math.max(input.raceDistanceKm, input.previousWeeklyKm - 0.5);

    if (practicalCap < targetWeeklyKm) {
      targetWeeklyKm = practicalCap;
      input.reasons.push("race_week_volume_capped_below_previous_where_practical");
    }
  }

  input.reasons.push("weekly_volume_race_week");

  return roundToHalfKm(targetWeeklyKm);
}

function calculateLongRunKm(input: {
  raceDistance: RaceDistance;
  raceDistanceKm: number;
  targetWeeklyKm: number;
  isRaceWeek: boolean;
  runsPerWeek: 3 | 4 | 5 | 6;
  maxWeekendSessionDurationMinutes: number | null;
  easyPaceSecPerKm: number;
  notes: string[];
  reasons: string[];
}): number {
  if (input.isRaceWeek) {
    input.reasons.push("long_run_is_race_distance");
    return input.raceDistanceKm;
  }

  const longRunShare =
    input.runsPerWeek === 3
      ? 0.42
      : input.raceDistance === "marathon"
        ? 0.38
        : 0.36;
  const shareCap = input.runsPerWeek === 3 ? 0.45 : 0.38;
  const peakLongRunCap = getPeakLongRunCap({
    raceDistance: input.raceDistance,
    targetWeeklyKm: input.targetWeeklyKm,
  });
  let wasDurationCapped = false;
  let longRunKm = Math.min(
    input.targetWeeklyKm * longRunShare,
    input.targetWeeklyKm * shareCap,
    peakLongRunCap,
  );

  if (input.maxWeekendSessionDurationMinutes !== null) {
    const weekendCapKm =
      (input.maxWeekendSessionDurationMinutes * 60) / input.easyPaceSecPerKm;

    if (longRunKm > weekendCapKm) {
      longRunKm = weekendCapKm;
      wasDurationCapped = true;
      input.notes.push("Long-run target was capped by weekend session duration.");
      input.reasons.push("long_run_capped_by_weekend_duration");
    }
  }

  input.reasons.push("long_run_from_weekly_volume_share");

  return wasDurationCapped ? floorToHalfKm(longRunKm) : roundToHalfKm(longRunKm);
}

function getPeakLongRunCap(input: {
  raceDistance: RaceDistance;
  targetWeeklyKm: number;
}): number {
  if (input.raceDistance === "half_marathon") {
    if (input.targetWeeklyKm >= 56) {
      return 22;
    }

    if (input.targetWeeklyKm >= 46) {
      return 20;
    }

    if (input.targetWeeklyKm >= 36) {
      return 18;
    }

    return 16;
  }

  if (input.targetWeeklyKm >= 74) {
    return 32;
  }

  if (input.targetWeeklyKm >= 62) {
    return 30;
  }

  if (input.targetWeeklyKm >= 50) {
    return 28;
  }

  return 26;
}

function getWeeklyPhase(input: {
  weekNumber: number;
  generatedWeeks: number;
  nonTaperWeekCount: number;
  isRaceWeek: boolean;
  isTaperWeek: boolean;
}): WeeklyTargetPhaseV2 {
  if (input.isRaceWeek) {
    return "race_prep";
  }

  if (input.isTaperWeek) {
    return "taper";
  }

  if (input.generatedWeeks <= 3) {
    return input.weekNumber <= Math.ceil(input.nonTaperWeekCount / 2)
      ? "build"
      : "specific";
  }

  const baseEnd = Math.ceil(input.nonTaperWeekCount * 0.25);
  const buildEnd = baseEnd + Math.ceil(input.nonTaperWeekCount * 0.35);

  if (input.weekNumber <= baseEnd) {
    return "base";
  }

  if (input.weekNumber <= buildEnd) {
    return "build";
  }

  return "specific";
}

function getCurrentRacePaceEstimate(input: {
  raceDistance: RaceDistance;
  raceDistanceKm: number;
  previewCurrentEstimateSeconds: number | null;
  raceEstimateConfidence: StravaPerformanceConfidence;
  performanceConfidence: StravaPerformanceConfidence;
  thresholdPaceSecPerKm: number | null;
  thresholdConfidence: StravaPerformanceConfidence;
  thresholdSourceMethod: string;
  easyPaceSecPerKm: number | null;
  explanations: PlanExplanationV2[];
}): RacePaceEstimate {
  const currentEstimateSeconds = positiveNumberOrNull(
    input.previewCurrentEstimateSeconds,
  );

  if (currentEstimateSeconds !== null) {
    addExplanation(
      input.explanations,
      "current_race_pace_from_audit_estimate",
      "Current race pace was taken from the existing audit performance estimate.",
      {
        raceDistance: input.raceDistance,
      },
    );

    return {
      paceSecPerKm: currentEstimateSeconds / input.raceDistanceKm,
      confidence:
        input.raceEstimateConfidence === "none"
          ? input.performanceConfidence
          : input.raceEstimateConfidence,
      source: "audit_race_estimate",
    };
  }

  const thresholdPaceSecPerKm = positiveNumberOrNull(input.thresholdPaceSecPerKm);

  if (thresholdPaceSecPerKm !== null) {
    const multiplier = input.raceDistance === "half_marathon" ? 1.07 : 1.17;

    addExplanation(
      input.explanations,
      input.thresholdSourceMethod === "easy_pace_fallback"
        ? "current_race_pace_from_easy_derived_threshold"
        : "current_race_pace_from_threshold_context",
      "Current race pace was estimated from threshold context with reduced confidence.",
      {
        raceDistance: input.raceDistance,
        multiplier,
      },
    );

    return {
      paceSecPerKm: thresholdPaceSecPerKm * multiplier,
      confidence:
        input.thresholdSourceMethod === "easy_pace_fallback"
          ? "low"
          : lowerConfidence(input.thresholdConfidence),
      source:
        input.thresholdSourceMethod === "easy_pace_fallback"
          ? "easy_derived_threshold"
          : "threshold_context",
    };
  }

  const easyPaceSecPerKm = positiveNumberOrNull(input.easyPaceSecPerKm);

  if (easyPaceSecPerKm !== null) {
    const thresholdMultiplier = 0.86;
    const raceMultiplier = input.raceDistance === "half_marathon" ? 1.07 : 1.17;

    addExplanation(
      input.explanations,
      "current_race_pace_from_easy_context",
      "Current race pace was estimated from easy pace with low confidence.",
      {
        raceDistance: input.raceDistance,
        thresholdMultiplier,
        raceMultiplier,
      },
    );

    return {
      paceSecPerKm: easyPaceSecPerKm * thresholdMultiplier * raceMultiplier,
      confidence: "low",
      source: "easy_context",
    };
  }

  return {
    paceSecPerKm: null,
    confidence: "none",
    source: "unavailable",
  };
}

function getTargetTimeRating(paceGapPercent: number): GoalFeasibilityRatingV2 {
  if (paceGapPercent >= -3) {
    return "credible";
  }

  if (paceGapPercent >= -8) {
    return "stretch";
  }

  if (paceGapPercent >= -15) {
    return "aggressive";
  }

  return "not_credible";
}

function downgradeFeasibility(
  rating: GoalFeasibilityRatingV2,
): GoalFeasibilityRatingV2 {
  if (rating === "credible") {
    return "stretch";
  }

  if (rating === "stretch") {
    return "aggressive";
  }

  if (rating === "aggressive") {
    return "not_credible";
  }

  return rating;
}

function getFeasibilityDowngradeReasons(input: {
  raceDistance: RaceDistance;
  generatedWeeks: number;
  performanceConfidence: StravaPerformanceConfidence;
  loadQuality: StravaTrainingLoadDataQuality;
  durabilityRating: "high" | "medium" | "low" | "unknown";
}): string[] {
  const reasons: string[] = [];

  if (input.performanceConfidence === "low") {
    reasons.push("performance_confidence_low");
  }

  if (input.loadQuality === "low" || input.loadQuality === "none") {
    reasons.push("training_load_quality_low_or_none");
  }

  if (input.durabilityRating === "low") {
    reasons.push("low_durability_caution");
  }

  if (
    (input.raceDistance === "half_marathon" && input.generatedWeeks < 8) ||
    (input.raceDistance === "marathon" && input.generatedWeeks < 12)
  ) {
    reasons.push("short_timeline_caution");
  }

  return reasons;
}

function getFeasibilityExplanationCode(
  rating: GoalFeasibilityRatingV2,
  paceGapPercent: number,
): string {
  if (rating === "credible") {
    return "feasibility_target_within_3_percent";
  }

  if (rating === "stretch") {
    return "feasibility_target_3_to_8_percent_faster";
  }

  if (rating === "aggressive") {
    return "feasibility_target_8_to_15_percent_faster";
  }

  if (paceGapPercent < -15) {
    return "feasibility_target_more_than_15_percent_faster";
  }

  return "feasibility_target_unknown";
}

function getBuildRate(input: {
  loadQuality: StravaTrainingLoadDataQuality;
  performanceConfidence: StravaPerformanceConfidence;
  trainingConsistency: number | null;
  durabilityRating: "high" | "medium" | "low" | "unknown";
}): number {
  const lowContext =
    input.performanceConfidence === "low" ||
    input.performanceConfidence === "none" ||
    (input.trainingConsistency !== null && input.trainingConsistency < 0.35) ||
    input.durabilityRating === "low";

  if (lowContext) {
    return 0.04;
  }

  const strongContext =
    input.loadQuality === "high" &&
    input.performanceConfidence === "high" &&
    input.durabilityRating === "high" &&
    (input.trainingConsistency === null || input.trainingConsistency >= 0.75);

  return strongContext ? 0.08 : 0.06;
}

function getBuildRateExplanationCode(buildRate: number): string {
  if (buildRate === 0.04) {
    return "build_rate_low_confidence_4_percent";
  }

  if (buildRate === 0.08) {
    return "build_rate_strong_context_8_percent";
  }

  return "build_rate_normal_6_percent";
}

function getRiskLevel(input: {
  loadQuality: StravaTrainingLoadDataQuality;
  performanceConfidence: StravaPerformanceConfidence;
  trainingConsistency: number | null;
  durabilityRating: "high" | "medium" | "low" | "unknown";
  recentRampCategory: string;
}): PlanContextRiskLevelV2 {
  if (
    input.recentRampCategory === "high_ramp" ||
    input.loadQuality === "low" ||
    input.loadQuality === "none" ||
    (input.trainingConsistency !== null && input.trainingConsistency < 0.35) ||
    input.durabilityRating === "low"
  ) {
    return "cautious";
  }

  if (
    input.loadQuality === "high" &&
    (input.performanceConfidence === "medium" ||
      input.performanceConfidence === "high") &&
    input.durabilityRating === "high" &&
    (input.trainingConsistency === null || input.trainingConsistency >= 0.75)
  ) {
    return "low-risk";
  }

  return "normal";
}

function getTaperWeeks(input: {
  raceDistance: RaceDistance;
  generatedWeeks: number;
}): number {
  const taperWeeks =
    input.raceDistance === "half_marathon"
      ? input.generatedWeeks <= 8
        ? 1
        : 2
      : input.generatedWeeks <= 10
        ? 2
        : 3;

  return Math.min(taperWeeks, input.generatedWeeks);
}

function getEasyPaceSecPerKm(input: {
  raceDistance: RaceDistance;
  easyPaceEstimate: number | null;
  explanations: PlanExplanationV2[];
}): number {
  const easyPaceEstimate = positiveNumberOrNull(input.easyPaceEstimate);

  if (easyPaceEstimate !== null) {
    addExplanation(
      input.explanations,
      "easy_pace_from_audit_estimate",
      "Easy pace was taken from the existing audit performance estimate.",
      {
        easyPaceSecPerKm: easyPaceEstimate,
      },
    );

    return easyPaceEstimate;
  }

  const fallbackEasyPace =
    input.raceDistance === "half_marathon" ? 390 : 405;

  addExplanation(
    input.explanations,
    "easy_pace_fallback_used",
    "Fallback easy pace was used because no easy pace estimate is available.",
    {
      easyPaceSecPerKm: fallbackEasyPace,
    },
  );

  return fallbackEasyPace;
}

function confidenceFromInputQuality(input: {
  loadQuality: StravaTrainingLoadDataQuality;
  performanceConfidence: StravaPerformanceConfidence;
}): StravaPerformanceConfidence {
  if (
    input.loadQuality === "high" &&
    (input.performanceConfidence === "medium" ||
      input.performanceConfidence === "high")
  ) {
    return "high";
  }

  if (
    (input.loadQuality === "medium" || input.loadQuality === "high") &&
    input.performanceConfidence !== "none"
  ) {
    return "medium";
  }

  return "low";
}

function lowerConfidenceForContext(input: {
  baseConfidence: StravaPerformanceConfidence;
  loadQuality: StravaTrainingLoadDataQuality;
  downgradeReasons: string[];
}): StravaPerformanceConfidence {
  let confidence = input.baseConfidence;

  if (input.loadQuality === "none" || input.loadQuality === "low") {
    confidence = lowerConfidence(confidence);
  }

  if (input.downgradeReasons.length > 0) {
    confidence = lowerConfidence(confidence);
  }

  return confidence === "none" ? "low" : confidence;
}

function lowerConfidence(
  confidence: StravaPerformanceConfidence,
): StravaPerformanceConfidence {
  if (confidence === "high") {
    return "medium";
  }

  if (confidence === "medium") {
    return "low";
  }

  return confidence;
}

function addAuditWarnings(input: {
  auditWarnings: { code: string; message: string }[];
  explanations: PlanExplanationV2[];
  warnings: string[];
}) {
  for (const warning of [...input.auditWarnings].sort((left, right) =>
    left.code.localeCompare(right.code),
  )) {
    addWarning(input.warnings, warning.message);
    addExplanation(
      input.explanations,
      `audit_warning_${warning.code}`,
      warning.message,
    );
  }
}

function addWarning(warnings: string[], warning: string) {
  if (!warnings.includes(warning)) {
    warnings.push(warning);
  }
}

function addExplanation(
  explanations: PlanExplanationV2[],
  code: string,
  messageOrInput:
    | string
    | {
        message: string;
        variables?: Record<string, string | number | boolean | null>;
      },
  variables?: Record<string, string | number | boolean | null>,
) {
  if (typeof messageOrInput === "string") {
    explanations.push({
      code,
      severity: "info",
      message: messageOrInput,
      ...(variables ? { variables } : {}),
    });
    return;
  }

  explanations.push({
    code,
    severity: "info",
    message: messageOrInput.message,
    ...(messageOrInput.variables ? { variables: messageOrInput.variables } : {}),
  });
}

function getWeeksUntilRace(input: {
  auditWeeksUntilRace: number | null;
  raceDate: string | null;
  referenceDate: string;
}): number | null {
  if (
    input.auditWeeksUntilRace !== null &&
    Number.isFinite(input.auditWeeksUntilRace)
  ) {
    return Math.floor(input.auditWeeksUntilRace);
  }

  const referenceDate = parseDateOnly(input.referenceDate);
  const raceDate = parseDateOnly(input.raceDate);

  if (!referenceDate || !raceDate) {
    return null;
  }

  return Math.floor(
    (raceDate.getTime() - referenceDate.getTime()) / millisecondsPerWeek,
  );
}

function getRaceDistanceKm(distance: RaceDistance | null): number | null {
  if (distance === "half_marathon") {
    return halfMarathonKm;
  }

  if (distance === "marathon") {
    return marathonKm;
  }

  return null;
}

function normalizeRunsPerWeek(value: number | null): 3 | 4 | 5 | 6 | null {
  if (value === 3 || value === 4 || value === 5 || value === 6) {
    return value;
  }

  return null;
}

function positiveNumberOrNull(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : null;
}

function roundToHalfKm(value: number): number {
  return Math.round(value * 2) / 2;
}

function floorToHalfKm(value: number): number {
  return Math.floor(value * 2) / 2;
}

function roundToOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function sortTrainingDays(days: TrainingDay[]): TrainingDay[] {
  return [...days].sort((left, right) => dayOrder.indexOf(left) - dayOrder.indexOf(right));
}

function toDateOnly(input: Date | string): string {
  const parsed = input instanceof Date ? input : new Date(input);

  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Reference date must be valid.");
  }

  return parsed.toISOString().slice(0, 10);
}

function parseDateOnly(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}
