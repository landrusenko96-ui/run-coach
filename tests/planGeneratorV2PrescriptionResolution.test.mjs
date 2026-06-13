import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveWorkoutPrescriptionsV2 } from "../lib/training/planGeneratorV2/prescriptionResolution.ts";

function makeContext(overrides = {}) {
  const raceDistance = overrides.raceDistance ?? "marathon";

  return {
    status: "ready",
    referenceDate: "2026-06-01",
    raceDistance,
    raceDistanceKm: raceDistance === "half_marathon" ? 21.0975 : 42.195,
    raceDate: "2026-09-20",
    goalMode: "target_time",
    totalWeeksUntilRace: 16,
    generatedWeeks: 16,
    cappedAtWeeks: null,
    runsPerWeek: 5,
    availableRunningDays: ["monday", "tuesday", "wednesday", "friday", "sunday"],
    preferredLongRunDay: "sunday",
    maxWeekdaySessionDurationMinutes: 75,
    maxWeekendSessionDurationMinutes: 180,
    flatRouteAvailable: true,
    hillsAvailable: false,
    trackAvailable: false,
    treadmillAvailable: false,
    hasFlatSpecificitySupport: true,
    hasHillSpecificitySupport: false,
    raceCourseProfile: "flat",
    surfaceMatchQuality: "good",
    trainingLoadQuality: "high",
    performanceConfidence: "high",
    recentRampCategory: "stable",
    trainingConsistency: 1,
    durabilityRating: "high",
    easyPaceSecPerKm: 390,
    thresholdPaceSecPerKm: 330,
    currentEstimatedRacePaceSecPerKm: 365,
    startingWeeklyKm: 36,
    peakWeeklyKm: 58,
    buildRate: 0.08,
    buildWeeks: 10,
    taperWeeks: 2,
    riskLevel: "low-risk",
    ...overrides,
  };
}

function makeFeasibility(overrides = {}) {
  return {
    rating: "credible",
    targetRacePaceSecPerKm: 355,
    currentEstimatedRacePaceSecPerKm: 365,
    paceGapPercent: -2.7,
    confidence: "high",
    reasons: ["feasibility_credible"],
    ...overrides,
  };
}

function makeSlot(category, overrides = {}) {
  const defaults = getSlotDefaults(category);

  return {
    slotKey: overrides.slotKey ?? `w1-${category}`,
    category,
    purpose: `${category} purpose`,
    targetDistanceKm: defaults.targetDistanceKm,
    intensityBucket: defaults.intensityBucket,
    priority: defaults.priority,
    mayBecomeWorkoutSubtypeLater: [defaults.subtype],
    reasonCodes: [defaults.reason],
    date: overrides.date ?? "2026-06-02",
    weekday: overrides.weekday ?? "tuesday",
    placementReasonCodes: ["test_placement"],
    estimatedDurationMin: null,
    exceedsDurationCap: false,
    selectedSubtype: defaults.subtype,
    subtypeReasonCodes: [defaults.subtypeReason],
    subtypeConfidence: "high",
    ...overrides,
  };
}

function getSlotDefaults(category) {
  const defaultsByCategory = {
    easy: {
      targetDistanceKm: 6,
      intensityBucket: "easy",
      priority: "recommended",
      subtype: "easy_base",
      reason: "weekly_skeleton_easy_support_added",
      subtypeReason: "subtype_easy_direct",
    },
    recovery: {
      targetDistanceKm: 5,
      intensityBucket: "easy",
      priority: "recommended",
      subtype: "recovery",
      reason: "weekly_skeleton_recovery_added",
      subtypeReason: "subtype_recovery_direct",
    },
    race_day: {
      targetDistanceKm: 42.2,
      intensityBucket: "moderate",
      priority: "required",
      subtype: "race_day",
      reason: "race_week_race_day",
      subtypeReason: "subtype_race_day_direct",
    },
    race_pace: {
      targetDistanceKm: 10,
      intensityBucket: "moderate",
      priority: "recommended",
      subtype: "mp_steady",
      reason: "specific_phase_race_pace_supported",
      subtypeReason: "subtype_marathon_race_pace",
    },
    long_run: {
      targetDistanceKm: 18,
      intensityBucket: "easy",
      priority: "required",
      subtype: "long_easy",
      reason: "weekly_skeleton_long_run_added",
      subtypeReason: "subtype_long_easy",
    },
    threshold: {
      targetDistanceKm: 8,
      intensityBucket: "threshold",
      priority: "recommended",
      subtype: "cruise_intervals",
      reason: "build_phase_threshold",
      subtypeReason: "subtype_threshold_build",
    },
    vo2: {
      targetDistanceKm: 7,
      intensityBucket: "vo2",
      priority: "recommended",
      subtype: "vo2_intervals",
      reason: "vo2_allowed_half_marathon_strict_conditions",
      subtypeReason: "subtype_vo2_allowed",
    },
    steady: {
      targetDistanceKm: 8,
      intensityBucket: "moderate",
      priority: "recommended",
      subtype: "steady_aerobic",
      reason: "steady_quality",
      subtypeReason: "subtype_steady",
    },
    medium_long: {
      targetDistanceKm: 14,
      intensityBucket: "easy",
      priority: "recommended",
      subtype: "medium_long_easy",
      reason: "weekly_skeleton_medium_long_added",
      subtypeReason: "subtype_medium_long_easy",
    },
    strides: {
      targetDistanceKm: 5,
      intensityBucket: "repetition",
      priority: "recommended",
      subtype: "easy_strides",
      reason: "base_phase_light_strides",
      subtypeReason: "subtype_strides",
    },
    hill: {
      targetDistanceKm: 7,
      intensityBucket: "vo2",
      priority: "recommended",
      subtype: "hill_repeats",
      reason: "hill_quality",
      subtypeReason: "subtype_hill",
    },
    rest: {
      targetDistanceKm: null,
      intensityBucket: "easy",
      priority: "optional",
      subtype: "rest",
      reason: "rest",
      subtypeReason: "subtype_rest",
    },
  };

  return defaultsByCategory[category];
}

function makeWeek(overrides = {}) {
  const weekNumber = overrides.weekNumber ?? 1;
  const scheduledWorkouts = overrides.scheduledWorkouts ?? [makeSlot("easy")];
  const targetWeeklyKm =
    overrides.targetWeeklyKm ??
    scheduledWorkouts.reduce(
      (total, workout) => total + (workout.targetDistanceKm ?? 0),
      0,
    );

  return {
    weekNumber,
    phase: overrides.phase ?? "specific",
    weekStartDate:
      overrides.weekStartDate ??
      `2026-06-${String(1 + (weekNumber - 1) * 7).padStart(2, "0")}`,
    weekEndDate:
      overrides.weekEndDate ??
      `2026-06-${String(7 + (weekNumber - 1) * 7).padStart(2, "0")}`,
    targetWeeklyKm,
    targetLongRunKm: overrides.targetLongRunKm ?? 18,
    isCutbackWeek: false,
    isTaperWeek: false,
    isRaceWeek: false,
    scheduledWorkouts,
    unscheduledSlots: [],
    warnings: [],
    reasons: ["workout_subtypes_selected"],
    ...overrides,
    targetWeeklyKm,
    scheduledWorkouts,
  };
}

function makeTarget(week) {
  return {
    weekNumber: week.weekNumber,
    phase: week.phase,
    targetWeeklyKm: week.targetWeeklyKm,
    targetLongRunKm: week.targetLongRunKm,
    isCutbackWeek: week.isCutbackWeek,
    isTaperWeek: week.isTaperWeek,
    isRaceWeek: week.isRaceWeek,
    notes: [],
    reasons: ["target-reason"],
  };
}

function makeSkeleton(week) {
  return {
    weekNumber: week.weekNumber,
    phase: week.phase,
    targetWeeklyKm: week.targetWeeklyKm,
    targetLongRunKm: week.targetLongRunKm,
    runCount: week.scheduledWorkouts.length,
    qualitySessionCount: week.scheduledWorkouts.filter((slot) =>
      ["threshold", "race_pace", "vo2", "hill", "steady"].includes(
        slot.category,
      ),
    ).length,
    hasLongRun: week.scheduledWorkouts.some(
      (slot) => slot.category === "long_run",
    ),
    isCutbackWeek: week.isCutbackWeek,
    isTaperWeek: week.isTaperWeek,
    isRaceWeek: week.isRaceWeek,
    workoutSlots: week.scheduledWorkouts.map((slot) => ({
      slotKey: slot.slotKey,
      category: slot.category,
      purpose: slot.purpose,
      targetDistanceKm: slot.targetDistanceKm,
      intensityBucket: slot.intensityBucket,
      priority: slot.priority,
      mayBecomeWorkoutSubtypeLater: slot.mayBecomeWorkoutSubtypeLater,
      reasonCodes: slot.reasonCodes,
    })),
    intensitySummary: {
      totalRunKm: week.targetWeeklyKm,
      easyKm: week.targetWeeklyKm,
      moderateKm: 0,
      thresholdKm: 0,
      vo2Km: 0,
      repetitionKm: 0,
      nonEasyKm: 0,
      thresholdCapKm: 0,
      vo2CapKm: 0,
      repetitionCapKm: 0,
      nonEasyCapKm: 0,
      loadRiskFlags: [],
    },
    warnings: [],
    reasons: ["skeleton-reason"],
  };
}

function makeCalendarWeek(week) {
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
    scheduledSlots: week.scheduledWorkouts.map((slot) => ({
      slotKey: slot.slotKey,
      category: slot.category,
      purpose: slot.purpose,
      targetDistanceKm: slot.targetDistanceKm,
      intensityBucket: slot.intensityBucket,
      priority: slot.priority,
      mayBecomeWorkoutSubtypeLater: slot.mayBecomeWorkoutSubtypeLater,
      reasonCodes: slot.reasonCodes,
      date: slot.date,
      weekday: slot.weekday,
      placementReasonCodes: slot.placementReasonCodes,
      estimatedDurationMin: slot.estimatedDurationMin,
      exceedsDurationCap: slot.exceedsDurationCap,
    })),
    unscheduledSlots: [],
    warnings: [],
    reasons: ["calendar-reason"],
  };
}

function resolve(input = {}) {
  const subtypeWeeks = input.subtypeWeeks ?? [makeWeek(input.week ?? {})];

  return resolveWorkoutPrescriptionsV2({
    context: input.context ?? makeContext(input.contextOverrides ?? {}),
    feasibility:
      input.feasibility ?? makeFeasibility(input.feasibilityOverrides ?? {}),
    weeklyTargets: input.weeklyTargets ?? subtypeWeeks.map(makeTarget),
    weeklySkeletons: input.weeklySkeletons ?? subtypeWeeks.map(makeSkeleton),
    calendarWeeks: input.calendarWeeks ?? subtypeWeeks.map(makeCalendarWeek),
    subtypeWeeks,
    phaseSummary:
      input.phaseSummary ?? {
        totalWeeks: 16,
        availableTrainingWeeks: 14,
        taperWeeks: 2,
        raceWeekNumber: null,
        phaseCounts: {
          base: 2,
          build: 4,
          specific: 6,
          peak: 2,
          taper: 1,
          race_prep: 1,
        },
        specificityBias: "normal",
        intensityBias: "normal",
        hasCompressedPhases: false,
        hasPeakPhase: true,
      },
  });
}

function firstResolved(result) {
  return result.prescriptionWeeks[0].resolvedWorkouts[0];
}

function hasCode(values, code) {
  return values.some(
    (value) => value === code || String(value).startsWith(`${code}:`),
  );
}

function hasExplanation(result, code) {
  return result.explanations.some((explanation) => explanation.code === code);
}

function paceRangeIncludes(workout, paceSecPerKm) {
  return (
    workout.targetPaceMinSecPerKm <= paceSecPerKm &&
    workout.targetPaceMaxSecPerKm >= paceSecPerKm
  );
}

describe("resolveWorkoutPrescriptionsV2", () => {
  it("returns deterministic output for the same input", () => {
    const input = {
      subtypeWeeks: [
        makeWeek({ weekNumber: 2 }),
        makeWeek({ weekNumber: 1 }),
      ],
    };

    assert.deepEqual(resolve(input), resolve(input));
  });

  it("resolves easy and recovery subtypes into run prescriptions", () => {
    const result = resolve({
      week: {
        scheduledWorkouts: [makeSlot("easy"), makeSlot("recovery")],
      },
    });
    const workouts = result.prescriptionWeeks[0].resolvedWorkouts;
    const easyWorkout = workouts.find(
      (workout) => workout.selectedSubtype === "easy_base",
    );
    const recoveryWorkout = workouts.find(
      (workout) => workout.selectedSubtype === "recovery",
    );

    assert.equal(easyWorkout.workoutType, "easy");
    assert.ok(easyWorkout.structuredWorkout);
    assert.equal(recoveryWorkout.workoutType, "recovery");
  });

  it("resolves race day to race distance without duration capping", () => {
    const result = resolve({
      contextOverrides: {
        maxWeekendSessionDurationMinutes: 30,
      },
      week: {
        phase: "race_prep",
        isRaceWeek: true,
        scheduledWorkouts: [
          makeSlot("race_day", {
            date: "2026-09-20",
            weekday: "sunday",
          }),
        ],
      },
    });
    const workout = firstResolved(result);

    assert.equal(workout.selectedSubtype, "race_day");
    assert.equal(workout.distanceKm, 42.2);
    assert.equal(workout.durationWasCapped, false);
    assert.ok(hasExplanation(result, "prescription_race_day_validated"));
  });

  it("passes goal race pace context to marathon race-pace prescriptions", () => {
    const workout = firstResolved(
      resolve({
        feasibilityOverrides: {
          targetRacePaceSecPerKm: 345,
          currentEstimatedRacePaceSecPerKm: 365,
        },
        week: {
          phase: "specific",
          scheduledWorkouts: [makeSlot("race_pace")],
        },
      }),
    );

    assert.equal(workout.selectedSubtype, "mp_steady");
    assert.equal(paceRangeIncludes(workout, 345), true);
  });

  it("resolves long marathon-pace block prescriptions with long-run distance", () => {
    const weeks = [
      makeWeek({
        weekNumber: 1,
        phase: "peak",
        targetLongRunKm: 20,
        scheduledWorkouts: [
          makeSlot("long_run", {
            targetDistanceKm: 20,
            selectedSubtype: "long_mp_blocks",
          }),
        ],
      }),
      makeWeek({
        weekNumber: 2,
        targetLongRunKm: 28,
        scheduledWorkouts: [
          makeSlot("long_run", {
            slotKey: "w2-long",
            date: "2026-06-09",
            targetDistanceKm: 18,
          }),
        ],
      }),
    ];
    const workout = firstResolved(resolve({ subtypeWeeks: weeks }));

    assert.equal(workout.selectedSubtype, "long_mp_blocks");
    assert.equal(workout.distanceKm, 20);
    assert.ok(workout.variables.workDurationMin > 0);
  });

  it("passes weekday and weekend duration caps to the resolver", () => {
    const result = resolve({
      contextOverrides: {
        maxWeekdaySessionDurationMinutes: 60,
        maxWeekendSessionDurationMinutes: 180,
      },
      week: {
        scheduledWorkouts: [
          makeSlot("medium_long", {
            targetDistanceKm: 20,
            weekday: "tuesday",
          }),
          makeSlot("long_run", {
            slotKey: "w1-long",
            targetDistanceKm: 20,
            date: "2026-06-07",
            weekday: "sunday",
          }),
        ],
      },
    });
    const [weekdayWorkout, weekendWorkout] =
      result.prescriptionWeeks[0].resolvedWorkouts;

    assert.equal(weekdayWorkout.durationWasCapped, true);
    assert.equal(weekdayWorkout.durationMin, 60);
    assert.equal(weekendWorkout.durationWasCapped, false);
    assert.ok(hasCode(weekdayWorkout.warnings, "prescription_duration_capped"));
    assert.ok(hasCode(result.warnings, "prescription_duration_capped"));
  });

  it("omits goal race pace in finish mode", () => {
    const result = resolve({
      contextOverrides: {
        goalMode: "finish",
      },
      feasibilityOverrides: {
        rating: "finish",
        targetRacePaceSecPerKm: 320,
      },
      week: {
        scheduledWorkouts: [makeSlot("race_pace")],
      },
    });
    const workout = firstResolved(result);

    assert.equal(hasExplanation(result, "paces_goal_omitted_finish_mode"), true);
    assert.equal(paceRangeIncludes(workout, 365), true);
    assert.equal(paceRangeIncludes(workout, 320), false);
  });

  it("creates credible bridge race pace between current and goal", () => {
    const result = resolve({
      feasibilityOverrides: {
        rating: "credible",
        targetRacePaceSecPerKm: 345,
        currentEstimatedRacePaceSecPerKm: 365,
      },
      week: {
        phase: "build",
        scheduledWorkouts: [makeSlot("race_pace")],
      },
    });
    const bridgeExplanation = result.explanations.find(
      (explanation) => explanation.code === "paces_bridge_created_from_feasibility",
    );

    assert.equal(bridgeExplanation.variables.bridgeRacePaceSecPerKm, 355);
    assert.equal(paceRangeIncludes(firstResolved(result), 355), true);
  });

  it("uses current race pace as bridge for not-credible target-time goals", () => {
    const result = resolve({
      feasibilityOverrides: {
        rating: "not_credible",
        targetRacePaceSecPerKm: 320,
        currentEstimatedRacePaceSecPerKm: 365,
      },
      week: {
        phase: "build",
        scheduledWorkouts: [makeSlot("race_pace")],
      },
    });
    const bridgeExplanation = result.explanations.find(
      (explanation) => explanation.code === "paces_bridge_created_from_feasibility",
    );

    assert.equal(bridgeExplanation.variables.bridgeRacePaceSecPerKm, 365);
    assert.equal(paceRangeIncludes(firstResolved(result), 365), true);
  });

  it("uses pace fallbacks when easy, threshold, and current race estimates are missing", () => {
    const result = resolve({
      contextOverrides: {
        raceDistance: "half_marathon",
        raceDistanceKm: 21.0975,
        easyPaceSecPerKm: null,
        thresholdPaceSecPerKm: null,
        currentEstimatedRacePaceSecPerKm: null,
      },
      feasibilityOverrides: {
        currentEstimatedRacePaceSecPerKm: null,
      },
      week: {
        scheduledWorkouts: [makeSlot("threshold")],
      },
    });

    assert.equal(hasExplanation(result, "paces_easy_from_fallback"), true);
    assert.equal(
      hasExplanation(result, "paces_threshold_derived_from_easy"),
      true,
    );
    assert.equal(
      hasExplanation(result, "paces_current_race_derived_from_threshold"),
      true,
    );
  });

  it("uses default HR text when advanced targets are unavailable", () => {
    const result = resolve();
    const workout = firstResolved(result);

    assert.equal(
      hasExplanation(
        result,
        "advanced_targets_unavailable_using_default_hr_text",
      ),
      true,
    );
    assert.equal(workout.targetHrZone, "Zone 2");
  });

  it("uses a safe fallback when the selected subtype cannot be resolved", () => {
    const result = resolve({
      week: {
        scheduledWorkouts: [
          makeSlot("easy", {
            selectedSubtype: "bad_subtype",
          }),
        ],
      },
    });
    const workout = firstResolved(result);

    assert.equal(workout.selectedSubtype, "easy_base");
    assert.equal(workout.originalSelectedSubtype, "bad_subtype");
    assert.ok(hasCode(workout.warnings, "prescription_subtype_fallback_used"));
    assert.ok(hasCode(result.warnings, "prescription_subtype_fallback_used"));
  });

  it("keeps workouts unresolved when a library context cannot be built", () => {
    const result = resolve({
      contextOverrides: {
        raceDistance: null,
        raceDistanceKm: null,
      },
    });

    assert.equal(result.prescriptionWeeks[0].resolvedWorkouts.length, 0);
    assert.equal(result.prescriptionWeeks[0].unresolvedWorkouts.length, 1);
    assert.ok(hasCode(result.warnings, "prescription_resolution_failed"));
    assert.ok(
      hasCode(
        result.prescriptionWeeks[0].warnings,
        "prescription_week_has_unresolved_workouts",
      ),
    );
  });

  it("warns when run-like scheduled slots resolve without structured workouts", () => {
    const result = resolve({
      week: {
        scheduledWorkouts: [
          makeSlot("easy", {
            selectedSubtype: "rest",
          }),
        ],
      },
    });
    const workout = firstResolved(result);

    assert.equal(workout.workoutType, "rest");
    assert.ok(
      hasCode(workout.warnings, "prescription_missing_structured_workout"),
    );
    assert.ok(hasCode(result.warnings, "prescription_missing_distance"));
  });

  it("warns when weekly resolved distance does not match the weekly target", () => {
    const result = resolve({
      week: {
        targetWeeklyKm: 30,
        scheduledWorkouts: [makeSlot("easy")],
      },
    });

    assert.ok(
      hasCode(
        result.prescriptionWeeks[0].warnings,
        "prescription_weekly_distance_mismatch",
      ),
    );
  });

  it("warns when race week is missing or duplicates race-day prescriptions", () => {
    const missingRaceDay = resolve({
      week: {
        phase: "race_prep",
        isRaceWeek: true,
        scheduledWorkouts: [makeSlot("easy")],
      },
    });
    const duplicateRaceDay = resolve({
      week: {
        phase: "race_prep",
        isRaceWeek: true,
        scheduledWorkouts: [
          makeSlot("race_day", { slotKey: "race-1" }),
          makeSlot("race_day", { slotKey: "race-2" }),
        ],
      },
    });

    assert.ok(
      hasCode(
        missingRaceDay.prescriptionWeeks[0].warnings,
        "prescription_race_week_missing_race_day",
      ),
    );
    assert.ok(
      hasCode(
        duplicateRaceDay.prescriptionWeeks[0].warnings,
        "prescription_race_week_multiple_race_days",
      ),
    );
  });

  it("warns when VO2 appears in taper or race weeks", () => {
    const result = resolve({
      week: {
        phase: "taper",
        isTaperWeek: true,
        scheduledWorkouts: [makeSlot("vo2")],
      },
    });

    assert.ok(
      hasCode(
        result.prescriptionWeeks[0].warnings,
        "prescription_vo2_in_taper_or_race_week",
      ),
    );
  });

  it("preserves Block 4 dates, distances, categories, and subtype metadata", () => {
    const result = resolve({
      week: {
        scheduledWorkouts: [
          makeSlot("threshold", {
            slotKey: "custom-threshold",
            date: "2026-06-05",
            weekday: "friday",
            targetDistanceKm: 9,
          }),
        ],
      },
    });
    const workout = firstResolved(result);

    assert.equal(workout.slotKey, "custom-threshold");
    assert.equal(workout.date, "2026-06-05");
    assert.equal(workout.weekday, "friday");
    assert.equal(workout.category, "threshold");
    assert.equal(workout.targetDistanceKm, 9);
    assert.equal(workout.selectedSubtype, "cruise_intervals");
    assert.deepEqual(workout.placementReasonCodes, ["test_placement"]);
    assert.deepEqual(workout.subtypeReasonCodes, ["subtype_threshold_build"]);
  });
});
