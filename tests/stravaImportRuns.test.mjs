import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildStravaLoggedWorkoutInput,
  findExactDatePlannedWorkoutMatch,
  importSingleStravaActivity,
  importStravaActivities,
  isSupportedStravaRun,
  isValidStravaRunActivity,
} from "../lib/strava/importRuns.ts";

const profile = {
  id: "profile-1",
};

const plannedWorkout = {
  id: "planned-1",
  training_plan_id: "plan-1",
  profile_id: "profile-1",
  race_goal_id: "race-goal-1",
  workout_date: "2026-05-18",
  workout_type: "easy",
  status: "planned",
  terrain: null,
};

function plannedWorkoutRow(overrides = {}) {
  return {
    ...plannedWorkout,
    ...overrides,
  };
}

function activity(overrides = {}) {
  return {
    id: "strava-1",
    name: "Morning Run",
    sportType: "Run",
    startDate: "2026-05-18T11:00:00Z",
    startDateLocal: "2026-05-18T07:00:00",
    distanceM: 5000,
    movingTimeSec: 1800,
    elapsedTimeSec: 1900,
    totalElevationGainM: 20,
    averageHeartRate: 140,
    maxHeartRate: 170,
    rawSummary: {
      id: "strava-1",
      sport_type: "Run",
    },
    ...overrides,
  };
}

function loggedWorkout(overrides = {}) {
  return {
    id: "logged-1",
    profile_id: "profile-1",
    race_goal_id: null,
    training_plan_id: null,
    planned_workout_id: null,
    workout_date: "2026-05-18",
    workout_type: "run",
    source: "strava",
    source_activity_id: "strava-1",
    distance_km: 5,
    duration_sec: 1800,
    avg_pace_sec_per_km: 360,
    avg_heart_rate: 140,
    max_heart_rate: 170,
    cadence: null,
    elevation_gain_m: 20,
    rpe: null,
    notes: "Imported from Strava: Morning Run",
    created_at: "2026-05-18T12:00:00.000Z",
    updated_at: "2026-05-18T12:00:00.000Z",
    ...overrides,
  };
}

function createImportDependencies(overrides = {}) {
  const calls = {
    savedLoggedWorkoutInputs: [],
    savedAuditRows: [],
  };

  return {
    calls,
    dependencies: {
      isDuplicate: async () => false,
      saveLoggedWorkout: async (input) => {
        calls.savedLoggedWorkoutInputs.push(input);

        return loggedWorkout({
          id: `logged-${input.source_activity_id}`,
          race_goal_id: input.race_goal_id,
          training_plan_id: input.training_plan_id,
          planned_workout_id: input.planned_workout_id,
          workout_date: input.workout_date,
          workout_type: input.workout_type,
          source: input.source,
          source_activity_id: input.source_activity_id,
          distance_km: input.distance_km,
          duration_sec: input.duration_sec,
          avg_pace_sec_per_km: input.avg_pace_sec_per_km,
          avg_heart_rate: input.avg_heart_rate,
          max_heart_rate: input.max_heart_rate,
        });
      },
      saveStravaActivity: async (input) => {
        calls.savedAuditRows.push(input);
      },
      ...overrides,
    },
  };
}

describe("Strava run import helpers", () => {
  it("imports Run, TrailRun, and VirtualRun sport types", () => {
    for (const sportType of ["Run", "TrailRun", "VirtualRun"]) {
      assert.equal(
        isSupportedStravaRun(activity({ sportType })),
        true,
        `${sportType} should be importable`,
      );
    }
  });

  it("does not import non-running Strava sport types", () => {
    for (const sportType of ["Ride", "Swim", "Walk", "Hike"]) {
      assert.equal(isSupportedStravaRun(activity({ sportType })), false);
    }
  });

  it("rejects Strava runs with missing or zero distance or moving time", () => {
    assert.equal(isValidStravaRunActivity(activity()), true);
    assert.equal(isValidStravaRunActivity(activity({ distanceM: 0 })), false);
    assert.equal(isValidStravaRunActivity(activity({ distanceM: null })), false);
    assert.equal(isValidStravaRunActivity(activity({ movingTimeSec: 0 })), false);
    assert.equal(
      isValidStravaRunActivity(activity({ movingTimeSec: null })),
      false,
    );
  });

  it("keeps the old exact-date planned-workout helper available for references", () => {
    const match = findExactDatePlannedWorkoutMatch({
      activity: activity(),
      plannedWorkouts: [
        plannedWorkoutRow({
          id: "planned-wrong-date",
          workout_date: "2026-05-17",
        }),
        plannedWorkout,
      ],
      loggedPlannedWorkoutIds: new Set(),
    });

    assert.equal(match?.id, "planned-1");

    const restMatch = findExactDatePlannedWorkoutMatch({
      activity: activity(),
      plannedWorkouts: [
        plannedWorkoutRow({
          id: "planned-rest",
          workout_type: "rest",
        }),
      ],
      loggedPlannedWorkoutIds: new Set(),
    });

    assert.equal(restMatch, null);
  });

  it("builds unlinked logged-workout input when no plan context is supplied", () => {
    const input = buildStravaLoggedWorkoutInput({
      activity: activity({
        sportType: "VirtualRun",
      }),
      profile,
    });

    assert.deepEqual(input, {
      profile_id: "profile-1",
      race_goal_id: null,
      training_plan_id: null,
      planned_workout_id: null,
      workout_date: "2026-05-18",
      workout_type: "treadmill_run",
      source: "strava",
      source_activity_id: "strava-1",
      distance_km: 5,
      duration_sec: 1800,
      avg_pace_sec_per_km: 360,
      avg_heart_rate: 140,
      max_heart_rate: 170,
      cadence: null,
      elevation_gain_m: 20,
      rpe: null,
      notes: "Imported from Strava: Morning Run",
    });
  });

  it("imports valid Strava runs as unlinked rows without scoring or adjustment", async () => {
    const { calls, dependencies } = createImportDependencies();

    const summary = await importStravaActivities({
      userId: "user-1",
      profile,
      activities: [
        activity({
          id: "morning-run",
          distanceM: 8200,
          movingTimeSec: 2657,
        }),
        activity({
          id: "easy-run",
          name: "Easy Run",
          startDate: "2026-05-19T11:00:00Z",
          startDateLocal: "2026-05-19T07:00:00",
          distanceM: 6000,
          movingTimeSec: 2088,
        }),
      ],
      dependencies,
    });

    assert.equal(summary.imported, 2);
    assert.equal(summary.linkedToPlanned, 0);
    assert.equal(summary.importedUnlinked, 2);
    assert.equal(summary.scored, 0);
    assert.equal(summary.adjusted, 0);
    assert.equal(calls.savedLoggedWorkoutInputs.length, 2);
    assert.equal(calls.savedLoggedWorkoutInputs[0].race_goal_id, null);
    assert.equal(calls.savedLoggedWorkoutInputs[0].training_plan_id, null);
    assert.equal(calls.savedLoggedWorkoutInputs[0].planned_workout_id, null);
    assert.deepEqual(summary.importedWorkouts, [
      {
        name: "Morning Run",
        date: "2026-05-18",
        distanceKm: 8.2,
        avgPaceSecPerKm: 324,
        matchStatus: "unlinked",
      },
      {
        name: "Easy Run",
        date: "2026-05-19",
        distanceKm: 6,
        avgPaceSecPerKm: 348,
        matchStatus: "unlinked",
      },
    ]);
    assert.deepEqual(
      summary.activityResults.map((result) => result.status),
      ["imported_unlinked", "imported_unlinked"],
    );
    assert.equal(calls.savedAuditRows.length, 2);
    assert.equal(calls.savedAuditRows[0].planned_workout_id, null);
  });

  it("deduplicates only by Strava activity identity", async () => {
    const { calls, dependencies } = createImportDependencies({
      isDuplicate: async (stravaActivityId) =>
        stravaActivityId === "already-imported",
    });

    const summary = await importStravaActivities({
      userId: "user-1",
      profile,
      activities: [
        activity({ id: "already-imported" }),
        activity({ id: "same-day-new-run" }),
      ],
      dependencies,
    });

    assert.equal(summary.imported, 1);
    assert.equal(summary.skippedDuplicates, 1);
    assert.equal(summary.skippedAlreadyLogged, 0);
    assert.equal(summary.skippedBeforePlanStart, 0);
    assert.equal(summary.skippedAfterPlanEnd, 0);
    assert.deepEqual(
      summary.activityResults.map((result) => result.status),
      ["skipped_duplicate", "imported_unlinked"],
    );
    assert.equal(calls.savedLoggedWorkoutInputs.length, 1);
    assert.equal(calls.savedAuditRows.length, 1);
  });

  it("skips non-runs and invalid runs without saving rows", async () => {
    const { calls, dependencies } = createImportDependencies();

    const summary = await importStravaActivities({
      userId: "user-1",
      profile,
      activities: [
        activity({ id: "ride-1", sportType: "Ride" }),
        activity({ id: "zero-distance", distanceM: 0 }),
      ],
      dependencies,
    });

    assert.equal(summary.imported, 0);
    assert.equal(summary.skippedNonRuns, 1);
    assert.equal(summary.skippedInvalid, 1);
    assert.equal(calls.savedLoggedWorkoutInputs.length, 0);
    assert.equal(calls.savedAuditRows.length, 0);
  });

  it("imports one already-fetched Strava activity through the shared path", async () => {
    const { dependencies } = createImportDependencies();

    const result = await importSingleStravaActivity({
      userId: "user-1",
      profile,
      activity: activity({ id: "single-run" }),
      dependencies,
    });

    assert.equal(result.summary.imported, 1);
    assert.deepEqual(result.activityResult, {
      stravaActivityId: "single-run",
      name: "Morning Run",
      date: "2026-05-18",
      distanceKm: 5,
      avgPaceSecPerKm: 360,
      averagePace: 360,
      status: "imported_unlinked",
      statusMessage: "Imported: saved as an unlinked Strava workout log",
      reason: null,
      loggedWorkoutId: "logged-single-run",
      matchedPlannedWorkoutId: null,
    });
  });

  it("returns structured failure details for one already-fetched Strava activity", async () => {
    const { dependencies } = createImportDependencies({
      saveLoggedWorkout: async () => {
        throw new Error("Database insert failed.");
      },
    });

    const result = await importSingleStravaActivity({
      userId: "user-1",
      profile,
      activity: activity({ id: "single-error-run" }),
      dependencies,
    });

    assert.equal(result.summary.imported, 0);
    assert.equal(result.activityResult.status, "skipped_error");
    assert.equal(result.activityResult.reason, "Database insert failed.");
    assert.equal(result.activityResult.loggedWorkoutId, null);
    assert.equal(result.activityResult.matchedPlannedWorkoutId, null);
  });
});
