import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { refreshStravaActivityHistoryForUser } from "../lib/strava/activityHistory.ts";
import { StravaApiError } from "../lib/strava/client.ts";

const referenceDate = new Date("2026-06-04T12:00:00.000Z");

function connection(overrides = {}) {
  return {
    accessToken: "access-token",
    refreshToken: "refresh-token",
    tokenExpiresAt: "2030-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function activity(overrides = {}) {
  const id = overrides.id ?? "run-1";

  return {
    id,
    name: overrides.name ?? "Morning Run",
    sportType: overrides.sportType ?? "Run",
    activityType: overrides.activityType ?? "Run",
    startDate: overrides.startDate ?? "2026-05-18T11:00:00Z",
    startDateLocal: overrides.startDateLocal ?? "2026-05-18T07:00:00",
    timezone: overrides.timezone ?? "(GMT-05:00) America/Toronto",
    distanceM: overrides.distanceM ?? 8000,
    movingTimeSec: overrides.movingTimeSec ?? 2400,
    elapsedTimeSec: overrides.elapsedTimeSec ?? 2500,
    totalElevationGainM: overrides.totalElevationGainM ?? 42.5,
    averageHeartRate: overrides.averageHeartRate ?? 144.2,
    maxHeartRate: overrides.maxHeartRate ?? 172,
    hasHeartRate: overrides.hasHeartRate ?? true,
    averageCadence: overrides.averageCadence ?? 86.4,
    achievementCount: overrides.achievementCount ?? 2,
    kudosCount: overrides.kudosCount ?? 5,
    sufferScore: overrides.sufferScore ?? 35,
    workoutType: overrides.workoutType ?? 3,
    gearId: overrides.gearId ?? "g123",
    rawSummary: {
      id,
      sport_type: overrides.sportType ?? "Run",
      raw: "summary",
    },
    ...overrides,
  };
}

function detailFor(summary, overrides = {}) {
  return {
    ...summary,
    averageSpeedMps: 3.33,
    maxSpeedMps: 5.1,
    perceivedExertion: 8,
    averageWatts: 260,
    maxWatts: 420,
    weightedAverageWatts: 278,
    deviceWatts: true,
    splitsMetric: [],
    laps: [],
    bestEfforts: [],
    rawDetail: {
      id: summary.id,
      include_all_efforts: true,
      raw: "detail",
    },
    ...overrides,
  };
}

function streamsFor(activityId) {
  return {
    time: [0, 60, 120],
    distance: [0, 250, 500],
    heartrate: [130, 145, 158],
    watts: [220, 260, 280],
    velocitySmooth: [3.8, 4.1, 4.2],
    altitude: [100, 105, 110],
    gradeSmooth: [0, 1.5, -0.5],
    cadence: [82, 85, 86],
    moving: [true, true, true],
    rawStreams: {
      id: activityId,
      heartrate: { data: [130, 145, 158] },
      raw: "streams",
    },
  };
}

describe("Strava raw activity history", () => {
  it("returns a nonfatal disconnected summary", async () => {
    const summary = await refreshStravaActivityHistoryForUser({
      userId: "user-1",
      supabase: {},
      privateSupabase: {},
      referenceDate,
      dependencies: {
        fetchConnection: async () => null,
      },
    });

    assert.equal(summary.ok, true);
    assert.equal(summary.connected, false);
    assert.equal(summary.lookback_days, 56);
    assert.equal(summary.fetched_summary_count, 0);
    assert.match(summary.warnings[0], /Connect Strava/);
  });

  it("fetches 56-day paginated raw run history without creating workout log links", async () => {
    const fetchCalls = [];
    const detailCalls = [];
    const streamCalls = [];
    const savedRows = [];
    const rides = Array.from({ length: 98 }, (_, index) =>
      activity({
        id: `ride-${index}`,
        sportType: "Ride",
        activityType: "Ride",
      }),
    );
    const existingRun = activity({ id: "run-existing" });
    const oldRun = activity({
      id: "old-run",
      startDate: "2026-04-01T11:00:00Z",
      startDateLocal: "2026-04-01T07:00:00",
    });
    const newTrailRun = activity({
      id: "trail-new",
      name: "Trail Run",
      sportType: "TrailRun",
      activityType: "Run",
      distanceM: 10000,
      movingTimeSec: 3600,
    });
    const virtualRun = activity({
      id: "virtual-run",
      sportType: "VirtualRun",
      activityType: "Run",
    });

    const summary = await refreshStravaActivityHistoryForUser({
      userId: "user-1",
      supabase: {},
      privateSupabase: {},
      referenceDate,
      dependencies: {
        fetchConnection: async () => connection(),
        fetchRecentActivities: async (input) => {
          fetchCalls.push(input);

          if (input.page === 1) {
            return [...rides, existingRun, oldRun];
          }

          return [newTrailRun, virtualRun, existingRun];
        },
        fetchExistingActivityIds: async (_supabase, input) => {
          assert.deepEqual(input.stravaActivityIds, ["run-existing", "trail-new"]);

          return new Set(["run-existing"]);
        },
        fetchActivityDetail: async (input) => {
          detailCalls.push(input);

          if (input.activityId === "trail-new") {
            throw new StravaApiError({
              status: 500,
              responseBody: "detail failed",
            });
          }

          return detailFor(existingRun);
        },
        fetchActivityStreams: async (input) => {
          streamCalls.push(input);

          if (input.activityId === "run-existing") {
            throw new Error("streams failed");
          }

          return streamsFor(input.activityId);
        },
        saveActivityHistory: async (_supabase, row) => {
          savedRows.push(row);
        },
      },
    });

    const expectedAfterEpochSeconds = Math.floor(
      (referenceDate.getTime() - 56 * 24 * 60 * 60 * 1000) / 1000,
    );

    assert.deepEqual(
      fetchCalls.map((call) => call.page),
      [1, 2],
    );
    assert.equal(fetchCalls[0].afterEpochSeconds, expectedAfterEpochSeconds);
    assert.equal(fetchCalls[0].perPage, 100);
    assert.equal(summary.fetched_summary_count, 103);
    assert.equal(summary.running_activity_count, 2);
    assert.equal(summary.updated_existing_count, 1);
    assert.equal(summary.imported_new_count, 1);
    assert.equal(summary.skipped_non_run_count, 100);
    assert.equal(summary.skipped_duplicate_count, 1);
    assert.equal(summary.detail_fetched_count, 1);
    assert.equal(summary.detail_failed_count, 1);
    assert.equal(summary.streams_fetched_count, 1);
    assert.equal(summary.streams_failed_count, 1);
    assert.equal(summary.last_refreshed_at, referenceDate.toISOString());
    assert.equal(detailCalls[0].includeAllEfforts, true);
    assert.deepEqual(streamCalls[0].keys, [
      "time",
      "distance",
      "heartrate",
      "velocity_smooth",
      "altitude",
      "grade_smooth",
      "cadence",
      "watts",
      "moving",
    ]);
    assert.equal(savedRows.length, 2);
    assert.equal(savedRows[0].strava_activity_id, "run-existing");
    assert.equal(savedRows[0].average_pace_sec_per_km, 300);
    assert.equal(savedRows[0].raw_detail_json.raw, "detail");
    assert.equal(savedRows[0].raw_streams_json, null);
    assert.equal(savedRows[0].detail_fetch_status, "fetched");
    assert.equal(savedRows[0].streams_fetch_status, "failed");
    assert.equal(savedRows[0].average_watts, 260);
    assert.equal(savedRows[0].weighted_average_watts, 278);
    assert.equal(savedRows[0].max_watts, 420);
    assert.equal(savedRows[0].device_watts, true);
    assert.equal(savedRows[0].perceived_exertion, 8);
    assert.equal(savedRows[1].strava_activity_id, "trail-new");
    assert.equal(savedRows[1].detail_fetch_status, "failed");
    assert.equal(savedRows[1].streams_fetch_status, "fetched");
    assert.equal(savedRows[1].raw_detail_json, null);
    assert.equal(savedRows[1].raw_streams_json.raw, "streams");
    assert.equal("logged_workout_id" in savedRows[0], false);
    assert.equal("planned_workout_id" in savedRows[0], false);
    assert.ok(
      summary.warnings.some((warning) =>
        warning.includes("Could not fetch Strava detail for activity trail-new"),
      ),
    );
    assert.ok(
      summary.warnings.some((warning) =>
        warning.includes("Could not fetch Strava streams for activity run-existing"),
      ),
    );
  });

  it("keeps Block 6 schema additive and preserves Strava activity RLS", async () => {
    const [migration, rlsMigration] = await Promise.all([
      readFile(
        new URL(
          "../supabase/migrations/20260604111457_block_6_strava_raw_activity_capture.sql",
          import.meta.url,
        ),
        "utf8",
      ),
      readFile(
        new URL(
          "../supabase/migrations/20260519113613_milestone_7_strava_import_foundation.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    ]);

    assert.equal(migration.includes("alter table public.strava_activities"), true);
    assert.equal(migration.includes("add column if not exists raw_detail_json"), true);
    assert.equal(migration.includes("add column if not exists raw_streams_json"), true);
    assert.equal(migration.includes("detail_fetch_status in"), true);
    assert.equal(migration.includes("streams_fetch_status in"), true);
    assert.equal(migration.includes("source = 'strava'"), true);
    assert.equal(migration.includes("jsonb_typeof(raw_detail_json) = 'object'"), true);
    assert.equal(migration.includes("average_pace_sec_per_km > 0"), true);
    assert.equal(
      rlsMigration.includes("alter table public.strava_activities enable row level security"),
      true,
    );
    assert.equal(
      rlsMigration.includes("grant select, insert, update, delete"),
      true,
    );
    assert.equal(
      rlsMigration.includes("using ((select auth.uid()) is not null and (select auth.uid()) = user_id)"),
      true,
    );
  });
});
