import type {
  GoalMode,
  RaceCourseProfile,
  RaceDistance,
  RaceGoal,
  RaceSurface,
} from "@/types/training";
import type { SaveRaceGoalInput } from "@/lib/db/raceGoals";
import { getLocalDateText } from "./planStart.ts";

export type ActiveRaceCourseProfile = Exclude<
  RaceCourseProfile,
  "mountainous"
>;

export type RaceGoalFormState = {
  distance: RaceDistance | "";
  race_date: string;
  goal_mode: GoalMode | "";
  target_time: string;
  race_course_profile: ActiveRaceCourseProfile;
  race_surface: RaceSurface;
};

export const raceDistanceOptions: { value: RaceDistance; label: string }[] = [
  { value: "half_marathon", label: "Half marathon" },
  { value: "marathon", label: "Marathon" },
];

export const goalModeOptions: { value: GoalMode; label: string }[] = [
  { value: "finish", label: "Finish" },
  { value: "target_time", label: "Target time" },
];

export const raceCourseProfileOptions: {
  value: ActiveRaceCourseProfile;
  label: string;
}[] = [
  { value: "flat", label: "Flat" },
  { value: "rolling", label: "Rolling" },
  { value: "hilly", label: "Hilly" },
  { value: "unknown", label: "Unknown" },
];

export const raceSurfaceOptions: { value: RaceSurface; label: string }[] = [
  { value: "road", label: "Road" },
  { value: "trail", label: "Trail" },
  { value: "mixed", label: "Mixed" },
  { value: "unknown", label: "Unknown" },
];

export const emptyRaceGoalForm: RaceGoalFormState = {
  distance: "marathon",
  race_date: "",
  goal_mode: "finish",
  target_time: "",
  race_course_profile: "unknown",
  race_surface: "road",
};

const raceDistanceValues = raceDistanceOptions.map((option) => option.value);
const goalModeValues = goalModeOptions.map((option) => option.value);
const raceCourseProfileValues = raceCourseProfileOptions.map(
  (option) => option.value,
);
const raceSurfaceValues = raceSurfaceOptions.map((option) => option.value);

export function raceGoalToFormState(raceGoal: RaceGoal): RaceGoalFormState {
  const goalMode = isGoalMode(raceGoal.goal_mode)
    ? raceGoal.goal_mode
    : "finish";

  return {
    distance: isRaceDistance(raceGoal.distance) ? raceGoal.distance : "marathon",
    race_date: raceGoal.race_date ?? "",
    goal_mode: goalMode,
    target_time:
      goalMode === "target_time"
        ? formatDurationSeconds(raceGoal.target_finish_time_sec)
        : "",
    race_course_profile: isActiveRaceCourseProfile(
      raceGoal.race_course_profile,
    )
      ? raceGoal.race_course_profile
      : "unknown",
    race_surface: isRaceSurface(raceGoal.race_surface)
      ? raceGoal.race_surface
      : "road",
  };
}

export function buildRaceGoalInput(
  form: RaceGoalFormState,
  profileId: string,
  options: { todayDateText?: string } = {},
): SaveRaceGoalInput {
  const todayDateText = options.todayDateText ?? getLocalDateText();
  const distance = requireRaceDistance(form.distance);
  const goalMode = requireGoalMode(form.goal_mode);
  const raceDate = validateRaceDate(form.race_date, todayDateText);
  const raceCourseProfile = requireActiveRaceCourseProfile(
    form.race_course_profile,
  );
  const raceSurface = requireRaceSurface(form.race_surface);
  const targetFinishTimeSec =
    goalMode === "target_time" ? parseTargetTime(form.target_time) : null;

  return {
    profile_id: profileId,
    distance,
    race_date: raceDate,
    goal_mode: goalMode,
    target_finish_time_sec: targetFinishTimeSec,
    race_course_profile: raceCourseProfile,
    race_surface: raceSurface,
    is_active: true,
  };
}

export function parseTargetTime(value: string): number {
  const trimmedValue = value.trim();

  if (!trimmedValue) {
    throw new Error("Target time is required for target-time goals.");
  }

  const parts = trimmedValue.split(":");

  if (parts.length !== 2 && parts.length !== 3) {
    throw new Error("Target time must use HH:MM:SS or MM:SS.");
  }

  const parsedParts = parts.map((part) => parseTimePart(part));
  const [hours, minutes, seconds] =
    parsedParts.length === 3
      ? parsedParts
      : [0, parsedParts[0], parsedParts[1]];

  if (minutes > 59) {
    throw new Error("Target time minutes must be between 0 and 59.");
  }

  if (seconds > 59) {
    throw new Error("Target time seconds must be between 0 and 59.");
  }

  const totalSeconds = hours * 3600 + minutes * 60 + seconds;

  if (totalSeconds <= 0) {
    throw new Error("Target time must be greater than zero.");
  }

  return totalSeconds;
}

export function formatDurationSeconds(value: number | null): string {
  if (value === null || value <= 0) {
    return "";
  }

  const hours = Math.floor(value / 3600);
  const remainingSeconds = value % 3600;
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;

  return `${hours}:${String(minutes).padStart(2, "0")}:${String(
    seconds,
  ).padStart(2, "0")}`;
}

function requireRaceDistance(value: string): RaceDistance {
  if (isRaceDistance(value)) {
    return value;
  }

  throw new Error("Race distance is required.");
}

function requireGoalMode(value: string): GoalMode {
  if (isGoalMode(value)) {
    return value;
  }

  throw new Error("Goal mode is required.");
}

function requireActiveRaceCourseProfile(
  value: string,
): ActiveRaceCourseProfile {
  if (isActiveRaceCourseProfile(value)) {
    return value;
  }

  throw new Error("Choose a valid course profile.");
}

function requireRaceSurface(value: string): RaceSurface {
  if (isRaceSurface(value)) {
    return value;
  }

  throw new Error("Choose a valid race surface.");
}

function validateRaceDate(dateText: string, todayDateText: string): string {
  if (!isValidDateText(dateText)) {
    throw new Error("Choose a valid race date.");
  }

  if (dateText < todayDateText) {
    throw new Error("Race date cannot be in the past.");
  }

  const latestAllowedDateText = addYearsToDateText(todayDateText, 2);

  if (dateText > latestAllowedDateText) {
    throw new Error("Race date cannot be more than 2 years in the future.");
  }

  return dateText;
}

function isRaceDistance(value: string): value is RaceDistance {
  return raceDistanceValues.includes(value as RaceDistance);
}

function isGoalMode(value: string): value is GoalMode {
  return goalModeValues.includes(value as GoalMode);
}

function isActiveRaceCourseProfile(
  value: string,
): value is ActiveRaceCourseProfile {
  return raceCourseProfileValues.includes(value as ActiveRaceCourseProfile);
}

function isRaceSurface(value: string): value is RaceSurface {
  return raceSurfaceValues.includes(value as RaceSurface);
}

function parseTimePart(value: string): number {
  if (!/^\d+$/.test(value)) {
    throw new Error("Target time must use whole numbers.");
  }

  return Number(value);
}

function isValidDateText(dateText: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) {
    return false;
  }

  return formatDateOnly(parseDateOnly(dateText)) === dateText;
}

function addYearsToDateText(dateText: string, yearsToAdd: number): string {
  const date = parseDateOnly(dateText);
  date.setFullYear(date.getFullYear() + yearsToAdd);

  return formatDateOnly(date);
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
