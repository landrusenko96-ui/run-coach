import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { selectWorkoutSubtypesV2 } from "../lib/training/planGeneratorV2/subtypeSelection.ts";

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
    date: "2026-06-02",
    weekday: "tuesday",
    placementReasonCodes: ["test_placement"],
    estimatedDurationMin: 45,
    exceedsDurationCap: false,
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
    },
    recovery: {
      targetDistanceKm: 5,
      intensityBucket: "easy",
      priority: "recommended",
      subtype: "recovery",
      reason: "weekly_skeleton_easy_support_added",
    },
    race_day: {
      targetDistanceKm: 42.2,
      intensityBucket: "moderate",
      priority: "required",
      subtype: "race_day",
      reason: "race_week_race_day",
    },
    race_pace: {
      targetDistanceKm: 8,
      intensityBucket: "moderate",
      priority: "recommended",
      subtype: "mp_steady",
      reason: "specific_phase_race_pace_supported",
    },
    long_run: {
      targetDistanceKm: 18,
      intensityBucket: "easy",
      priority: "required",
      subtype: "long_easy",
      reason: "weekly_skeleton_long_run_added",
    },
    threshold: {
      targetDistanceKm: 8,
      intensityBucket: "threshold",
      priority: "recommended",
      subtype: "cruise_intervals",
      reason: "build_phase_threshold",
    },
    vo2: {
      targetDistanceKm: 7,
      intensityBucket: "vo2",
      priority: "recommended",
      subtype: "vo2_intervals",
      reason: "vo2_allowed_half_marathon_strict_conditions",
    },
    hill: {
      targetDistanceKm: 7,
      intensityBucket: "vo2",
      priority: "recommended",
      subtype: "hill_repeats",
      reason: "hill_quality",
    },
    medium_long: {
      targetDistanceKm: 10,
      intensityBucket: "easy",
      priority: "recommended",
      subtype: "medium_long_easy",
      reason: "weekly_skeleton_medium_long_added",
    },
    strides: {
      targetDistanceKm: 5,
      intensityBucket: "repetition",
      priority: "recommended",
      subtype: "easy_strides",
      reason: "base_phase_light_strides",
    },
    steady: {
      targetDistanceKm: 8,
      intensityBucket: "moderate",
      priority: "recommended",
      subtype: "steady_aerobic",
      reason: "steady_quality",
    },
  };

  return defaultsByCategory[category];
}

function makeWeek(overrides = {}) {
  const weekNumber = overrides.weekNumber ?? 1;
  const phase = overrides.phase ?? "specific";

  return {
    weekNumber,
    phase,
    weekStartDate: `2026-06-${String(1 + (weekNumber - 1) * 7).padStart(2, "0")}`,
    weekEndDate: `2026-06-${String(7 + (weekNumber - 1) * 7).padStart(2, "0")}`,
    targetWeeklyKm: 45,
    targetLongRunKm: 18,
    isCutbackWeek: false,
    isTaperWeek: false,
    isRaceWeek: false,
    scheduledSlots: [makeSlot("race_pace")],
    unscheduledSlots: [],
    warnings: [],
    reasons: ["calendar_week_dates_assigned"],
    ...overrides,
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

function makeSkeleton(week, overrides = {}) {
  return {
    weekNumber: week.weekNumber,
    phase: week.phase,
    targetWeeklyKm: week.targetWeeklyKm,
    targetLongRunKm: week.targetLongRunKm,
    runCount: week.scheduledSlots.length,
    qualitySessionCount: week.scheduledSlots.filter((slot) =>
      ["threshold", "race_pace", "vo2", "hill", "steady"].includes(
        slot.category,
      ),
    ).length,
    hasLongRun: week.scheduledSlots.some((slot) => slot.category === "long_run"),
    isCutbackWeek: week.isCutbackWeek,
    isTaperWeek: week.isTaperWeek,
    isRaceWeek: week.isRaceWeek,
    workoutSlots: week.scheduledSlots.map((slot) => ({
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
      totalRunKm: week.scheduledSlots.reduce(
        (total, slot) => total + (slot.targetDistanceKm ?? 0),
        0,
      ),
      easyKm: 0,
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
    ...overrides,
  };
}

function select(input = {}) {
  const calendarWeeks = input.calendarWeeks ?? [makeWeek(input.week ?? {})];

  return selectWorkoutSubtypesV2({
    context: input.context ?? makeContext(input.contextOverrides ?? {}),
    feasibility:
      input.feasibility ?? makeFeasibility(input.feasibilityOverrides ?? {}),
    weeklyTargets: input.weeklyTargets ?? calendarWeeks.map(makeTarget),
    weeklySkeletons:
      input.weeklySkeletons ??
      calendarWeeks.map((week, index) =>
        makeSkeleton(week, input.skeletonOverrides?.[index] ?? {}),
      ),
    calendarWeeks,
    phaseSummary:
      input.phaseSummary ?? {
        totalWeeks: input.contextOverrides?.generatedWeeks ?? 16,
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

function firstWorkout(result) {
  return result.subtypeWeeks[0].scheduledWorkouts[0];
}

function subtypes(result) {
  return result.subtypeWeeks.flatMap((week) =>
    week.scheduledWorkouts.map((workout) => workout.selectedSubtype),
  );
}

describe("selectWorkoutSubtypesV2", () => {
  it("returns deterministic output for the same input", () => {
    const input = {
      context: makeContext(),
      feasibility: makeFeasibility(),
      calendarWeeks: [
        makeWeek({ weekNumber: 2 }),
        makeWeek({ weekNumber: 1 }),
      ],
    };

    assert.deepEqual(select(input), select(input));
  });

  it("maps easy, recovery, and race day directly", () => {
    assert.equal(
      firstWorkout(
        select({
          week: {
            scheduledSlots: [makeSlot("easy")],
          },
        }),
      ).selectedSubtype,
      "easy_base",
    );
    assert.equal(
      firstWorkout(
        select({
          week: {
            scheduledSlots: [makeSlot("recovery")],
          },
        }),
      ).selectedSubtype,
      "recovery",
    );
    assert.equal(
      firstWorkout(
        select({
          week: {
            phase: "race_prep",
            isRaceWeek: true,
            scheduledSlots: [makeSlot("race_day")],
          },
        }),
      ).selectedSubtype,
      "race_day",
    );
  });

  it("maps marathon credible race pace to mp_steady", () => {
    const workout = firstWorkout(select());

    assert.equal(workout.selectedSubtype, "mp_steady");
    assert.equal(workout.subtypeConfidence, "high");
  });

  it("maps half-marathon credible race pace to hm_pace_blocks", () => {
    const workout = firstWorkout(
      select({
        contextOverrides: {
          raceDistance: "half_marathon",
          raceDistanceKm: 21.0975,
        },
      }),
    );

    assert.equal(workout.selectedSubtype, "hm_pace_blocks");
  });

  it("downgrades not-credible race pace and warns", () => {
    const result = select({
      feasibilityOverrides: {
        rating: "not_credible",
      },
    });
    const workout = firstWorkout(result);

    assert.equal(workout.selectedSubtype, "steady_aerobic");
    assert.equal(workout.subtypeConfidence, "medium");
    assert.ok(
      result.warnings.some((warning) =>
        warning.startsWith("subtype_race_pace_suppressed_not_credible"),
      ),
    );
  });

  it("replaces finish-mode race pace with steady", () => {
    const result = select({
      contextOverrides: {
        goalMode: "finish",
      },
      feasibilityOverrides: {
        rating: "finish",
        targetRacePaceSecPerKm: null,
        paceGapPercent: null,
      },
    });
    const workout = firstWorkout(result);

    assert.equal(workout.selectedSubtype, "steady_aerobic");
    assert.ok(
      result.explanations.some(
        (explanation) =>
          explanation.code === "finish_goal_race_pace_replaced_with_steady",
      ),
    );
  });

  it("maps base long runs to long_easy", () => {
    const workout = firstWorkout(
      select({
        week: {
          phase: "base",
          scheduledSlots: [makeSlot("long_run")],
        },
      }),
    );

    assert.equal(workout.selectedSubtype, "long_easy");
  });

  it("allows marathon credible specific long runs to use long_mp_blocks", () => {
    const result = select({
      calendarWeeks: [
        makeWeek({
          weekNumber: 1,
          phase: "specific",
          scheduledSlots: [makeSlot("long_run", { slotKey: "w1-long" })],
        }),
        makeWeek({
          weekNumber: 2,
          phase: "specific",
          scheduledSlots: [makeSlot("long_run", { slotKey: "w2-long" })],
        }),
      ],
    });

    assert.deepEqual(subtypes(result), ["long_steady_finish", "long_mp_blocks"]);
  });

  it("does not assign long_mp_blocks in consecutive weeks", () => {
    const result = select({
      calendarWeeks: [1, 2, 3, 4].map((weekNumber) =>
        makeWeek({
          weekNumber,
          phase: "specific",
          scheduledSlots: [
            makeSlot("long_run", {
              slotKey: `w${weekNumber}-long`,
            }),
          ],
        }),
      ),
    });
    const longMpWeeks = result.subtypeWeeks
      .filter((week) =>
        week.scheduledWorkouts.some(
          (workout) => workout.selectedSubtype === "long_mp_blocks",
        ),
      )
      .map((week) => week.weekNumber);

    assert.deepEqual(longMpWeeks, [2, 4]);
  });

  it("does not use long_mp_blocks in cutback or taper long runs", () => {
    const result = select({
      calendarWeeks: [
        makeWeek({
          weekNumber: 1,
          phase: "specific",
          isCutbackWeek: true,
          scheduledSlots: [makeSlot("long_run", { slotKey: "w1-long" })],
        }),
        makeWeek({
          weekNumber: 2,
          phase: "taper",
          isTaperWeek: true,
          scheduledSlots: [makeSlot("long_run", { slotKey: "w2-long" })],
        }),
      ],
    });

    assert.deepEqual(subtypes(result), ["long_easy", "long_easy"]);
  });

  it("maps build threshold to cruise intervals", () => {
    const workout = firstWorkout(
      select({
        week: {
          phase: "build",
          scheduledSlots: [makeSlot("threshold")],
        },
      }),
    );

    assert.equal(workout.selectedSubtype, "cruise_intervals");
  });

  it("maps half-marathon specific threshold to continuous tempo", () => {
    const workout = firstWorkout(
      select({
        contextOverrides: {
          raceDistance: "half_marathon",
        },
        week: {
          phase: "specific",
          scheduledSlots: [makeSlot("threshold")],
        },
      }),
    );

    assert.equal(workout.selectedSubtype, "continuous_tempo");
  });

  it("maps marathon specific threshold to broken tempo", () => {
    const workout = firstWorkout(
      select({
        week: {
          phase: "specific",
          scheduledSlots: [makeSlot("threshold")],
        },
      }),
    );

    assert.equal(workout.selectedSubtype, "broken_tempo");
  });

  it("allows VO2 only under strict half-marathon eligibility", () => {
    const week = makeWeek({
      phase: "peak",
      targetWeeklyKm: 42,
      scheduledSlots: [makeSlot("vo2")],
    });
    const result = select({
      contextOverrides: {
        raceDistance: "half_marathon",
        raceDistanceKm: 21.0975,
      },
      calendarWeeks: [week],
      weeklySkeletons: [
        makeSkeleton(week, {
          runCount: 5,
        }),
      ],
    });

    assert.equal(firstWorkout(result).selectedSubtype, "vo2_intervals");
  });

  it("downgrades VO2 for marathon and low confidence or taper", () => {
    assert.equal(
      firstWorkout(
        select({
          week: {
            phase: "peak",
            targetWeeklyKm: 42,
            scheduledSlots: [makeSlot("vo2")],
          },
        }),
      ).selectedSubtype,
      "steady_aerobic",
    );
    assert.equal(
      firstWorkout(
        select({
          contextOverrides: {
            raceDistance: "half_marathon",
            performanceConfidence: "low",
          },
          week: {
            phase: "taper",
            isTaperWeek: true,
            targetWeeklyKm: 42,
            scheduledSlots: [makeSlot("vo2")],
          },
        }),
      ).subtypeConfidence,
      "low",
    );
  });

  it("maps hill workouts to hill_repeats when supported and downgrades otherwise", () => {
    assert.equal(
      firstWorkout(
        select({
          contextOverrides: {
            hillsAvailable: true,
            hasHillSpecificitySupport: true,
          },
          week: {
            phase: "build",
            scheduledSlots: [makeSlot("hill")],
          },
        }),
      ).selectedSubtype,
      "hill_repeats",
    );

    const result = select({
      week: {
        phase: "build",
        scheduledSlots: [makeSlot("hill")],
      },
    });

    assert.equal(firstWorkout(result).selectedSubtype, "fartlek");
    assert.ok(
      result.warnings.some((warning) =>
        warning.startsWith("subtype_hill_downgraded_no_hills"),
      ),
    );
  });

  it("maps medium-long base and specific moderate slots correctly", () => {
    assert.equal(
      firstWorkout(
        select({
          week: {
            phase: "base",
            scheduledSlots: [makeSlot("medium_long")],
          },
        }),
      ).selectedSubtype,
      "medium_long_easy",
    );
    assert.equal(
      firstWorkout(
        select({
          week: {
            phase: "specific",
            scheduledSlots: [
              makeSlot("medium_long", {
                intensityBucket: "moderate",
              }),
            ],
          },
        }),
      ).selectedSubtype,
      "medium_long_steady",
    );
  });

  it("rotates continuous tempo after two consecutive weeks", () => {
    const result = select({
      contextOverrides: {
        raceDistance: "half_marathon",
      },
      calendarWeeks: [1, 2, 3].map((weekNumber) =>
        makeWeek({
          weekNumber,
          phase: "specific",
          scheduledSlots: [
            makeSlot("threshold", {
              slotKey: `w${weekNumber}-threshold`,
            }),
          ],
        }),
      ),
    });

    assert.deepEqual(subtypes(result), [
      "continuous_tempo",
      "continuous_tempo",
      "broken_tempo",
    ]);
    assert.ok(
      result.explanations.some(
        (explanation) => explanation.code === "subtype_rotated_to_avoid_repetition",
      ),
    );
  });

  it("uses lower confidence for major guardrail downgrades", () => {
    const result = select({
      week: {
        phase: "peak",
        scheduledSlots: [makeSlot("vo2")],
      },
    });

    assert.equal(firstWorkout(result).subtypeConfidence, "low");
  });

  it("preserves dates, distances, categories, and unscheduled slots", () => {
    const easy = makeSlot("easy", {
      date: "2026-06-05",
      targetDistanceKm: 7.5,
    });
    const unscheduled = {
      slotKey: "w1-unscheduled",
      category: "recovery",
      purpose: "Unscheduled recovery.",
      targetDistanceKm: 4,
      intensityBucket: "easy",
      priority: "optional",
      mayBecomeWorkoutSubtypeLater: ["recovery"],
      reasonCodes: ["not_scheduled"],
    };
    const result = select({
      week: {
        scheduledSlots: [easy],
        unscheduledSlots: [unscheduled],
      },
    });
    const workout = firstWorkout(result);

    assert.equal(workout.date, easy.date);
    assert.equal(workout.targetDistanceKm, easy.targetDistanceKm);
    assert.equal(workout.category, easy.category);
    assert.deepEqual(result.subtypeWeeks[0].unscheduledSlots, [unscheduled]);
  });
});
