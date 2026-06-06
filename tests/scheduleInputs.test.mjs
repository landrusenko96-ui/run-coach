import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildTrainingScheduleInput,
  profileToTrainingScheduleFormState,
  toggleTrainingDay,
} from "../lib/training/scheduleInputs.ts";

function validForm(overrides = {}) {
  return {
    available_running_days: ["monday", "wednesday", "saturday"],
    desired_runs_per_week: "3",
    preferred_long_run_day: "saturday",
    max_weekday_session_duration_minutes: "60",
    max_weekend_session_duration_minutes: "120",
    strength_training_available: false,
    cross_training_available: false,
    ...overrides,
  };
}

describe("schedule and availability inputs", () => {
  it("builds a valid schedule input with default false support flags", () => {
    const input = buildTrainingScheduleInput(
      validForm({
        strength_training_available: undefined,
        cross_training_available: undefined,
      }),
    );

    assert.deepEqual(input, {
      available_running_days: ["monday", "wednesday", "saturday"],
      desired_runs_per_week: 3,
      preferred_long_run_day: "saturday",
      max_weekday_session_duration_minutes: 60,
      max_weekend_session_duration_minutes: 120,
      strength_training_available: false,
      cross_training_available: false,
    });
  });

  it("requires at least 3 available running days", () => {
    assert.throws(
      () =>
        buildTrainingScheduleInput(
          validForm({
            available_running_days: ["monday", "saturday"],
          }),
        ),
      /at least 3 available running days/,
    );
  });

  it("requires desired runs per week to be 3, 4, 5, or 6", () => {
    for (const value of ["", "2", "7", "three"]) {
      assert.throws(
        () =>
          buildTrainingScheduleInput(
            validForm({
              desired_runs_per_week: value,
            }),
          ),
        /Desired runs per week/,
      );
    }
  });

  it("rejects desired runs greater than selected available days", () => {
    assert.throws(
      () =>
        buildTrainingScheduleInput(
          validForm({
            available_running_days: ["monday", "wednesday", "saturday"],
            desired_runs_per_week: "4",
          }),
        ),
      /cannot exceed selected available running days/,
    );
  });

  it("requires preferred long-run day to be selected and available", () => {
    assert.throws(
      () =>
        buildTrainingScheduleInput(
          validForm({
            preferred_long_run_day: "",
          }),
        ),
      /Preferred long-run day is required/,
    );
    assert.throws(
      () =>
        buildTrainingScheduleInput(
          validForm({
            preferred_long_run_day: "sunday",
          }),
        ),
      /must be one of the available running days/,
    );
  });

  it("validates weekday and weekend duration ranges", () => {
    for (const value of ["", "19", "181", "60.5"]) {
      assert.throws(
        () =>
          buildTrainingScheduleInput(
            validForm({
              max_weekday_session_duration_minutes: value,
            }),
          ),
        /Max weekday session duration/,
      );
    }

    for (const value of ["", "29", "301", "120.5"]) {
      assert.throws(
        () =>
          buildTrainingScheduleInput(
            validForm({
              max_weekend_session_duration_minutes: value,
            }),
          ),
        /Max weekend session duration/,
      );
    }
  });

  it("requires weekend duration to be at least weekday duration", () => {
    assert.throws(
      () =>
        buildTrainingScheduleInput(
          validForm({
            max_weekday_session_duration_minutes: "90",
            max_weekend_session_duration_minutes: "75",
          }),
        ),
      /greater than or equal/,
    );
  });

  it("loads missing profile schedule fields as empty form defaults", () => {
    const form = profileToTrainingScheduleFormState({
      id: "profile-1",
      user_id: "user-1",
      username: "runner",
      display_name: "Runner",
      created_at: "2026-06-03T00:00:00.000Z",
      updated_at: "2026-06-03T00:00:00.000Z",
    });

    assert.deepEqual(form, {
      available_running_days: [],
      desired_runs_per_week: "",
      preferred_long_run_day: "",
      max_weekday_session_duration_minutes: "",
      max_weekend_session_duration_minutes: "",
      strength_training_available: false,
      cross_training_available: false,
    });
  });

  it("keeps selected days sorted and removes unavailable long-run choices in the UI flow", () => {
    assert.deepEqual(
      toggleTrainingDay({
        selectedDays: ["saturday", "monday"],
        day: "wednesday",
      }),
      ["monday", "wednesday", "saturday"],
    );
    assert.deepEqual(
      toggleTrainingDay({
        selectedDays: ["monday", "wednesday", "saturday"],
        day: "wednesday",
      }),
      ["monday", "saturday"],
    );
  });
});
