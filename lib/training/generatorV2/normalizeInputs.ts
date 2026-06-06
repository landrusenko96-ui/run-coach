import { getLocalDateText } from "../planStart.ts";
import { getEffectiveRunningDaysPerWeek } from "../runningDays.ts";
import type {
  RaceGoal,
  RunnerProfile,
  RunningDaysPerWeek,
  TerrainAvailable,
  TrainingDay,
} from "@/types/training";
import {
  dayOrder,
  fallbackTrainingDaysByCount,
  type NormalizedV2Input,
  type PlanGeneratorOptions,
  type V2PlannedDay,
} from "./types.ts";

export function normalizeInputs(input: {
  runnerProfile: RunnerProfile;
  raceGoal: RaceGoal;
  options: PlanGeneratorOptions;
}): NormalizedV2Input {
  const startDateText = input.options.startDate ?? getLocalDateText();
  const raceDateText = input.raceGoal.race_date;

  validateGeneratorRequest({
    startDateText,
    raceDateText,
    raceGoal: input.raceGoal,
  });

  const startDate = parseDateOnly(startDateText);
  const raceDate = parseDateOnly(raceDateText);
  const totalWeeks = Math.max(
    1,
    Math.ceil((daysBetween(startDate, raceDate) + 1) / 7),
  );
  const runningDaysPerWeek = getScheduleRunningDaysPerWeek(input.runnerProfile);
  const selectedRunningDays = selectRunningDays({
    runnerProfile: input.runnerProfile,
    runningDaysPerWeek,
  });
  const longRunDay = selectLongRunDay({
    runnerProfile: input.runnerProfile,
    selectedRunningDays,
  });
  const assumptions = [
    "Plan generator v2 skeleton is active and uses a temporary easy-run-only plan shape.",
    `Selected ${selectedRunningDays.length} running day${
      selectedRunningDays.length === 1 ? "" : "s"
    } from the saved profile availability.`,
  ];
  const warnings = [
    "The v2 coaching logic is intentionally not finalized yet; this placeholder avoids hard workouts, feasibility scoring, and goal-pace decisions.",
  ];

  if (hasHistoryOptions(input.options)) {
    assumptions.push(
      "Recent history inputs were accepted for API compatibility but are not used by the v2 skeleton yet.",
    );
  }

  if ((input.options.historicalRaceResults ?? []).length > 0) {
    assumptions.push(
      "Historical race results were accepted for future v2 logic but are not used by the skeleton yet.",
    );
  }

  if (!isPositiveNumber(input.runnerProfile.easy_pace_sec_per_km)) {
    warnings.push(
      "Easy pace is missing, so run workouts are generated without structured export documents until pace targets are available.",
    );
  }

  return {
    runnerProfile: input.runnerProfile,
    raceGoal: input.raceGoal,
    historicalRaceResults: input.options.historicalRaceResults ?? [],
    startDateText,
    raceDateText,
    totalWeeks,
    plannedDays: buildPlannedDays(startDate, raceDate),
    runningDaysPerWeek,
    selectedRunningDays,
    longRunDay,
    defaultTerrain: getDefaultTerrain(input.runnerProfile),
    assumptions,
    warnings: [
      ...warnings,
      ...(input.options.recentHistoryEvidenceWarnings ?? []),
    ],
  };
}

export function validateGeneratorRequest(input: {
  startDateText: string;
  raceDateText: string;
  raceGoal: RaceGoal;
}): void {
  if (
    input.raceGoal.distance !== "marathon" &&
    input.raceGoal.distance !== "half_marathon"
  ) {
    throw new Error(
      "Plan Generator v2 skeleton only supports marathon and half marathon goals.",
    );
  }

  const todayDateText = getLocalDateText();

  if (!isValidDateText(input.startDateText)) {
    throw new Error("Choose a valid plan start date.");
  }

  if (!isValidDateText(input.raceDateText)) {
    throw new Error(
      "Race date is missing or invalid. Update the active Race Goal before generating a plan.",
    );
  }

  if (input.startDateText < todayDateText) {
    throw new Error("Plan start date cannot be in the past.");
  }

  if (input.raceDateText < todayDateText) {
    throw new Error(
      "Race date is in the past. Update the active Race Goal before generating a plan.",
    );
  }

  if (input.raceDateText < input.startDateText) {
    throw new Error("Race date must be on or after the plan start date.");
  }
}

function selectRunningDays(input: {
  runnerProfile: RunnerProfile;
  runningDaysPerWeek: RunningDaysPerWeek;
}): TrainingDay[] {
  const newAvailableDays = sortTrainingDays(
    input.runnerProfile.available_running_days ?? [],
  );
  const legacyAvailableDays = sortTrainingDays(
    input.runnerProfile.available_training_days ?? [],
  );
  const availableDays =
    newAvailableDays.length > 0 ? newAvailableDays : legacyAvailableDays;
  const sourceDays =
    availableDays.length > 0
      ? availableDays
      : fallbackTrainingDaysByCount[input.runningDaysPerWeek];
  const requestedCount = Math.min(input.runningDaysPerWeek, sourceDays.length);
  let selectedDays = sourceDays.slice(0, requestedCount);
  const preferredLongRunDay = input.runnerProfile.preferred_long_run_day;

  if (
    preferredLongRunDay &&
    sourceDays.includes(preferredLongRunDay) &&
    !selectedDays.includes(preferredLongRunDay)
  ) {
    selectedDays = [
      ...selectedDays.slice(0, Math.max(0, selectedDays.length - 1)),
      preferredLongRunDay,
    ];
  }

  return sortTrainingDays(selectedDays);
}

function getScheduleRunningDaysPerWeek(
  runnerProfile: RunnerProfile,
): RunningDaysPerWeek {
  if (isRunningDaysPerWeek(runnerProfile.desired_runs_per_week)) {
    return runnerProfile.desired_runs_per_week;
  }

  if (isRunningDaysPerWeek(runnerProfile.running_days_per_week)) {
    return runnerProfile.running_days_per_week;
  }

  return getEffectiveRunningDaysPerWeek({
    running_days_per_week: null,
    training_aggressiveness: runnerProfile.training_aggressiveness,
  });
}

function isRunningDaysPerWeek(value: number | null): value is RunningDaysPerWeek {
  return value === 2 || value === 3 || value === 4 || value === 5 || value === 6;
}

function selectLongRunDay(input: {
  runnerProfile: RunnerProfile;
  selectedRunningDays: TrainingDay[];
}): TrainingDay {
  if (
    input.runnerProfile.preferred_long_run_day &&
    input.selectedRunningDays.includes(input.runnerProfile.preferred_long_run_day)
  ) {
    return input.runnerProfile.preferred_long_run_day;
  }

  if (input.selectedRunningDays.includes("saturday")) {
    return "saturday";
  }

  return input.selectedRunningDays.at(-1) ?? "saturday";
}

function buildPlannedDays(startDate: Date, raceDate: Date): V2PlannedDay[] {
  const plannedDays: V2PlannedDay[] = [];
  const totalDays = daysBetween(startDate, raceDate) + 1;

  for (let dayOffset = 0; dayOffset < totalDays; dayOffset += 1) {
    const date = addDays(startDate, dayOffset);
    const dateText = formatDateOnly(date);

    plannedDays.push({
      dateText,
      weekNumber: Math.floor(dayOffset / 7) + 1,
      dayLabel: getTrainingDay(date),
      isRaceDay: dateText === formatDateOnly(raceDate),
    });
  }

  return plannedDays;
}

function getDefaultTerrain(runnerProfile: RunnerProfile): TerrainAvailable | null {
  const newEnvironmentTerrain = getNewEnvironmentTerrain(runnerProfile);

  if (newEnvironmentTerrain.length > 0) {
    return newEnvironmentTerrain[0];
  }

  return runnerProfile.terrain_available?.[0] ?? null;
}

function getNewEnvironmentTerrain(
  runnerProfile: RunnerProfile,
): TerrainAvailable[] {
  const hasNewEnvironmentFields =
    runnerProfile.flat_route_available !== undefined ||
    runnerProfile.hills_available !== undefined ||
    runnerProfile.track_available !== undefined ||
    runnerProfile.treadmill_available !== undefined ||
    runnerProfile.typical_training_surface !== undefined;

  if (!hasNewEnvironmentFields) {
    return [];
  }

  const terrainAvailable: TerrainAvailable[] = [];

  if (runnerProfile.flat_route_available) {
    terrainAvailable.push("flat");
  }

  if (runnerProfile.hills_available) {
    terrainAvailable.push("hills");
  }

  if (runnerProfile.track_available) {
    terrainAvailable.push("track");
  }

  if (runnerProfile.treadmill_available) {
    terrainAvailable.push("treadmill");
  }

  if (runnerProfile.typical_training_surface === "trail") {
    terrainAvailable.push("trails");
  }

  return terrainAvailable;
}

function sortTrainingDays(trainingDays: TrainingDay[]): TrainingDay[] {
  return dayOrder.filter((day) => trainingDays.includes(day));
}

function hasHistoryOptions(options: PlanGeneratorOptions): boolean {
  return (
    (options.recentHistory?.length ?? 0) > 0 ||
    (options.recentHistoryWorkouts?.length ?? 0) > 0 ||
    (options.stravaActivityEvidence?.length ?? 0) > 0
  );
}

function isPositiveNumber(value: number | null): value is number {
  return value !== null && Number.isFinite(value) && value > 0;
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

function addDays(date: Date, daysToAdd: number): Date {
  const nextDate = new Date(date);
  nextDate.setDate(nextDate.getDate() + daysToAdd);

  return nextDate;
}

function daysBetween(startDate: Date, endDate: Date): number {
  const millisecondsPerDay = 1000 * 60 * 60 * 24;

  return Math.round(
    (endDate.getTime() - startDate.getTime()) / millisecondsPerDay,
  );
}

function getTrainingDay(date: Date): TrainingDay {
  const dayByJsDay: Record<number, TrainingDay> = {
    0: "sunday",
    1: "monday",
    2: "tuesday",
    3: "wednesday",
    4: "thursday",
    5: "friday",
    6: "saturday",
  };

  return dayByJsDay[date.getDay()];
}
