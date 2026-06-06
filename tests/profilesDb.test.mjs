import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  fetchOrCreateHiddenProfile,
  saveTrainingEnvironment,
  saveTrainingPhysiology,
  saveTrainingSchedule,
} from "../lib/db/profiles.ts";

const profileInputDefaults = {
  available_running_days: [],
  desired_runs_per_week: null,
  preferred_long_run_day: null,
  max_weekday_session_duration_minutes: null,
  max_weekend_session_duration_minutes: null,
  strength_training_available: false,
  cross_training_available: false,
  flat_route_available: true,
  hills_available: false,
  track_available: false,
  treadmill_available: false,
  typical_training_surface: "road",
  max_heart_rate: null,
  resting_heart_rate: null,
  lactate_threshold_heart_rate: null,
  threshold_pace_sec_per_km: null,
  vo2max: null,
  hr_zone_1_min: null,
  hr_zone_1_max: null,
  hr_zone_2_min: null,
  hr_zone_2_max: null,
  hr_zone_3_min: null,
  hr_zone_3_max: null,
  hr_zone_4_min: null,
  hr_zone_4_max: null,
  hr_zone_5_min: null,
  hr_zone_5_max: null,
};

function createProfilesSupabaseMock({ existingProfile = null } = {}) {
  const state = {
    insertedRows: [],
    rows: existingProfile ? [{ ...profileInputDefaults, ...existingProfile }] : [],
    selectCount: 0,
  };

  function createSelectChain() {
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
      async maybeSingle() {
        state.selectCount += 1;

        return {
          data: state.rows.find(matchesFilters) ?? null,
          error: null,
        };
      },
      insert(row) {
        state.insertedRows.push(row);
        const savedRow = {
          ...profileInputDefaults,
          id: "created-profile-1",
          created_at: "2026-06-02T00:00:00.000Z",
          updated_at: "2026-06-02T00:00:00.000Z",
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
      async single() {
        const rowIndex = state.rows.findIndex(matchesFilters);

        if (rowIndex === -1 || !updatePayload) {
          return {
            data: null,
            error: null,
          };
        }

        state.rows[rowIndex] = {
          ...state.rows[rowIndex],
          ...updatePayload,
          updated_at: "2026-06-02T00:01:00.000Z",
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
        assert.equal(table, "profiles");

        return createSelectChain();
      },
    },
  };
}

describe("profile database helpers", () => {
  it("returns an existing hidden profile anchor", async () => {
    const existingProfile = {
      id: "profile-1",
      user_id: "user-1",
      username: "runner-user1",
      display_name: "Runner",
      created_at: "2026-06-02T00:00:00.000Z",
      updated_at: "2026-06-02T00:00:00.000Z",
    };
    const mock = createProfilesSupabaseMock({ existingProfile });

    const profile = await fetchOrCreateHiddenProfile({
      supabase: mock.supabase,
      userId: "user-1",
    });

    assert.deepEqual(profile, { ...profileInputDefaults, ...existingProfile });
    assert.equal(mock.state.insertedRows.length, 0);
  });

  it("creates a deterministic hidden profile anchor when none exists", async () => {
    const mock = createProfilesSupabaseMock();

    const profile = await fetchOrCreateHiddenProfile({
      supabase: mock.supabase,
      userId: "7fc6f8d2-7781-49c7-a1fb-7f7b7a2ad8bb",
    });

    assert.equal(profile.id, "created-profile-1");
    assert.equal(profile.user_id, "7fc6f8d2-7781-49c7-a1fb-7f7b7a2ad8bb");
    assert.equal(profile.username, "runner-7fc6f8d27781");
    assert.equal(profile.display_name, "Runner");
    assert.deepEqual(profile.available_running_days, []);
    assert.equal(profile.desired_runs_per_week, null);
    assert.equal(profile.preferred_long_run_day, null);
    assert.equal(profile.max_weekday_session_duration_minutes, null);
    assert.equal(profile.max_weekend_session_duration_minutes, null);
    assert.equal(profile.strength_training_available, false);
    assert.equal(profile.cross_training_available, false);
    assert.equal(profile.flat_route_available, true);
    assert.equal(profile.hills_available, false);
    assert.equal(profile.track_available, false);
    assert.equal(profile.treadmill_available, false);
    assert.equal(profile.typical_training_surface, "road");
    assert.equal(profile.max_heart_rate, null);
    assert.equal(profile.resting_heart_rate, null);
    assert.equal(profile.lactate_threshold_heart_rate, null);
    assert.equal(profile.threshold_pace_sec_per_km, null);
    assert.equal(profile.vo2max, null);
    assert.equal(profile.hr_zone_1_min, null);
    assert.equal(profile.hr_zone_1_max, null);
    assert.deepEqual(mock.state.insertedRows, [
      {
        user_id: "7fc6f8d2-7781-49c7-a1fb-7f7b7a2ad8bb",
        username: "runner-7fc6f8d27781",
        display_name: "Runner",
      },
    ]);
  });

  it("saves schedule fields on the hidden profile anchor", async () => {
    const existingProfile = {
      id: "profile-1",
      user_id: "user-1",
      username: "runner-user1",
      display_name: "Runner",
      created_at: "2026-06-02T00:00:00.000Z",
      updated_at: "2026-06-02T00:00:00.000Z",
    };
    const mock = createProfilesSupabaseMock({ existingProfile });

    const profile = await saveTrainingSchedule(
      "profile-1",
      {
        available_running_days: ["monday", "wednesday", "saturday"],
        desired_runs_per_week: 3,
        preferred_long_run_day: "saturday",
        max_weekday_session_duration_minutes: 60,
        max_weekend_session_duration_minutes: 120,
        strength_training_available: true,
        cross_training_available: true,
      },
      {
        supabase: mock.supabase,
        userId: "user-1",
      },
    );

    assert.equal(profile.id, "profile-1");
    assert.deepEqual(profile.available_running_days, [
      "monday",
      "wednesday",
      "saturday",
    ]);
    assert.equal(profile.desired_runs_per_week, 3);
    assert.equal(profile.preferred_long_run_day, "saturday");
    assert.equal(profile.max_weekday_session_duration_minutes, 60);
    assert.equal(profile.max_weekend_session_duration_minutes, 120);
    assert.equal(profile.strength_training_available, true);
    assert.equal(profile.cross_training_available, true);
  });

  it("saves environment fields on the hidden profile anchor", async () => {
    const existingProfile = {
      id: "profile-1",
      user_id: "user-1",
      username: "runner-user1",
      display_name: "Runner",
      created_at: "2026-06-02T00:00:00.000Z",
      updated_at: "2026-06-02T00:00:00.000Z",
    };
    const mock = createProfilesSupabaseMock({ existingProfile });

    const profile = await saveTrainingEnvironment(
      "profile-1",
      {
        flat_route_available: false,
        hills_available: true,
        track_available: true,
        treadmill_available: true,
        typical_training_surface: "trail",
      },
      {
        supabase: mock.supabase,
        userId: "user-1",
      },
    );

    assert.equal(profile.id, "profile-1");
    assert.equal(profile.flat_route_available, false);
    assert.equal(profile.hills_available, true);
    assert.equal(profile.track_available, true);
    assert.equal(profile.treadmill_available, true);
    assert.equal(profile.typical_training_surface, "trail");
  });

  it("saves physiology fields on the hidden profile anchor", async () => {
    const existingProfile = {
      id: "profile-1",
      user_id: "user-1",
      username: "runner-user1",
      display_name: "Runner",
      created_at: "2026-06-02T00:00:00.000Z",
      updated_at: "2026-06-02T00:00:00.000Z",
    };
    const mock = createProfilesSupabaseMock({ existingProfile });

    const profile = await saveTrainingPhysiology(
      "profile-1",
      {
        max_heart_rate: 190,
        resting_heart_rate: 48,
        lactate_threshold_heart_rate: 172,
        threshold_pace_sec_per_km: 330,
        vo2max: 52.5,
        hr_zone_1_min: 100,
        hr_zone_1_max: 120,
        hr_zone_2_min: 121,
        hr_zone_2_max: 140,
        hr_zone_3_min: null,
        hr_zone_3_max: null,
        hr_zone_4_min: null,
        hr_zone_4_max: null,
        hr_zone_5_min: null,
        hr_zone_5_max: null,
      },
      {
        supabase: mock.supabase,
        userId: "user-1",
      },
    );

    assert.equal(profile.id, "profile-1");
    assert.equal(profile.max_heart_rate, 190);
    assert.equal(profile.resting_heart_rate, 48);
    assert.equal(profile.lactate_threshold_heart_rate, 172);
    assert.equal(profile.threshold_pace_sec_per_km, 330);
    assert.equal(profile.vo2max, 52.5);
    assert.equal(profile.hr_zone_1_min, 100);
    assert.equal(profile.hr_zone_1_max, 120);
    assert.equal(profile.hr_zone_2_min, 121);
    assert.equal(profile.hr_zone_2_max, 140);
  });
});
