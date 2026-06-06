import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calculateStravaPerformanceMetrics } from "../lib/strava/performanceMetrics.ts";

const referenceDate = new Date("2026-06-04T12:00:00.000Z");

function rawStreams(input = {}) {
  return {
    time: { data: input.time ?? [0, 600, 1200, 1800] },
    distance: { data: input.distance ?? [0, 2000, 4000, 6000] },
    heartrate: { data: input.heartrate ?? [130, 135, 145, 150] },
    velocity_smooth: { data: input.velocitySmooth ?? [3.3, 3.4, 3.5, 3.4] },
    moving: { data: input.moving ?? [true, true, true, true] },
  };
}

function row(overrides = {}) {
  const id = Object.hasOwn(overrides, "id") ? overrides.id : "run-1";
  const localDate = Object.hasOwn(overrides, "localDate")
    ? overrides.localDate
    : "2026-05-18";
  const startDateLocal = Object.hasOwn(overrides, "start_date_local")
    ? overrides.start_date_local
    : `${localDate}T07:00:00`;

  return {
    strava_activity_id: id,
    activity_name: overrides.activity_name ?? "Morning Run",
    sport_type: Object.hasOwn(overrides, "sport_type")
      ? overrides.sport_type
      : "Run",
    activity_type: Object.hasOwn(overrides, "activity_type")
      ? overrides.activity_type
      : "Run",
    start_date: Object.hasOwn(overrides, "start_date")
      ? overrides.start_date
      : `${localDate}T12:00:00.000Z`,
    start_date_local: startDateLocal,
    distance_m: Object.hasOwn(overrides, "distance_m")
      ? overrides.distance_m
      : 6000,
    moving_time_sec: Object.hasOwn(overrides, "moving_time_sec")
      ? overrides.moving_time_sec
      : 1800,
    elapsed_time_sec: Object.hasOwn(overrides, "elapsed_time_sec")
      ? overrides.elapsed_time_sec
      : 1850,
    average_heart_rate: Object.hasOwn(overrides, "average_heart_rate")
      ? overrides.average_heart_rate
      : null,
    max_heart_rate: Object.hasOwn(overrides, "max_heart_rate")
      ? overrides.max_heart_rate
      : null,
    has_heartrate: Object.hasOwn(overrides, "has_heartrate")
      ? overrides.has_heartrate
      : false,
    workout_type: Object.hasOwn(overrides, "workout_type")
      ? overrides.workout_type
      : null,
    achievement_count: Object.hasOwn(overrides, "achievement_count")
      ? overrides.achievement_count
      : 0,
    raw_detail_json: overrides.raw_detail_json ?? null,
    raw_streams_json: Object.hasOwn(overrides, "raw_streams_json")
      ? overrides.raw_streams_json
      : null,
    fetched_at: overrides.fetched_at ?? "2026-06-04T12:00:00.000Z",
    created_at: overrides.created_at ?? "2026-06-04T12:00:00.000Z",
    updated_at: overrides.updated_at ?? "2026-06-04T12:00:00.000Z",
    ...Object.fromEntries(
      Object.entries(overrides).filter(([key]) => key !== "id" && key !== "localDate"),
    ),
  };
}

function trainingLoad(overrides = {}) {
  return {
    has_data: true,
    lookback_days: 56,
    window_start: "2026-04-10",
    window_end: "2026-06-04",
    included_activity_count: 12,
    excluded_short_run_count: 0,
    excluded_invalid_activity_count: 0,
    suspicious_activity_count: 0,
    weekly_summaries: [],
    aggregate_metrics: {
      total_runs_8w: 12,
      total_distance_km_8w: 180,
      total_moving_time_seconds_8w: 60000,
      average_runs_per_week: 1.5,
      weekly_km_by_week: [20, 20, 20, 20, 20, 20, 30, 30],
      average_weekly_km: 22.5,
      median_weekly_km: 20,
      max_weekly_km: 30,
      min_weekly_km: 20,
      min_nonzero_weekly_km: 20,
      completed_weeks: 8,
      training_consistency: 1,
      average_weekly_time_seconds: 7500,
      max_weekly_time_seconds: 10000,
      longest_run_distance_km_8w: 24,
      longest_run_duration_seconds_8w: 7200,
      longest_run_activity_id: "long-24",
      average_long_run_distance_km: 17,
      median_long_run_distance_km: 16,
      long_run_share_of_weekly_volume_avg: 0.45,
      long_run_share_of_weekly_volume_max: 0.55,
      average_weekly_elevation_gain_meters: 100,
      recent_ramp_ratio: 1.1,
      recent_ramp_category: "stable",
      load_trend_direction: "flat",
      data_quality: "high",
      ...overrides.aggregate_metrics,
    },
    warnings: [],
    ...overrides,
  };
}

function physiology(overrides = {}) {
  return {
    threshold_pace_sec_per_km: null,
    max_heart_rate: null,
    lactate_threshold_heart_rate: null,
    hr_zone_1_min: null,
    hr_zone_1_max: null,
    hr_zone_2_min: null,
    hr_zone_2_max: null,
    hr_zone_3_min: null,
    hr_zone_3_max: null,
    hr_zone_4_min: null,
    hr_zone_4_max: null,
    hr_zone_5_min: null,
    hr_zone_5_max: null,
    ...overrides,
  };
}

async function calculate(rows, overrides = {}) {
  const calls = [];
  const metrics = await calculateStravaPerformanceMetrics("user-1", {
    supabase: {},
    referenceDate,
    trainingLoadMetrics: trainingLoad(),
    dependencies: {
      fetchActivityRows: async (_supabase, input) => {
        calls.push(input);

        return rows;
      },
    },
    ...overrides,
  });

  return { metrics, calls };
}

describe("Strava performance metrics", () => {
  it("returns empty metrics without crashing when there are no valid runs", async () => {
    const { metrics, calls } = await calculate([]);

    assert.equal(metrics.lookback_days, 56);
    assert.equal(metrics.window_start, "2026-04-10");
    assert.equal(metrics.window_end, "2026-06-04");
    assert.equal(metrics.included_activity_count, 0);
    assert.equal(metrics.confidence, "none");
    assert.equal(metrics.best_efforts.fastest_recent_5k_effort, null);
    assert.equal(
      metrics.pace_estimates.current_race_estimate.current_marathon_estimate_seconds,
      null,
    );
    assert.equal(metrics.durability_indicators.marathon_durability_rating, "unknown");
    assert.equal(
      metrics.warnings.some((warning) => warning.includes("No valid Strava")),
      true,
    );
    assert.deepEqual(calls[0], {
      userId: "user-1",
      windowStartIso: "2026-04-09T00:00:00.000Z",
      windowEndIso: "2026-06-06T00:00:00.000Z",
    });
  });

  it("detects rolling 5K, 10K, and HM-like efforts from streams", async () => {
    const { metrics } = await calculate([
      row({
        id: "stream-race",
        distance_m: 25000,
        moving_time_sec: 9300,
        activity_name: "Race effort",
        workout_type: 1,
        achievement_count: 3,
        raw_streams_json: rawStreams({
          time: [0, 1500, 3300, 7800, 9300],
          distance: [0, 5000, 10000, 21100, 25000],
          heartrate: [145, 160, 168, 172, 165],
        }),
      }),
    ]);

    assert.equal(
      metrics.best_efforts.fastest_recent_5k_effort.activity_id,
      "stream-race",
    );
    assert.equal(metrics.best_efforts.fastest_recent_5k_effort.source_method, "stream_best_effort");
    assert.equal(metrics.best_efforts.fastest_recent_5k_effort.time_seconds, 1500);
    assert.equal(metrics.best_efforts.fastest_recent_5k_effort.detection_confidence, "medium");
    assert.equal(
      metrics.best_efforts.fastest_recent_5k_effort.effort_classification,
      "race_or_time_trial",
    );
    assert.equal(
      metrics.best_efforts.fastest_recent_5k_effort.usable_as,
      "race_estimate_anchor",
    );
    assert.equal(metrics.best_efforts.fastest_recent_10k_effort.time_seconds, 3300);
    assert.equal(metrics.best_efforts.fastest_recent_hm_like_effort.source_method, "stream_best_effort");
    assert.equal(
      metrics.effort_classification_summary.possible_race_or_time_trial_count,
      1,
    );
  });

  it("uses activity-distance proxy best efforts when streams are unavailable", async () => {
    const { metrics } = await calculate([
      row({ id: "proxy-5k", distance_m: 5000, moving_time_sec: 1500 }),
      row({ id: "proxy-10k", distance_m: 10000, moving_time_sec: 3600 }),
      row({ id: "proxy-hm", distance_m: 21097, moving_time_sec: 8400 }),
    ]);

    assert.equal(metrics.best_efforts.fastest_recent_5k_effort.source_method, "activity_distance_proxy");
    assert.equal(metrics.best_efforts.fastest_recent_10k_effort.source_method, "activity_distance_proxy");
    assert.equal(metrics.best_efforts.fastest_recent_hm_like_effort.source_method, "activity_distance_proxy");
    assert.equal(metrics.best_efforts.fastest_recent_hm_like_effort.activity_id, "proxy-hm");
  });

  it("keeps a fast observed 10K segment with low HR as a capability floor", async () => {
    const { metrics } = await calculate(
      [
        row({
          id: "controlled-10k",
          distance_m: 12000,
          moving_time_sec: 3900,
          has_heartrate: true,
          average_heart_rate: 145,
          raw_streams_json: rawStreams({
            time: [0, 320, 640, 960, 1280, 1600, 1920, 2240, 2560, 2880, 3200, 3520, 3840],
            distance: [0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 11000, 12000],
            heartrate: [140, 142, 144, 145, 146, 146, 147, 147, 148, 148, 149, 149, 150],
          }),
        }),
      ],
      {
        profile: physiology({
          max_heart_rate: 190,
        }),
      },
    );
    const segment = metrics.best_efforts.fastest_recent_10k_effort;

    assert.equal(segment.detection_confidence, "high");
    assert.equal(segment.effort_classification, "controlled_fast");
    assert.equal(segment.usable_as, "capability_floor");
    assert.equal(metrics.performance_anchor_candidates.length, 0);
    assert.equal(
      metrics.pace_estimates.threshold_pace_estimate.source_method,
      "strava_controlled_effort_floor",
    );
    assert.equal(
      metrics.pace_estimates.current_race_estimate.selected_marathon_estimate_seconds,
      null,
    );
    assert.equal(
      metrics.pace_estimates.current_race_estimate.estimate_basis,
      "insufficient_max_effort_evidence",
    );
  });

  it("uses high-HR observed segments as hard-workout threshold anchors", async () => {
    const { metrics } = await calculate(
      [
        row({
          id: "hard-10k",
          distance_m: 12000,
          moving_time_sec: 3900,
          has_heartrate: true,
          average_heart_rate: 168,
          max_heart_rate: 176,
          raw_streams_json: rawStreams({
            time: [0, 320, 640, 960, 1280, 1600, 1920, 2240, 2560, 2880, 3200, 3520, 3840],
            distance: [0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 11000, 12000],
            heartrate: [160, 164, 166, 167, 168, 168, 169, 170, 171, 172, 173, 174, 175],
          }),
        }),
      ],
      {
        profile: physiology({
          lactate_threshold_heart_rate: 170,
        }),
      },
    );
    const segment = metrics.best_efforts.fastest_recent_10k_effort;

    assert.equal(segment.effort_classification, "hard_workout");
    assert.equal(segment.usable_as, "threshold_anchor");
    assert.equal(
      metrics.pace_estimates.threshold_pace_estimate.source_method,
      "strava_hard_workout",
    );
    assert.equal(
      metrics.pace_estimates.current_race_estimate.estimate_basis,
      "hard_workout",
    );
  });

  it("uses complete manual HR zones to avoid treating Zone 2 efforts as max efforts", async () => {
    const zoneProfile = physiology({
      hr_zone_1_min: 95,
      hr_zone_1_max: 120,
      hr_zone_2_min: 121,
      hr_zone_2_max: 145,
      hr_zone_3_min: 146,
      hr_zone_3_max: 160,
      hr_zone_4_min: 161,
      hr_zone_4_max: 175,
      hr_zone_5_min: 176,
      hr_zone_5_max: 190,
    });
    const lowHr = await calculate(
      [
        row({
          id: "zone2-10k",
          distance_m: 10000,
          moving_time_sec: 3300,
          has_heartrate: true,
          average_heart_rate: 138,
          max_heart_rate: 145,
        }),
      ],
      {
        profile: zoneProfile,
      },
    );
    const highHr = await calculate(
      [
        row({
          id: "zone4-10k",
          distance_m: 10000,
          moving_time_sec: 3300,
          has_heartrate: true,
          average_heart_rate: 168,
          max_heart_rate: 174,
        }),
      ],
      {
        profile: zoneProfile,
      },
    );

    assert.equal(
      lowHr.metrics.best_efforts.fastest_recent_10k_effort.effort_classification,
      "easy_or_unknown",
    );
    assert.equal(
      lowHr.metrics.best_efforts.fastest_recent_10k_effort.usable_as,
      "capability_floor",
    );
    assert.equal(
      highHr.metrics.best_efforts.fastest_recent_10k_effort.effort_classification,
      "hard_workout",
    );
    assert.equal(
      highHr.metrics.best_efforts.fastest_recent_10k_effort.usable_as,
      "threshold_anchor",
    );
  });

  it("uses lactate-threshold HR when complete zones are unavailable", async () => {
    const { metrics } = await calculate(
      [
        row({
          id: "lthr-10k",
          distance_m: 10000,
          moving_time_sec: 3300,
          has_heartrate: true,
          average_heart_rate: 166,
          max_heart_rate: 174,
        }),
      ],
      {
        profile: physiology({
          lactate_threshold_heart_rate: 170,
        }),
      },
    );

    assert.equal(
      metrics.best_efforts.fastest_recent_10k_effort.effort_classification,
      "hard_workout",
    );
    assert.equal(
      metrics.best_efforts.fastest_recent_10k_effort.effort_confidence,
      "high",
    );
  });

  it("applies shared filtering for non-runs, invalid, short, suspicious, and duplicate rows", async () => {
    const { metrics } = await calculate([
      row({ id: "valid", distance_m: 5000, moving_time_sec: 1500 }),
      row({ id: "ride", sport_type: "Ride", activity_type: "Ride" }),
      row({ id: "missing-distance", distance_m: null }),
      row({ id: "short", distance_m: 900 }),
      row({ id: "too-fast", distance_m: 5000, moving_time_sec: 700 }),
      row({
        id: "duplicate",
        distance_m: 3000,
        updated_at: "2026-06-04T10:00:00.000Z",
      }),
      row({
        id: "duplicate",
        distance_m: 4000,
        updated_at: "2026-06-04T11:00:00.000Z",
      }),
    ]);

    assert.equal(metrics.included_activity_count, 2);
    assert.equal(
      metrics.warnings.some((warning) => warning.includes("short Strava")),
      true,
    );
    assert.equal(
      metrics.warnings.some((warning) => warning.includes("suspicious Strava")),
      true,
    );
    assert.equal(
      metrics.warnings.some((warning) => warning.includes("invalid/non-run")),
      true,
    );
    assert.equal(
      metrics.warnings.some((warning) => warning.includes("Duplicate Strava")),
      true,
    );
  });

  it("builds easy pace estimates from slower steady candidates and rejects sparse evidence", async () => {
    const sparse = await calculate([
      row({ id: "easy-1", distance_m: 6000, moving_time_sec: 2100 }),
      row({ id: "easy-2", distance_m: 7000, moving_time_sec: 2590 }),
    ]);
    const enough = await calculate([
      row({ id: "fast", distance_m: 5000, moving_time_sec: 1300, achievement_count: 1 }),
      row({ id: "easy-1", distance_m: 6000, moving_time_sec: 2100 }),
      row({ id: "easy-2", distance_m: 7000, moving_time_sec: 2590 }),
      row({ id: "easy-3", distance_m: 8000, moving_time_sec: 3040 }),
      row({ id: "easy-4", distance_m: 5000, moving_time_sec: 1950 }),
    ]);

    assert.equal(sparse.metrics.pace_estimates.easy_pace_estimate, null);
    assert.equal(enough.metrics.pace_estimates.easy_pace_estimate.candidate_count, 3);
    assert.equal(enough.metrics.pace_estimates.easy_pace_estimate.confidence, "low");
    assert.ok(
      enough.metrics.pace_estimates.easy_pace_estimate.easy_pace_seconds_per_km_median >= 350,
    );
  });

  it("prioritizes manual threshold pace before Strava fallbacks", async () => {
    const metrics10k = await calculate(
      [
        row({
          id: "stream-10k",
          distance_m: 10000,
          moving_time_sec: 3300,
          raw_streams_json: rawStreams({
            time: [0, 1650, 3300],
            distance: [0, 5000, 10000],
          }),
        }),
      ],
      {
        profile: {
          threshold_pace_sec_per_km: 345,
          max_heart_rate: null,
          hr_zone_3_min: null,
          hr_zone_3_max: null,
        },
      },
    );
    const metrics5k = await calculate([
      row({
        id: "proxy-5k",
        distance_m: 5000,
        moving_time_sec: 1500,
        achievement_count: 1,
      }),
    ]);
    const easyFallback = await calculate([
      row({ id: "easy-1", distance_m: 6000, moving_time_sec: 2100 }),
      row({ id: "easy-2", distance_m: 7000, moving_time_sec: 2590 }),
      row({ id: "easy-3", distance_m: 8000, moving_time_sec: 3040 }),
      row({ id: "easy-4", distance_m: 5000, moving_time_sec: 1950 }),
    ]);

    assert.equal(
      metrics10k.metrics.pace_estimates.threshold_pace_estimate.source_method,
      "manual_threshold_pace",
    );
    assert.equal(
      metrics10k.metrics.pace_estimates.threshold_pace_estimate.threshold_pace_seconds_per_km,
      345,
    );
    assert.equal(
      metrics5k.metrics.pace_estimates.threshold_pace_estimate.source_method,
      "strava_controlled_effort_floor",
    );
    assert.equal(metrics5k.metrics.pace_estimates.threshold_pace_estimate.confidence, "none");
    assert.equal(
      easyFallback.metrics.pace_estimates.threshold_pace_estimate.source_method,
      "easy_pace_fallback",
    );
  });

  it("calculates bounded race estimates and lowers confidence for low load quality", async () => {
    const { metrics } = await calculate(
      [
        row({
          id: "proxy-10k",
          distance_m: 10000,
          moving_time_sec: 3300,
          achievement_count: 1,
          has_heartrate: true,
          average_heart_rate: 172,
          max_heart_rate: 184,
        }),
      ],
      {
        profile: {
          threshold_pace_sec_per_km: null,
          max_heart_rate: 190,
          lactate_threshold_heart_rate: null,
          hr_zone_1_min: null,
          hr_zone_1_max: null,
          hr_zone_2_min: null,
          hr_zone_2_max: null,
          hr_zone_3_min: null,
          hr_zone_3_max: null,
          hr_zone_4_min: null,
          hr_zone_4_max: null,
          hr_zone_5_min: null,
          hr_zone_5_max: null,
        },
        trainingLoadMetrics: trainingLoad({
          aggregate_metrics: {
            data_quality: "low",
            training_consistency: 0.125,
            longest_run_distance_km_8w: 10,
          },
        }),
      },
    );
    const raceEstimate = metrics.pace_estimates.current_race_estimate;

    assert.equal(raceEstimate.selected_source_method, "strava_hard_workout");
    assert.equal(raceEstimate.estimate_basis, "hard_workout");
    assert.ok(raceEstimate.current_half_marathon_estimate_seconds > 0);
    assert.ok(raceEstimate.current_marathon_estimate_seconds > 0);
    assert.ok(raceEstimate.conservative_bound_seconds > raceEstimate.optimistic_bound_seconds);
    assert.equal(raceEstimate.confidence, "low");
  });

  it("calculates HR/stream availability, pace fade, and HR drift from streams", async () => {
    const { metrics } = await calculate([
      row({
        id: "long-stream",
        distance_m: 12000,
        moving_time_sec: 4500,
        has_heartrate: true,
        average_heart_rate: 150,
        raw_streams_json: rawStreams({
          time: [0, 1000, 2200, 4500],
          distance: [0, 3000, 6000, 12000],
          heartrate: [130, 138, 150, 160],
          velocitySmooth: [3.2, 3.1, 2.8, 2.6],
        }),
      }),
    ]);

    assert.equal(metrics.effort_classification_summary.hr_activity_count, 1);
    assert.equal(metrics.effort_classification_summary.hr_stream_activity_count, 1);
    assert.equal(metrics.effort_classification_summary.stream_activity_count, 1);
    assert.equal(metrics.effort_classification_summary.velocity_stream_activity_count, 1);
    assert.equal(metrics.durability_indicators.pace_fade_activity_count, 1);
    assert.equal(metrics.durability_indicators.hr_drift_activity_count, 1);
    assert.ok(metrics.durability_indicators.worst_pace_fade_percent > 0);
    assert.ok(metrics.durability_indicators.worst_hr_drift_percent > 0);
  });

  it("does not classify hard efforts from activity names alone", async () => {
    const { metrics } = await calculate([
      row({
        id: "name-only",
        activity_name: "Local race",
        distance_m: 6000,
        moving_time_sec: 2400,
      }),
    ]);

    assert.equal(
      metrics.effort_classification_summary.hard_effort_candidates[0]
        .effort_classification,
      "controlled_fast",
    );
    assert.equal(
      metrics.effort_classification_summary.hard_effort_candidates[0]
        .effort_confidence,
      "low",
    );
    assert.equal(
      metrics.effort_classification_summary.possible_race_or_time_trial_count,
      0,
    );
    assert.equal(metrics.performance_anchor_candidates.length, 0);
  });

  it("assigns marathon and half-marathon durability ratings from load context", async () => {
    const high = await calculate(
      [row({ id: "long-24", distance_m: 24000, moving_time_sec: 7200 })],
      {
        trainingLoadMetrics: trainingLoad({
          aggregate_metrics: {
            longest_run_distance_km_8w: 24,
            training_consistency: 0.75,
            long_run_share_of_weekly_volume_avg: 0.45,
            data_quality: "high",
          },
        }),
      },
    );
    const low = await calculate(
      [row({ id: "short-only", distance_m: 5000, moving_time_sec: 1800 })],
      {
        trainingLoadMetrics: trainingLoad({
          aggregate_metrics: {
            longest_run_distance_km_8w: 5,
            training_consistency: 0.2,
            data_quality: "low",
          },
        }),
      },
    );

    assert.equal(high.metrics.durability_indicators.marathon_durability_rating, "high");
    assert.equal(high.metrics.durability_indicators.half_marathon_durability_rating, "high");
    assert.equal(low.metrics.durability_indicators.marathon_durability_rating, "low");
    assert.equal(low.metrics.durability_indicators.half_marathon_durability_rating, "low");
  });
});
