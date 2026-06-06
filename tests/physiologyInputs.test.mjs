import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildTrainingPhysiologyInput,
  emptyTrainingPhysiologyForm,
  profileToTrainingPhysiologyFormState,
} from "../lib/training/physiologyInputs.ts";

function makeForm(overrides = {}) {
  return {
    ...emptyTrainingPhysiologyForm,
    hr_zones: emptyTrainingPhysiologyForm.hr_zones.map((zone) => ({
      ...zone,
    })),
    ...overrides,
  };
}

function makeZones(overrides = {}) {
  return emptyTrainingPhysiologyForm.hr_zones.map((zone) => ({
    ...zone,
    ...(overrides[zone.zone] ?? {}),
  }));
}

describe("training physiology inputs", () => {
  it("builds a valid physiology input", () => {
    const input = buildTrainingPhysiologyInput(
      makeForm({
        threshold_pace: "5:30/km",
        max_heart_rate: "190",
        resting_heart_rate: "48",
        lactate_threshold_heart_rate: "172",
        vo2max: "52.5",
        hr_zones: makeZones({
          1: { min: "100", max: "120" },
          2: { min: "121", max: "140" },
          3: { min: "141", max: "160" },
        }),
      }),
    );

    assert.deepEqual(input, {
      max_heart_rate: 190,
      resting_heart_rate: 48,
      lactate_threshold_heart_rate: 172,
      threshold_pace_sec_per_km: 330,
      vo2max: 52.5,
      hr_zone_1_min: 100,
      hr_zone_1_max: 120,
      hr_zone_2_min: 121,
      hr_zone_2_max: 140,
      hr_zone_3_min: 141,
      hr_zone_3_max: 160,
      hr_zone_4_min: null,
      hr_zone_4_max: null,
      hr_zone_5_min: null,
      hr_zone_5_max: null,
    });
  });

  it("saves all blank physiology inputs as nulls", () => {
    const input = buildTrainingPhysiologyInput(makeForm());

    assert.deepEqual(input, {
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
    });
  });

  it("rejects invalid max HR values", () => {
    assert.throws(
      () => buildTrainingPhysiologyInput(makeForm({ max_heart_rate: "99" })),
      /Max HR must be between 100 and 240/,
    );
    assert.throws(
      () => buildTrainingPhysiologyInput(makeForm({ max_heart_rate: "241" })),
      /Max HR must be between 100 and 240/,
    );
  });

  it("rejects invalid resting HR values", () => {
    assert.throws(
      () => buildTrainingPhysiologyInput(makeForm({ resting_heart_rate: "29" })),
      /Resting HR must be between 30 and 100/,
    );
    assert.throws(
      () =>
        buildTrainingPhysiologyInput(makeForm({ resting_heart_rate: "101" })),
      /Resting HR must be between 30 and 100/,
    );
  });

  it("rejects resting HR at or above max HR", () => {
    assert.throws(
      () =>
        buildTrainingPhysiologyInput(
          makeForm({
            max_heart_rate: "100",
            resting_heart_rate: "100",
          }),
        ),
      /Resting HR must be lower than max HR/,
    );
  });

  it("rejects lactate threshold HR above max HR", () => {
    assert.throws(
      () =>
        buildTrainingPhysiologyInput(
          makeForm({
            max_heart_rate: "170",
            lactate_threshold_heart_rate: "171",
          }),
        ),
      /Lactate threshold HR cannot exceed max HR/,
    );
  });

  it("rejects invalid threshold pace formats", () => {
    assert.throws(
      () => buildTrainingPhysiologyInput(makeForm({ threshold_pace: "5" })),
      /Threshold pace must use MM:SS per km/,
    );
    assert.throws(
      () => buildTrainingPhysiologyInput(makeForm({ threshold_pace: "5:90" })),
      /Threshold pace seconds must be between 0 and 59/,
    );
  });

  it("saves valid threshold pace as seconds per kilometer", () => {
    const input = buildTrainingPhysiologyInput(
      makeForm({ threshold_pace: "4:45" }),
    );

    assert.equal(input.threshold_pace_sec_per_km, 285);
  });

  it("rejects invalid VO2max values", () => {
    assert.throws(
      () => buildTrainingPhysiologyInput(makeForm({ vo2max: "19.9" })),
      /VO2max must be between 20 and 90/,
    );
    assert.throws(
      () => buildTrainingPhysiologyInput(makeForm({ vo2max: "90.1" })),
      /VO2max must be between 20 and 90/,
    );
  });

  it("requires HR zone min and max together", () => {
    assert.throws(
      () =>
        buildTrainingPhysiologyInput(
          makeForm({
            hr_zones: makeZones({
              1: { min: "100", max: "" },
            }),
          }),
        ),
      /HR zone 1 min and max must be entered together/,
    );
  });

  it("rejects HR zone min above max", () => {
    assert.throws(
      () =>
        buildTrainingPhysiologyInput(
          makeForm({
            hr_zones: makeZones({
              2: { min: "150", max: "140" },
            }),
          }),
        ),
      /HR zone 2 min must be less than or equal to max/,
    );
  });

  it("rejects HR zone values outside the BPM range", () => {
    assert.throws(
      () =>
        buildTrainingPhysiologyInput(
          makeForm({
            hr_zones: makeZones({
              1: { min: "29", max: "120" },
            }),
          }),
        ),
      /HR zone 1 min must be between 30 and 240/,
    );
  });

  it("rejects HR zones that are not ordered by zone number", () => {
    assert.throws(
      () =>
        buildTrainingPhysiologyInput(
          makeForm({
            hr_zones: makeZones({
              1: { min: "100", max: "140" },
              3: { min: "130", max: "150" },
            }),
          }),
        ),
      /HR zones must be ordered from lower to higher BPM/,
    );
  });

  it("loads saved physiology fields back into form state", () => {
    const form = profileToTrainingPhysiologyFormState({
      threshold_pace_sec_per_km: 330,
      max_heart_rate: 190,
      resting_heart_rate: 48,
      lactate_threshold_heart_rate: 172,
      vo2max: 52.5,
      hr_zone_1_min: 100,
      hr_zone_1_max: 120,
    });

    assert.equal(form.threshold_pace, "5:30");
    assert.equal(form.max_heart_rate, "190");
    assert.equal(form.resting_heart_rate, "48");
    assert.equal(form.lactate_threshold_heart_rate, "172");
    assert.equal(form.vo2max, "52.5");
    assert.deepEqual(form.hr_zones[0], {
      zone: 1,
      min: "100",
      max: "120",
    });
  });
});
