import type {
  NormalizedV2Input,
  V2LoadToleranceEstimate,
  V2WeeklyVolume,
} from "./types.ts";

export function buildWeeklyVolumes(input: {
  normalizedInput: NormalizedV2Input;
  loadTolerance: V2LoadToleranceEstimate;
}): V2WeeklyVolume[] {
  const easyRunCount = Math.max(0, input.loadTolerance.weeklyRunCount - 1);

  return Array.from({ length: input.normalizedInput.totalWeeks }, (_, index) => {
    const weekNumber = index + 1;
    const isRaceWeek = weekNumber === input.normalizedInput.totalWeeks;
    const longRunKm = isRaceWeek
      ? input.loadTolerance.raceDistanceKm
      : input.loadTolerance.longRunDistanceKm;

    return {
      weekNumber,
      phase: isRaceWeek ? "race_prep" : "base",
      volumeKm: roundDistance(
        easyRunCount * input.loadTolerance.easyRunDistanceKm + longRunKm,
      ),
      longRunKm,
      isRaceWeek,
    };
  });
}

function roundDistance(distanceKm: number): number {
  return Math.round(distanceKm * 10) / 10;
}
