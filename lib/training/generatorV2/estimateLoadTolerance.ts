import type {
  NormalizedV2Input,
  V2LoadToleranceEstimate,
} from "./types.ts";

export function estimateLoadTolerance(
  input: NormalizedV2Input,
): V2LoadToleranceEstimate {
  // TODO(v2): Replace these fixed placeholder distances with real load tolerance.
  const isMarathon = input.raceGoal.distance === "marathon";

  return {
    weeklyRunCount: input.selectedRunningDays.length,
    easyRunDistanceKm: isMarathon ? 6 : 5,
    longRunDistanceKm: isMarathon ? 12 : 9,
    raceDistanceKm: isMarathon ? 42.2 : 21.1,
  };
}
