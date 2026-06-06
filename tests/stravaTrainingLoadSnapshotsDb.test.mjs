import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import {
  fetchLatestStravaTrainingLoadSnapshot,
  saveStravaTrainingLoadSnapshot,
  snapshotToStravaTrainingLoadMetrics,
} from "../lib/db/stravaTrainingLoadSnapshots.ts";

function snapshot(overrides = {}) {
  return {
    id: "snapshot-1",
    user_id: "user-1",
    profile_id: "profile-1",
    reference_date: "2026-06-04T12:00:00.000Z",
    lookback_days: 56,
    window_start: "2026-04-10",
    window_end: "2026-06-04",
    included_activity_count: 1,
    excluded_short_run_count: 0,
    excluded_invalid_activity_count: 0,
    suspicious_activity_count: 0,
    weekly_summaries_json: [],
    aggregate_metrics_json: {
      total_runs_8w: 1,
      total_distance_km_8w: 5,
      total_moving_time_seconds_8w: 1500,
      average_runs_per_week: 0.125,
      weekly_km_by_week: [0, 0, 0, 0, 0, 5, 0, 0],
      average_weekly_km: 0.625,
      median_weekly_km: 0,
      max_weekly_km: 5,
      min_weekly_km: 0,
      min_nonzero_weekly_km: 5,
      completed_weeks: 1,
      training_consistency: 0.125,
      average_weekly_time_seconds: 187.5,
      max_weekly_time_seconds: 1500,
      longest_run_distance_km_8w: 5,
      longest_run_duration_seconds_8w: 1500,
      longest_run_activity_id: "run-1",
      average_long_run_distance_km: 5,
      median_long_run_distance_km: 5,
      long_run_share_of_weekly_volume_avg: 1,
      long_run_share_of_weekly_volume_max: 1,
      average_weekly_elevation_gain_meters: 0,
      recent_ramp_ratio: null,
      recent_ramp_category: "unknown",
      load_trend_direction: "insufficient_data",
      data_quality: "low",
    },
    data_quality: "low",
    warnings_json: ["Strava training-load data quality is low."],
    created_at: "2026-06-04T12:00:00.000Z",
    updated_at: "2026-06-04T12:00:00.000Z",
    ...overrides,
  };
}

describe("Strava training-load snapshot DB helpers", () => {
  it("upserts a snapshot by user, profile, reference date, and lookback", async () => {
    const state = {
      table: null,
      payload: null,
      options: null,
    };
    const savedSnapshot = snapshot();
    const supabase = {
      from(table) {
        state.table = table;

        return {
          upsert(payload, options) {
            state.payload = payload;
            state.options = options;

            return {
              select() {
                return {
                  async single() {
                    return { data: savedSnapshot, error: null };
                  },
                };
              },
            };
          },
        };
      },
    };

    const result = await saveStravaTrainingLoadSnapshot(supabase, {
      user_id: "user-1",
      profile_id: "profile-1",
      reference_date: "2026-06-04T12:00:00.000Z",
      lookback_days: 56,
      window_start: "2026-04-10",
      window_end: "2026-06-04",
      included_activity_count: 1,
      excluded_short_run_count: 0,
      excluded_invalid_activity_count: 0,
      suspicious_activity_count: 0,
      weekly_summaries_json: [],
      aggregate_metrics_json: savedSnapshot.aggregate_metrics_json,
      data_quality: "low",
      warnings_json: ["Strava training-load data quality is low."],
    });

    assert.equal(state.table, "strava_training_load_snapshots");
    assert.deepEqual(state.options, {
      onConflict: "user_id,profile_id,reference_date,lookback_days",
    });
    assert.equal(state.payload.user_id, "user-1");
    assert.equal(state.payload.profile_id, "profile-1");
    assert.equal(result.id, "snapshot-1");
  });

  it("reads the latest user-owned snapshot and maps it to metrics", async () => {
    const state = {
      table: null,
      filters: [],
      order: null,
      limit: null,
    };
    const latestSnapshot = snapshot();
    const chain = {
      select() {
        return chain;
      },
      eq(column, value) {
        state.filters.push([column, value]);
        return chain;
      },
      order(column, options) {
        state.order = [column, options];
        return chain;
      },
      limit(value) {
        state.limit = value;
        return chain;
      },
      async maybeSingle() {
        return { data: latestSnapshot, error: null };
      },
    };
    const supabase = {
      from(table) {
        state.table = table;

        return chain;
      },
    };

    const result = await fetchLatestStravaTrainingLoadSnapshot(supabase, {
      userId: "user-1",
      profileId: "profile-1",
    });
    const metrics = snapshotToStravaTrainingLoadMetrics(result);

    assert.equal(state.table, "strava_training_load_snapshots");
    assert.deepEqual(state.filters, [
      ["user_id", "user-1"],
      ["profile_id", "profile-1"],
    ]);
    assert.deepEqual(state.order, ["reference_date", { ascending: false }]);
    assert.equal(state.limit, 1);
    assert.equal(metrics.has_data, true);
    assert.equal(metrics.included_activity_count, 1);
    assert.equal(metrics.aggregate_metrics.data_quality, "low");
    assert.deepEqual(metrics.warnings, [
      "Strava training-load data quality is low.",
    ]);
  });

  it("creates a safe snapshot table migration with RLS and JSON constraints", async () => {
    const migration = await readFile(
      new URL(
        "../supabase/migrations/20260604114310_block_7_strava_training_load_snapshots.sql",
        import.meta.url,
      ),
      "utf8",
    );

    assert.equal(
      migration.includes("create table if not exists public.strava_training_load_snapshots"),
      true,
    );
    assert.equal(migration.includes("weekly_summaries_json jsonb"), true);
    assert.equal(migration.includes("aggregate_metrics_json jsonb"), true);
    assert.equal(migration.includes("warnings_json jsonb"), true);
    assert.equal(
      migration.includes("strava_training_load_snapshots_reference_key"),
      true,
    );
    assert.equal(
      migration.includes("alter table public.strava_training_load_snapshots enable row level security"),
      true,
    );
    assert.equal(
      migration.includes("Users can view their own Strava training load snapshots."),
      true,
    );
    assert.equal(
      migration.includes("profiles.user_id = (select auth.uid())"),
      true,
    );
    assert.equal(migration.includes("jsonb_typeof(weekly_summaries_json) = 'array'"), true);
    assert.equal(migration.includes("jsonb_typeof(aggregate_metrics_json) = 'object'"), true);
    assert.equal(migration.includes("data_quality in ('none', 'low', 'medium', 'high')"), true);
  });
});
