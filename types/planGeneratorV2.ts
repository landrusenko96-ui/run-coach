import type {
  PlanGenerationAudit,
  PlanGenerationAuditMessage,
  PlanGenerationAuditReadinessStatus,
  PlanGenerationAuditSurfaceMatchQuality,
  PlanGenerationAuditWarning,
} from "./planAudit";
import type {
  StravaPerformanceConfidence,
  StravaTrainingLoadDataQuality,
  StravaTrainingLoadRampCategory,
} from "./strava";
import type {
  PlanWorkoutSubtype,
  ResolvedWorkoutPrescription,
  WorkoutLibraryVariables,
} from "../lib/training/workoutLibrary";
import type {
  GoalMode,
  RaceCourseProfile,
  RaceDistance,
  TrainingDay,
} from "./training";

export type PlanContextAuditInputV2 = Pick<
  PlanGenerationAudit,
  | "reference_date"
  | "readiness_status"
  | "blocking_reasons"
  | "warnings"
  | "data_quality"
  | "generator_inputs_preview"
> &
  Partial<Pick<PlanGenerationAudit, "goal" | "environment">>;

export type PlanContextBuildInputV2 = {
  audit: PlanContextAuditInputV2;
  referenceDate?: Date | string;
};

export type PlanContextStatusV2 = "ready" | "blocked";

export type PlanContextRiskLevelV2 = "low-risk" | "normal" | "cautious";

export type PlanContextV2 = {
  status: PlanContextStatusV2;
  referenceDate: string;
  raceDistance: RaceDistance | null;
  raceDistanceKm: number | null;
  raceDate: string | null;
  goalMode: GoalMode | null;
  totalWeeksUntilRace: number | null;
  generatedWeeks: number;
  cappedAtWeeks: number | null;
  runsPerWeek: 3 | 4 | 5 | 6 | null;
  availableRunningDays: TrainingDay[];
  preferredLongRunDay: TrainingDay | null;
  maxWeekdaySessionDurationMinutes: number | null;
  maxWeekendSessionDurationMinutes: number | null;
  flatRouteAvailable?: boolean | null;
  hillsAvailable?: boolean | null;
  trackAvailable?: boolean | null;
  treadmillAvailable?: boolean | null;
  hasFlatSpecificitySupport?: boolean | null;
  hasHillSpecificitySupport?: boolean | null;
  raceCourseProfile?: RaceCourseProfile | null;
  surfaceMatchQuality?: PlanGenerationAuditSurfaceMatchQuality | null;
  trainingLoadQuality: StravaTrainingLoadDataQuality;
  performanceConfidence: StravaPerformanceConfidence;
  recentRampCategory: StravaTrainingLoadRampCategory;
  trainingConsistency: number | null;
  durabilityRating: "high" | "medium" | "low" | "unknown";
  easyPaceSecPerKm: number | null;
  thresholdPaceSecPerKm?: number | null;
  currentEstimatedRacePaceSecPerKm: number | null;
  startingWeeklyKm: number | null;
  peakWeeklyKm: number | null;
  buildRate: number | null;
  buildWeeks: number;
  taperWeeks: number;
  riskLevel: PlanContextRiskLevelV2 | null;
};

export type GoalFeasibilityRatingV2 =
  | "blocked"
  | "finish"
  | "unknown"
  | "credible"
  | "stretch"
  | "aggressive"
  | "not_credible";

export type GoalFeasibilityV2 = {
  rating: GoalFeasibilityRatingV2;
  targetRacePaceSecPerKm: number | null;
  currentEstimatedRacePaceSecPerKm: number | null;
  paceGapPercent: number | null;
  confidence: StravaPerformanceConfidence;
  reasons: string[];
};

export type WeeklyTargetPhaseV2 =
  | "base"
  | "build"
  | "specific"
  | "peak"
  | "taper"
  | "race_prep";

export type WeeklyTargetV2 = {
  weekNumber: number;
  phase: WeeklyTargetPhaseV2;
  targetWeeklyKm: number;
  targetLongRunKm: number;
  isCutbackWeek: boolean;
  isTaperWeek: boolean;
  isRaceWeek: boolean;
  notes: string[];
  reasons: string[];
};

export type PlanExplanationSeverityV2 = "info" | "warning";

export type PlanExplanationV2 = {
  code: string;
  severity: PlanExplanationSeverityV2;
  message: string;
  relatedWeekNumbers?: number[];
  relatedSlotKeys?: string[];
  variables?: Record<string, string | number | boolean | null>;
};

export type PlanContextBuildResultV2 = {
  context: PlanContextV2;
  feasibility: GoalFeasibilityV2;
  weeklyTargets: WeeklyTargetV2[];
  explanations: PlanExplanationV2[];
  warnings: string[];
};

export type PlanContextBlockedInputV2 = {
  readinessStatus: PlanGenerationAuditReadinessStatus;
  blockingReasons: PlanGenerationAuditMessage[];
  auditWarnings: PlanGenerationAuditWarning[];
};

export type PhaseSpecificityBiasV2 =
  | "low"
  | "normal"
  | "normal_to_high"
  | "cautious";

export type PhaseIntensityBiasV2 = "normal" | "cautious";

export type PhaseCountsV2 = Record<WeeklyTargetPhaseV2, number>;

export type PhaseSummaryV2 = {
  totalWeeks: number;
  availableTrainingWeeks: number;
  taperWeeks: number;
  raceWeekNumber: number | null;
  phaseCounts: PhaseCountsV2;
  specificityBias: PhaseSpecificityBiasV2;
  intensityBias: PhaseIntensityBiasV2;
  hasCompressedPhases: boolean;
  hasPeakPhase: boolean;
};

export type PhaseAssignmentInputV2 = {
  context: PlanContextV2;
  feasibility: GoalFeasibilityV2;
  weeklyTargets: WeeklyTargetV2[];
};

export type PhaseAssignmentResultV2 = {
  weeklyTargets: WeeklyTargetV2[];
  phaseSummary: PhaseSummaryV2;
  explanations: PlanExplanationV2[];
  warnings: string[];
};

export type WeeklyWorkoutCategoryV2 =
  | "rest"
  | "easy"
  | "recovery"
  | "long_run"
  | "medium_long"
  | "steady"
  | "threshold"
  | "race_pace"
  | "vo2"
  | "hill"
  | "strides"
  | "race_day";

export type WeeklyWorkoutIntensityBucketV2 =
  | "easy"
  | "moderate"
  | "threshold"
  | "vo2"
  | "repetition";

export type WeeklyWorkoutSlotPriorityV2 =
  | "required"
  | "recommended"
  | "optional";

export type WeeklyWorkoutSlotV2 = {
  slotKey: string;
  category: WeeklyWorkoutCategoryV2;
  purpose: string;
  targetDistanceKm: number | null;
  intensityBucket: WeeklyWorkoutIntensityBucketV2;
  priority: WeeklyWorkoutSlotPriorityV2;
  mayBecomeWorkoutSubtypeLater: string[];
  reasonCodes: string[];
};

export type WeeklySkeletonIntensitySummaryV2 = {
  totalRunKm: number;
  easyKm: number;
  moderateKm: number;
  thresholdKm: number;
  vo2Km: number;
  repetitionKm: number;
  nonEasyKm: number;
  thresholdCapKm: number;
  vo2CapKm: number;
  repetitionCapKm: number;
  nonEasyCapKm: number;
  loadRiskFlags: string[];
};

export type WeeklySkeletonV2 = {
  weekNumber: number;
  phase: WeeklyTargetPhaseV2;
  targetWeeklyKm: number;
  targetLongRunKm: number;
  runCount: number;
  qualitySessionCount: number;
  hasLongRun: boolean;
  isCutbackWeek: boolean;
  isTaperWeek: boolean;
  isRaceWeek: boolean;
  workoutSlots: WeeklyWorkoutSlotV2[];
  intensitySummary: WeeklySkeletonIntensitySummaryV2;
  warnings: string[];
  reasons: string[];
};

export type WeeklySkeletonBuildInputV2 = {
  context: PlanContextV2;
  feasibility: GoalFeasibilityV2;
  phaseSummary?: PhaseSummaryV2 | null;
  weeklyTargets: WeeklyTargetV2[];
};

export type WeeklySkeletonBuildResultV2 = {
  weeklySkeletons: WeeklySkeletonV2[];
  explanations: PlanExplanationV2[];
  warnings: string[];
};

export type ScheduledWorkoutSlotV2 = WeeklyWorkoutSlotV2 & {
  date: string;
  weekday: TrainingDay;
  placementReasonCodes: string[];
  estimatedDurationMin: number | null;
  exceedsDurationCap: boolean;
};

export type CalendarWeekV2 = {
  weekNumber: number;
  phase: WeeklyTargetPhaseV2;
  weekStartDate: string;
  weekEndDate: string;
  targetWeeklyKm: number;
  targetLongRunKm: number;
  isCutbackWeek: boolean;
  isTaperWeek: boolean;
  isRaceWeek: boolean;
  scheduledSlots: ScheduledWorkoutSlotV2[];
  unscheduledSlots: WeeklyWorkoutSlotV2[];
  warnings: string[];
  reasons: string[];
};

export type CalendarPlacementInputV2 = {
  context: PlanContextV2;
  feasibility: GoalFeasibilityV2;
  weeklyTargets: WeeklyTargetV2[];
  weeklySkeletons: WeeklySkeletonV2[];
};

export type CalendarPlacementResultV2 = {
  calendarWeeks: CalendarWeekV2[];
  explanations: PlanExplanationV2[];
  warnings: string[];
};

export type SubtypeConfidenceV2 = "low" | "medium" | "high";

export type ScheduledWorkoutWithSubtypeV2 = ScheduledWorkoutSlotV2 & {
  selectedSubtype: PlanWorkoutSubtype;
  subtypeReasonCodes: string[];
  subtypeConfidence: SubtypeConfidenceV2;
};

export type SubtypeWeekV2 = {
  weekNumber: number;
  phase: WeeklyTargetPhaseV2;
  weekStartDate: string;
  weekEndDate: string;
  targetWeeklyKm: number;
  targetLongRunKm: number;
  isCutbackWeek: boolean;
  isTaperWeek: boolean;
  isRaceWeek: boolean;
  scheduledWorkouts: ScheduledWorkoutWithSubtypeV2[];
  unscheduledSlots: WeeklyWorkoutSlotV2[];
  warnings: string[];
  reasons: string[];
};

export type WorkoutSubtypeSelectionInputV2 = {
  context: PlanContextV2;
  feasibility: GoalFeasibilityV2;
  weeklyTargets: WeeklyTargetV2[];
  weeklySkeletons: WeeklySkeletonV2[];
  calendarWeeks: CalendarWeekV2[];
  phaseSummary?: PhaseSummaryV2 | null;
};

export type WorkoutSubtypeSelectionResultV2 = {
  subtypeWeeks: SubtypeWeekV2[];
  explanations: PlanExplanationV2[];
  warnings: string[];
};

export type ResolvedScheduledWorkoutV2 = ScheduledWorkoutWithSubtypeV2 & {
  originalSelectedSubtype?: PlanWorkoutSubtype;
  phase: WeeklyTargetPhaseV2;
  raceDistance: RaceDistance;
  targetWeeklyKm: number;
  targetLongRunKm: number;
  workoutType: ResolvedWorkoutPrescription["workoutType"];
  title: string;
  description: string;
  distanceKm: number | null;
  durationMin: number | null;
  targetPaceMinSecPerKm: number | null;
  targetPaceMaxSecPerKm: number | null;
  targetHrZone: string | null;
  purpose: string;
  instructions: string;
  structuredWorkout: ResolvedWorkoutPrescription["structuredWorkout"];
  durationWasCapped: boolean;
  variables: WorkoutLibraryVariables;
  prescriptionReasonCodes: string[];
  warnings: string[];
};

export type PrescriptionWeekV2 = {
  weekNumber: number;
  phase: WeeklyTargetPhaseV2;
  weekStartDate: string;
  weekEndDate: string;
  targetWeeklyKm: number;
  targetLongRunKm: number;
  isCutbackWeek: boolean;
  isTaperWeek: boolean;
  isRaceWeek: boolean;
  resolvedWorkouts: ResolvedScheduledWorkoutV2[];
  unresolvedWorkouts: ScheduledWorkoutWithSubtypeV2[];
  warnings: string[];
  reasons: string[];
};

export type PrescriptionResolutionInputV2 = {
  context: PlanContextV2;
  feasibility: GoalFeasibilityV2;
  weeklyTargets: WeeklyTargetV2[];
  weeklySkeletons: WeeklySkeletonV2[];
  calendarWeeks: CalendarWeekV2[];
  subtypeWeeks: SubtypeWeekV2[];
  phaseSummary?: PhaseSummaryV2 | null;
};

export type PrescriptionResolutionResultV2 = {
  prescriptionWeeks: PrescriptionWeekV2[];
  explanations: PlanExplanationV2[];
  warnings: string[];
};
