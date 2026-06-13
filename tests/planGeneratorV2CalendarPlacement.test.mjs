import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { placeWeeklySkeletonOnCalendarV2 } from "../lib/training/planGeneratorV2/calendarPlacement.ts";

function makeContext(overrides = {}) {
  const raceDistance = overrides.raceDistance ?? "marathon";

  return {
    status: "ready",
    referenceDate: "2026-06-01",
    raceDistance,
    raceDistanceKm: raceDistance === "half_marathon" ? 21.0975 : 42.195,
    raceDate: "2026-06-28",
    goalMode: "target_time",
    totalWeeksUntilRace: 4,
    generatedWeeks: 4,
    cappedAtWeeks: null,
    runsPerWeek: 4,
    availableRunningDays: ["monday", "tuesday", "thursday", "sunday"],
    preferredLongRunDay: "sunday",
    maxWeekdaySessionDurationMinutes: 75,
    maxWeekendSessionDurationMinutes: 180,
    trainingLoadQuality: "high",
    performanceConfidence: "high",
    recentRampCategory: "stable",
    trainingConsistency: 1,
    durabilityRating: "high",
    easyPaceSecPerKm: 390,
    thresholdPaceSecPerKm: 330,
    currentEstimatedRacePaceSecPerKm: 365,
    startingWeeklyKm: 34,
    peakWeeklyKm: 52,
    buildRate: 0.08,
    buildWeeks: 3,
    taperWeeks: 1,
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

function makeWeeklyTarget(overrides = {}) {
  return {
    weekNumber: 1,
    phase: "build",
    targetWeeklyKm: 36,
    targetLongRunKm: 16,
    isCutbackWeek: false,
    isTaperWeek: false,
    isRaceWeek: false,
    notes: ["target-note"],
    reasons: ["target-reason"],
    ...overrides,
  };
}

function makeSlot(category, overrides = {}) {
  const defaults = getSlotDefaults(category);

  return {
    slotKey: `w1-${category}`,
    category,
    purpose: `${category} purpose`,
    targetDistanceKm: defaults.targetDistanceKm,
    intensityBucket: defaults.intensityBucket,
    priority: defaults.priority,
    mayBecomeWorkoutSubtypeLater: [defaults.subtype],
    reasonCodes: [defaults.reason],
    ...overrides,
  };
}

function getSlotDefaults(category) {
  const defaultsByCategory = {
    race_day: {
      targetDistanceKm: 42.2,
      intensityBucket: "moderate",
      priority: "required",
      subtype: "race_day",
      reason: "race_week_race_day",
    },
    long_run: {
      targetDistanceKm: 16,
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
      reason: "build_phase_threshold_half_marathon",
    },
    race_pace: {
      targetDistanceKm: 8,
      intensityBucket: "moderate",
      priority: "recommended",
      subtype: "mp_steady",
      reason: "specific_phase_race_pace_supported",
    },
    steady: {
      targetDistanceKm: 9,
      intensityBucket: "moderate",
      priority: "recommended",
      subtype: "steady_aerobic",
      reason: "weekly_skeleton_medium_long_added",
    },
    medium_long: {
      targetDistanceKm: 10,
      intensityBucket: "easy",
      priority: "recommended",
      subtype: "medium_long_easy",
      reason: "weekly_skeleton_medium_long_added",
    },
    recovery: {
      targetDistanceKm: 5,
      intensityBucket: "easy",
      priority: "recommended",
      subtype: "recovery",
      reason: "weekly_skeleton_easy_support_added",
    },
    easy: {
      targetDistanceKm: 6,
      intensityBucket: "easy",
      priority: "recommended",
      subtype: "easy_base",
      reason: "weekly_skeleton_easy_support_added",
    },
    strides: {
      targetDistanceKm: 5,
      intensityBucket: "repetition",
      priority: "recommended",
      subtype: "easy_strides",
      reason: "base_phase_light_strides",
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
    rest: {
      targetDistanceKm: null,
      intensityBucket: "easy",
      priority: "optional",
      subtype: "rest",
      reason: "rest",
    },
  };

  return defaultsByCategory[category];
}

function makeSkeleton(slots, overrides = {}) {
  const target = makeWeeklyTarget(overrides);

  return {
    weekNumber: target.weekNumber,
    phase: target.phase,
    targetWeeklyKm: target.targetWeeklyKm,
    targetLongRunKm: target.targetLongRunKm,
    runCount: slots.length,
    qualitySessionCount: slots.filter((slot) =>
      ["threshold", "race_pace", "vo2", "hill", "steady"].includes(
        slot.category,
      ),
    ).length,
    hasLongRun: slots.some((slot) => slot.category === "long_run"),
    isCutbackWeek: target.isCutbackWeek,
    isTaperWeek: target.isTaperWeek,
    isRaceWeek: target.isRaceWeek,
    workoutSlots: slots,
    intensitySummary: {
      totalRunKm: slots.reduce(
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
  };
}

function place(input = {}) {
  const weeklyTarget = makeWeeklyTarget(input.week ?? {});
  const weeklySkeleton = makeSkeleton(input.slots ?? standardSlots(), {
    ...weeklyTarget,
    ...(input.skeleton ?? {}),
  });

  return placeWeeklySkeletonOnCalendarV2({
    context: input.context ?? makeContext(input.contextOverrides ?? {}),
    feasibility: input.feasibility ?? makeFeasibility(input.feasibilityOverrides ?? {}),
    weeklyTargets: input.weeklyTargets ?? [weeklyTarget],
    weeklySkeletons: input.weeklySkeletons ?? [weeklySkeleton],
  });
}

function standardSlots() {
  return [
    makeSlot("long_run"),
    makeSlot("threshold"),
    makeSlot("easy"),
  ];
}

function firstWeek(result) {
  return result.calendarWeeks[0];
}

function slotByCategory(week, category) {
  return week.scheduledSlots.find((slot) => slot.category === category);
}

function categoriesByDate(week) {
  return Object.fromEntries(
    week.scheduledSlots.map((slot) => [slot.date, slot.category]),
  );
}

describe("placeWeeklySkeletonOnCalendarV2", () => {
  it("returns deterministic output for the same input", () => {
    const context = makeContext();
    const feasibility = makeFeasibility();
    const week1 = makeWeeklyTarget({ weekNumber: 1 });
    const week2 = makeWeeklyTarget({
      weekNumber: 2,
      targetWeeklyKm: 40,
      targetLongRunKm: 18,
    });
    const input = {
      context,
      feasibility,
      weeklyTargets: [week2, week1],
      weeklySkeletons: [
        makeSkeleton(standardSlots(), week2),
        makeSkeleton(standardSlots(), week1),
      ],
    };

    assert.deepEqual(
      placeWeeklySkeletonOnCalendarV2(input),
      placeWeeklySkeletonOnCalendarV2(input),
    );
  });

  it("places the long run on the preferred long-run day", () => {
    const week = firstWeek(place());

    assert.equal(slotByCategory(week, "long_run").date, "2026-06-07");
    assert.equal(slotByCategory(week, "long_run").weekday, "sunday");
    assert.ok(
      slotByCategory(week, "long_run").placementReasonCodes.includes(
        "long_run_placed_preferred_day",
      ),
    );
  });

  it("places race day on the actual race date", () => {
    const result = place({
      week: {
        weekNumber: 4,
        phase: "race_prep",
        targetWeeklyKm: 48,
        targetLongRunKm: 42.2,
        isRaceWeek: true,
      },
      slots: [makeSlot("race_day"), makeSlot("easy")],
    });
    const raceSlot = slotByCategory(firstWeek(result), "race_day");

    assert.equal(raceSlot.date, "2026-06-28");
    assert.equal(raceSlot.weekday, "sunday");
  });

  it("allows race day to override normal available running days", () => {
    const result = place({
      contextOverrides: {
        raceDate: "2026-06-27",
        availableRunningDays: ["tuesday", "thursday"],
      },
      week: {
        weekNumber: 4,
        phase: "race_prep",
        isRaceWeek: true,
      },
      slots: [makeSlot("race_day")],
    });
    const raceSlot = slotByCategory(firstWeek(result), "race_day");

    assert.equal(raceSlot.date, "2026-06-27");
    assert.equal(raceSlot.weekday, "saturday");
  });

  it("does not schedule another race-week workout on race day", () => {
    const week = firstWeek(
      place({
        contextOverrides: {
          raceDate: "2026-06-27",
          availableRunningDays: ["tuesday", "thursday", "saturday"],
        },
        week: {
          weekNumber: 4,
          phase: "race_prep",
          isRaceWeek: true,
        },
        slots: [makeSlot("race_day"), makeSlot("recovery"), makeSlot("easy")],
      }),
    );

    assert.equal(
      week.scheduledSlots.filter((slot) => slot.date === "2026-06-27").length,
      1,
    );
  });

  it("does not schedule runs on unavailable days except race day", () => {
    const availableRunningDays = ["tuesday", "thursday", "sunday"];
    const week = firstWeek(
      place({
        contextOverrides: {
          availableRunningDays,
        },
      }),
    );

    for (const slot of week.scheduledSlots) {
      assert.ok(availableRunningDays.includes(slot.weekday));
    }
  });

  it("does not schedule more than one run on the same day", () => {
    const week = firstWeek(
      place({
        contextOverrides: {
          availableRunningDays: ["tuesday", "sunday"],
        },
        slots: [
          makeSlot("long_run"),
          makeSlot("threshold"),
          makeSlot("recovery"),
          makeSlot("easy"),
        ],
      }),
    );
    const dates = week.scheduledSlots.map((slot) => slot.date);

    assert.equal(new Set(dates).size, dates.length);
  });

  it("does not place quality the day before a long run when alternatives exist", () => {
    const week = firstWeek(
      place({
        contextOverrides: {
          availableRunningDays: ["tuesday", "saturday", "sunday"],
        },
      }),
    );

    assert.equal(slotByCategory(week, "threshold").date, "2026-06-02");
  });

  it("does not place quality the day after a long run when alternatives exist", () => {
    const week = firstWeek(
      place({
        contextOverrides: {
          availableRunningDays: ["tuesday", "saturday", "sunday"],
          preferredLongRunDay: "saturday",
        },
      }),
    );

    assert.equal(slotByCategory(week, "long_run").date, "2026-06-06");
    assert.equal(slotByCategory(week, "threshold").date, "2026-06-02");
  });

  it("avoids consecutive hard workouts when alternatives exist", () => {
    const week = firstWeek(
      place({
        contextOverrides: {
          availableRunningDays: ["tuesday", "wednesday", "thursday", "sunday"],
        },
        slots: [
          makeSlot("long_run"),
          makeSlot("threshold"),
          makeSlot("steady", {
            slotKey: "w1-steady-support",
            reasonCodes: ["weekly_skeleton_medium_long_added"],
          }),
        ],
      }),
    );

    assert.equal(slotByCategory(week, "threshold").date, "2026-06-02");
    assert.equal(slotByCategory(week, "steady").date, "2026-06-04");
  });

  it("warns when hard workout spacing is impossible", () => {
    const result = place({
      contextOverrides: {
        availableRunningDays: ["saturday", "sunday"],
      },
      slots: [makeSlot("long_run"), makeSlot("threshold")],
    });

    assert.equal(slotByCategory(firstWeek(result), "threshold").date, "2026-06-06");
    assert.ok(
      result.warnings.some((warning) =>
        warning.startsWith("hard_workout_spacing_compromised"),
      ),
    );
  });

  it("places recovery after the long run when that day is available", () => {
    const week = firstWeek(
      place({
        contextOverrides: {
          availableRunningDays: ["tuesday", "thursday", "saturday", "sunday"],
          preferredLongRunDay: "saturday",
        },
        slots: [makeSlot("long_run"), makeSlot("recovery"), makeSlot("easy")],
      }),
    );

    assert.equal(slotByCategory(week, "long_run").date, "2026-06-06");
    assert.equal(slotByCategory(week, "recovery").date, "2026-06-07");
    assert.ok(
      slotByCategory(week, "recovery").placementReasonCodes.includes(
        "recovery_placed_after_long_run",
      ),
    );
  });

  it("places a 3-run Tue/Thu/Sun week logically", () => {
    const week = firstWeek(
      place({
        contextOverrides: {
          availableRunningDays: ["tuesday", "thursday", "sunday"],
        },
      }),
    );

    assert.deepEqual(categoriesByDate(week), {
      "2026-06-02": "threshold",
      "2026-06-04": "easy",
      "2026-06-07": "long_run",
    });
  });

  it("places a 4-run Mon/Tue/Thu/Sun week logically", () => {
    const week = firstWeek(
      place({
        slots: [
          makeSlot("long_run"),
          makeSlot("threshold"),
          makeSlot("recovery"),
          makeSlot("easy"),
        ],
      }),
    );

    assert.deepEqual(categoriesByDate(week), {
      "2026-06-01": "recovery",
      "2026-06-02": "threshold",
      "2026-06-04": "easy",
      "2026-06-07": "long_run",
    });
  });

  it("leaves lower-priority slots unscheduled when available days are insufficient", () => {
    const week = firstWeek(
      place({
        contextOverrides: {
          availableRunningDays: ["tuesday", "sunday"],
        },
        slots: [
          makeSlot("long_run"),
          makeSlot("threshold"),
          makeSlot("recovery"),
          makeSlot("easy"),
        ],
      }),
    );

    assert.deepEqual(
      week.scheduledSlots.map((slot) => slot.category).sort(),
      ["long_run", "threshold"],
    );
    assert.deepEqual(
      week.unscheduledSlots.map((slot) => slot.category).sort(),
      ["easy", "recovery"],
    );
    assert.ok(
      week.warnings.some((warning) =>
        warning.startsWith("insufficient_available_days_for_week"),
      ),
    );
  });

  it("uses conservative spacing for taper weeks", () => {
    const result = place({
      contextOverrides: {
        availableRunningDays: ["tuesday", "friday", "sunday"],
      },
      week: {
        phase: "taper",
        isTaperWeek: true,
      },
      slots: [makeSlot("long_run"), makeSlot("race_pace"), makeSlot("easy")],
    });
    const week = firstWeek(result);

    assert.equal(slotByCategory(week, "race_pace").date, "2026-06-02");
    assert.ok(
      result.explanations.some(
        (explanation) => explanation.code === "taper_week_spacing_conservative",
      ),
    );
  });

  it("places weekend race-week easy and recovery slots before race day", () => {
    const result = place({
      week: {
        weekNumber: 4,
        phase: "race_prep",
        isRaceWeek: true,
      },
      slots: [makeSlot("race_day"), makeSlot("recovery"), makeSlot("easy")],
    });
    const week = firstWeek(result);

    for (const slot of week.scheduledSlots.filter(
      (scheduledSlot) => scheduledSlot.category !== "race_day",
    )) {
      assert.ok(slot.date < "2026-06-28");
    }
    assert.ok(
      result.explanations.some(
        (explanation) => explanation.code === "race_week_slots_placed_before_race",
      ),
    );
  });

  it("marks duration cap exceedance without resizing the slot", () => {
    const week = firstWeek(
      place({
        contextOverrides: {
          availableRunningDays: ["tuesday"],
          maxWeekdaySessionDurationMinutes: 30,
          easyPaceSecPerKm: 420,
        },
        slots: [
          makeSlot("easy", {
            targetDistanceKm: 6,
          }),
        ],
      }),
    );
    const easy = slotByCategory(week, "easy");

    assert.equal(easy.estimatedDurationMin, 42);
    assert.equal(easy.exceedsDurationCap, true);
    assert.equal(easy.targetDistanceKm, 6);
    assert.ok(
      week.warnings.some((warning) =>
        warning.startsWith("scheduled_slot_exceeds_duration_cap"),
      ),
    );
  });

  it("preserves weekly target distances and does not resize workouts", () => {
    const week = firstWeek(
      place({
        contextOverrides: {
          maxWeekendSessionDurationMinutes: 60,
        },
        week: {
          targetWeeklyKm: 30,
          targetLongRunKm: 20,
        },
        slots: [
          makeSlot("long_run", {
            targetDistanceKm: 20,
          }),
          makeSlot("easy", {
            targetDistanceKm: 10,
          }),
        ],
      }),
    );

    assert.equal(week.targetWeeklyKm, 30);
    assert.equal(week.targetLongRunKm, 20);
    assert.equal(slotByCategory(week, "long_run").targetDistanceKm, 20);
  });

  it("returns scheduled slots in stable date order", () => {
    const week = firstWeek(
      place({
        slots: [
          makeSlot("easy", { slotKey: "w1-z-easy" }),
          makeSlot("long_run", { slotKey: "w1-a-long" }),
          makeSlot("threshold", { slotKey: "w1-m-threshold" }),
        ],
      }),
    );

    assert.deepEqual(
      week.scheduledSlots.map((slot) => slot.date),
      ["2026-06-01", "2026-06-02", "2026-06-07"],
    );
  });
});
