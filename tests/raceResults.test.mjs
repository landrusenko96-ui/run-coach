import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import {
  deleteRaceResult,
  fetchRaceResults,
  saveRaceResult,
} from "../lib/db/raceResults.ts";
import {
  buildRaceResultInput,
  emptyRaceResultForm,
  parseRaceResultDuration,
  raceResultToFormState,
} from "../lib/training/raceResultInputs.ts";

const todayDateText = "2026-06-04";

function validForm(overrides = {}) {
  return {
    ...emptyRaceResultForm,
    distance: "half_marathon",
    finish_time: "01:55:00",
    race_date: "2026-05-18",
    ...overrides,
  };
}

function createRaceResultsSupabaseMock({ rows = [] } = {}) {
  const state = {
    rows: rows.map((row) => ({ ...row })),
    insertedRows: [],
    updatedRows: [],
    deletedIds: [],
  };

  function createTableChain() {
    const filters = [];
    let insertPayload = null;
    let updatePayload = null;
    let isDelete = false;

    function matchesFilters(row) {
      return filters.every(([column, value]) => row[column] === value);
    }

    function getFilteredRows() {
      return state.rows.filter(matchesFilters);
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
      insert(row) {
        insertPayload = row;
        return this;
      },
      update(row) {
        updatePayload = row;
        return this;
      },
      delete() {
        isDelete = true;
        return this;
      },
      async single() {
        if (insertPayload) {
          state.insertedRows.push(insertPayload);
          const savedRow = {
            id: `race-result-${state.rows.length + 1}`,
            created_at: "2026-06-04T00:00:00.000Z",
            updated_at: "2026-06-04T00:00:00.000Z",
            ...insertPayload,
          };

          state.rows.push(savedRow);

          return {
            data: savedRow,
            error: null,
          };
        }

        if (updatePayload) {
          const rowIndex = state.rows.findIndex(matchesFilters);

          if (rowIndex === -1) {
            return {
              data: null,
              error: null,
            };
          }

          state.updatedRows.push(updatePayload);
          state.rows[rowIndex] = {
            ...state.rows[rowIndex],
            ...updatePayload,
            updated_at: "2026-06-04T00:01:00.000Z",
          };

          return {
            data: state.rows[rowIndex],
            error: null,
          };
        }

        if (isDelete) {
          const rowIndex = state.rows.findIndex(matchesFilters);

          if (rowIndex === -1) {
            return {
              data: null,
              error: null,
            };
          }

          const [deletedRow] = state.rows.splice(rowIndex, 1);
          state.deletedIds.push(deletedRow.id);

          return {
            data: { id: deletedRow.id },
            error: null,
          };
        }

        return {
          data: getFilteredRows()[0] ?? null,
          error: null,
        };
      },
      then(resolve, reject) {
        return Promise.resolve({
          data: getFilteredRows(),
          error: null,
        }).then(resolve, reject);
      },
    };
  }

  return {
    state,
    supabase: {
      from(table) {
        assert.equal(table, "race_results");

        return createTableChain();
      },
    },
  };
}

describe("historical race result inputs", () => {
  it("saves with zero historical race results", async () => {
    const mock = createRaceResultsSupabaseMock();

    const raceResults = await fetchRaceResults("profile-1", {
      supabase: mock.supabase,
      userId: "user-1",
    });

    assert.deepEqual(raceResults, []);
  });

  it("fetches only race results for the authenticated user and profile", async () => {
    const mock = createRaceResultsSupabaseMock({
      rows: [
        {
          id: "race-result-1",
          user_id: "user-1",
          profile_id: "profile-1",
          distance: "5k",
          finish_time_seconds: 1500,
          race_date: "2026-03-01",
          source: "manual",
          created_at: "2026-06-04T00:00:00.000Z",
          updated_at: "2026-06-04T00:00:00.000Z",
        },
        {
          id: "race-result-2",
          user_id: "user-2",
          profile_id: "profile-1",
          distance: "10k",
          finish_time_seconds: 3000,
          race_date: "2026-03-01",
          source: "manual",
          created_at: "2026-06-04T00:00:00.000Z",
          updated_at: "2026-06-04T00:00:00.000Z",
        },
        {
          id: "race-result-3",
          user_id: "user-1",
          profile_id: "profile-2",
          distance: "marathon",
          finish_time_seconds: 14400,
          race_date: "2026-03-01",
          source: "manual",
          created_at: "2026-06-04T00:00:00.000Z",
          updated_at: "2026-06-04T00:00:00.000Z",
        },
      ],
    });

    const raceResults = await fetchRaceResults("profile-1", {
      supabase: mock.supabase,
      userId: "user-1",
    });

    assert.deepEqual(
      raceResults.map((raceResult) => raceResult.id),
      ["race-result-1"],
    );
  });

  it("creates a valid manual race result", async () => {
    const mock = createRaceResultsSupabaseMock();
    const input = buildRaceResultInput(validForm(), "profile-1", {
      todayDateText,
    });

    const raceResult = await saveRaceResult(input, undefined, {
      supabase: mock.supabase,
      userId: "user-1",
    });

    assert.equal(raceResult.id, "race-result-1");
    assert.equal(raceResult.user_id, "user-1");
    assert.equal(raceResult.profile_id, "profile-1");
    assert.equal(raceResult.distance, "half_marathon");
    assert.equal(raceResult.finish_time_seconds, 6900);
    assert.equal(raceResult.race_date, "2026-05-18");
    assert.equal(raceResult.source, "manual");
    assert.deepEqual(mock.state.insertedRows, [
      {
        ...input,
        user_id: "user-1",
      },
    ]);
  });

  it("edits an existing manual race result", async () => {
    const mock = createRaceResultsSupabaseMock({
      rows: [
        {
          id: "race-result-1",
          user_id: "user-1",
          profile_id: "profile-1",
          distance: "10k",
          finish_time_seconds: 3120,
          race_date: "2026-04-01",
          source: "manual",
          created_at: "2026-06-04T00:00:00.000Z",
          updated_at: "2026-06-04T00:00:00.000Z",
        },
      ],
    });
    const input = buildRaceResultInput(
      validForm({
        distance: "10k",
        finish_time: "00:50:00",
        race_date: "2026-04-02",
      }),
      "profile-1",
      { todayDateText },
    );

    const raceResult = await saveRaceResult(input, "race-result-1", {
      supabase: mock.supabase,
      userId: "user-1",
    });

    assert.equal(raceResult.finish_time_seconds, 3000);
    assert.equal(raceResult.race_date, "2026-04-02");
    assert.deepEqual(mock.state.updatedRows, [
      {
        ...input,
        user_id: "user-1",
      },
    ]);
  });

  it("deletes an existing manual race result", async () => {
    const mock = createRaceResultsSupabaseMock({
      rows: [
        {
          id: "race-result-1",
          user_id: "user-1",
          profile_id: "profile-1",
          distance: "5k",
          finish_time_seconds: 1500,
          race_date: "2026-03-01",
          source: "manual",
          created_at: "2026-06-04T00:00:00.000Z",
          updated_at: "2026-06-04T00:00:00.000Z",
        },
      ],
    });

    await deleteRaceResult("race-result-1", {
      supabase: mock.supabase,
      userId: "user-1",
    });

    assert.deepEqual(mock.state.deletedIds, ["race-result-1"]);
    assert.deepEqual(mock.state.rows, []);
  });

  it("rejects invalid distance values", () => {
    assert.throws(
      () =>
        buildRaceResultInput(validForm({ distance: "ultra" }), "profile-1", {
          todayDateText,
        }),
      /valid race result distance/,
    );
  });

  it("rejects missing finish time", () => {
    assert.throws(
      () =>
        buildRaceResultInput(validForm({ finish_time: "" }), "profile-1", {
          todayDateText,
        }),
      /Finish time is required/,
    );
  });

  it("rejects invalid duration formats", () => {
    assert.throws(() => parseRaceResultDuration("1"), /HH:MM:SS or MM:SS/);
    assert.throws(() => parseRaceResultDuration("1:99:00"), /minutes/);
    assert.throws(() => parseRaceResultDuration("1:10:99"), /seconds/);
  });

  it("saves finish time as total seconds", () => {
    const input = buildRaceResultInput(
      validForm({ distance: "5k", finish_time: "00:24:30" }),
      "profile-1",
      { todayDateText },
    );

    assert.equal(input.finish_time_seconds, 1470);
  });

  it("rejects future race dates", () => {
    assert.throws(
      () =>
        buildRaceResultInput(validForm({ race_date: "2026-06-05" }), "profile-1", {
          todayDateText,
        }),
      /cannot be in the future/,
    );
  });

  it("rejects implausible finish times outside broad distance ranges", () => {
    assert.throws(
      () =>
        buildRaceResultInput(
          validForm({ distance: "5k", finish_time: "00:10:00" }),
          "profile-1",
          { todayDateText },
        ),
      /between 12 minutes and 90 minutes/,
    );
    assert.throws(
      () =>
        buildRaceResultInput(
          validForm({ distance: "marathon", finish_time: "09:00:00" }),
          "profile-1",
          { todayDateText },
        ),
      /between 1:50:00 and 8 hours/,
    );
  });

  it("reads saved race results back into form state", () => {
    const form = raceResultToFormState({
      id: "race-result-1",
      user_id: "user-1",
      profile_id: "profile-1",
      distance: "marathon",
      finish_time_seconds: 13559,
      race_date: "2026-05-01",
      source: "manual",
      created_at: "2026-06-04T00:00:00.000Z",
      updated_at: "2026-06-04T00:00:00.000Z",
    });

    assert.deepEqual(form, {
      id: "race-result-1",
      distance: "marathon",
      finish_time: "03:45:59",
      race_date: "2026-05-01",
    });
  });

  it("keeps race result RLS scoped to the authenticated user", async () => {
    const migration = await readFile(
      new URL(
        "../supabase/migrations/20260604104216_block_5_historical_race_results.sql",
        import.meta.url,
      ),
      "utf8",
    );

    assert.equal(
      migration.includes("alter table public.race_results enable row level security"),
      true,
    );
    assert.equal(migration.includes("revoke all on table public.race_results from anon"), true);
    assert.equal(
      migration.includes("grant select, insert, update, delete on table public.race_results to authenticated"),
      true,
    );
    assert.equal(migration.includes("using ((select auth.uid()) = user_id)"), true);
    assert.equal(
      migration.includes("with check (\n    (select auth.uid()) = user_id"),
      true,
    );
  });

  it("drops the open-ended race result notes column in the cleanup migration", async () => {
    const cleanupMigration = await readFile(
      new URL(
        "../supabase/migrations/20260604105848_remove_race_result_notes.sql",
        import.meta.url,
      ),
      "utf8",
    );

    assert.equal(
      cleanupMigration.includes("alter table public.race_results"),
      true,
    );
    assert.equal(cleanupMigration.includes("drop column if exists notes"), true);
  });
});
