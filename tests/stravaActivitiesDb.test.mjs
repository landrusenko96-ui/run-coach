import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  saveStravaActivityHistory,
  updateStravaActivityRawSummary,
} from "../lib/db/stravaActivities.ts";

function createMockSupabaseUpdate() {
  const state = {
    table: null,
    updatePayload: null,
    eqCalls: [],
  };
  const chain = {
    update(payload) {
      state.updatePayload = payload;
      return chain;
    },
    eq(column, value) {
      state.eqCalls.push([column, value]);

      if (state.eqCalls.length === 2) {
        return Promise.resolve({ error: null });
      }

      return chain;
    },
  };

  return {
    state,
    supabase: {
      from(table) {
        state.table = table;
        return chain;
      },
    },
  };
}

describe("Strava activities DB helpers", () => {
  it("updates only raw summary evidence for an existing Strava audit row", async () => {
    const mock = createMockSupabaseUpdate();
    const rawSummaryJson = {
      summary: { id: "activity-1" },
      detail: { detailed: true },
      streams: { heartrate: { data: [130, 140] } },
      evidence: { classificationHint: "controlled" },
    };

    await updateStravaActivityRawSummary(mock.supabase, {
      userId: "user-1",
      stravaActivityId: "activity-1",
      rawSummaryJson,
    });

    assert.equal(mock.state.table, "strava_activities");
    assert.deepEqual(mock.state.updatePayload, {
      raw_summary_json: rawSummaryJson,
    });
    assert.deepEqual(mock.state.eqCalls, [
      ["user_id", "user-1"],
      ["strava_activity_id", "activity-1"],
    ]);
    assert.equal("logged_workout_id" in mock.state.updatePayload, false);
    assert.equal("planned_workout_id" in mock.state.updatePayload, false);
  });

  it("upserts raw Strava history by user and activity id without workout links", async () => {
    const state = {
      table: null,
      payload: null,
      options: null,
    };
    const supabase = {
      from(table) {
        state.table = table;

        return {
          async upsert(payload, options) {
            state.payload = payload;
            state.options = options;

            return { error: null };
          },
        };
      },
    };

    await saveStravaActivityHistory(supabase, {
      user_id: "user-1",
      strava_activity_id: "activity-1",
      source: "strava",
      activity_name: "Morning Run",
      sport_type: "Run",
      activity_type: "Run",
      start_date: "2026-05-18T11:00:00Z",
      start_date_local: "2026-05-18T07:00:00",
      timezone: "(GMT-05:00) America/Toronto",
      distance_m: 8000,
      moving_time_sec: 2400,
      elapsed_time_sec: 2500,
      average_pace_sec_per_km: 300,
      total_elevation_gain_m: 42.5,
      average_heart_rate: 144.2,
      max_heart_rate: 172,
      has_heartrate: true,
      average_watts: 260,
      weighted_average_watts: 278,
      max_watts: 420,
      device_watts: true,
      average_cadence: 86.4,
      achievement_count: 2,
      kudos_count: 5,
      suffer_score: 35,
      perceived_exertion: 8,
      workout_type: 3,
      gear_id: "g123",
      raw_summary_json: { id: "activity-1" },
      raw_detail_json: { detail: true },
      raw_streams_json: { streams: true },
      detail_fetch_status: "fetched",
      streams_fetch_status: "fetched",
      fetched_at: "2026-06-04T12:00:00.000Z",
      detail_fetched_at: "2026-06-04T12:00:00.000Z",
      streams_fetched_at: "2026-06-04T12:00:00.000Z",
    });

    assert.equal(state.table, "strava_activities");
    assert.deepEqual(state.options, {
      onConflict: "user_id,strava_activity_id",
    });
    assert.equal(state.payload.strava_activity_id, "activity-1");
    assert.equal(state.payload.raw_detail_json.detail, true);
    assert.equal(state.payload.raw_streams_json.streams, true);
    assert.equal("logged_workout_id" in state.payload, false);
    assert.equal("planned_workout_id" in state.payload, false);
  });
});
