import { buildStructuredWorkout } from "../structuredWorkout.ts";
import type { GeneratedPlannedWorkout, RaceDistance } from "@/types/training";
import type {
  NormalizedV2Input,
  V2AssignedWorkout,
  V2CapabilityEstimate,
  V2LoadToleranceEstimate,
  V2PrescribedWorkout,
} from "./types.ts";

export function prescribeWorkoutDetails(input: {
  normalizedInput: NormalizedV2Input;
  assignment: V2AssignedWorkout;
  capability: V2CapabilityEstimate;
  loadTolerance: V2LoadToleranceEstimate;
}): V2PrescribedWorkout {
  const baseWorkout = buildBaseWorkout(input);

  if (
    baseWorkout.workout_type === "rest" ||
    input.capability.easyPaceRange === null
  ) {
    return {
      ...baseWorkout,
      structured_workout: null,
    };
  }

  return {
    ...baseWorkout,
    structured_workout: buildStructuredWorkout(baseWorkout),
  };
}

function buildBaseWorkout(input: {
  normalizedInput: NormalizedV2Input;
  assignment: V2AssignedWorkout;
  capability: V2CapabilityEstimate;
  loadTolerance: V2LoadToleranceEstimate;
}): Omit<GeneratedPlannedWorkout, "structured_workout"> {
  const details = getWorkoutDetails(input);

  return {
    profile_id: input.normalizedInput.runnerProfile.id,
    race_goal_id: input.normalizedInput.raceGoal.id,
    workout_date: input.assignment.day.dateText,
    week_number: input.assignment.day.weekNumber,
    day_label: input.assignment.day.dayLabel,
    workout_type: input.assignment.workoutType,
    title: details.title,
    description: details.description,
    distance_km: details.distanceKm,
    duration_min: getDurationMin({
      distanceKm: details.distanceKm,
      paceSecPerKm: input.capability.easyPaceSecPerKm,
    }),
    target_pace_min_sec_per_km: input.capability.easyPaceRange?.minSecPerKm ?? null,
    target_pace_max_sec_per_km: input.capability.easyPaceRange?.maxSecPerKm ?? null,
    target_hr_zone: null,
    terrain:
      input.assignment.workoutType === "rest"
        ? null
        : input.normalizedInput.defaultTerrain,
    purpose: details.purpose,
    instructions: details.instructions,
    status: "planned",
  };
}

function getWorkoutDetails(input: {
  normalizedInput: NormalizedV2Input;
  assignment: V2AssignedWorkout;
  loadTolerance: V2LoadToleranceEstimate;
}): {
  title: string;
  description: string | null;
  distanceKm: number | null;
  purpose: string | null;
  instructions: string | null;
} {
  if (input.assignment.workoutType === "rest") {
    return {
      title: "Rest day",
      description: "No run is planned today.",
      distanceKm: null,
      purpose: "Recovery and space between run days.",
      instructions: "Keep the day easy. Log a workout only if you intentionally train.",
    };
  }

  if (input.assignment.isRaceDay) {
    return {
      title: `${formatRaceDistance(input.normalizedInput.raceGoal.distance)} race day`,
      description:
        "Race day placeholder from the v2 skeleton. Specific race execution guidance will be added later.",
      distanceKm: input.loadTolerance.raceDistanceKm,
      purpose: "Race day.",
      instructions:
        "Follow your chosen race plan. The v2 skeleton does not prescribe goal-pace strategy yet.",
    };
  }

  if (input.assignment.workoutType === "long_run") {
    return {
      title: "Easy long run",
      description: "Temporary v2 skeleton long run.",
      distanceKm: input.loadTolerance.longRunDistanceKm,
      purpose: "Maintain a simple weekly long-run habit while v2 coaching is rebuilt.",
      instructions: "Keep this comfortable and controlled.",
    };
  }

  return {
    title: "Easy run",
    description: "Temporary v2 skeleton easy run.",
    distanceKm: input.loadTolerance.easyRunDistanceKm,
    purpose: "Maintain easy aerobic running while v2 coaching is rebuilt.",
    instructions: "Keep this relaxed. Do not turn it into a hard workout.",
  };
}

function getDurationMin(input: {
  distanceKm: number | null;
  paceSecPerKm: number | null;
}): number | null {
  if (input.distanceKm === null || input.paceSecPerKm === null) {
    return null;
  }

  return Math.max(1, Math.round((input.distanceKm * input.paceSecPerKm) / 60));
}

function formatRaceDistance(distance: RaceDistance): string {
  return distance === "marathon" ? "Marathon" : "Half marathon";
}
