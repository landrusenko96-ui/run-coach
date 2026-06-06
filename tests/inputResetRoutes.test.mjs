import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

describe("input reset routes", () => {
  it("uses a fixed 56-day Strava import window without request day inputs", async () => {
    const route = await readFile(
      new URL("../app/api/strava/import/route.ts", import.meta.url),
      "utf8",
    );

    assert.equal(route.includes("STRAVA_IMPORT_WINDOW_DAYS = 56"), true);
    assert.equal(route.includes("body.days"), false);
    assert.equal(route.includes("readImportDays"), false);
    assert.equal(route.includes("fetchLoggedWorkoutsForTrainingPlan"), false);
    assert.equal(route.includes("fetchActiveTrainingPlanWithWorkouts"), false);
    assert.equal(route.includes("saveLoggedWorkoutWithCompletion"), false);
  });

  it("keeps active plan generation disabled while inputs are rebuilt", async () => {
    const route = await readFile(
      new URL("../app/api/training-plans/generate/route.ts", import.meta.url),
      "utf8",
    );

    assert.equal(
      route.includes(
        "Plan generation is temporarily disabled while setup inputs are being rebuilt.",
      ),
      true,
    );
    assert.equal(route.includes("generateTrainingPlan("), false);
    assert.equal(route.includes("saveTrainingPlan"), false);
  });

  it("adds a read-only plan input audit route without creating plans or workouts", async () => {
    const route = await readFile(
      new URL("../app/api/training-plans/audit/route.ts", import.meta.url),
      "utf8",
    );

    assert.equal(route.includes("export async function GET"), true);
    assert.equal(route.includes("export async function POST"), true);
    assert.equal(route.includes("requireServerUser"), true);
    assert.equal(route.includes("buildPlanGenerationAudit"), true);
    assert.equal(route.includes("refreshStrava"), true);
    assert.equal(route.includes("includeRawDebug"), true);
    assert.equal(route.includes("createServiceRoleClient"), true);
    assert.equal(route.includes("generateTrainingPlan("), false);
    assert.equal(route.includes("saveTrainingPlan"), false);
    assert.equal(route.includes("saveLoggedWorkout"), false);
    assert.equal(route.includes("planned_workouts"), false);
  });

  it("adds raw Strava history routes without creating logged workouts", async () => {
    const [refreshRoute, statusRoute] = await Promise.all([
      readFile(
        new URL(
          "../app/api/strava/history/refresh/route.ts",
          import.meta.url,
        ),
        "utf8",
      ),
      readFile(
        new URL("../app/api/strava/history/status/route.ts", import.meta.url),
        "utf8",
      ),
    ]);

    assert.equal(
      refreshRoute.includes("refreshStravaActivityHistoryForUser"),
      true,
    );
    assert.equal(refreshRoute.includes("fetchOrCreateHiddenProfile"), true);
    assert.equal(refreshRoute.includes("calculateStravaTrainingLoadMetrics"), true);
    assert.equal(refreshRoute.includes("saveStravaTrainingLoadSnapshot"), true);
    assert.equal(refreshRoute.includes("calculateStravaPerformanceMetrics"), true);
    assert.equal(refreshRoute.includes("saveStravaPerformanceSnapshot"), true);
    assert.equal(refreshRoute.includes("performance_metrics"), true);
    assert.equal(refreshRoute.includes("createServiceRoleClient"), true);
    assert.equal(refreshRoute.includes("requireServerUser"), true);
    assert.equal(refreshRoute.includes("saveLoggedWorkout"), false);
    assert.equal(refreshRoute.includes("importStravaActivities"), false);
    assert.equal(statusRoute.includes("fetchStravaActivityHistoryStatus"), true);
    assert.equal(statusRoute.includes("fetchLatestStravaTrainingLoadSnapshot"), true);
    assert.equal(statusRoute.includes("fetchLatestStravaPerformanceSnapshot"), true);
    assert.equal(statusRoute.includes("training_load_metrics"), true);
    assert.equal(statusRoute.includes("performance_metrics"), true);
    assert.equal(statusRoute.includes("STRAVA_ACTIVITY_HISTORY_LOOKBACK_DAYS"), true);
  });
});
