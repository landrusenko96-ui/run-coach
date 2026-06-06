import type {
  GeneratedPlannedWorkout,
  GeneratedTrainingPlan,
  LoggedWorkout,
  PlanGenerationGoalOverrideAction,
  PlanGenerationPhaseLabel,
  PlanGoalAdjustmentSuggestion,
  RaceGoal,
  RaceResult,
  RecentTrainingWeekInput,
  RunnerProfile,
  RunningDaysPerWeek,
  TerrainAvailable,
  TrainingDay,
  WorkoutType,
} from "@/types/training";
import type { StravaActivityEvidence } from "../../strava/activityEvidence.ts";

export const V2_GENERATOR_VERSION = "rule_based_v2_skeleton" as const;

export type PlanGeneratorOptions = {
  startDate?: string;
  recentHistory?: RecentTrainingWeekInput[];
  recentHistoryWorkouts?: LoggedWorkout[];
  stravaActivityEvidence?: StravaActivityEvidence[];
  recentHistoryEvidenceWarnings?: string[];
  historicalRaceResults?: RaceResult[];
  goalAdjustmentSuggestion?: PlanGoalAdjustmentSuggestion | null;
  goalOverrideAction?: PlanGenerationGoalOverrideAction;
};

export type V2PlannedDay = {
  dateText: string;
  weekNumber: number;
  dayLabel: TrainingDay;
  isRaceDay: boolean;
};

export type NormalizedV2Input = {
  runnerProfile: RunnerProfile;
  raceGoal: RaceGoal;
  historicalRaceResults: RaceResult[];
  startDateText: string;
  raceDateText: string;
  totalWeeks: number;
  plannedDays: V2PlannedDay[];
  runningDaysPerWeek: RunningDaysPerWeek;
  selectedRunningDays: TrainingDay[];
  longRunDay: TrainingDay;
  defaultTerrain: TerrainAvailable | null;
  assumptions: string[];
  warnings: string[];
};

export type V2CapabilityEstimate = {
  easyPaceSecPerKm: number | null;
  easyPaceRange: {
    minSecPerKm: number;
    maxSecPerKm: number;
  } | null;
};

export type V2LoadToleranceEstimate = {
  weeklyRunCount: number;
  easyRunDistanceKm: number;
  longRunDistanceKm: number;
  raceDistanceKm: number;
};

export type V2GoalClassification = {
  label: "v2_skeleton_unclassified";
  feasibilityRating: null;
  fitnessConfidence: null;
};

export type V2WeeklyVolume = {
  weekNumber: number;
  phase: PlanGenerationPhaseLabel;
  volumeKm: number;
  longRunKm: number;
  isRaceWeek: boolean;
};

export type V2LongRunPlan = {
  weekNumber: number;
  distanceKm: number;
  isRaceWeek: boolean;
};

export type V2AssignedWorkout = {
  day: V2PlannedDay;
  workoutType: WorkoutType;
  isRaceDay: boolean;
};

export type V2PrescribedWorkout = GeneratedPlannedWorkout;

export type V2PlanExplanationInput = {
  normalizedInput: NormalizedV2Input;
  goalClassification: V2GoalClassification;
  weeklyVolumes: V2WeeklyVolume[];
};

export type V2GeneratedTrainingPlanMetadata =
  GeneratedTrainingPlan["trainingPlan"];

export const dayOrder: TrainingDay[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

export const fallbackTrainingDaysByCount: Record<
  RunningDaysPerWeek,
  TrainingDay[]
> = {
  2: ["tuesday", "saturday"],
  3: ["tuesday", "thursday", "saturday"],
  4: ["monday", "wednesday", "friday", "saturday"],
  5: ["monday", "tuesday", "wednesday", "friday", "saturday"],
  6: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"],
};
