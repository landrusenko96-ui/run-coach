import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPlanContextV2 } from "../lib/training/planGeneratorV2/context.ts";

const baseAudit = {
  reference_date: "2026-06-05T12:00:00.000Z",
  readiness_status: "ready",
  blocking_reasons: [],
  warnings: [],
  data_quality: {
    manual_inputs_complete: true,
    strava_load_quality: "high",
    strava_performance_confidence: "high",
    physiology_quality: "useful",
    historical_results_available: true,
    overall_input_quality: "strong",
  },
  generator_inputs_preview: {
    race_distance: "marathon",
    race_date: "2026-10-18",
    weeks_until_race: 19,
    goal_mode: "target_time",
    target_time_seconds: 15000,
    target_pace_seconds_per_km: 15000 / 42.195,
    desired_runs_per_week: 4,
    available_running_days: ["tuesday", "thursday", "saturday", "sunday"],
    preferred_long_run_day: "sunday",
    max_weekday_session_duration_minutes: 75,
    max_weekend_session_duration_minutes: 180,
    average_weekly_km: 35.3,
    median_weekly_km: 34.8,
    max_weekly_km: 46.1,
    average_runs_per_week: 3.5,
    training_consistency: 1,
    recent_ramp_category: "stable",
    longest_run_distance_km_8w: 24.2,
    average_long_run_distance_km: 18.2,
    easy_pace_estimate: {
      easy_pace_seconds_per_km_min: 375,
      easy_pace_seconds_per_km_max: 405,
      easy_pace_seconds_per_km_median: 390,
      candidate_count: 12,
      confidence: "high",
    },
    threshold_pace_estimate: {
      manual_context_threshold_pace_seconds_per_km: null,
      threshold_pace_seconds_per_km: 335,
      threshold_pace_range_min: 325,
      threshold_pace_range_max: 350,
      source_method: "manual_threshold_pace",
      confidence: "high",
      reasons: ["Manual threshold pace available."],
    },
    current_half_marathon_estimate: 8100,
    current_marathon_estimate: 15400,
    race_estimate_basis: "threshold",
    race_estimate_confidence: "high",
    performance_confidence: "high",
    long_run_durability_rating: "high",
    terrain_support: {
      has_flat_specificity_support: true,
      has_hill_specificity_support: false,
      surface_match_quality: "good",
    },
    physiology_available: {
      has_threshold_pace: true,
      has_hr_zones: false,
      has_lactate_threshold_hr: false,
      has_vo2max: false,
    },
    historical_same_distance_result: null,
  },
};

function makeAudit(overrides = {}) {
  return {
    ...baseAudit,
    ...overrides,
    data_quality: {
      ...baseAudit.data_quality,
      ...(overrides.data_quality ?? {}),
    },
    generator_inputs_preview: {
      ...baseAudit.generator_inputs_preview,
      ...(overrides.preview ?? {}),
    },
  };
}

function explanationCodes(result) {
  return result.explanations.map((explanation) => explanation.code);
}

describe("buildPlanContextV2", () => {
  it("returns deterministic output for the same input", () => {
    const input = { audit: makeAudit() };

    assert.deepEqual(buildPlanContextV2(input), buildPlanContextV2(input));
  });

  it("returns a blocked result when the audit has required-input blockers", () => {
    const result = buildPlanContextV2({
      audit: makeAudit({
        readiness_status: "blocked",
        blocking_reasons: [
          {
            code: "missing_race_date",
            message: "Race date is required before a plan can be generated.",
          },
        ],
        preview: {
          race_date: null,
          weeks_until_race: null,
        },
      }),
    });

    assert.equal(result.context.status, "blocked");
    assert.equal(result.feasibility.rating, "blocked");
    assert.deepEqual(result.weeklyTargets, []);
    assert.ok(explanationCodes(result).includes("blocked_missing_race_date"));
  });

  it("uses beginner fallback starting volume when Strava load is unavailable", () => {
    const result = buildPlanContextV2({
      audit: makeAudit({
        data_quality: {
          strava_load_quality: "none",
        },
        preview: {
          average_weekly_km: null,
          median_weekly_km: null,
          max_weekly_km: null,
          easy_pace_estimate: null,
        },
      }),
    });

    assert.equal(result.context.status, "ready");
    assert.equal(result.context.startingWeeklyKm, 20);
    assert.ok(
      explanationCodes(result).includes("starting_volume_from_beginner_fallback"),
    );
    assert.ok(
      result.warnings.some((warning) =>
        warning.includes("No usable Strava training load data"),
      ),
    );
  });

  it("reduces starting volume when recent ramp is high", () => {
    const result = buildPlanContextV2({
      audit: makeAudit({
        preview: {
          median_weekly_km: 40,
          average_weekly_km: 42,
          max_weekly_km: 50,
          recent_ramp_category: "high_ramp",
        },
      }),
    });

    assert.equal(result.context.startingWeeklyKm, 34);
    assert.ok(
      explanationCodes(result).includes("starting_volume_reduced_high_ramp"),
    );
  });

  it("rates a marathon target more than 15 percent faster as not credible", () => {
    const result = buildPlanContextV2({
      audit: makeAudit({
        preview: {
          target_time_seconds: 15400 * 0.8,
          target_pace_seconds_per_km: (15400 * 0.8) / 42.195,
          current_marathon_estimate: 15400,
        },
      }),
    });

    assert.equal(result.feasibility.rating, "not_credible");
    assert.ok(result.feasibility.paceGapPercent < -15);
    assert.ok(
      explanationCodes(result).includes(
        "feasibility_target_more_than_15_percent_faster",
      ),
    );
  });

  it("allows finish mode without target pace", () => {
    const result = buildPlanContextV2({
      audit: makeAudit({
        preview: {
          goal_mode: "finish",
          target_time_seconds: null,
          target_pace_seconds_per_km: null,
          current_marathon_estimate: null,
          current_half_marathon_estimate: null,
        },
      }),
    });

    assert.equal(result.feasibility.rating, "finish");
    assert.equal(result.feasibility.targetRacePaceSecPerKm, null);
    assert.equal(result.weeklyTargets.length, 19);
  });

  it("builds a short emergency plan skeleton with warnings", () => {
    const result = buildPlanContextV2({
      audit: makeAudit({
        preview: {
          weeks_until_race: 2,
          race_date: "2026-06-19",
        },
      }),
    });

    assert.equal(result.context.status, "ready");
    assert.equal(result.context.generatedWeeks, 2);
    assert.equal(result.weeklyTargets.length, 2);
    assert.equal(result.weeklyTargets.at(-1).isRaceWeek, true);
    assert.ok(
      result.warnings.some((warning) =>
        warning.includes("emergency plan skeleton"),
      ),
    );
  });

  it("caps peak volume by available session duration", () => {
    const result = buildPlanContextV2({
      audit: makeAudit({
        data_quality: {
          strava_load_quality: "none",
        },
        preview: {
          average_weekly_km: null,
          median_weekly_km: null,
          max_weekly_km: null,
          easy_pace_estimate: null,
          max_weekday_session_duration_minutes: 60,
          max_weekend_session_duration_minutes: 90,
        },
      }),
    });

    assert.equal(result.context.startingWeeklyKm, 20);
    assert.ok(result.context.peakWeeklyKm <= 36);
    assert.ok(explanationCodes(result).includes("peak_capped_by_duration"));
  });

  it("creates one weekly target per generated week", () => {
    const result = buildPlanContextV2({ audit: makeAudit() });

    assert.equal(result.context.generatedWeeks, 19);
    assert.equal(result.weeklyTargets.length, result.context.generatedWeeks);
  });

  it("marks the final week as race week", () => {
    const result = buildPlanContextV2({ audit: makeAudit() });
    const finalWeek = result.weeklyTargets.at(-1);

    assert.equal(finalWeek.weekNumber, result.context.generatedWeeks);
    assert.equal(finalWeek.isRaceWeek, true);
    assert.equal(finalWeek.phase, "race_prep");
    assert.equal(finalWeek.targetLongRunKm, 42.195);
  });

  it("marks taper weeks before race week", () => {
    const result = buildPlanContextV2({ audit: makeAudit() });
    const taperWeeks = result.weeklyTargets.filter((week) => week.isTaperWeek);

    assert.equal(result.context.taperWeeks, 3);
    assert.deepEqual(
      taperWeeks.map((week) => week.weekNumber),
      [17, 18],
    );
  });

  it("includes cutback weeks in longer plans", () => {
    const result = buildPlanContextV2({ audit: makeAudit() });
    const cutbackWeeks = result.weeklyTargets.filter(
      (week) => week.isCutbackWeek,
    );

    assert.ok(cutbackWeeks.length > 0);
    assert.deepEqual(
      cutbackWeeks.map((week) => week.weekNumber),
      [4, 8, 12],
    );
  });

  it("keeps non-race long runs within the weekend duration cap", () => {
    const result = buildPlanContextV2({
      audit: makeAudit({
        preview: {
          easy_pace_estimate: {
            easy_pace_seconds_per_km_min: 390,
            easy_pace_seconds_per_km_max: 420,
            easy_pace_seconds_per_km_median: 405,
            candidate_count: 8,
            confidence: "medium",
          },
          max_weekend_session_duration_minutes: 60,
        },
      }),
    });
    const weekendCapKm = (60 * 60) / 405;

    for (const week of result.weeklyTargets.filter((week) => !week.isRaceWeek)) {
      assert.ok(
        week.targetLongRunKm <= weekendCapKm,
        `week ${week.weekNumber} long run exceeded weekend cap`,
      );
    }
  });
});
