import type {
  GoalMode,
  RaceCourseProfile,
  RaceDistance,
  RaceResult,
  RaceSurface,
  TrainingDay,
  TypicalTrainingSurface,
} from "./training";
import type {
  StravaActivityHistorySummary,
  StravaPerformanceBestEffort,
  StravaPerformanceConfidence,
  StravaPerformanceEasyPaceEstimate,
  StravaPerformanceHardEffortCandidate,
  StravaPerformanceRaceEstimate,
  StravaPerformanceThresholdEstimate,
  StravaTrainingLoadDataQuality,
  StravaTrainingLoadRampCategory,
  StravaTrainingLoadTrendDirection,
} from "./strava";

export type PlanGenerationAuditReadinessStatus =
  | "ready"
  | "ready_with_warnings"
  | "blocked";

export type PlanGenerationAuditWarningSeverity =
  | "info"
  | "caution"
  | "important";

export type PlanGenerationAuditQuality =
  | "minimal"
  | "basic"
  | "good"
  | "strong";

export type PlanGenerationAuditPhysiologyQuality =
  | "none"
  | "partial"
  | "useful";

export type PlanGenerationAuditSurfaceMatchQuality =
  | "good"
  | "partial"
  | "unknown"
  | "mismatch";

export type PlanGenerationAuditMessage = {
  code: string;
  message: string;
};

export type PlanGenerationAuditWarning = PlanGenerationAuditMessage & {
  severity: PlanGenerationAuditWarningSeverity;
};

export type PlanGenerationAuditMissingData = {
  code: string;
  label: string;
  impact: string;
};

export type PlanGenerationAuditRaceResultSummary = Pick<
  RaceResult,
  "id" | "distance" | "finish_time_seconds" | "race_date" | "source"
>;

export type PlanGenerationAuditGoal = {
  race_distance: RaceDistance | null;
  race_date: string | null;
  weeks_until_race: number | null;
  goal_mode: GoalMode | null;
  target_time_seconds: number | null;
  target_pace_seconds_per_km: number | null;
  race_course_profile: RaceCourseProfile | null;
  race_surface: RaceSurface | null;
};

export type PlanGenerationAuditSchedule = {
  available_running_days: TrainingDay[];
  desired_runs_per_week: number | null;
  preferred_long_run_day: TrainingDay | null;
  max_weekday_session_duration_minutes: number | null;
  max_weekend_session_duration_minutes: number | null;
  strength_training_available: boolean;
  cross_training_available: boolean;
  available_day_count: number;
  schedule_valid: boolean;
  schedule_notes: string[];
};

export type PlanGenerationAuditEnvironment = {
  flat_route_available: boolean;
  hills_available: boolean;
  track_available: boolean;
  treadmill_available: boolean;
  typical_training_surface: TypicalTrainingSurface | null;
  race_course_profile: RaceCourseProfile | null;
  race_surface: RaceSurface | null;
  has_flat_specificity_support: boolean;
  has_hill_specificity_support: boolean;
  surface_match_quality: PlanGenerationAuditSurfaceMatchQuality;
};

export type PlanGenerationAuditPhysiology = {
  has_threshold_pace: boolean;
  threshold_pace_seconds_per_km: number | null;
  has_hr_zones: boolean;
  max_hr: number | null;
  resting_hr: number | null;
  lactate_threshold_hr: number | null;
  vo2max: number | null;
  physiology_data_quality: PlanGenerationAuditPhysiologyQuality;
};

export type PlanGenerationAuditHistoricalResults = {
  result_count: number;
  latest_result_date: string | null;
  best_5k_result: PlanGenerationAuditRaceResultSummary | null;
  best_10k_result: PlanGenerationAuditRaceResultSummary | null;
  best_half_marathon_result: PlanGenerationAuditRaceResultSummary | null;
  best_marathon_result: PlanGenerationAuditRaceResultSummary | null;
  most_recent_same_distance_result: PlanGenerationAuditRaceResultSummary | null;
  has_same_distance_history: boolean;
};

export type PlanGenerationAuditStravaRawHistory = {
  strava_connected: boolean;
  last_refresh_at: string | null;
  lookback_days: number;
  fetched_summary_count: number | null;
  running_activity_count: number;
  imported_new_count: number | null;
  updated_existing_count: number | null;
  skipped_non_run_count: number | null;
  detail_fetched_count: number | null;
  detail_failed_count: number | null;
  streams_fetched_count: number | null;
  streams_failed_count: number | null;
  raw_history_available: boolean;
};

export type PlanGenerationAuditTrainingLoad = {
  data_quality: StravaTrainingLoadDataQuality;
  total_runs_8w: number | null;
  total_distance_km_8w: number | null;
  average_runs_per_week: number | null;
  weekly_km_by_week: number[];
  average_weekly_km: number | null;
  median_weekly_km: number | null;
  max_weekly_km: number | null;
  min_weekly_km: number | null;
  completed_weeks: number | null;
  training_consistency: number | null;
  average_weekly_time_seconds: number | null;
  max_weekly_time_seconds: number | null;
  longest_run_distance_km_8w: number | null;
  longest_run_duration_seconds_8w: number | null;
  average_long_run_distance_km: number | null;
  median_long_run_distance_km: number | null;
  long_run_share_of_weekly_volume_avg: number | null;
  long_run_share_of_weekly_volume_max: number | null;
  average_weekly_elevation_gain_meters: number | null;
  recent_ramp_ratio: number | null;
  recent_ramp_category: StravaTrainingLoadRampCategory;
  load_trend_direction: StravaTrainingLoadTrendDirection;
};

export type PlanGenerationAuditPerformance = {
  performance_confidence: StravaPerformanceConfidence;
  fastest_recent_5k_effort: StravaPerformanceBestEffort | null;
  fastest_recent_10k_effort: StravaPerformanceBestEffort | null;
  fastest_recent_hm_like_effort: StravaPerformanceBestEffort | null;
  best_recent_long_run_pace_seconds_per_km: number | null;
  easy_pace_estimate: StravaPerformanceEasyPaceEstimate;
  threshold_pace_estimate: StravaPerformanceThresholdEstimate | null;
  race_estimate_basis: StravaPerformanceRaceEstimate["estimate_basis"];
  race_estimate_confidence: StravaPerformanceRaceEstimate["estimate_confidence"];
  half_marathon_range_low_seconds: number | null;
  half_marathon_range_high_seconds: number | null;
  marathon_range_low_seconds: number | null;
  marathon_range_high_seconds: number | null;
  capability_floors: StravaPerformanceRaceEstimate["capability_floors"] | null;
  current_half_marathon_estimate:
    | StravaPerformanceRaceEstimate["current_half_marathon_estimate_seconds"]
    | null;
  current_marathon_estimate:
    | StravaPerformanceRaceEstimate["current_marathon_estimate_seconds"]
    | null;
  hr_activity_count: number;
  hr_activity_share: number;
  hr_stream_activity_count: number;
  hr_stream_share: number;
  stream_activity_count: number;
  stream_activity_share: number;
  average_pace_fade_percent_long_runs: number | null;
  worst_pace_fade_percent: number | null;
  pace_fade_activity_count: number;
  average_hr_drift_percent: number | null;
  worst_hr_drift_percent: number | null;
  hr_drift_activity_count: number;
  hard_effort_candidates: StravaPerformanceHardEffortCandidate[];
  marathon_durability_rating: "high" | "medium" | "low" | "unknown";
  half_marathon_durability_rating: "high" | "medium" | "low" | "unknown";
};

export type PlanGenerationAuditDataQuality = {
  manual_inputs_complete: boolean;
  strava_load_quality: StravaTrainingLoadDataQuality;
  strava_performance_confidence: StravaPerformanceConfidence;
  physiology_quality: PlanGenerationAuditPhysiologyQuality;
  historical_results_available: boolean;
  overall_input_quality: PlanGenerationAuditQuality;
};

export type PlanGenerationAuditGeneratorPreview = {
  race_distance: RaceDistance | null;
  race_date: string | null;
  weeks_until_race: number | null;
  goal_mode: GoalMode | null;
  target_time_seconds: number | null;
  target_pace_seconds_per_km: number | null;
  desired_runs_per_week: number | null;
  available_running_days: TrainingDay[];
  preferred_long_run_day: TrainingDay | null;
  max_weekday_session_duration_minutes: number | null;
  max_weekend_session_duration_minutes: number | null;
  average_weekly_km: number | null;
  median_weekly_km: number | null;
  max_weekly_km: number | null;
  average_runs_per_week: number | null;
  training_consistency: number | null;
  recent_ramp_category: StravaTrainingLoadRampCategory;
  longest_run_distance_km_8w: number | null;
  average_long_run_distance_km: number | null;
  easy_pace_estimate: StravaPerformanceEasyPaceEstimate;
  threshold_pace_estimate: StravaPerformanceThresholdEstimate | null;
  current_half_marathon_estimate: number | null;
  current_marathon_estimate: number | null;
  race_estimate_basis: StravaPerformanceRaceEstimate["estimate_basis"];
  race_estimate_confidence: StravaPerformanceRaceEstimate["estimate_confidence"];
  performance_confidence: StravaPerformanceConfidence;
  long_run_durability_rating: "high" | "medium" | "low" | "unknown";
  terrain_support: {
    has_flat_specificity_support: boolean;
    has_hill_specificity_support: boolean;
    surface_match_quality: PlanGenerationAuditSurfaceMatchQuality;
  };
  physiology_available: {
    has_threshold_pace: boolean;
    has_hr_zones: boolean;
    has_lactate_threshold_hr: boolean;
    has_vo2max: boolean;
  };
  historical_same_distance_result: PlanGenerationAuditRaceResultSummary | null;
};

export type PlanGenerationAudit = {
  reference_date: string;
  lookback_days: number;
  readiness_status: PlanGenerationAuditReadinessStatus;
  blocking_reasons: PlanGenerationAuditMessage[];
  warnings: PlanGenerationAuditWarning[];
  goal: PlanGenerationAuditGoal;
  schedule: PlanGenerationAuditSchedule;
  environment: PlanGenerationAuditEnvironment;
  physiology: PlanGenerationAuditPhysiology;
  historical_results: PlanGenerationAuditHistoricalResults;
  strava_raw_history: PlanGenerationAuditStravaRawHistory;
  training_load: PlanGenerationAuditTrainingLoad;
  performance: PlanGenerationAuditPerformance;
  missing_data: PlanGenerationAuditMissingData[];
  data_quality: PlanGenerationAuditDataQuality;
  generator_inputs_preview: PlanGenerationAuditGeneratorPreview;
  raw_debug?: Record<string, unknown>;
};

export type PlanGenerationAuditApiResponse = {
  ok: boolean;
  authenticated: boolean;
  message: string;
  audit: PlanGenerationAudit | null;
};

export type PlanGenerationAuditRefreshSummary = Pick<
  StravaActivityHistorySummary,
  | "connected"
  | "lookback_days"
  | "fetched_summary_count"
  | "running_activity_count"
  | "imported_new_count"
  | "updated_existing_count"
  | "skipped_non_run_count"
  | "detail_fetched_count"
  | "detail_failed_count"
  | "streams_fetched_count"
  | "streams_failed_count"
  | "last_refreshed_at"
  | "warnings"
>;
