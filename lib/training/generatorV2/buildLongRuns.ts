import type { V2LongRunPlan, V2WeeklyVolume } from "./types.ts";

export function buildLongRuns(input: {
  weeklyVolumes: V2WeeklyVolume[];
}): V2LongRunPlan[] {
  // TODO(v2): Replace this one-to-one weekly long-run map with real progression.
  return input.weeklyVolumes.map((week) => ({
    weekNumber: week.weekNumber,
    distanceKm: week.longRunKm,
    isRaceWeek: week.isRaceWeek,
  }));
}
