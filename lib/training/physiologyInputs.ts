import type { SaveTrainingPhysiologyInput } from "@/lib/db/profiles";
import type { Profile } from "@/types/training";

export type HeartRateZoneNumber = 1 | 2 | 3 | 4 | 5;

export type HeartRateZoneFormState = {
  zone: HeartRateZoneNumber;
  min: string;
  max: string;
};

export type TrainingPhysiologyFormState = {
  threshold_pace: string;
  max_heart_rate: string;
  resting_heart_rate: string;
  lactate_threshold_heart_rate: string;
  vo2max: string;
  hr_zones: HeartRateZoneFormState[];
};

export const heartRateZoneNumbers: HeartRateZoneNumber[] = [1, 2, 3, 4, 5];

export const emptyTrainingPhysiologyForm: TrainingPhysiologyFormState = {
  threshold_pace: "",
  max_heart_rate: "",
  resting_heart_rate: "",
  lactate_threshold_heart_rate: "",
  vo2max: "",
  hr_zones: heartRateZoneNumbers.map((zone) => ({
    zone,
    min: "",
    max: "",
  })),
};

type ParsedHeartRateZone = {
  zone: HeartRateZoneNumber;
  min: number | null;
  max: number | null;
};

export function profileToTrainingPhysiologyFormState(
  profile: Partial<Profile>,
): TrainingPhysiologyFormState {
  return {
    threshold_pace: formatPaceSeconds(profile.threshold_pace_sec_per_km),
    max_heart_rate: formatOptionalNumber(profile.max_heart_rate),
    resting_heart_rate: formatOptionalNumber(profile.resting_heart_rate),
    lactate_threshold_heart_rate: formatOptionalNumber(
      profile.lactate_threshold_heart_rate,
    ),
    vo2max: formatOptionalNumber(profile.vo2max),
    hr_zones: heartRateZoneNumbers.map((zone) => ({
      zone,
      min: formatOptionalNumber(profile[`hr_zone_${zone}_min`]),
      max: formatOptionalNumber(profile[`hr_zone_${zone}_max`]),
    })),
  };
}

export function buildTrainingPhysiologyInput(
  form: TrainingPhysiologyFormState,
): SaveTrainingPhysiologyInput {
  const thresholdPaceSecPerKm = parseOptionalPace(form.threshold_pace);
  const maxHeartRate = parseOptionalIntegerInRange({
    value: form.max_heart_rate,
    label: "Max HR",
    min: 100,
    max: 240,
  });
  const restingHeartRate = parseOptionalIntegerInRange({
    value: form.resting_heart_rate,
    label: "Resting HR",
    min: 30,
    max: 100,
  });
  const lactateThresholdHeartRate = parseOptionalIntegerInRange({
    value: form.lactate_threshold_heart_rate,
    label: "Lactate threshold HR",
    min: 100,
    max: 230,
  });
  const vo2max = parseOptionalNumberInRange({
    value: form.vo2max,
    label: "VO2max",
    min: 20,
    max: 90,
  });
  const hrZones = parseHeartRateZones(form.hr_zones);

  if (
    restingHeartRate !== null &&
    maxHeartRate !== null &&
    restingHeartRate >= maxHeartRate
  ) {
    throw new Error("Resting HR must be lower than max HR.");
  }

  if (
    lactateThresholdHeartRate !== null &&
    maxHeartRate !== null &&
    lactateThresholdHeartRate > maxHeartRate
  ) {
    throw new Error("Lactate threshold HR cannot exceed max HR.");
  }

  return {
    max_heart_rate: maxHeartRate,
    resting_heart_rate: restingHeartRate,
    lactate_threshold_heart_rate: lactateThresholdHeartRate,
    threshold_pace_sec_per_km: thresholdPaceSecPerKm,
    vo2max,
    hr_zone_1_min: getZoneValue(hrZones, 1, "min"),
    hr_zone_1_max: getZoneValue(hrZones, 1, "max"),
    hr_zone_2_min: getZoneValue(hrZones, 2, "min"),
    hr_zone_2_max: getZoneValue(hrZones, 2, "max"),
    hr_zone_3_min: getZoneValue(hrZones, 3, "min"),
    hr_zone_3_max: getZoneValue(hrZones, 3, "max"),
    hr_zone_4_min: getZoneValue(hrZones, 4, "min"),
    hr_zone_4_max: getZoneValue(hrZones, 4, "max"),
    hr_zone_5_min: getZoneValue(hrZones, 5, "min"),
    hr_zone_5_max: getZoneValue(hrZones, 5, "max"),
  };
}

export function parseOptionalPace(value: string): number | null {
  const trimmedValue = value
    .trim()
    .toLowerCase()
    .replace(/\s*\/\s*km$/, "");

  if (!trimmedValue) {
    return null;
  }

  const parts = trimmedValue.split(":");

  if (parts.length !== 2) {
    throw new Error("Threshold pace must use MM:SS per km.");
  }

  const [minutes, seconds] = parts.map((part) =>
    parseWholeNumber(part, "Threshold pace"),
  );

  if (seconds > 59) {
    throw new Error("Threshold pace seconds must be between 0 and 59.");
  }

  const totalSeconds = minutes * 60 + seconds;

  if (totalSeconds < 150 || totalSeconds > 600) {
    throw new Error("Threshold pace must be between 2:30/km and 10:00/km.");
  }

  return totalSeconds;
}

function parseHeartRateZones(
  zones: HeartRateZoneFormState[],
): ParsedHeartRateZone[] {
  const parsedZones = heartRateZoneNumbers.map((zone) => {
    const formZone = zones.find((candidate) => candidate.zone === zone) ?? {
      zone,
      min: "",
      max: "",
    };
    const minText = formZone.min.trim();
    const maxText = formZone.max.trim();

    if (!minText && !maxText) {
      return { zone, min: null, max: null };
    }

    if (!minText || !maxText) {
      throw new Error(`HR zone ${zone} min and max must be entered together.`);
    }

    const min = parseOptionalIntegerInRange({
      value: minText,
      label: `HR zone ${zone} min`,
      min: 30,
      max: 240,
    });
    const max = parseOptionalIntegerInRange({
      value: maxText,
      label: `HR zone ${zone} max`,
      min: 30,
      max: 240,
    });

    if (min === null || max === null) {
      throw new Error(`HR zone ${zone} min and max must be entered together.`);
    }

    if (min > max) {
      throw new Error(`HR zone ${zone} min must be less than or equal to max.`);
    }

    return { zone, min, max };
  });

  for (const earlierZone of parsedZones) {
    if (earlierZone.max === null) {
      continue;
    }

    for (const laterZone of parsedZones) {
      if (
        laterZone.zone <= earlierZone.zone ||
        laterZone.min === null
      ) {
        continue;
      }

      if (earlierZone.max > laterZone.min) {
        throw new Error("HR zones must be ordered from lower to higher BPM.");
      }
    }
  }

  return parsedZones;
}

function getZoneValue(
  zones: ParsedHeartRateZone[],
  zone: HeartRateZoneNumber,
  field: "min" | "max",
): number | null {
  return zones.find((candidate) => candidate.zone === zone)?.[field] ?? null;
}

function parseOptionalIntegerInRange(input: {
  value: string;
  label: string;
  min: number;
  max: number;
}): number | null {
  const trimmedValue = input.value.trim();

  if (!trimmedValue) {
    return null;
  }

  const parsedValue = parseWholeNumber(trimmedValue, input.label);

  if (parsedValue < input.min || parsedValue > input.max) {
    throw new Error(
      `${input.label} must be between ${input.min} and ${input.max}.`,
    );
  }

  return parsedValue;
}

function parseOptionalNumberInRange(input: {
  value: string;
  label: string;
  min: number;
  max: number;
}): number | null {
  const trimmedValue = input.value.trim();

  if (!trimmedValue) {
    return null;
  }

  if (!/^\d+(\.\d{1,2})?$/.test(trimmedValue)) {
    throw new Error(`${input.label} must be a number.`);
  }

  const parsedValue = Number(trimmedValue);

  if (parsedValue < input.min || parsedValue > input.max) {
    throw new Error(
      `${input.label} must be between ${input.min} and ${input.max}.`,
    );
  }

  return parsedValue;
}

function parseWholeNumber(value: string, label: string): number {
  if (!/^\d+$/.test(value)) {
    throw new Error(`${label} must be a whole number.`);
  }

  return Number(value);
}

function formatOptionalNumber(value: number | null | undefined): string {
  return value === null || value === undefined ? "" : String(value);
}

function formatPaceSeconds(value: number | null | undefined): string {
  if (value === null || value === undefined || value <= 0) {
    return "";
  }

  const minutes = Math.floor(value / 60);
  const seconds = value % 60;

  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
