import {
  getRoleForSubtype,
  getStressForSubtype,
  resolveWorkoutPrescription,
  type PlanWorkoutSubtype,
  type ResolvedWorkoutPrescription,
  type WorkoutLibraryContext,
  type WorkoutLibraryPhase,
} from "../workoutLibrary.ts";
import { summarizeWeeklyIntensity } from "../loadRisk.ts";
import type { AdvancedWorkoutTargets } from "../physiology.ts";
import type {
  GoalFeasibilityRatingV2,
  GoalFeasibilityV2,
  PlanContextV2,
  PlanExplanationV2,
  PrescriptionResolutionInputV2,
  PrescriptionResolutionResultV2,
  PrescriptionWeekV2,
  ResolvedScheduledWorkoutV2,
  ScheduledWorkoutWithSubtypeV2,
  SubtypeWeekV2,
  WeeklyWorkoutCategoryV2,
  WeeklyWorkoutSlotPriorityV2,
} from "../../../types/planGeneratorV2.ts";
import type { RaceDistance, TerrainAvailable } from "../../../types/training.ts";

type DerivedPacesV2 = WorkoutLibraryContext["paces"];

type ResolutionStateV2 = {
  context: PlanContextV2;
  feasibility: GoalFeasibilityV2;
  paces: DerivedPacesV2;
  peakLongRunKm: number;
  explanations: PlanExplanationV2[];
  warnings: string[];
};

type SlotResolutionV2 =
  | {
      status: "resolved";
      workout: ResolvedScheduledWorkoutV2;
    }
  | {
      status: "unresolved";
      workout: ScheduledWorkoutWithSubtypeV2;
    };

const knownPlanWorkoutSubtypes = new Set<PlanWorkoutSubtype>([
  "rest",
  "strength_optional",
  "cross_training_optional",
  "calibration",
  "easy_base",
  "easy_strides",
  "recovery",
  "steady_aerobic",
  "medium_long_easy",
  "medium_long_steady",
  "long_easy",
  "long_steady_finish",
  "long_mp_blocks",
  "cruise_intervals",
  "continuous_tempo",
  "broken_tempo",
  "mp_steady",
  "hm_pace_blocks",
  "vo2_intervals",
  "fartlek",
  "hill_strides",
  "hill_repeats",
  "race_day",
]);

const emptyAdvancedTargets: AdvancedWorkoutTargets = {
  heartRate: {
    recovery: null,
    easy: null,
    steady: null,
    threshold: null,
    interval: null,
    race_pace: null,
  },
  power: {
    recovery: null,
    easy: null,
    steady: null,
    threshold: null,
    interval: null,
    race_pace: null,
  },
  hasHeartRateTargets: false,
  hasPowerTargets: false,
  assumptions: [],
};

const priorityRank: Record<WeeklyWorkoutSlotPriorityV2, number> = {
  required: 0,
  recommended: 1,
  optional: 2,
};

const categoryRank: Record<WeeklyWorkoutCategoryV2, number> = {
  race_day: 0,
  long_run: 1,
  vo2: 2,
  threshold: 3,
  race_pace: 4,
  hill: 5,
  steady: 6,
  medium_long: 7,
  recovery: 8,
  easy: 9,
  strides: 10,
  rest: 11,
};

const runWorkoutTypes = new Set<ResolvedWorkoutPrescription["workoutType"]>([
  "easy",
  "long_run",
  "tempo",
  "interval",
  "marathon_pace",
  "recovery",
  "calibration",
]);

export function resolveWorkoutPrescriptionsV2(
  input: PrescriptionResolutionInputV2,
): PrescriptionResolutionResultV2 {
  const explanations: PlanExplanationV2[] = [];
  const warnings: string[] = [];
  const subtypeWeeks = cloneAndSortSubtypeWeeks(input.subtypeWeeks);

  if (input.context.status === "blocked") {
    addWarning(
      warnings,
      "prescription_resolution_blocked_context",
      "Workout prescriptions were not resolved because plan context is blocked.",
    );
    addExplanation(explanations, {
      code: "prescription_resolution_blocked_context",
      severity: "warning",
      message:
        "Workout prescriptions were not resolved because plan context is blocked.",
    });

    return {
      prescriptionWeeks: [],
      explanations,
      warnings,
    };
  }

  if (subtypeWeeks.length === 0) {
    addWarning(
      warnings,
      "prescription_resolution_no_subtype_weeks",
      "Workout prescriptions were not resolved because no subtype weeks were provided.",
    );
    addExplanation(explanations, {
      code: "prescription_resolution_no_subtype_weeks",
      severity: "warning",
      message:
        "Workout prescriptions were not resolved because no subtype weeks were provided.",
    });

    return {
      prescriptionWeeks: [],
      explanations,
      warnings,
    };
  }

  const paces = derivePaces({
    context: input.context,
    feasibility: input.feasibility,
    explanations,
  });
  const state: ResolutionStateV2 = {
    context: input.context,
    feasibility: input.feasibility,
    paces,
    peakLongRunKm: getPeakLongRunKm(subtypeWeeks),
    explanations,
    warnings,
  };

  addExplanation(explanations, {
    code: "advanced_targets_unavailable_using_default_hr_text",
    severity: "info",
    message:
      "Advanced heart-rate and power targets were not available to Block 6, so workout library default guidance was used.",
  });

  const prescriptionWeeks = subtypeWeeks.map((week) =>
    resolvePrescriptionWeek({ state, week }),
  );

  return {
    prescriptionWeeks,
    explanations,
    warnings,
  };
}

function resolvePrescriptionWeek(input: {
  state: ResolutionStateV2;
  week: SubtypeWeekV2;
}): PrescriptionWeekV2 {
  const weekWarnings = [...input.week.warnings];
  const resolvedWorkouts: ResolvedScheduledWorkoutV2[] = [];
  const unresolvedWorkouts: ScheduledWorkoutWithSubtypeV2[] = [];
  const scheduledWorkouts = sortScheduledWorkouts(input.week.scheduledWorkouts);

  for (const workout of scheduledWorkouts) {
    const resolution = resolveScheduledWorkout({
      state: input.state,
      week: input.week,
      workout,
      weekWarnings,
    });

    if (resolution.status === "resolved") {
      resolvedWorkouts.push(resolution.workout);
    } else {
      unresolvedWorkouts.push(resolution.workout);
    }
  }

  validatePrescriptionWeek({
    state: input.state,
    week: input.week,
    resolvedWorkouts,
    unresolvedWorkouts,
    weekWarnings,
  });

  return {
    weekNumber: input.week.weekNumber,
    phase: input.week.phase,
    weekStartDate: input.week.weekStartDate,
    weekEndDate: input.week.weekEndDate,
    targetWeeklyKm: input.week.targetWeeklyKm,
    targetLongRunKm: input.week.targetLongRunKm,
    isCutbackWeek: input.week.isCutbackWeek,
    isTaperWeek: input.week.isTaperWeek,
    isRaceWeek: input.week.isRaceWeek,
    resolvedWorkouts,
    unresolvedWorkouts,
    warnings: weekWarnings,
    reasons: appendUnique(input.week.reasons, "prescriptions_resolved"),
  };
}

function resolveScheduledWorkout(input: {
  state: ResolutionStateV2;
  week: SubtypeWeekV2;
  workout: ScheduledWorkoutWithSubtypeV2;
  weekWarnings: string[];
}): SlotResolutionV2 {
  if (input.state.context.raceDistance === null) {
    addSlotWarning({
      state: input.state,
      weekWarnings: input.weekWarnings,
      code: "prescription_resolution_failed",
      message:
        "Workout prescription could not be resolved because race distance is missing.",
      weekNumber: input.week.weekNumber,
      slotKey: input.workout.slotKey,
    });

    return {
      status: "unresolved",
      workout: cloneScheduledWorkout(input.workout),
    };
  }

  const selectedSubtype = input.workout.selectedSubtype;

  try {
    const prescription = resolveWithWorkoutLibrary({
      ...input,
      subtype: selectedSubtype,
    });
    const workout = buildResolvedWorkout({
      ...input,
      subtype: selectedSubtype,
      prescription,
      originalSelectedSubtype: null,
      fallbackUsed: false,
    });

    return {
      status: "resolved",
      workout,
    };
  } catch {
    const fallbackSubtype = getSafeFallbackSubtype(input.workout.category);

    if (fallbackSubtype !== selectedSubtype) {
      try {
        const prescription = resolveWithWorkoutLibrary({
          ...input,
          subtype: fallbackSubtype,
        });
        const workout = buildResolvedWorkout({
          ...input,
          subtype: fallbackSubtype,
          prescription,
          originalSelectedSubtype: selectedSubtype,
          fallbackUsed: true,
        });

        addSlotWarning({
          state: input.state,
          weekWarnings: input.weekWarnings,
          code: "prescription_subtype_fallback_used",
          message: `Workout subtype ${String(
            selectedSubtype,
          )} could not be resolved, so ${fallbackSubtype} was used.`,
          weekNumber: input.week.weekNumber,
          slotKey: input.workout.slotKey,
        });

        return {
          status: "resolved",
          workout,
        };
      } catch {
        // Fall through to unresolved handling below.
      }
    }
  }

  addSlotWarning({
    state: input.state,
    weekWarnings: input.weekWarnings,
    code: "prescription_resolution_failed",
    message: `Workout subtype ${String(
      selectedSubtype,
    )} could not be resolved by the workout library.`,
    weekNumber: input.week.weekNumber,
    slotKey: input.workout.slotKey,
  });

  return {
    status: "unresolved",
    workout: cloneScheduledWorkout(input.workout),
  };
}

function resolveWithWorkoutLibrary(input: {
  state: ResolutionStateV2;
  week: SubtypeWeekV2;
  workout: ScheduledWorkoutWithSubtypeV2;
  subtype: PlanWorkoutSubtype;
}): ResolvedWorkoutPrescription {
  assertKnownSubtype(input.subtype);
  const context = buildWorkoutLibraryContext(input);

  addExplanation(input.state.explanations, {
    code: "prescription_context_built_for_subtype",
    severity: "info",
    message: `Workout library context was built for ${input.subtype}.`,
    relatedWeekNumbers: [input.week.weekNumber],
    relatedSlotKeys: [input.workout.slotKey],
    variables: {
      selectedSubtype: input.subtype,
      phase: input.week.phase,
      weeklyVolumeKm: input.week.targetWeeklyKm,
      targetDistanceKm: input.workout.targetDistanceKm,
      maxSessionDurationMin: context.maxSessionDurationMin,
    },
  });

  return resolveWorkoutPrescription(context);
}

function buildResolvedWorkout(input: {
  state: ResolutionStateV2;
  week: SubtypeWeekV2;
  workout: ScheduledWorkoutWithSubtypeV2;
  weekWarnings: string[];
  subtype: PlanWorkoutSubtype;
  prescription: ResolvedWorkoutPrescription;
  originalSelectedSubtype: PlanWorkoutSubtype | null;
  fallbackUsed: boolean;
}): ResolvedScheduledWorkoutV2 {
  const slotWarnings: string[] = [];
  const prescriptionReasonCodes = ["prescription_resolved_with_workout_library"];

  if (input.fallbackUsed) {
    prescriptionReasonCodes.push("prescription_subtype_fallback_used");
    addCode(slotWarnings, "prescription_subtype_fallback_used");
  }

  const validationCodes = validateResolvedWorkout({
    ...input,
    slotWarnings,
  });
  prescriptionReasonCodes.push(...validationCodes);

  if (input.prescription.durationWasCapped) {
    prescriptionReasonCodes.push("prescription_duration_capped");
  }

  addExplanation(input.state.explanations, {
    code: "prescription_resolved_with_workout_library",
    severity: "info",
    message: `Workout subtype ${input.subtype} was resolved with the workout library.`,
    relatedWeekNumbers: [input.week.weekNumber],
    relatedSlotKeys: [input.workout.slotKey],
    variables: {
      selectedSubtype: input.subtype,
      distanceKm: input.prescription.distanceKm,
      durationMin: input.prescription.durationMin,
      durationWasCapped: input.prescription.durationWasCapped,
    },
  });

  return {
    ...cloneScheduledWorkout(input.workout),
    selectedSubtype: input.subtype,
    subtypeReasonCodes: input.fallbackUsed
      ? appendUnique(
          input.workout.subtypeReasonCodes,
          "prescription_subtype_fallback_used",
        )
      : [...input.workout.subtypeReasonCodes],
    subtypeConfidence: input.fallbackUsed
      ? "medium"
      : input.workout.subtypeConfidence,
    ...(input.originalSelectedSubtype
      ? { originalSelectedSubtype: input.originalSelectedSubtype }
      : {}),
    phase: input.week.phase,
    raceDistance: input.state.context.raceDistance as RaceDistance,
    targetWeeklyKm: input.week.targetWeeklyKm,
    targetLongRunKm: input.week.targetLongRunKm,
    workoutType: input.prescription.workoutType,
    title: input.prescription.title,
    description: input.prescription.description,
    distanceKm: input.prescription.distanceKm,
    durationMin: input.prescription.durationMin,
    targetPaceMinSecPerKm: input.prescription.targetPaceMinSecPerKm,
    targetPaceMaxSecPerKm: input.prescription.targetPaceMaxSecPerKm,
    targetHrZone: input.prescription.targetHrZone,
    purpose: input.prescription.purpose,
    instructions: input.prescription.instructions,
    structuredWorkout: input.prescription.structuredWorkout,
    durationWasCapped: input.prescription.durationWasCapped,
    variables: { ...input.prescription.variables },
    prescriptionReasonCodes: appendUniqueMany([], prescriptionReasonCodes),
    warnings: slotWarnings,
  };
}

function buildWorkoutLibraryContext(input: {
  state: ResolutionStateV2;
  week: SubtypeWeekV2;
  workout: ScheduledWorkoutWithSubtypeV2;
  subtype: PlanWorkoutSubtype;
}): WorkoutLibraryContext {
  const context = input.state.context;
  const raceDistance = context.raceDistance as RaceDistance;
  const flatRoutesAvailable = getFlatRoutesAvailable(context);
  const raceCourseLooksHilly = isRaceCourseHilly(context);
  const terrain = getTerrain({
    context,
    workout: input.workout,
    subtype: input.subtype,
    flatRoutesAvailable,
    raceCourseLooksHilly,
  });

  return {
    subtype: input.subtype,
    phase: input.week.phase as WorkoutLibraryPhase,
    raceDistance,
    weekNumber: input.week.weekNumber,
    weeklyVolumeKm: input.week.targetWeeklyKm,
    runDaysPerWeek: getRunDaysPerWeek({
      context,
      week: input.week,
    }),
    longRunKm: input.week.targetLongRunKm,
    peakLongRunKm: input.state.peakLongRunKm,
    targetDistanceKm: input.workout.targetDistanceKm,
    maxSessionDurationMin: getMaxSessionDurationMin({
      context,
      workout: input.workout,
      subtype: input.subtype,
    }),
    dayLabel: input.workout.weekday,
    terrain,
    flatRoutesAvailable,
    trailAccess: false,
    raceCourseLooksHilly,
    effortTargetBias: getEffortTargetBias({
      context,
      feasibility: input.state.feasibility,
      workout: input.workout,
      flatRoutesAvailable,
      raceCourseLooksHilly,
    }),
    weatherCaution: false,
    fitnessConfidence: getFitnessConfidence(context),
    feasibilityRating: getWorkoutLibraryFeasibilityRating(
      input.state.feasibility.rating,
    ),
    paces: input.state.paces,
    advancedTargets: emptyAdvancedTargets,
  };
}

function validateResolvedWorkout(input: {
  state: ResolutionStateV2;
  week: SubtypeWeekV2;
  workout: ScheduledWorkoutWithSubtypeV2;
  weekWarnings: string[];
  subtype: PlanWorkoutSubtype;
  prescription: ResolvedWorkoutPrescription;
  slotWarnings: string[];
}): string[] {
  const codes: string[] = [];
  const isRun = runWorkoutTypes.has(input.prescription.workoutType);
  const shouldHaveRunPrescription = isRun || input.workout.category !== "rest";

  if (shouldHaveRunPrescription && input.prescription.distanceKm === null) {
    addValidationWarning({
      ...input,
      codes,
      code: "prescription_missing_distance",
      message: "Resolved run prescription is missing distance.",
    });
  }

  if (shouldHaveRunPrescription && input.prescription.durationMin === null) {
    addValidationWarning({
      ...input,
      codes,
      code: "prescription_missing_duration",
      message: "Resolved run prescription is missing duration.",
    });
  }

  if (
    shouldHaveRunPrescription &&
    (input.prescription.targetPaceMinSecPerKm === null ||
      input.prescription.targetPaceMaxSecPerKm === null)
  ) {
    addValidationWarning({
      ...input,
      codes,
      code: "prescription_missing_pace_target",
      message: "Resolved run prescription is missing pace targets.",
    });
  }

  if (
    input.prescription.targetPaceMinSecPerKm !== null &&
    input.prescription.targetPaceMaxSecPerKm !== null &&
    input.prescription.targetPaceMinSecPerKm >
      input.prescription.targetPaceMaxSecPerKm
  ) {
    addValidationWarning({
      ...input,
      codes,
      code: "prescription_pace_range_invalid",
      message: "Resolved prescription pace range is invalid.",
    });
  }

  if (shouldHaveRunPrescription && input.prescription.structuredWorkout === null) {
    addValidationWarning({
      ...input,
      codes,
      code: "prescription_missing_structured_workout",
      message: "Resolved run prescription is missing a structured workout.",
    });
  }

  if (input.prescription.durationWasCapped) {
    addValidationWarning({
      ...input,
      codes,
      code: "prescription_duration_capped",
      message: "Resolved prescription was capped by session duration limits.",
    });
  }

  if (input.subtype === "race_day" || input.workout.category === "race_day") {
    validateRaceDayWorkout({
      ...input,
      codes,
    });
  } else if (
    input.workout.targetDistanceKm !== null &&
    input.prescription.distanceKm !== null &&
    !input.prescription.durationWasCapped &&
    Math.abs(input.prescription.distanceKm - input.workout.targetDistanceKm) >
      0.5
  ) {
    addValidationWarning({
      ...input,
      codes,
      code: "prescription_distance_mismatch",
      message:
        "Resolved prescription distance differs from the scheduled slot target.",
    });
  }

  return codes;
}

function validateRaceDayWorkout(input: {
  state: ResolutionStateV2;
  week: SubtypeWeekV2;
  workout: ScheduledWorkoutWithSubtypeV2;
  weekWarnings: string[];
  subtype: PlanWorkoutSubtype;
  prescription: ResolvedWorkoutPrescription;
  slotWarnings: string[];
  codes: string[];
}): void {
  const expectedDistanceKm =
    input.state.context.raceDistance === "marathon" ? 42.2 : 21.1;

  if (
    input.prescription.distanceKm === null ||
    Math.abs(input.prescription.distanceKm - expectedDistanceKm) > 0.15 ||
    input.prescription.durationWasCapped
  ) {
    addValidationWarning({
      ...input,
      code: "prescription_race_day_invalid_distance",
      message:
        "Race-day prescription did not preserve the expected race distance or cap behavior.",
    });
  } else {
    addExplanation(input.state.explanations, {
      code: "prescription_race_day_validated",
      severity: "info",
      message: "Race-day prescription distance and cap behavior were validated.",
      relatedWeekNumbers: [input.week.weekNumber],
      relatedSlotKeys: [input.workout.slotKey],
      variables: {
        expectedDistanceKm,
        distanceKm: input.prescription.distanceKm,
      },
    });
  }
}

function validatePrescriptionWeek(input: {
  state: ResolutionStateV2;
  week: SubtypeWeekV2;
  resolvedWorkouts: ResolvedScheduledWorkoutV2[];
  unresolvedWorkouts: ScheduledWorkoutWithSubtypeV2[];
  weekWarnings: string[];
}): void {
  if (input.unresolvedWorkouts.length > 0) {
    addWeekWarning({
      state: input.state,
      weekWarnings: input.weekWarnings,
      code: "prescription_week_has_unresolved_workouts",
      message: "Week has workouts that could not be resolved.",
      weekNumber: input.week.weekNumber,
    });
  }

  validateWeeklyDistance(input);
  validateRaceWeek(input);
  validateWeeklyIntensity(input);
}

function validateWeeklyDistance(input: {
  state: ResolutionStateV2;
  week: SubtypeWeekV2;
  resolvedWorkouts: ResolvedScheduledWorkoutV2[];
  weekWarnings: string[];
}): void {
  const resolvedDistanceKm = roundDistance(
    input.resolvedWorkouts.reduce(
      (total, workout) => total + (workout.distanceKm ?? 0),
      0,
    ),
  );
  const hasDurationCap = input.resolvedWorkouts.some(
    (workout) => workout.durationWasCapped,
  );
  const distanceMismatchKm = Math.abs(
    resolvedDistanceKm - input.week.targetWeeklyKm,
  );

  if (
    !input.week.isRaceWeek &&
    !hasDurationCap &&
    distanceMismatchKm > 1.0
  ) {
    addWeekWarning({
      state: input.state,
      weekWarnings: input.weekWarnings,
      code: "prescription_weekly_distance_mismatch",
      message:
        "Resolved weekly workout distance differs from the weekly target by more than 1 km.",
      weekNumber: input.week.weekNumber,
      variables: {
        resolvedDistanceKm,
        targetWeeklyKm: input.week.targetWeeklyKm,
      },
    });
    return;
  }

  addExplanation(input.state.explanations, {
    code: "prescription_weekly_distance_validated",
    severity: "info",
    message: "Resolved weekly workout distance was validated.",
    relatedWeekNumbers: [input.week.weekNumber],
    variables: {
      resolvedDistanceKm,
      targetWeeklyKm: input.week.targetWeeklyKm,
      hasDurationCap,
    },
  });
}

function validateRaceWeek(input: {
  state: ResolutionStateV2;
  week: SubtypeWeekV2;
  resolvedWorkouts: ResolvedScheduledWorkoutV2[];
  weekWarnings: string[];
}): void {
  if (!input.week.isRaceWeek) {
    return;
  }

  const raceDayCount = input.resolvedWorkouts.filter(
    (workout) => workout.selectedSubtype === "race_day",
  ).length;

  if (raceDayCount === 0) {
    addWeekWarning({
      state: input.state,
      weekWarnings: input.weekWarnings,
      code: "prescription_race_week_missing_race_day",
      message: "Race week does not include a resolved race-day workout.",
      weekNumber: input.week.weekNumber,
    });
  } else if (raceDayCount > 1) {
    addWeekWarning({
      state: input.state,
      weekWarnings: input.weekWarnings,
      code: "prescription_race_week_multiple_race_days",
      message: "Race week includes more than one resolved race-day workout.",
      weekNumber: input.week.weekNumber,
      variables: {
        raceDayCount,
      },
    });
  }
}

function validateWeeklyIntensity(input: {
  state: ResolutionStateV2;
  week: SubtypeWeekV2;
  resolvedWorkouts: ResolvedScheduledWorkoutV2[];
  weekWarnings: string[];
}): void {
  const intensitySummary = summarizeWeeklyIntensity({
    weekNumber: input.week.weekNumber,
    volumeKm: input.week.targetWeeklyKm,
    workouts: input.resolvedWorkouts.map((workout) => ({
      subtype: workout.selectedSubtype,
      role: getRoleForSubtype(workout.selectedSubtype),
      stress: getStressForSubtype(workout.selectedSubtype),
      distanceKm: workout.distanceKm,
      durationMin: workout.durationMin,
      targetPaceMaxSecPerKm: workout.targetPaceMaxSecPerKm,
      terrain: getTerrain({
        context: input.state.context,
        workout,
        subtype: workout.selectedSubtype,
        flatRoutesAvailable: getFlatRoutesAvailable(input.state.context),
        raceCourseLooksHilly: isRaceCourseHilly(input.state.context),
      }),
      variables: workout.variables,
    })),
  });

  for (const flag of intensitySummary.loadRiskFlags) {
    addWeekWarning({
      state: input.state,
      weekWarnings: input.weekWarnings,
      code: `prescription_load_risk_${flag}`,
      message: `Resolved prescription intensity triggered ${flag}.`,
      weekNumber: input.week.weekNumber,
      variables: {
        totalRunKm: intensitySummary.totalRunKm,
        hardKm: intensitySummary.hardKm,
      },
    });
  }

  const hardWorkouts = input.resolvedWorkouts.filter(
    (workout) => getStressForSubtype(workout.selectedSubtype) === "hard",
  );
  const hasVo2 = input.resolvedWorkouts.some(
    (workout) => workout.selectedSubtype === "vo2_intervals",
  );
  const hasLongMpBlocks = input.resolvedWorkouts.some(
    (workout) => workout.selectedSubtype === "long_mp_blocks",
  );

  if ((input.week.isTaperWeek || input.week.isRaceWeek) && hasVo2) {
    addWeekWarning({
      state: input.state,
      weekWarnings: input.weekWarnings,
      code: "prescription_vo2_in_taper_or_race_week",
      message: "VO2 prescription appeared in a taper or race week.",
      weekNumber: input.week.weekNumber,
    });
  }

  if ((input.week.isTaperWeek || input.week.isRaceWeek) && hasLongMpBlocks) {
    addWeekWarning({
      state: input.state,
      weekWarnings: input.weekWarnings,
      code: "prescription_long_mp_blocks_in_taper_or_race_week",
      message:
        "Race-pace long-run blocks appeared in a taper or race week.",
      weekNumber: input.week.weekNumber,
    });
  }

  if (hardWorkouts.length > 2) {
    addWeekWarning({
      state: input.state,
      weekWarnings: input.weekWarnings,
      code: "prescription_too_many_hard_workouts",
      message: "Resolved week includes more than two hard workouts.",
      weekNumber: input.week.weekNumber,
      variables: {
        hardWorkoutCount: hardWorkouts.length,
      },
    });
  }

  if (
    isCautiousFeasibility(input.state.feasibility.rating) &&
    input.week.targetWeeklyKm < 35 &&
    (hardWorkouts.length > 1 || (hardWorkouts.length > 0 && hasLongMpBlocks))
  ) {
    addWeekWarning({
      state: input.state,
      weekWarnings: input.weekWarnings,
      code: "prescription_cautious_week_too_intense",
      message:
        "Resolved cautious low-volume week includes too much hard prescription load.",
      weekNumber: input.week.weekNumber,
      variables: {
        hardWorkoutCount: hardWorkouts.length,
        targetWeeklyKm: input.week.targetWeeklyKm,
      },
    });
  }
}

function derivePaces(input: {
  context: PlanContextV2;
  feasibility: GoalFeasibilityV2;
  explanations: PlanExplanationV2[];
}): DerivedPacesV2 {
  const raceDistance = input.context.raceDistance ?? "marathon";
  const contextEasyPace = positiveNumberOrNull(input.context.easyPaceSecPerKm);
  const contextThresholdPace = positiveNumberOrNull(
    input.context.thresholdPaceSecPerKm,
  );
  let easySecPerKm: number;

  if (contextEasyPace !== null) {
    easySecPerKm = contextEasyPace;
    addPaceExplanation(input.explanations, {
      code: "paces_easy_from_estimate",
      message: "Easy pace was taken from context.",
      paceSecPerKm: easySecPerKm,
      source: "context_easy_pace",
    });
  } else if (contextThresholdPace !== null) {
    easySecPerKm = contextThresholdPace / 0.86;
    addPaceExplanation(input.explanations, {
      code: "paces_easy_from_estimate",
      message: "Easy pace was estimated from threshold pace.",
      paceSecPerKm: easySecPerKm,
      source: "threshold_derived_easy_pace",
    });
  } else {
    easySecPerKm = raceDistance === "half_marathon" ? 390 : 405;
    addPaceExplanation(input.explanations, {
      code: "paces_easy_from_fallback",
      message: "Easy pace used the race-distance fallback.",
      paceSecPerKm: easySecPerKm,
      source: "race_distance_fallback",
    });
  }

  let thresholdSecPerKm: number;

  if (contextThresholdPace !== null) {
    thresholdSecPerKm = contextThresholdPace;
    addPaceExplanation(input.explanations, {
      code: "paces_threshold_from_estimate",
      message: "Threshold pace was taken from context.",
      paceSecPerKm: thresholdSecPerKm,
      source: "context_threshold_pace",
    });
  } else {
    thresholdSecPerKm = easySecPerKm * 0.86;
    addPaceExplanation(input.explanations, {
      code: "paces_threshold_derived_from_easy",
      message: "Threshold pace was derived from easy pace.",
      paceSecPerKm: thresholdSecPerKm,
      source: "easy_pace_multiplier",
    });
  }

  const currentRacePaceFromContext = positiveNumberOrNull(
    input.context.currentEstimatedRacePaceSecPerKm ??
      input.feasibility.currentEstimatedRacePaceSecPerKm,
  );
  let currentRacePaceSecPerKm: number;

  if (currentRacePaceFromContext !== null) {
    currentRacePaceSecPerKm = currentRacePaceFromContext;
    addPaceExplanation(input.explanations, {
      code: "paces_current_race_from_estimate",
      message: "Current race pace was taken from context.",
      paceSecPerKm: currentRacePaceSecPerKm,
      source: "context_current_race_pace",
    });
  } else {
    const multiplier = raceDistance === "half_marathon" ? 1.07 : 1.17;
    currentRacePaceSecPerKm = thresholdSecPerKm * multiplier;
    addPaceExplanation(input.explanations, {
      code: "paces_current_race_derived_from_threshold",
      message: "Current race pace was derived from threshold pace.",
      paceSecPerKm: currentRacePaceSecPerKm,
      source: "threshold_multiplier",
      multiplier,
    });
  }

  const goalRacePaceSecPerKm =
    input.context.goalMode === "target_time"
      ? positiveNumberOrNull(input.feasibility.targetRacePaceSecPerKm)
      : null;

  if (goalRacePaceSecPerKm === null && input.context.goalMode === "finish") {
    addExplanation(input.explanations, {
      code: "paces_goal_omitted_finish_mode",
      severity: "info",
      message: "Goal race pace was omitted because the goal mode is finish.",
    });
  }

  const bridgeWeight = getBridgeWeight(input.feasibility.rating);
  const bridgeRacePaceSecPerKm =
    goalRacePaceSecPerKm === null
      ? currentRacePaceSecPerKm
      : currentRacePaceSecPerKm +
        bridgeWeight * (goalRacePaceSecPerKm - currentRacePaceSecPerKm);

  if (goalRacePaceSecPerKm !== null) {
    addExplanation(input.explanations, {
      code: "paces_bridge_created_from_feasibility",
      severity: "info",
      message:
        "Bridge race pace was created from current fitness, target pace, and feasibility.",
      variables: {
        bridgeWeight,
        currentRacePaceSecPerKm: roundToOneDecimal(currentRacePaceSecPerKm),
        goalRacePaceSecPerKm: roundToOneDecimal(goalRacePaceSecPerKm),
        bridgeRacePaceSecPerKm: roundToOneDecimal(bridgeRacePaceSecPerKm),
        feasibilityRating: input.feasibility.rating,
      },
    });
  }

  return {
    easySecPerKm: roundToOneDecimal(easySecPerKm),
    thresholdSecPerKm: roundToOneDecimal(thresholdSecPerKm),
    currentRacePaceSecPerKm: roundToOneDecimal(currentRacePaceSecPerKm),
    bridgeRacePaceSecPerKm: roundToOneDecimal(bridgeRacePaceSecPerKm),
    goalRacePaceSecPerKm:
      goalRacePaceSecPerKm === null
        ? null
        : roundToOneDecimal(goalRacePaceSecPerKm),
  };
}

function getSafeFallbackSubtype(
  category: WeeklyWorkoutCategoryV2,
): PlanWorkoutSubtype {
  const fallbackByCategory: Record<WeeklyWorkoutCategoryV2, PlanWorkoutSubtype> = {
    easy: "easy_base",
    recovery: "recovery",
    strides: "easy_strides",
    steady: "steady_aerobic",
    medium_long: "medium_long_easy",
    long_run: "long_easy",
    race_day: "race_day",
    rest: "rest",
    threshold: "steady_aerobic",
    race_pace: "steady_aerobic",
    vo2: "steady_aerobic",
    hill: "steady_aerobic",
  };

  return fallbackByCategory[category];
}

function getPeakLongRunKm(subtypeWeeks: SubtypeWeekV2[]): number {
  const nonRacePeak = Math.max(
    0,
    ...subtypeWeeks
      .filter((week) => !week.isRaceWeek)
      .map((week) => week.targetLongRunKm),
  );

  if (nonRacePeak > 0) {
    return nonRacePeak;
  }

  return Math.max(0, ...subtypeWeeks.map((week) => week.targetLongRunKm));
}

function getRunDaysPerWeek(input: {
  context: PlanContextV2;
  week: SubtypeWeekV2;
}): number {
  return Math.max(
    1,
    input.context.runsPerWeek ??
      input.week.scheduledWorkouts.filter(
        (workout) => workout.category !== "rest",
      ).length,
  );
}

function getMaxSessionDurationMin(input: {
  context: PlanContextV2;
  workout: ScheduledWorkoutWithSubtypeV2;
  subtype: PlanWorkoutSubtype;
}): number | null {
  if (input.workout.category === "race_day" || input.subtype === "race_day") {
    return null;
  }

  if (input.workout.category === "long_run" || isWeekend(input.workout.weekday)) {
    return input.context.maxWeekendSessionDurationMinutes;
  }

  return input.context.maxWeekdaySessionDurationMinutes;
}

function getTerrain(input: {
  context: PlanContextV2;
  workout: Pick<ScheduledWorkoutWithSubtypeV2, "category">;
  subtype: PlanWorkoutSubtype;
  flatRoutesAvailable: boolean;
  raceCourseLooksHilly: boolean;
}): TerrainAvailable | null {
  const hillSupported =
    input.context.hasHillSpecificitySupport === true ||
    input.context.hillsAvailable === true;

  if (
    hillSupported &&
    (input.workout.category === "hill" ||
      input.subtype === "hill_repeats" ||
      input.subtype === "hill_strides" ||
      input.raceCourseLooksHilly)
  ) {
    return "hills";
  }

  if (
    input.context.trackAvailable === true &&
    (input.subtype === "vo2_intervals" ||
      input.subtype === "cruise_intervals" ||
      input.workout.category === "vo2")
  ) {
    return "track";
  }

  if (input.context.treadmillAvailable === true && !input.flatRoutesAvailable) {
    return "treadmill";
  }

  if (input.flatRoutesAvailable) {
    return "flat";
  }

  return null;
}

function getFlatRoutesAvailable(context: PlanContextV2): boolean {
  if (
    context.hasFlatSpecificitySupport === false ||
    context.flatRouteAvailable === false
  ) {
    return false;
  }

  return true;
}

function isRaceCourseHilly(context: PlanContextV2): boolean {
  return (
    context.raceCourseProfile === "rolling" ||
    context.raceCourseProfile === "hilly" ||
    context.raceCourseProfile === "mountainous"
  );
}

function getEffortTargetBias(input: {
  context: PlanContextV2;
  feasibility: GoalFeasibilityV2;
  workout: ScheduledWorkoutWithSubtypeV2;
  flatRoutesAvailable: boolean;
  raceCourseLooksHilly: boolean;
}): boolean {
  return (
    !input.flatRoutesAvailable ||
    input.workout.subtypeConfidence === "low" ||
    input.raceCourseLooksHilly ||
    isCautiousFeasibility(input.feasibility.rating) ||
    input.context.performanceConfidence === "none" ||
    input.context.performanceConfidence === "low"
  );
}

function getFitnessConfidence(
  context: PlanContextV2,
): WorkoutLibraryContext["fitnessConfidence"] {
  if (context.performanceConfidence === "high") {
    return "high";
  }

  if (context.performanceConfidence === "medium") {
    return "medium";
  }

  return "low";
}

function getWorkoutLibraryFeasibilityRating(
  rating: GoalFeasibilityRatingV2,
): WorkoutLibraryContext["feasibilityRating"] {
  if (rating === "finish") {
    return "finish_only";
  }

  if (rating === "credible") {
    return "realistic";
  }

  if (rating === "stretch") {
    return "ambitious";
  }

  if (rating === "aggressive") {
    return "very_ambitious";
  }

  if (rating === "not_credible") {
    return "not_credible";
  }

  return "low_confidence";
}

function getBridgeWeight(rating: GoalFeasibilityRatingV2): number {
  if (rating === "credible") {
    return 0.5;
  }

  if (rating === "stretch") {
    return 0.35;
  }

  if (rating === "aggressive") {
    return 0.2;
  }

  return 0;
}

function isCautiousFeasibility(rating: GoalFeasibilityRatingV2): boolean {
  return (
    rating === "finish" ||
    rating === "unknown" ||
    rating === "aggressive" ||
    rating === "not_credible" ||
    rating === "blocked"
  );
}

function assertKnownSubtype(subtype: PlanWorkoutSubtype): void {
  if (!knownPlanWorkoutSubtypes.has(subtype)) {
    throw new Error(`Unknown workout subtype: ${String(subtype)}`);
  }
}

function addValidationWarning(input: {
  state: ResolutionStateV2;
  week: SubtypeWeekV2;
  workout: ScheduledWorkoutWithSubtypeV2;
  weekWarnings: string[];
  slotWarnings: string[];
  codes: string[];
  code: string;
  message: string;
}): void {
  input.codes.push(input.code);
  addCode(input.slotWarnings, input.code);
  addSlotWarning({
    state: input.state,
    weekWarnings: input.weekWarnings,
    code: input.code,
    message: input.message,
    weekNumber: input.week.weekNumber,
    slotKey: input.workout.slotKey,
  });
}

function addSlotWarning(input: {
  state: ResolutionStateV2;
  weekWarnings: string[];
  code: string;
  message: string;
  weekNumber: number;
  slotKey: string;
  variables?: Record<string, string | number | boolean | null>;
}): void {
  const message = `${input.message} Slot: ${input.slotKey}.`;

  addWarning(input.state.warnings, input.code, message);
  addWarning(input.weekWarnings, input.code, message);
  addExplanation(input.state.explanations, {
    code: input.code,
    severity: "warning",
    message,
    relatedWeekNumbers: [input.weekNumber],
    relatedSlotKeys: [input.slotKey],
    ...(input.variables ? { variables: input.variables } : {}),
  });
}

function addWeekWarning(input: {
  state: ResolutionStateV2;
  weekWarnings: string[];
  code: string;
  message: string;
  weekNumber: number;
  variables?: Record<string, string | number | boolean | null>;
}): void {
  addWarning(input.state.warnings, input.code, input.message);
  addWarning(input.weekWarnings, input.code, input.message);
  addExplanation(input.state.explanations, {
    code: input.code,
    severity: "warning",
    message: input.message,
    relatedWeekNumbers: [input.weekNumber],
    ...(input.variables ? { variables: input.variables } : {}),
  });
}

function addPaceExplanation(
  explanations: PlanExplanationV2[],
  input: {
    code: string;
    message: string;
    paceSecPerKm: number;
    source: string;
    multiplier?: number;
  },
): void {
  addExplanation(explanations, {
    code: input.code,
    severity: "info",
    message: input.message,
    variables: {
      paceSecPerKm: roundToOneDecimal(input.paceSecPerKm),
      source: input.source,
      multiplier: input.multiplier ?? null,
    },
  });
}

function addWarning(warnings: string[], code: string, message: string): void {
  const warning = `${code}: ${message}`;

  if (!warnings.includes(warning)) {
    warnings.push(warning);
  }
}

function addCode(codes: string[], code: string): void {
  if (!codes.includes(code)) {
    codes.push(code);
  }
}

function addExplanation(
  explanations: PlanExplanationV2[],
  explanation: PlanExplanationV2,
): void {
  explanations.push({
    code: explanation.code,
    severity: explanation.severity,
    message: explanation.message,
    relatedWeekNumbers: explanation.relatedWeekNumbers
      ? [...explanation.relatedWeekNumbers]
      : undefined,
    relatedSlotKeys: explanation.relatedSlotKeys
      ? [...explanation.relatedSlotKeys]
      : undefined,
    variables: explanation.variables ? { ...explanation.variables } : undefined,
  });
}

function cloneAndSortSubtypeWeeks(weeks: SubtypeWeekV2[]): SubtypeWeekV2[] {
  return weeks.map(cloneSubtypeWeek).sort((left, right) => {
    if (left.weekNumber !== right.weekNumber) {
      return left.weekNumber - right.weekNumber;
    }

    return left.weekStartDate.localeCompare(right.weekStartDate);
  });
}

function cloneSubtypeWeek(week: SubtypeWeekV2): SubtypeWeekV2 {
  return {
    weekNumber: week.weekNumber,
    phase: week.phase,
    weekStartDate: week.weekStartDate,
    weekEndDate: week.weekEndDate,
    targetWeeklyKm: week.targetWeeklyKm,
    targetLongRunKm: week.targetLongRunKm,
    isCutbackWeek: week.isCutbackWeek,
    isTaperWeek: week.isTaperWeek,
    isRaceWeek: week.isRaceWeek,
    scheduledWorkouts: week.scheduledWorkouts.map(cloneScheduledWorkout),
    unscheduledSlots: week.unscheduledSlots.map((slot) => ({
      ...slot,
      mayBecomeWorkoutSubtypeLater: [...slot.mayBecomeWorkoutSubtypeLater],
      reasonCodes: [...slot.reasonCodes],
    })),
    warnings: [...week.warnings],
    reasons: [...week.reasons],
  };
}

function cloneScheduledWorkout(
  workout: ScheduledWorkoutWithSubtypeV2,
): ScheduledWorkoutWithSubtypeV2 {
  return {
    ...workout,
    mayBecomeWorkoutSubtypeLater: [...workout.mayBecomeWorkoutSubtypeLater],
    reasonCodes: [...workout.reasonCodes],
    placementReasonCodes: [...workout.placementReasonCodes],
    subtypeReasonCodes: [...workout.subtypeReasonCodes],
  };
}

function sortScheduledWorkouts(
  workouts: ScheduledWorkoutWithSubtypeV2[],
): ScheduledWorkoutWithSubtypeV2[] {
  return workouts.map(cloneScheduledWorkout).sort((left, right) => {
    const dateComparison = left.date.localeCompare(right.date);

    if (dateComparison !== 0) {
      return dateComparison;
    }

    const priorityComparison =
      priorityRank[left.priority] - priorityRank[right.priority];

    if (priorityComparison !== 0) {
      return priorityComparison;
    }

    const categoryComparison =
      categoryRank[left.category] - categoryRank[right.category];

    if (categoryComparison !== 0) {
      return categoryComparison;
    }

    return left.slotKey.localeCompare(right.slotKey);
  });
}

function appendUnique(values: string[], value: string): string[] {
  return appendUniqueMany(values, [value]);
}

function appendUniqueMany(values: string[], additions: string[]): string[] {
  const result = [...values];

  for (const addition of additions) {
    if (!result.includes(addition)) {
      result.push(addition);
    }
  }

  return result;
}

function positiveNumberOrNull(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : null;
}

function roundDistance(distanceKm: number): number {
  return Math.round(distanceKm * 10) / 10;
}

function roundToOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

function isWeekend(weekday: string): boolean {
  return weekday === "saturday" || weekday === "sunday";
}
