import type { PlannedWorkout, TrainingPlan } from "@/types/training";

type GenerateAndSaveTrainingPlanOptions = {
  planName?: string;
  replaceActivePlan?: boolean;
  startDate?: string;
};

type GenerateAndSaveTrainingPlanResult = {
  success: boolean;
  message: string;
  needsConfirmation: boolean;
  plan: TrainingPlan | null;
  workouts: PlannedWorkout[];
  assumptions: string[];
  warnings: string[];
};

export async function generateAndSaveTrainingPlan(
  _options: GenerateAndSaveTrainingPlanOptions = {},
): Promise<GenerateAndSaveTrainingPlanResult> {
  return {
    success: false,
    message:
      "Plan generation is temporarily disabled while setup inputs are being rebuilt.",
    needsConfirmation: false,
    plan: null,
    workouts: [],
    assumptions: [],
    warnings: [],
  };
}
