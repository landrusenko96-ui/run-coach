import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import {
  fetchLatestStravaPerformanceSnapshot,
  saveStravaPerformanceSnapshot,
  snapshotToStravaPerformanceMetrics,
} from "../lib/db/stravaPerformanceSnapshots.ts";

function snapshot(overrides = {}) {
  return {
    id: "snapshot-1",
    user_id: "user-1",
    profile_id: "profile-1",
    reference_date: "2026-06-05T12:00:00.000Z",
    lookback_days: 56,
    window_start: "2026-04-11",
    window_end: "2026-06-05",
    included_activity_count: 8,
    data_quality: "medium",
    confidence: "medium",
    performance_anchor_candidates_json: [],
    best_efforts_json: {
      fastest_recent_5k_effort: null,
      fastest_recent_10k_effort: null,
      fastest_recent_hm_like_effort: null,
      best_long_run_pace_10k_plus: null,
      best_long_run_pace_16k_plus: null,
      longest_run: null,
    },
    pace_estimates_json: {
      easy_pace_estimate: null,
      threshold_pace_estimate: {
        manual_context_threshold_pace_seconds_per_km: null,
        threshold_pace_seconds_per_km: null,
        threshold_pace_range_min: null,
        threshold_pace_range_max: null,
        source_method: "unavailable",
        confidence: "none",
        reasons: [],
      },
      current_race_estimate: {
        current_half_marathon_estimate_seconds: null,
        current_half_marathon_pace_seconds_per_km: null,
        current_marathon_estimate_seconds: null,
        current_marathon_pace_seconds_per_km: null,
        optimistic_bound_seconds: null,
        conservative_bound_seconds: null,
        selected_source_method: null,
        confidence: "none",
        anchor_estimates: [],
        warnings: [],
      },
    },
    durability_indicators_json: {
      average_pace_fade_percent_long_runs: null,
      worst_pace_fade_percent: null,
      pace_fade_activity_count: 0,
      average_hr_drift_percent: null,
      worst_hr_drift_percent: null,
      hr_drift_activity_count: 0,
      marathon_durability_rating: "unknown",
      half_marathon_durability_rating: "unknown",
      reasons: [],
    },
    effort_classification_summary_json: {
      hr_activity_count: 0,
      hr_activity_share: 0,
      hr_stream_activity_count: 0,
      hr_stream_share: 0,
      stream_activity_count: 0,
      stream_activity_share: 0,
      velocity_stream_activity_count: 0,
      velocity_stream_share: 0,
      hard_effort_candidates: [],
      possible_race_or_time_trial_count: 0,
      possible_hard_workout_count: 0,
      controlled_fast_run_count: 0,
      easy_or_unknown_count: 0,
    },
    warnings_json: [],
    created_at: "2026-06-05T12:00:00.000Z",
    updated_at: "2026-06-05T12:00:00.000Z",
    ...overrides,
  };
}

describe("Strava performance snapshot DB helpers", () => {
  it("upserts a performance snapshot by user, profile, reference date, and lookback", async () => {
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

    const result = await saveStravaPerformanceSnapshot(supabase, {
      user_id: "user-1",
      profile_id: "profile-1",
      reference_date: "2026-06-05T12:00:00.000Z",
      lookback_days: 56,
      window_start: "2026-04-11",
      window_end: "2026-06-05",
      included_activity_count: 8,
      data_quality: "medium",
      confidence: "medium",
      performance_anchor_candidates_json: [],
      best_efforts_json: savedSnapshot.best_efforts_json,
      pace_estimates_json: savedSnapshot.pace_estimates_json,
      durability_indicators_json: savedSnapshot.durability_indicators_json,
      effort_classification_summary_json:
        savedSnapshot.effort_classification_summary_json,
      warnings_json: [],
    });

    assert.equal(state.table, "strava_performance_metric_snapshots");
    assert.deepEqual(state.options, {
      onConflict: "user_id,profile_id,reference_date,lookback_days",
    });
    assert.equal(state.payload.confidence, "medium");
    assert.equal(result.id, "snapshot-1");
  });

  it("reads the latest performance snapshot and maps it to response metrics", async () => {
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

    const result = await fetchLatestStravaPerformanceSnapshot(supabase, {
      userId: "user-1",
      profileId: "profile-1",
    });
    const metrics = snapshotToStravaPerformanceMetrics(result);

    assert.equal(state.table, "strava_performance_metric_snapshots");
    assert.deepEqual(state.filters, [
      ["user_id", "user-1"],
      ["profile_id", "profile-1"],
    ]);
    assert.deepEqual(state.order, ["reference_date", { ascending: false }]);
    assert.equal(state.limit, 1);
    assert.equal(metrics.has_data, true);
    assert.equal(metrics.confidence, "medium");
    assert.equal(metrics.data_quality, "medium");
  });

  it("treats a missing performance snapshot table as no saved snapshot", async () => {
    const chain = {
      select() {
        return chain;
      },
      eq() {
        return chain;
      },
      order() {
        return chain;
      },
      limit() {
        return chain;
      },
      async maybeSingle() {
        return {
          data: null,
          error: {
            code: "PGRST205",
            message:
              "Could not find the table 'public.strava_performance_metric_snapshots' in the schema cache",
          },
        };
      },
    };
    const supabase = {
      from() {
        return chain;
      },
    };

    const result = await fetchLatestStravaPerformanceSnapshot(supabase, {
      userId: "user-1",
      profileId: "profile-1",
    });

    assert.equal(result, null);
  });

  it("creates a user-owned performance snapshot table migration", async () => {
    const migration = await readFile(
      new URL(
        "../supabase/migrations/20260605121348_block_8_strava_performance_metric_snapshots.sql",
        import.meta.url,
      ),
      "utf8",
    );

    assert.equal(
      migration.includes("create table if not exists public.strava_performance_metric_snapshots"),
      true,
    );
    assert.equal(
      migration.includes("performance_anchor_candidates_json jsonb"),
      true,
    );
    assert.equal(migration.includes("best_efforts_json jsonb"), true);
    assert.equal(migration.includes("pace_estimates_json jsonb"), true);
    assert.equal(migration.includes("durability_indicators_json jsonb"), true);
    assert.equal(
      migration.includes("effort_classification_summary_json jsonb"),
      true,
    );
    assert.equal(
      migration.includes("alter table public.strava_performance_metric_snapshots enable row level security"),
      true,
    );
    assert.equal(
      migration.includes("Users can view their own Strava performance snapshots."),
      true,
    );
    assert.equal(
      migration.includes("profiles.user_id = (select auth.uid())"),
      true,
    );
    assert.equal(
      migration.includes("confidence in ('none', 'low', 'medium', 'high')"),
      true,
    );
    assert.equal(
      migration.includes("jsonb_typeof(performance_anchor_candidates_json) = 'array'"),
      true,
    );
  });
});
