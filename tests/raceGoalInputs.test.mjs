import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  fetchActiveRaceGoal,
  saveRaceGoal,
} from "../lib/db/raceGoals.ts";
import {
  buildRaceGoalInput,
  parseTargetTime,
} from "../lib/training/raceGoalInputs.ts";

const todayDateText = "2026-06-03";

function validForm(overrides = {}) {
  return {
    distance: "marathon",
    race_date: "2026-10-18",
    goal_mode: "finish",
    target_time: "",
    race_course_profile: "unknown",
    race_surface: "road",
    ...overrides,
  };
}

function createRaceGoalsSupabaseMock() {
  const state = {
    rows: [],
  };

  function createTableChain() {
    const filters = [];
    let updatePayload = null;

    function matchesFilters(row) {
      return filters.every(([column, value]) => row[column] === value);
    }

    return {
      select() {
        return this;
      },
      eq(column, value) {
        filters.push([column, value]);
        return this;
      },
      order() {
        return this;
      },
      limit() {
        return this;
      },
      insert(row) {
        const savedRow = {
          id: `goal-${state.rows.length + 1}`,
          created_at: "2026-06-03T00:00:00.000Z",
          updated_at: "2026-06-03T00:00:00.000Z",
          ...row,
        };

        state.rows.push(savedRow);

        return {
          select() {
            return {
              async single() {
                return {
                  data: savedRow,
                  error: null,
                };
              },
            };
          },
        };
      },
      update(row) {
        updatePayload = row;
        return this;
      },
      async maybeSingle() {
        return {
          data: state.rows.find(matchesFilters) ?? null,
          error: null,
        };
      },
      async single() {
        if (!updatePayload) {
          return {
            data: null,
            error: null,
          };
        }

        const rowIndex = state.rows.findIndex(matchesFilters);

        if (rowIndex === -1) {
          return {
            data: null,
            error: null,
          };
        }

        state.rows[rowIndex] = {
          ...state.rows[rowIndex],
          ...updatePayload,
          updated_at: "2026-06-03T00:01:00.000Z",
        };

        return {
          data: state.rows[rowIndex],
          error: null,
        };
      },
    };
  }

  return {
    state,
    supabase: {
      from(table) {
        assert.equal(table, "race_goals");

        return createTableChain();
      },
    },
  };
}

describe("race goal Block 1 inputs", () => {
  it("requires race distance, race date, and goal mode", () => {
    assert.throws(
      () =>
        buildRaceGoalInput(validForm({ distance: "" }), "profile-1", {
          todayDateText,
        }),
      /Race distance is required/,
    );
    assert.throws(
      () =>
        buildRaceGoalInput(validForm({ race_date: "" }), "profile-1", {
          todayDateText,
        }),
      /Choose a valid race date/,
    );
    assert.throws(
      () =>
        buildRaceGoalInput(validForm({ goal_mode: "" }), "profile-1", {
          todayDateText,
        }),
      /Goal mode is required/,
    );
  });

  it("requires target time only for target-time mode", () => {
    const finishGoal = buildRaceGoalInput(validForm(), "profile-1", {
      todayDateText,
    });

    assert.equal(finishGoal.goal_mode, "finish");
    assert.equal(finishGoal.target_finish_time_sec, null);

    assert.throws(
      () =>
        buildRaceGoalInput(
          validForm({
            goal_mode: "target_time",
            target_time: "",
          }),
          "profile-1",
          { todayDateText },
        ),
      /Target time is required/,
    );
  });

  it("accepts HH:MM:SS and MM:SS target times", () => {
    assert.equal(parseTargetTime("3:45:12"), 13512);
    assert.equal(parseTargetTime("45:30"), 2730);

    const targetGoal = buildRaceGoalInput(
      validForm({
        goal_mode: "target_time",
        target_time: "3:45:00",
      }),
      "profile-1",
      { todayDateText },
    );

    assert.equal(targetGoal.goal_mode, "target_time");
    assert.equal(targetGoal.target_finish_time_sec, 13500);
  });

  it("rejects invalid, past, and far-future race dates", () => {
    assert.throws(
      () =>
        buildRaceGoalInput(validForm({ race_date: "2026-02-31" }), "profile-1", {
          todayDateText,
        }),
      /Choose a valid race date/,
    );
    assert.throws(
      () =>
        buildRaceGoalInput(validForm({ race_date: "2026-06-02" }), "profile-1", {
          todayDateText,
        }),
      /Race date cannot be in the past/,
    );
    assert.throws(
      () =>
        buildRaceGoalInput(validForm({ race_date: "2028-06-04" }), "profile-1", {
          todayDateText,
        }),
      /Race date cannot be more than 2 years/,
    );
  });

  it("rejects values outside the allowed enums", () => {
    assert.throws(
      () =>
        buildRaceGoalInput(validForm({ distance: "10k" }), "profile-1", {
          todayDateText,
        }),
      /Race distance is required/,
    );
    assert.throws(
      () =>
        buildRaceGoalInput(validForm({ goal_mode: "pace" }), "profile-1", {
          todayDateText,
        }),
      /Goal mode is required/,
    );
    assert.throws(
      () =>
        buildRaceGoalInput(
          validForm({ race_course_profile: "mountainous" }),
          "profile-1",
          { todayDateText },
        ),
      /Choose a valid course profile/,
    );
    assert.throws(
      () =>
        buildRaceGoalInput(validForm({ race_surface: "track" }), "profile-1", {
          todayDateText,
        }),
      /Choose a valid race surface/,
    );
  });

  it("saves and reads back all Block 1 race-goal fields", async () => {
    const mock = createRaceGoalsSupabaseMock();
    const raceGoalInput = buildRaceGoalInput(
      validForm({
        distance: "half_marathon",
        goal_mode: "target_time",
        target_time: "1:45:30",
        race_course_profile: "rolling",
        race_surface: "mixed",
      }),
      "profile-1",
      { todayDateText },
    );

    const savedRaceGoal = await saveRaceGoal(raceGoalInput, undefined, {
      supabase: mock.supabase,
      userId: "user-1",
    });
    const loadedRaceGoal = await fetchActiveRaceGoal("profile-1", {
      supabase: mock.supabase,
      userId: "user-1",
    });

    assert.equal(savedRaceGoal.id, "goal-1");
    assert.equal(loadedRaceGoal?.distance, "half_marathon");
    assert.equal(loadedRaceGoal?.race_date, "2026-10-18");
    assert.equal(loadedRaceGoal?.goal_mode, "target_time");
    assert.equal(loadedRaceGoal?.target_finish_time_sec, 6330);
    assert.equal(loadedRaceGoal?.race_course_profile, "rolling");
    assert.equal(loadedRaceGoal?.race_surface, "mixed");
  });
});
