import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildTrainingEnvironmentInput,
  profileToTrainingEnvironmentFormState,
} from "../lib/training/environmentInputs.ts";

describe("training environment inputs", () => {
  it("builds a valid environment input", () => {
    const input = buildTrainingEnvironmentInput({
      flat_route_available: false,
      hills_available: true,
      track_available: true,
      treadmill_available: false,
      typical_training_surface: "mixed",
    });

    assert.deepEqual(input, {
      flat_route_available: false,
      hills_available: true,
      track_available: true,
      treadmill_available: false,
      typical_training_surface: "mixed",
    });
  });

  it("defaults omitted boolean fields and surface safely", () => {
    const input = buildTrainingEnvironmentInput({});

    assert.deepEqual(input, {
      flat_route_available: true,
      hills_available: false,
      track_available: false,
      treadmill_available: false,
      typical_training_surface: "road",
    });
  });

  it("accepts all allowed typical training surfaces", () => {
    for (const surface of ["road", "trail", "treadmill", "mixed", "unknown"]) {
      const input = buildTrainingEnvironmentInput({
        typical_training_surface: surface,
      });

      assert.equal(input.typical_training_surface, surface);
    }
  });

  it("rejects invalid typical training surface values", () => {
    assert.throws(
      () =>
        buildTrainingEnvironmentInput({
          typical_training_surface: "track",
        }),
      /valid typical training surface/,
    );
  });

  it("loads missing profile environment fields as form defaults", () => {
    const form = profileToTrainingEnvironmentFormState({
      id: "profile-1",
      user_id: "user-1",
      username: "runner",
      display_name: "Runner",
      created_at: "2026-06-03T00:00:00.000Z",
      updated_at: "2026-06-03T00:00:00.000Z",
    });

    assert.deepEqual(form, {
      flat_route_available: true,
      hills_available: false,
      track_available: false,
      treadmill_available: false,
      typical_training_surface: "road",
    });
  });
});
