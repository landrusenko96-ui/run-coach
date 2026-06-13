import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildWeeklySkeletonV2 } from "../lib/training/planGeneratorV2/weeklySkeleton.ts";

function makeContext(overrides = {}) {
  const raceDistance = overrides.raceDistance ?? "marathon";

  return {
    status: "ready",
    referenceDate: "2026-06-05",
    raceDistance,
    raceDistanceKm: raceDistance === "half_marathon" ? 21.0975 : 42.195,
    raceDate: "2026-10-18",
    goalMode: "target_time",
    totalWeeksUntilRace: 12,
    generatedWeeks: 12,
    cappedAtWeeks: null,
    runsPerWeek: 4,
    availableRunningDays: ["tuesday", "thursday", "saturday", "sunday"],
    preferredLongRunDay: "sunday",
    maxWeekdaySessionDurationMinutes: 90,
    maxWeekendSessionDurationMinutes: 180,
    trainingLoadQuality: "high",
    performanceConfidence: "high",
    recentRampCategory: "stable",
    trainingConsistency: 1,
    durabilityRating: "high",
    easyPaceSecPerKm: 390,
    currentEstimatedRacePaceSecPerKm: 365,
    startingWeeklyKm: 34,
    peakWeeklyKm: 52,
    buildRate: 0.08,
    buildWeeks: 8,
    taperWeeks: 2,
    riskLevel: "low-risk",
    ...overrides,
  };
}

function makeFeasibility(rating = "credible") {
  return {
    rating,
    targetRacePaceSecPerKm: rating === "finish" ? null : 355,
    currentEstimatedRacePaceSecPerKm: 365,
    paceGapPercent: rating === "finish" ? null : -2.7,
    confidence: "high",
    reasons: [`feasibility_${rating}`],
  };
}

function makeWeek(overrides = {}) {
  return {
    weekNumber: 1,
    phase: "build",
    targetWeeklyKm: 42,
    targetLongRunKm: 16,
    isCutbackWeek: false,
    isTaperWeek: false,
    isRaceWeek: false,
    notes: ["original-note"],
    reasons: ["original-reason"],
    ...overrides,
  };
}

function build(input = {}) {
  return buildWeeklySkeletonV2({
    context: input.context ?? makeContext(input.contextOverrides ?? {}),
    feasibility:
      input.feasibility ?? makeFeasibility(input.rating ?? "credible"),
    phaseSummary: input.phaseSummary ?? null,
    weeklyTargets: input.weeklyTargets ?? [makeWeek(input.week ?? {})],
  });
}

function categories(skeleton) {
  return skeleton.workoutSlots.map((slot) => slot.category);
}

function slotDistanceTotal(skeleton) {
  return Math.round(
    skeleton.workoutSlots.reduce(
      (total, slot) => total + (slot.targetDistanceKm ?? 0),
      0,
    ) * 10,
  ) / 10;
}

describe("buildWeeklySkeletonV2", () => {
  it("returns deterministic output for the same input", () => {
    const input = {
      context: makeContext(),
      feasibility: makeFeasibility(),
      weeklyTargets: [
        makeWeek({ weekNumber: 2, phase: "specific" }),
        makeWeek({ weekNumber: 1, phase: "build" }),
      ],
    };

    assert.deepEqual(buildWeeklySkeletonV2(input), buildWeeklySkeletonV2(input));
  });

  it("adds exactly one long-run slot to every normal non-race week", () => {
    const result = build({
      weeklyTargets: [
        makeWeek({ weekNumber: 1, phase: "base", targetWeeklyKm: 32 }),
        makeWeek({ weekNumber: 2, phase: "build", targetWeeklyKm: 40 }),
        makeWeek({ weekNumber: 3, phase: "specific", targetWeeklyKm: 45 }),
      ],
    });

    for (const skeleton of result.weeklySkeletons) {
      assert.equal(
        skeleton.workoutSlots.filter((slot) => slot.category === "long_run")
          .length,
        1,
      );
      assert.equal(skeleton.hasLongRun, true);
    }
  });

  it("uses race_day and no separate long_run during race week", () => {
    const result = build({
      weeklyTargets: [
        makeWeek({
          weekNumber: 12,
          phase: "race_prep",
          targetWeeklyKm: 48,
          targetLongRunKm: 42.195,
          isRaceWeek: true,
        }),
      ],
    });
    const skeleton = result.weeklySkeletons[0];

    assert.ok(categories(skeleton).includes("race_day"));
    assert.equal(categories(skeleton).includes("long_run"), false);
    assert.equal(
      skeleton.workoutSlots.find((slot) => slot.category === "race_day")
        .targetDistanceKm,
      42.2,
    );
  });

  it("keeps base phase free of hard threshold and VO2 quality", () => {
    const result = build({
      weeklyTargets: [
        makeWeek({ weekNumber: 1, phase: "base", targetWeeklyKm: 34 }),
        makeWeek({ weekNumber: 2, phase: "base", targetWeeklyKm: 36 }),
      ],
    });

    for (const skeleton of result.weeklySkeletons) {
      assert.equal(categories(skeleton).includes("threshold"), false);
      assert.equal(categories(skeleton).includes("vo2"), false);
    }
  });

  it("creates threshold quality for a half-marathon build week", () => {
    const result = build({
      contextOverrides: {
        raceDistance: "half_marathon",
      },
      weeklyTargets: [
        makeWeek({
          weekNumber: 4,
          phase: "build",
          targetWeeklyKm: 38,
          targetLongRunKm: 13,
        }),
      ],
    });

    assert.ok(categories(result.weeklySkeletons[0]).includes("threshold"));
  });

  it("creates race-pace quality for a credible marathon specific week", () => {
    const result = build({
      weeklyTargets: [
        makeWeek({
          weekNumber: 8,
          phase: "specific",
          targetWeeklyKm: 50,
          targetLongRunKm: 18,
        }),
      ],
    });

    assert.ok(categories(result.weeklySkeletons[0]).includes("race_pace"));
  });

  it("suppresses race-pace quality for a not-credible target", () => {
    const result = build({
      rating: "not_credible",
      weeklyTargets: [
        makeWeek({
          weekNumber: 8,
          phase: "specific",
          targetWeeklyKm: 50,
          targetLongRunKm: 18,
        }),
      ],
    });

    assert.equal(categories(result.weeklySkeletons[0]).includes("race_pace"), false);
    assert.ok(
      result.warnings.some((warning) =>
        warning.startsWith("not_credible_goal_race_pace_suppressed"),
      ),
    );
  });

  it("keeps taper week quality light", () => {
    const result = build({
      weeklyTargets: [
        makeWeek({
          weekNumber: 10,
          phase: "taper",
          targetWeeklyKm: 32,
          targetLongRunKm: 12,
          isTaperWeek: true,
        }),
      ],
    });
    const weekCategories = categories(result.weeklySkeletons[0]);

    assert.equal(weekCategories.includes("threshold"), false);
    assert.equal(weekCategories.includes("vo2"), false);
    assert.ok(
      weekCategories.includes("strides") ||
        weekCategories.includes("race_pace"),
    );
  });

  it("reduces quality on cutback weeks", () => {
    const result = build({
      weeklyTargets: [
        makeWeek({
          weekNumber: 4,
          phase: "build",
          targetWeeklyKm: 34,
          targetLongRunKm: 13,
          isCutbackWeek: true,
        }),
      ],
    });
    const skeleton = result.weeklySkeletons[0];

    assert.ok(categories(skeleton).includes("steady"));
    assert.equal(categories(skeleton).includes("threshold"), false);
    assert.ok(
      skeleton.workoutSlots
        .flatMap((slot) => slot.reasonCodes)
        .includes("cutback_week_quality_reduced"),
    );
  });

  it("adds medium-long support for a 5-run week", () => {
    const result = build({
      contextOverrides: {
        runsPerWeek: 5,
        availableRunningDays: [
          "monday",
          "tuesday",
          "wednesday",
          "friday",
          "sunday",
        ],
      },
      weeklyTargets: [
        makeWeek({
          weekNumber: 6,
          phase: "specific",
          targetWeeklyKm: 52,
          targetLongRunKm: 18,
        }),
      ],
    });

    assert.ok(categories(result.weeklySkeletons[0]).includes("medium_long"));
  });

  it("omits medium-long support for a 3-run week", () => {
    const result = build({
      contextOverrides: {
        runsPerWeek: 3,
        availableRunningDays: ["tuesday", "thursday", "sunday"],
      },
      weeklyTargets: [
        makeWeek({
          weekNumber: 6,
          phase: "specific",
          targetWeeklyKm: 42,
          targetLongRunKm: 17,
        }),
      ],
    });

    assert.equal(categories(result.weeklySkeletons[0]).includes("medium_long"), false);
  });

  it("keeps slot distance totals within 0.5 km for normal weeks", () => {
    const result = build({
      weeklyTargets: [
        makeWeek({
          weekNumber: 7,
          phase: "specific",
          targetWeeklyKm: 47,
          targetLongRunKm: 18,
        }),
      ],
    });
    const skeleton = result.weeklySkeletons[0];

    assert.ok(Math.abs(slotDistanceTotal(skeleton) - skeleton.targetWeeklyKm) <= 0.5);
  });

  it("warns when long-run share is high", () => {
    const result = build({
      weeklyTargets: [
        makeWeek({
          weekNumber: 5,
          phase: "build",
          targetWeeklyKm: 30,
          targetLongRunKm: 16,
        }),
      ],
    });

    assert.ok(
      result.warnings.some((warning) =>
        warning.startsWith("long_run_share_very_high"),
      ),
    );
  });

  it("reduces skeleton distance when duration caps are too tight", () => {
    const result = build({
      contextOverrides: {
        easyPaceSecPerKm: 420,
        maxWeekdaySessionDurationMinutes: 20,
        maxWeekendSessionDurationMinutes: 45,
      },
      weeklyTargets: [
        makeWeek({
          weekNumber: 5,
          phase: "build",
          targetWeeklyKm: 44,
          targetLongRunKm: 20,
        }),
      ],
    });
    const skeleton = result.weeklySkeletons[0];

    assert.ok(slotDistanceTotal(skeleton) < skeleton.targetWeeklyKm);
    assert.ok(
      result.warnings.some((warning) =>
        warning.startsWith("duration_cap_reduced_weekly_skeleton"),
      ),
    );
  });

  it("does not use VO2 for marathon cautious peak plans", () => {
    const result = build({
      contextOverrides: {
        runsPerWeek: 5,
        availableRunningDays: [
          "monday",
          "tuesday",
          "wednesday",
          "friday",
          "sunday",
        ],
        riskLevel: "cautious",
      },
      weeklyTargets: [
        makeWeek({
          weekNumber: 9,
          phase: "peak",
          targetWeeklyKm: 60,
          targetLongRunKm: 22,
        }),
      ],
    });

    assert.equal(categories(result.weeklySkeletons[0]).includes("vo2"), false);
  });

  it("allows VO2 only under strict half-marathon peak conditions", () => {
    const result = build({
      contextOverrides: {
        raceDistance: "half_marathon",
        runsPerWeek: 5,
        availableRunningDays: [
          "monday",
          "tuesday",
          "wednesday",
          "friday",
          "sunday",
        ],
        performanceConfidence: "medium",
      },
      weeklyTargets: [
        makeWeek({
          weekNumber: 9,
          phase: "peak",
          targetWeeklyKm: 45,
          targetLongRunKm: 16,
        }),
      ],
    });

    assert.ok(categories(result.weeklySkeletons[0]).includes("vo2"));
  });

  it("preserves phase and weekly target fields", () => {
    const result = build({
      weeklyTargets: [
        makeWeek({
          weekNumber: 9,
          phase: "peak",
          targetWeeklyKm: 55,
          targetLongRunKm: 21,
          isCutbackWeek: true,
          reasons: ["phase_assigned_peak"],
        }),
      ],
    });
    const skeleton = result.weeklySkeletons[0];

    assert.equal(skeleton.weekNumber, 9);
    assert.equal(skeleton.phase, "peak");
    assert.equal(skeleton.targetWeeklyKm, 55);
    assert.equal(skeleton.targetLongRunKm, 21);
    assert.equal(skeleton.isCutbackWeek, true);
    assert.ok(skeleton.reasons.includes("phase_assigned_peak"));
  });

  it("keeps intensity summary inside caps for normal examples", () => {
    const result = build({
      contextOverrides: {
        raceDistance: "half_marathon",
        runsPerWeek: 5,
        availableRunningDays: [
          "monday",
          "tuesday",
          "wednesday",
          "friday",
          "sunday",
        ],
      },
      weeklyTargets: [
        makeWeek({
          weekNumber: 6,
          phase: "specific",
          targetWeeklyKm: 48,
          targetLongRunKm: 16,
        }),
      ],
    });
    const summary = result.weeklySkeletons[0].intensitySummary;

    assert.deepEqual(summary.loadRiskFlags, []);
    assert.ok(summary.thresholdKm <= summary.thresholdCapKm + 0.15);
    assert.ok(summary.vo2Km <= summary.vo2CapKm + 0.15);
    assert.ok(summary.repetitionKm <= summary.repetitionCapKm + 0.15);
    assert.ok(summary.nonEasyKm <= summary.nonEasyCapKm + 0.15);
  });
});
