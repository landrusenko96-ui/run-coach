import type {
  DesiredRunsPerWeek,
  Profile,
  TrainingDay,
} from "@/types/training";
import type { SaveTrainingScheduleInput } from "@/lib/db/profiles";

export type TrainingScheduleFormState = {
  available_running_days: TrainingDay[];
  desired_runs_per_week: string;
  preferred_long_run_day: TrainingDay | "";
  max_weekday_session_duration_minutes: string;
  max_weekend_session_duration_minutes: string;
  strength_training_available: boolean;
  cross_training_available: boolean;
};

export const trainingDayOptions: { value: TrainingDay; label: string }[] = [
  { value: "monday", label: "Monday" },
  { value: "tuesday", label: "Tuesday" },
  { value: "wednesday", label: "Wednesday" },
  { value: "thursday", label: "Thursday" },
  { value: "friday", label: "Friday" },
  { value: "saturday", label: "Saturday" },
  { value: "sunday", label: "Sunday" },
];

export const desiredRunsPerWeekOptions: DesiredRunsPerWeek[] = [3, 4, 5, 6];

export const emptyTrainingScheduleForm: TrainingScheduleFormState = {
  available_running_days: [],
  desired_runs_per_week: "",
  preferred_long_run_day: "",
  max_weekday_session_duration_minutes: "",
  max_weekend_session_duration_minutes: "",
  strength_training_available: false,
  cross_training_available: false,
};

const trainingDayValues = trainingDayOptions.map((option) => option.value);

export function profileToTrainingScheduleFormState(
  profile: Partial<Profile>,
): TrainingScheduleFormState {
  const availableRunningDays = normalizeTrainingDays(
    profile.available_running_days ?? [],
  );
  const preferredLongRunDay =
    profile.preferred_long_run_day &&
    availableRunningDays.includes(profile.preferred_long_run_day)
      ? profile.preferred_long_run_day
      : "";

  return {
    available_running_days: availableRunningDays,
    desired_runs_per_week: profile.desired_runs_per_week
      ? String(profile.desired_runs_per_week)
      : "",
    preferred_long_run_day: preferredLongRunDay,
    max_weekday_session_duration_minutes:
      profile.max_weekday_session_duration_minutes === null ||
      profile.max_weekday_session_duration_minutes === undefined
        ? ""
        : String(profile.max_weekday_session_duration_minutes),
    max_weekend_session_duration_minutes:
      profile.max_weekend_session_duration_minutes === null ||
      profile.max_weekend_session_duration_minutes === undefined
        ? ""
        : String(profile.max_weekend_session_duration_minutes),
    strength_training_available:
      profile.strength_training_available === true,
    cross_training_available: profile.cross_training_available === true,
  };
}

export function buildTrainingScheduleInput(
  form: TrainingScheduleFormState,
): SaveTrainingScheduleInput {
  const availableRunningDays = normalizeTrainingDays(
    form.available_running_days,
  );

  if (availableRunningDays.length < 3) {
    throw new Error("Choose at least 3 available running days.");
  }

  const desiredRunsPerWeek = parseDesiredRunsPerWeek(
    form.desired_runs_per_week,
  );

  if (desiredRunsPerWeek > availableRunningDays.length) {
    throw new Error(
      "Desired runs per week cannot exceed selected available running days.",
    );
  }

  const preferredLongRunDay = requirePreferredLongRunDay(
    form.preferred_long_run_day,
  );

  if (!availableRunningDays.includes(preferredLongRunDay)) {
    throw new Error(
      "Preferred long-run day must be one of the available running days.",
    );
  }

  const maxWeekdayDuration = parseDurationMinutes({
    value: form.max_weekday_session_duration_minutes,
    label: "Max weekday session duration",
    min: 20,
    max: 180,
  });
  const maxWeekendDuration = parseDurationMinutes({
    value: form.max_weekend_session_duration_minutes,
    label: "Max weekend session duration",
    min: 30,
    max: 300,
  });

  if (maxWeekendDuration < maxWeekdayDuration) {
    throw new Error(
      "Max weekend session duration must be greater than or equal to max weekday session duration.",
    );
  }

  return {
    available_running_days: availableRunningDays,
    desired_runs_per_week: desiredRunsPerWeek,
    preferred_long_run_day: preferredLongRunDay,
    max_weekday_session_duration_minutes: maxWeekdayDuration,
    max_weekend_session_duration_minutes: maxWeekendDuration,
    strength_training_available: form.strength_training_available === true,
    cross_training_available: form.cross_training_available === true,
  };
}

export function toggleTrainingDay(input: {
  selectedDays: TrainingDay[];
  day: TrainingDay;
}): TrainingDay[] {
  const selectedDays = input.selectedDays.includes(input.day)
    ? input.selectedDays.filter((selectedDay) => selectedDay !== input.day)
    : [...input.selectedDays, input.day];

  return sortTrainingDays(selectedDays);
}

export function sortTrainingDays(days: TrainingDay[]): TrainingDay[] {
  return trainingDayValues.filter((day) => days.includes(day));
}

function normalizeTrainingDays(days: string[]): TrainingDay[] {
  const normalizedDays: TrainingDay[] = [];

  for (const day of days) {
    if (!isTrainingDay(day)) {
      throw new Error("Choose valid available running days.");
    }

    if (normalizedDays.includes(day)) {
      throw new Error("Choose each available running day only once.");
    }

    normalizedDays.push(day);
  }

  return sortTrainingDays(normalizedDays);
}

function parseDesiredRunsPerWeek(value: string): DesiredRunsPerWeek {
  const parsedValue = parseRequiredInteger(value, "Desired runs per week");

  if (
    !desiredRunsPerWeekOptions.includes(parsedValue as DesiredRunsPerWeek)
  ) {
    throw new Error("Desired runs per week must be 3, 4, 5, or 6.");
  }

  return parsedValue as DesiredRunsPerWeek;
}

function requirePreferredLongRunDay(value: string): TrainingDay {
  if (isTrainingDay(value)) {
    return value;
  }

  throw new Error("Preferred long-run day is required.");
}

function parseDurationMinutes(input: {
  value: string;
  label: string;
  min: number;
  max: number;
}): number {
  const parsedValue = parseRequiredInteger(input.value, input.label);

  if (parsedValue < input.min || parsedValue > input.max) {
    throw new Error(
      `${input.label} must be between ${input.min} and ${input.max} minutes.`,
    );
  }

  return parsedValue;
}

function parseRequiredInteger(value: string, label: string): number {
  const trimmedValue = value.trim();

  if (!trimmedValue) {
    throw new Error(`${label} is required.`);
  }

  if (!/^\d+$/.test(trimmedValue)) {
    throw new Error(`${label} must be a whole number.`);
  }

  return Number(trimmedValue);
}

function isTrainingDay(value: string): value is TrainingDay {
  return trainingDayValues.includes(value as TrainingDay);
}
