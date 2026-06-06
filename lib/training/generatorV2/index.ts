import { assignWorkoutTypes } from "./assignWorkoutTypes.ts";
import { buildLongRuns } from "./buildLongRuns.ts";
import { buildWeeklyVolumes } from "./buildWeeklyVolumes.ts";
import { classifyGoal } from "./classifyGoal.ts";
import { estimateCapability } from "./estimateCapability.ts";
import { estimateLoadTolerance } from "./estimateLoadTolerance.ts";
import {
  buildDefaultTrainingPlanName,
  explainPlan,
} from "./explainPlan.ts";
import { normalizeInputs, validateGeneratorRequest } from "./normalizeInputs.ts";
import { prescribeWorkoutDetails } from "./prescribeWorkoutDetails.ts";
import { safetyPass } from "./safetyPass.ts";
import { getLocalDateText } from "../planStart.ts";
import type {
  GeneratedTrainingPlan,
  PlanGoalAdjustmentSuggestion,
  RaceGoal,
  RunnerProfile,
} from "@/types/training";
import type { PlanGeneratorOptions } from "./types.ts";

export type { PlanGeneratorOptions } from "./types.ts";
export { buildDefaultTrainingPlanName };

export function generateTrainingPlan(
  runnerProfile: RunnerProfile,
  raceGoal: RaceGoal,
  options: PlanGeneratorOptions = {},
): GeneratedTrainingPlan {
  const normalizedInput = normalizeInputs({
    runnerProfile,
    raceGoal,
    options,
  });
  const capability = estimateCapability(normalizedInput);
  const loadTolerance = estimateLoadTolerance(normalizedInput);
  const goalClassification = classifyGoal({
    normalizedInput,
    capability,
    loadTolerance,
  });
  const weeklyVolumes = buildWeeklyVolumes({
    normalizedInput,
    loadTolerance,
  });
  const longRuns = buildLongRuns({ weeklyVolumes });
  const assignedWorkouts = assignWorkoutTypes({
    normalizedInput,
    longRuns,
  });
  const prescribedWorkouts = assignedWorkouts.map((assignment) =>
    prescribeWorkoutDetails({
      normalizedInput,
      assignment,
      capability,
      loadTolerance,
    }),
  );

  return {
    trainingPlan: explainPlan({
      normalizedInput,
      goalClassification,
      weeklyVolumes,
    }),
    plannedWorkouts: safetyPass({
      workouts: prescribedWorkouts,
    }),
  };
}

export function evaluatePlanGoalAdjustment(
  _runnerProfile: RunnerProfile,
  raceGoal: RaceGoal,
  options: Omit<PlanGeneratorOptions, "goalAdjustmentSuggestion"> = {},
): PlanGoalAdjustmentSuggestion | null {
  validateGeneratorRequest({
    startDateText: options.startDate ?? getLocalDateText(),
    raceDateText: raceGoal.race_date,
    raceGoal,
  });

  // TODO(v2): Add goal classification and user confirmation once v2 logic exists.
  return null;
}
