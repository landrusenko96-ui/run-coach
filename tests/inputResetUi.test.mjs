import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

describe("input reset UI", () => {
  it("adds Block 2 through Block 5 forms on the profile page", async () => {
    const [
      profilePage,
      scheduleForm,
      environmentForm,
      physiologyForm,
      raceResultsForm,
      stravaHistoryPanel,
      planInputAuditPanel,
    ] =
      await Promise.all([
        readFile(new URL("../app/profile/page.tsx", import.meta.url), "utf8"),
        readFile(
          new URL("../app/profile/TrainingScheduleForm.tsx", import.meta.url),
          "utf8",
        ),
        readFile(
          new URL(
            "../app/profile/TrainingEnvironmentForm.tsx",
            import.meta.url,
          ),
          "utf8",
        ),
        readFile(
          new URL("../app/profile/TrainingPhysiologyForm.tsx", import.meta.url),
          "utf8",
        ),
        readFile(
          new URL("../app/profile/HistoricalRaceResultsForm.tsx", import.meta.url),
          "utf8",
        ),
        readFile(
          new URL("../app/profile/StravaHistoryPanel.tsx", import.meta.url),
          "utf8",
        ),
        readFile(
          new URL("../app/profile/PlanInputAuditPanel.tsx", import.meta.url),
          "utf8",
        ),
      ]);

    assert.equal(profilePage.includes("<TrainingScheduleForm />"), true);
    assert.equal(profilePage.includes("<TrainingEnvironmentForm />"), true);
    assert.equal(profilePage.includes("<TrainingPhysiologyForm />"), true);
    assert.equal(profilePage.includes("<HistoricalRaceResultsForm />"), true);
    assert.equal(profilePage.includes("<StravaHistoryPanel />"), true);
    assert.equal(profilePage.includes("<PlanInputAuditPanel />"), true);
    assert.equal(scheduleForm.includes("<form"), true);
    assert.equal(scheduleForm.includes("Available running days"), true);
    assert.equal(scheduleForm.includes("Desired runs per week"), true);
    assert.equal(scheduleForm.includes("Preferred long-run day"), true);
    assert.equal(scheduleForm.includes("Max weekday session duration"), true);
    assert.equal(scheduleForm.includes("Max weekend session duration"), true);
    assert.equal(scheduleForm.includes("Strength training available"), true);
    assert.equal(scheduleForm.includes("Cross-training available"), true);
    assert.equal(scheduleForm.includes("<textarea"), false);
    assert.equal(environmentForm.includes("<form"), true);
    assert.equal(environmentForm.includes("Training Environment"), true);
    assert.equal(environmentForm.includes("Flat route available"), true);
    assert.equal(environmentForm.includes("Hills available"), true);
    assert.equal(environmentForm.includes("Track available"), true);
    assert.equal(environmentForm.includes("Treadmill available"), true);
    assert.equal(environmentForm.includes("Typical training surface"), true);
    assert.equal(environmentForm.includes("<textarea"), false);
    assert.equal(physiologyForm.includes("<form"), true);
    assert.equal(physiologyForm.includes("Optional Physiology"), true);
    assert.equal(physiologyForm.includes("Threshold pace"), true);
    assert.equal(physiologyForm.includes("HR zones"), true);
    assert.equal(physiologyForm.includes("Max HR"), true);
    assert.equal(physiologyForm.includes("Resting HR"), true);
    assert.equal(physiologyForm.includes("Lactate threshold HR"), true);
    assert.equal(physiologyForm.includes("VO2max"), true);
    assert.equal(physiologyForm.includes("<textarea"), false);
    assert.equal(raceResultsForm.includes("<form"), true);
    assert.equal(raceResultsForm.includes("Historical Race Results"), true);
    assert.equal(raceResultsForm.includes("Distance"), true);
    assert.equal(raceResultsForm.includes("Finish time"), true);
    assert.equal(raceResultsForm.includes("Race date"), true);
    assert.equal(raceResultsForm.includes("Notes"), false);
    assert.equal(raceResultsForm.includes("Edit"), true);
    assert.equal(raceResultsForm.includes("Delete"), true);
    assert.equal(raceResultsForm.includes("<textarea"), false);
    assert.equal(stravaHistoryPanel.includes("Strava History"), true);
    assert.equal(stravaHistoryPanel.includes("Training-load audit"), true);
    assert.equal(stravaHistoryPanel.includes("Valid runs included"), true);
    assert.equal(stravaHistoryPanel.includes("Average weekly km"), true);
    assert.equal(stravaHistoryPanel.includes("Recent ramp"), true);
    assert.equal(stravaHistoryPanel.includes("Data quality"), true);
    assert.equal(stravaHistoryPanel.includes("Performance audit"), true);
    assert.equal(stravaHistoryPanel.includes("Fastest observed 5K segment"), true);
    assert.equal(stravaHistoryPanel.includes("Fastest observed 10K segment"), true);
    assert.equal(stravaHistoryPanel.includes("Fastest observed HM-like segment"), true);
    assert.equal(stravaHistoryPanel.includes("detection"), true);
    assert.equal(stravaHistoryPanel.includes("effort"), true);
    assert.equal(stravaHistoryPanel.includes("usable as"), true);
    assert.equal(stravaHistoryPanel.includes("Best 5K-like effort"), false);
    assert.equal(stravaHistoryPanel.includes("Best 10K-like effort"), false);
    assert.equal(stravaHistoryPanel.includes("Best HM-like effort"), false);
    assert.equal(stravaHistoryPanel.includes("Easy pace estimate"), true);
    assert.equal(stravaHistoryPanel.includes("Threshold estimate"), true);
    assert.equal(stravaHistoryPanel.includes("Current marathon estimate"), true);
    assert.equal(stravaHistoryPanel.includes("HR data"), true);
    assert.equal(stravaHistoryPanel.includes("Stream data"), true);
    assert.equal(
      stravaHistoryPanel.includes("Refresh last 8 weeks from Strava"),
      true,
    );
    assert.equal(stravaHistoryPanel.includes("/api/strava/history/status"), true);
    assert.equal(stravaHistoryPanel.includes("/api/strava/history/refresh"), true);
    assert.equal(stravaHistoryPanel.includes("raw_summary_json"), false);
    assert.equal(stravaHistoryPanel.includes("raw_detail_json"), false);
    assert.equal(stravaHistoryPanel.includes("raw_streams_json"), false);
    assert.equal(stravaHistoryPanel.includes("performance_anchor_candidates_json"), false);
    assert.equal(stravaHistoryPanel.includes("best_efforts_json"), false);
    assert.equal(stravaHistoryPanel.includes("pace_estimates_json"), false);
    assert.equal(stravaHistoryPanel.includes("durability_indicators_json"), false);
    assert.equal(planInputAuditPanel.includes("Plan Input Audit"), true);
    assert.equal(planInputAuditPanel.includes("Refresh audit"), true);
    assert.equal(
      planInputAuditPanel.includes("Refresh Strava history and rebuild audit"),
      true,
    );
    assert.equal(planInputAuditPanel.includes("Goal summary"), true);
    assert.equal(planInputAuditPanel.includes("Schedule summary"), true);
    assert.equal(planInputAuditPanel.includes("Strava training load"), true);
    assert.equal(planInputAuditPanel.includes("Strava performance"), true);
    assert.equal(planInputAuditPanel.includes("Blocking reasons"), true);
    assert.equal(planInputAuditPanel.includes("Warnings"), true);
    assert.equal(planInputAuditPanel.includes("Missing data"), true);
    assert.equal(planInputAuditPanel.includes("Generator inputs preview"), true);
    assert.equal(planInputAuditPanel.includes("/api/training-plans/audit"), true);
    assert.equal(
      planInputAuditPanel.includes("Plan generation remains disabled"),
      true,
    );
    assert.equal(planInputAuditPanel.includes("raw_debug"), false);
    assert.equal(planInputAuditPanel.includes("raw_summary_json"), false);
    assert.equal(planInputAuditPanel.includes("raw_detail_json"), false);
    assert.equal(planInputAuditPanel.includes("raw_streams_json"), false);

    for (const formSource of [
      scheduleForm,
      environmentForm,
      physiologyForm,
      raceResultsForm,
      stravaHistoryPanel,
      planInputAuditPanel,
    ]) {
      assert.equal(formSource.includes("injury"), false);
      assert.equal(formSource.includes("previous_marathon"), false);
      assert.equal(formSource.includes("manual_six_week_history"), false);
    }
  });

  it("adds the Block 1 race-goal form on the goal page", async () => {
    const [goalPage, raceGoalForm] = await Promise.all([
      readFile(new URL("../app/goal/page.tsx", import.meta.url), "utf8"),
      readFile(new URL("../app/goal/RaceGoalForm.tsx", import.meta.url), "utf8"),
    ]);

    assert.equal(goalPage.includes("<RaceGoalForm />"), true);
    assert.equal(raceGoalForm.includes("<form"), true);
    assert.equal(raceGoalForm.includes("Race distance"), true);
    assert.equal(raceGoalForm.includes("Race date"), true);
    assert.equal(raceGoalForm.includes("Goal mode"), true);
    assert.equal(raceGoalForm.includes("Target time"), true);
    assert.equal(raceGoalForm.includes("Course profile"), true);
    assert.equal(raceGoalForm.includes("Race surface"), true);
    assert.equal(raceGoalForm.includes("<textarea"), false);
  });

  it("keeps plan setup generation controls out of the active Plan page", async () => {
    const planPanel = await readFile(
      new URL("../app/plan/TrainingPlanPanel.tsx", import.meta.url),
      "utf8",
    );

    assert.equal(planPanel.includes("New plan name"), false);
    assert.equal(planPanel.includes("Plan start date"), false);
    assert.equal(planPanel.includes("Generate Plan"), false);
    assert.equal(planPanel.includes("/api/training-plans/generate"), false);
  });
});
