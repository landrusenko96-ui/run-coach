import type { SaveRaceResultInput } from "../db/raceResults.ts";
import { getLocalDateText } from "./planStart.ts";
import type {
  RaceResult,
  RaceResultDistance,
} from "../../types/training.ts";

export type RaceResultFormState = {
  id: string | null;
  distance: RaceResultDistance | "";
  finish_time: string;
  race_date: string;
};

export const raceResultDistanceOptions: {
  value: RaceResultDistance;
  label: string;
}[] = [
  { value: "5k", label: "5K" },
  { value: "10k", label: "10K" },
  { value: "half_marathon", label: "Half marathon" },
  { value: "marathon", label: "Marathon" },
];

export const emptyRaceResultForm: RaceResultFormState = {
  id: null,
  distance: "",
  finish_time: "",
  race_date: "",
};

const raceResultDistanceValues = raceResultDistanceOptions.map(
  (option) => option.value,
);

const finishTimeRangesByDistance: Record<
  RaceResultDistance,
  { min: number; max: number; label: string }
> = {
  "5k": { min: 12 * 60, max: 90 * 60, label: "12 minutes and 90 minutes" },
  "10k": { min: 25 * 60, max: 3 * 3600, label: "25 minutes and 3 hours" },
  half_marathon: {
    min: 50 * 60,
    max: 5 * 3600,
    label: "50 minutes and 5 hours",
  },
  marathon: {
    min: 1 * 3600 + 50 * 60,
    max: 8 * 3600,
    label: "1:50:00 and 8 hours",
  },
};

export function raceResultToFormState(
  raceResult: RaceResult,
): RaceResultFormState {
  return {
    id: raceResult.id,
    distance: isRaceResultDistance(raceResult.distance)
      ? raceResult.distance
      : "",
    finish_time: formatRaceResultDuration(raceResult.finish_time_seconds),
    race_date: raceResult.race_date ?? "",
  };
}

export function buildRaceResultInput(
  form: RaceResultFormState,
  profileId: string,
  options: { todayDateText?: string } = {},
): SaveRaceResultInput {
  const todayDateText = options.todayDateText ?? getLocalDateText();
  const distance = requireRaceResultDistance(form.distance);
  const finishTimeSeconds = parseRaceResultDuration(form.finish_time);
  const raceDate = validateRaceResultDate(form.race_date, todayDateText);

  validateFinishTimeRange(distance, finishTimeSeconds);

  return {
    profile_id: profileId,
    distance,
    finish_time_seconds: finishTimeSeconds,
    race_date: raceDate,
    source: "manual",
  };
}

export function parseRaceResultDuration(value: string): number {
  const trimmedValue = value.trim();

  if (!trimmedValue) {
    throw new Error("Finish time is required.");
  }

  const parts = trimmedValue.split(":");

  if (parts.length !== 2 && parts.length !== 3) {
    throw new Error("Finish time must use HH:MM:SS or MM:SS.");
  }

  const parsedParts = parts.map((part) =>
    parseDurationPart(part, "Finish time"),
  );
  const [hours, minutes, seconds] =
    parsedParts.length === 3
      ? parsedParts
      : [0, parsedParts[0], parsedParts[1]];

  if (minutes > 59) {
    throw new Error("Finish time minutes must be between 0 and 59.");
  }

  if (seconds > 59) {
    throw new Error("Finish time seconds must be between 0 and 59.");
  }

  const totalSeconds = hours * 3600 + minutes * 60 + seconds;

  if (totalSeconds <= 0) {
    throw new Error("Finish time must be greater than zero.");
  }

  return totalSeconds;
}

export function formatRaceResultDuration(value: number): string {
  if (value <= 0) {
    return "";
  }

  const hours = Math.floor(value / 3600);
  const remainingSeconds = value % 3600;
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(
    2,
    "0",
  )}:${String(seconds).padStart(2, "0")}`;
}

function requireRaceResultDistance(value: string): RaceResultDistance {
  if (isRaceResultDistance(value)) {
    return value;
  }

  throw new Error("Choose a valid race result distance.");
}

function isRaceResultDistance(value: string): value is RaceResultDistance {
  return raceResultDistanceValues.includes(value as RaceResultDistance);
}

function validateFinishTimeRange(
  distance: RaceResultDistance,
  finishTimeSeconds: number,
) {
  const range = finishTimeRangesByDistance[distance];

  if (finishTimeSeconds < range.min || finishTimeSeconds > range.max) {
    throw new Error(
      `Finish time for ${formatDistanceLabel(
        distance,
      )} must be between ${range.label}.`,
    );
  }
}

function validateRaceResultDate(
  dateText: string,
  todayDateText: string,
): string {
  if (!isValidDateText(dateText)) {
    throw new Error("Choose a valid race result date.");
  }

  if (dateText > todayDateText) {
    throw new Error("Race result date cannot be in the future.");
  }

  return dateText;
}

function parseDurationPart(value: string, label: string): number {
  if (!/^\d+$/.test(value)) {
    throw new Error(`${label} must use whole numbers.`);
  }

  return Number(value);
}

function isValidDateText(dateText: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) {
    return false;
  }

  return formatDateOnly(parseDateOnly(dateText)) === dateText;
}

function parseDateOnly(dateText: string): Date {
  const [year, month, day] = dateText.split("-").map(Number);

  return new Date(year, month - 1, day);
}

function formatDateOnly(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function formatDistanceLabel(distance: RaceResultDistance): string {
  return (
    raceResultDistanceOptions.find((option) => option.value === distance)
      ?.label ?? distance
  );
}
