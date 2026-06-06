import type { V2PrescribedWorkout } from "./types.ts";

export function safetyPass(input: {
  workouts: V2PrescribedWorkout[];
}): V2PrescribedWorkout[] {
  // TODO(v2): Replace this with the real v2 safety pass after coaching logic exists.
  return input.workouts.map((workout) => {
    if (workout.workout_type === "rest") {
      return {
        ...workout,
        distance_km: null,
        duration_min: null,
        target_pace_min_sec_per_km: null,
        target_pace_max_sec_per_km: null,
        target_hr_zone: null,
        terrain: null,
        structured_workout: null,
      };
    }

    if (
      workout.target_pace_min_sec_per_km === null ||
      workout.target_pace_max_sec_per_km === null
    ) {
      return {
        ...workout,
        structured_workout: null,
      };
    }

    return workout;
  });
}
