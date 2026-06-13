import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { assignPlanPhasesV2 } from "../lib/training/planGeneratorV2/phases.ts";

function makeContext(overrides = {}) {
  const raceDistance = overrides.raceDistance ?? "marathon";

  return {
    status: "ready",
    referenceDate: "2026-06-05",
    raceDistance,
    raceDistanceKm: raceDistance === "half_marathon" ? 21.0975 : 42.195,
    raceDate: "2026-10-18",
    goalMode: "target_time",
    totalWeeksUntilRace: overrides.generatedWeeks ?? 16,
    generatedWeeks: overrides.generatedWeeks ?? 16,
    cappedAtWeeks: null,
    runsPerWeek: 4,
    availableRunningDays: ["tuesday", "thursday", "saturday", "sunday"],
    preferredLongRunDay: "sunday",
    maxWeekdaySessionDurationMinutes: 75,
    maxWeekendSessionDurationMinutes: 180,
    trainingLoadQuality: "high",
    performanceConfidence: "high",
    recentRampCategory: "stable",
    trainingConsistency: 1,
    durabilityRating: "high",
    easyPaceSecPerKm: 390,
    currentEstimatedRacePaceSecPerKm: 365,
    startingWeeklyKm: 34.5,
    peakWeeklyKm: 50,
    buildRate: 0.08,
    buildWeeks: 12,
    taperWeeks: 3,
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

function makeWeeklyTargets(totalWeeks, overrides = {}) {
  return Array.from({ length: totalWeeks }, (_, index) => {
    const weekNumber = index + 1;

    return {
      weekNumber,
      phase: "base",
      targetWeeklyKm: 30 + weekNumber,
      targetLongRunKm: 10 + weekNumber / 2,
      isCutbackWeek: weekNumber === 4 || weekNumber === 8,
      isTaperWeek: false,
      isRaceWeek: false,
      notes: [`week-${weekNumber}-note`],
      reasons: [`week-${weekNumber}-reason`],
      ...(overrides[weekNumber] ?? {}),
    };
  });
}

function assign(input = {}) {
  const weeklyTargets = input.weeklyTargets ?? makeWeeklyTargets(input.totalWeeks ?? 16);
  const context = makeContext({
    raceDistance: input.raceDistance ?? "marathon",
    generatedWeeks: input.contextGeneratedWeeks ?? weeklyTargets.length,
    ...(input.context ?? {}),
  });

  return assignPlanPhasesV2({
    context,
    feasibility: input.feasibility ?? makeFeasibility(input.rating ?? "credible"),
    weeklyTargets,
  });
}

function phases(result) {
  return result.weeklyTargets.map((week) => week.phase);
}

describe("assignPlanPhasesV2", () => {
  it("sets the final week to race_prep", () => {
    const weeklyTargets = makeWeeklyTargets(6, {
      6: {
        phase: "base",
        isRaceWeek: false,
        isTaperWeek: true,
      },
    });
    const result = assign({
      raceDistance: "half_marathon",
      weeklyTargets,
    });
    const finalWeek = result.weeklyTargets.at(-1);

    assert.equal(finalWeek.phase, "race_prep");
    assert.equal(finalWeek.isRaceWeek, true);
    assert.equal(finalWeek.isTaperWeek, false);
  });

  it("normalizes so only the final week is race week", () => {
    const weeklyTargets = makeWeeklyTargets(8, {
      2: {
        isRaceWeek: true,
        phase: "race_prep",
      },
      8: {
        isRaceWeek: false,
      },
    });
    const result = assign({
      raceDistance: "half_marathon",
      weeklyTargets,
    });

    assert.deepEqual(
      result.weeklyTargets
        .filter((week) => week.isRaceWeek)
        .map((week) => week.weekNumber),
      [8],
    );
  });

  it("assigns 1 taper week for an 8-week half-marathon plan", () => {
    const result = assign({
      raceDistance: "half_marathon",
      totalWeeks: 8,
    });

    assert.equal(result.phaseSummary.taperWeeks, 1);
    assert.deepEqual(
      result.weeklyTargets
        .filter((week) => week.isTaperWeek)
        .map((week) => week.weekNumber),
      [7],
    );
  });

  it("assigns 2 taper weeks for a 12-week half-marathon plan", () => {
    const result = assign({
      raceDistance: "half_marathon",
      totalWeeks: 12,
    });

    assert.equal(result.phaseSummary.taperWeeks, 2);
    assert.deepEqual(
      result.weeklyTargets
        .filter((week) => week.isTaperWeek)
        .map((week) => week.weekNumber),
      [10, 11],
    );
  });

  it("assigns 2 taper weeks for a 10-week marathon plan", () => {
    const result = assign({
      raceDistance: "marathon",
      totalWeeks: 10,
    });

    assert.equal(result.phaseSummary.taperWeeks, 2);
    assert.deepEqual(
      result.weeklyTargets
        .filter((week) => week.isTaperWeek)
        .map((week) => week.weekNumber),
      [8, 9],
    );
  });

  it("assigns 3 taper weeks for a 16-week marathon plan", () => {
    const result = assign({
      raceDistance: "marathon",
      totalWeeks: 16,
    });

    assert.equal(result.phaseSummary.taperWeeks, 3);
    assert.deepEqual(
      result.weeklyTargets
        .filter((week) => week.isTaperWeek)
        .map((week) => week.weekNumber),
      [13, 14, 15],
    );
  });

  it("compresses very short plans without crashing", () => {
    const result = assign({
      raceDistance: "half_marathon",
      totalWeeks: 2,
    });

    assert.equal(result.phaseSummary.hasCompressedPhases, true);
    assert.equal(result.weeklyTargets.length, 2);
    assert.equal(result.weeklyTargets[0].phase, "specific");
    assert.equal(result.weeklyTargets[1].phase, "race_prep");
    assert.ok(
      result.warnings.some((warning) =>
        warning.startsWith("very_short_plan_phase_compressed"),
      ),
    );
  });

  it("adds a peak phase in longer plans", () => {
    const result = assign({
      raceDistance: "marathon",
      totalWeeks: 16,
    });

    assert.equal(result.phaseSummary.hasPeakPhase, true);
    assert.ok(phases(result).includes("peak"));
    assert.deepEqual(
      result.weeklyTargets
        .filter((week) => week.phase === "peak")
        .map((week) => week.weekNumber),
      [11, 12],
    );
  });

  it("omits peak phase in shorter plans", () => {
    const result = assign({
      raceDistance: "half_marathon",
      totalWeeks: 8,
    });

    assert.equal(result.phaseSummary.hasPeakPhase, false);
    assert.equal(phases(result).includes("peak"), false);
  });

  it("uses low specificity and cautious intensity for finish mode", () => {
    const result = assign({
      totalWeeks: 16,
      feasibility: makeFeasibility("finish"),
    });

    assert.equal(result.phaseSummary.specificityBias, "low");
    assert.equal(result.phaseSummary.intensityBias, "cautious");
  });

  it("warns and limits specificity for a not-credible target", () => {
    const result = assign({
      totalWeeks: 16,
      feasibility: makeFeasibility("not_credible"),
    });

    assert.equal(result.phaseSummary.specificityBias, "low");
    assert.equal(result.phaseSummary.intensityBias, "cautious");
    assert.ok(
      result.warnings.some((warning) =>
        warning.startsWith("target_goal_not_credible_specificity_limited"),
      ),
    );
  });

  it("preserves weekly volume and long-run targets", () => {
    const weeklyTargets = makeWeeklyTargets(8);
    const originalVolumes = weeklyTargets.map((week) => ({
      weekNumber: week.weekNumber,
      targetWeeklyKm: week.targetWeeklyKm,
      targetLongRunKm: week.targetLongRunKm,
    }));
    const result = assign({
      raceDistance: "half_marathon",
      weeklyTargets: [...weeklyTargets].reverse(),
    });

    assert.deepEqual(
      result.weeklyTargets.map((week) => ({
        weekNumber: week.weekNumber,
        targetWeeklyKm: week.targetWeeklyKm,
        targetLongRunKm: week.targetLongRunKm,
      })),
      originalVolumes,
    );
  });

  it("keeps cutback weeks in their main phase instead of recovery", () => {
    const result = assign({
      raceDistance: "half_marathon",
      totalWeeks: 8,
    });
    const cutbackWeek = result.weeklyTargets.find(
      (week) => week.weekNumber === 4,
    );

    assert.equal(cutbackWeek.isCutbackWeek, true);
    assert.equal(cutbackWeek.phase, "build");
    assert.notEqual(cutbackWeek.phase, "taper");
    assert.notEqual(cutbackWeek.phase, "race_prep");
  });
});
