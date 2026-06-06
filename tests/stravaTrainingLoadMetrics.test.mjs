import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { calculateStravaTrainingLoadMetrics } from "../lib/strava/trainingLoadMetrics.ts";

const referenceDate = new Date("2026-06-04T12:00:00.000Z");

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
      : 5000,
    moving_time_sec: Object.hasOwn(overrides, "moving_time_sec")
      ? overrides.moving_time_sec
      : 1500,
    elapsed_time_sec: Object.hasOwn(overrides, "elapsed_time_sec")
      ? overrides.elapsed_time_sec
      : 1600,
    total_elevation_gain_m: Object.hasOwn(overrides, "total_elevation_gain_m")
      ? overrides.total_elevation_gain_m
      : 20,
    average_heart_rate: Object.hasOwn(overrides, "average_heart_rate")
      ? overrides.average_heart_rate
      : null,
    max_heart_rate: Object.hasOwn(overrides, "max_heart_rate")
      ? overrides.max_heart_rate
      : null,
    has_heartrate: Object.hasOwn(overrides, "has_heartrate")
      ? overrides.has_heartrate
      : false,
    fetched_at: Object.hasOwn(overrides, "fetched_at")
      ? overrides.fetched_at
      : "2026-06-04T12:00:00.000Z",
    created_at: Object.hasOwn(overrides, "created_at")
      ? overrides.created_at
      : "2026-06-04T12:00:00.000Z",
    updated_at: Object.hasOwn(overrides, "updated_at")
      ? overrides.updated_at
      : "2026-06-04T12:00:00.000Z",
    ...Object.fromEntries(
      Object.entries(overrides).filter(([key]) => key !== "id" && key !== "localDate"),
    ),
  };
}

async function calculate(rows, overrides = {}) {
  const calls = [];
  const metrics = await calculateStravaTrainingLoadMetrics("user-1", {
    supabase: {},
    referenceDate,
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

function assertApprox(actual, expected, tolerance = 0.000001) {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${actual} to be within ${tolerance} of ${expected}`,
  );
}

describe("Strava training-load metrics", () => {
  it("returns empty 8-week metrics when no stored Strava runs exist", async () => {
    const { metrics, calls } = await calculate([]);

    assert.equal(metrics.lookback_days, 56);
    assert.equal(metrics.window_start, "2026-04-10");
    assert.equal(metrics.window_end, "2026-06-04");
    assert.equal(metrics.weekly_summaries.length, 8);
    assert.equal(metrics.weekly_summaries[0].week_index, 1);
    assert.equal(metrics.weekly_summaries[0].week_start_date, "2026-04-10");
    assert.equal(metrics.weekly_summaries[0].week_end_date, "2026-04-16");
    assert.equal(metrics.weekly_summaries[7].week_index, 8);
    assert.equal(metrics.weekly_summaries[7].week_start_date, "2026-05-29");
    assert.equal(metrics.weekly_summaries[7].week_end_date, "2026-06-04");
    assert.equal(metrics.included_activity_count, 0);
    assert.equal(metrics.aggregate_metrics.data_quality, "none");
    assert.equal(metrics.aggregate_metrics.recent_ramp_ratio, null);
    assert.equal(metrics.aggregate_metrics.recent_ramp_category, "unknown");
    assert.deepEqual(
      metrics.aggregate_metrics.weekly_km_by_week,
      [0, 0, 0, 0, 0, 0, 0, 0],
    );
    assert.equal(
      metrics.warnings.some((warning) => warning.includes("No valid Strava runs")),
      true,
    );
    assert.deepEqual(calls[0], {
      userId: "user-1",
      windowStartIso: "2026-04-09T00:00:00.000Z",
      windowEndIso: "2026-06-06T00:00:00.000Z",
    });
  });

  it("groups local dates into exactly 8 rolling buckets without double-counting boundaries", async () => {
    const { metrics } = await calculate([
      row({ id: "too-old", localDate: "2026-04-09", distance_m: 5000 }),
      row({ id: "w1-a", localDate: "2026-04-10", distance_m: 5000 }),
      row({ id: "w1-b", localDate: "2026-04-16", distance_m: 6000 }),
      row({ id: "w2-a", localDate: "2026-04-17", distance_m: 7000 }),
      row({ id: "w8-a", localDate: "2026-05-29", distance_m: 8000 }),
      row({ id: "w8-b", localDate: "2026-06-04", distance_m: 9000 }),
      row({ id: "too-new", localDate: "2026-06-05", distance_m: 5000 }),
    ]);

    assert.deepEqual(
      metrics.weekly_summaries.map((week) => week.run_count),
      [2, 1, 0, 0, 0, 0, 0, 2],
    );
    assert.deepEqual(metrics.weekly_summaries[0].activity_ids, ["w1-a", "w1-b"]);
    assert.deepEqual(metrics.weekly_summaries[1].activity_ids, ["w2-a"]);
    assert.deepEqual(metrics.weekly_summaries[7].activity_ids, ["w8-a", "w8-b"]);
    assert.equal(metrics.included_activity_count, 5);
  });

  it("excludes non-runs, invalid rows, short runs, suspicious paces, and duplicate stale rows", async () => {
    const { metrics } = await calculate([
      row({ id: "valid", localDate: "2026-05-18", distance_m: 5000 }),
      row({
        id: "ride",
        localDate: "2026-05-18",
        sport_type: "Ride",
        activity_type: "Ride",
      }),
      row({ id: "missing-distance", localDate: "2026-05-18", distance_m: null }),
      row({ id: "zero-distance", localDate: "2026-05-18", distance_m: 0 }),
      row({ id: "missing-moving", localDate: "2026-05-18", moving_time_sec: null }),
      row({ id: "short", localDate: "2026-05-18", distance_m: 900 }),
      row({
        id: "too-fast",
        localDate: "2026-05-18",
        distance_m: 5000,
        moving_time_sec: 700,
      }),
      row({
        id: "too-slow",
        localDate: "2026-05-18",
        distance_m: 1000,
        moving_time_sec: 1000,
      }),
      row({
        id: "duplicate",
        localDate: "2026-05-18",
        distance_m: 3000,
        updated_at: "2026-06-04T10:00:00.000Z",
      }),
      row({
        id: "duplicate",
        localDate: "2026-05-18",
        distance_m: 4000,
        updated_at: "2026-06-04T11:00:00.000Z",
      }),
    ]);

    assert.equal(metrics.included_activity_count, 2);
    assert.equal(metrics.excluded_invalid_activity_count, 4);
    assert.equal(metrics.excluded_short_run_count, 1);
    assert.equal(metrics.suspicious_activity_count, 2);
    assert.deepEqual(metrics.weekly_summaries[5].activity_ids, [
      "valid",
      "duplicate",
    ]);
    assertApprox(metrics.weekly_summaries[5].total_distance_km, 9);
    assert.equal(
      metrics.warnings.some((warning) => warning.includes("Duplicate Strava")),
      true,
    );
  });

  it("calculates weekly and aggregate load metrics from included runs", async () => {
    const { metrics } = await calculate([
      row({
        id: "w1-5k",
        localDate: "2026-04-10",
        distance_m: "5000",
        moving_time_sec: 1500,
        elapsed_time_sec: 1600,
        total_elevation_gain_m: 10,
        has_heartrate: true,
      }),
      row({
        id: "w1-10k",
        localDate: "2026-04-16",
        distance_m: 10000,
        moving_time_sec: 3600,
        elapsed_time_sec: 3800,
        total_elevation_gain_m: null,
      }),
      row({
        id: "w2-20k",
        localDate: "2026-04-17",
        distance_m: 20000,
        moving_time_sec: 7200,
        total_elevation_gain_m: 100,
      }),
      row({ id: "w4-8k", localDate: "2026-05-01", distance_m: 8000, moving_time_sec: 2400, total_elevation_gain_m: 50 }),
      row({ id: "w5-16k", localDate: "2026-05-08", distance_m: 16000, moving_time_sec: 4800, total_elevation_gain_m: 0 }),
      row({ id: "w6-16k", localDate: "2026-05-15", distance_m: 16000, moving_time_sec: 4800, total_elevation_gain_m: 0 }),
      row({ id: "w7-20k", localDate: "2026-05-22", distance_m: 20000, moving_time_sec: 6000, total_elevation_gain_m: 0 }),
      row({ id: "w8-24k", localDate: "2026-05-29", distance_m: 24000, moving_time_sec: 7200, total_elevation_gain_m: 0 }),
    ]);
    const week1 = metrics.weekly_summaries[0];
    const aggregate = metrics.aggregate_metrics;

    assert.equal(week1.run_count, 2);
    assertApprox(week1.total_distance_km, 15);
    assert.equal(week1.total_moving_time_seconds, 5100);
    assert.equal(week1.total_elapsed_time_seconds, 5400);
    assertApprox(week1.average_pace_seconds_per_km, 340);
    assert.equal(week1.longest_run_distance_km, 10);
    assert.equal(week1.longest_run_duration_seconds, 3600);
    assert.equal(week1.long_run_activity_id, "w1-10k");
    assert.equal(week1.elevation_gain_meters, 10);
    assert.equal(week1.elevation_data_missing_count, 1);
    assert.equal(week1.has_hr_data_count, 1);
    assert.deepEqual(aggregate.weekly_km_by_week, [15, 20, 0, 8, 16, 16, 20, 24]);
    assert.equal(aggregate.total_runs_8w, 8);
    assertApprox(aggregate.total_distance_km_8w, 119);
    assert.equal(aggregate.total_moving_time_seconds_8w, 37500);
    assertApprox(aggregate.average_runs_per_week, 1);
    assertApprox(aggregate.average_weekly_km, 14.875);
    assertApprox(aggregate.median_weekly_km, 16);
    assert.equal(aggregate.max_weekly_km, 24);
    assert.equal(aggregate.min_weekly_km, 0);
    assert.equal(aggregate.min_nonzero_weekly_km, 8);
    assert.equal(aggregate.completed_weeks, 7);
    assertApprox(aggregate.training_consistency, 0.875);
    assertApprox(aggregate.average_weekly_time_seconds, 4687.5);
    assert.equal(aggregate.max_weekly_time_seconds, 7200);
    assert.equal(aggregate.longest_run_distance_km_8w, 24);
    assert.equal(aggregate.longest_run_duration_seconds_8w, 7200);
    assert.equal(aggregate.longest_run_activity_id, "w8-24k");
    assertApprox(aggregate.average_long_run_distance_km, 114 / 7);
    assert.equal(aggregate.median_long_run_distance_km, 16);
    assertApprox(aggregate.long_run_share_of_weekly_volume_avg, (10 / 15 + 6) / 7);
    assert.equal(aggregate.long_run_share_of_weekly_volume_max, 1);
    assertApprox(aggregate.average_weekly_elevation_gain_meters, 20);
    assertApprox(aggregate.recent_ramp_ratio, 22 / 12.5);
    assert.equal(aggregate.recent_ramp_category, "high_ramp");
    assert.equal(aggregate.load_trend_direction, "up");
    assert.equal(aggregate.data_quality, "medium");
  });

  it("assigns low and high data-quality labels", async () => {
    const low = await calculate([
      row({ id: "one-run", localDate: "2026-05-18" }),
    ]);
    const highRows = [];

    for (let week = 0; week < 6; week += 1) {
      const date = new Date("2026-04-10T00:00:00.000Z");
      date.setUTCDate(date.getUTCDate() + week * 7);

      for (let run = 0; run < 2; run += 1) {
        highRows.push(
          row({
            id: `high-${week}-${run}`,
            localDate: date.toISOString().slice(0, 10),
            distance_m: 5000,
          }),
        );
      }
    }

    const high = await calculate(highRows);

    assert.equal(low.metrics.aggregate_metrics.data_quality, "low");
    assert.equal(high.metrics.aggregate_metrics.data_quality, "high");
  });
});
