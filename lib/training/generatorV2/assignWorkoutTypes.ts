import type {
  NormalizedV2Input,
  V2AssignedWorkout,
  V2LongRunPlan,
} from "./types.ts";

export function assignWorkoutTypes(input: {
  normalizedInput: NormalizedV2Input;
  longRuns: V2LongRunPlan[];
}): V2AssignedWorkout[] {
  const longRunWeeks = new Set(input.longRuns.map((week) => week.weekNumber));

  return input.normalizedInput.plannedDays.map((day) => {
    if (day.isRaceDay) {
      return {
        day,
        workoutType: "long_run",
        isRaceDay: true,
      };
    }

    if (!input.normalizedInput.selectedRunningDays.includes(day.dayLabel)) {
      return {
        day,
        workoutType: "rest",
        isRaceDay: false,
      };
    }

    if (
      day.dayLabel === input.normalizedInput.longRunDay &&
      longRunWeeks.has(day.weekNumber)
    ) {
      return {
        day,
        workoutType: "long_run",
        isRaceDay: false,
      };
    }

    return {
      day,
      workoutType: "easy",
      isRaceDay: false,
    };
  });
}
