export type SafeStravaAthlete = {
  stravaAthleteId: string;
  displayName: string | null;
  username: string | null;
  profileUrl: string | null;
};

export type StravaStatusResponse = {
  ok: boolean;
  connected: boolean;
  authenticated: boolean;
  message: string;
  athlete: SafeStravaAthlete | null;
  scope: string | null;
  tokenExpiresAt: string | null;
};

export type StravaImportedWorkoutSummary = {
  name: string;
  date: string;
  distanceKm: number;
  avgPaceSecPerKm: number | null;
  matchStatus: "matched" | "unlinked";
};

export type StravaImportActivityStatus =
  | "imported_matched"
  | "imported_unlinked"
  | "skipped_duplicate"
  | "skipped_already_logged"
  | "skipped_before_plan_start"
  | "skipped_after_plan_end"
  | "skipped_non_run"
  | "skipped_invalid"
  | "skipped_error";

export type StravaImportActivityResult = {
  stravaActivityId: string;
  name: string;
  date: string;
  distanceKm: number | null;
  avgPaceSecPerKm: number | null;
  averagePace: number | null;
  status: StravaImportActivityStatus;
  statusMessage: string;
  reason: string | null;
  loggedWorkoutId: string | null;
  matchedPlannedWorkoutId: string | null;
};

export type StravaImportResponse = {
  ok: boolean;
  message: string;
  imported: number;
  skippedDuplicates: number;
  skippedAlreadyLogged: number;
  skippedBeforePlanStart: number;
  skippedAfterPlanEnd: number;
  skippedNonRuns: number;
  skippedInvalid: number;
  linkedToPlanned: number;
  importedUnlinked: number;
  scored: number;
  adjusted: number;
  importedWorkouts: StravaImportedWorkoutSummary[];
  activityResults: StravaImportActivityResult[];
  errors: string[];
};

export type StravaSingleActivityImportResponse = {
  summary: StravaImportResponse;
  activityResult: StravaImportActivityResult;
};

export type StravaActivityHistorySummary = {
  connected: boolean;
  lookback_days: number;
  fetched_summary_count: number;
  running_activity_count: number;
  imported_new_count: number;
  updated_existing_count: number;
  skipped_non_run_count: number;
  skipped_duplicate_count: number;
  detail_fetched_count: number;
  detail_failed_count: number;
  streams_fetched_count: number;
  streams_failed_count: number;
  last_refreshed_at: string | null;
  warnings: string[];
  training_load_metrics?: StravaTrainingLoadMetrics | null;
  performance_metrics?: StravaPerformanceMetrics | null;
};

export type StravaActivityHistoryRefreshResponse =
  StravaActivityHistorySummary & {
    ok: boolean;
    authenticated: boolean;
  message: string;
};

export type StravaTrainingLoadDataQuality = "none" | "low" | "medium" | "high";
export type StravaPerformanceConfidence = "none" | "low" | "medium" | "high";
export type StravaPerformanceDetectionConfidence = "low" | "medium" | "high";
export type StravaPerformanceEffortConfidence =
  | "unknown"
  | "low"
  | "medium"
  | "high";
export type StravaPerformanceEffortClassification =
  | "race_or_time_trial"
  | "hard_workout"
  | "controlled_fast"
  | "easy_or_unknown"
  | "suspicious";
export type StravaPerformanceUsableAs =
  | "race_estimate_anchor"
  | "threshold_anchor"
  | "capability_floor"
  | "audit_only"
  | "excluded";

export type StravaTrainingLoadRampCategory =
  | "unknown"
  | "decreasing"
  | "stable"
  | "increasing"
  | "high_ramp";

export type StravaTrainingLoadTrendDirection =
  | "insufficient_data"
  | "up"
  | "down"
  | "flat";

export type StravaTrainingLoadWeeklySummary = {
  week_index: number;
  week_start_date: string;
  week_end_date: string;
  run_count: number;
  total_distance_km: number;
  total_moving_time_seconds: number;
  total_elapsed_time_seconds: number;
  average_pace_seconds_per_km: number | null;
  longest_run_distance_km: number;
  longest_run_duration_seconds: number | null;
  long_run_activity_id: string | null;
  elevation_gain_meters: number;
  elevation_data_missing_count: number;
  has_hr_data_count: number;
  activity_ids: string[];
};

export type StravaTrainingLoadAggregateMetrics = {
  total_runs_8w: number;
  total_distance_km_8w: number;
  total_moving_time_seconds_8w: number;
  average_runs_per_week: number;
  weekly_km_by_week: number[];
  average_weekly_km: number;
  median_weekly_km: number;
  max_weekly_km: number;
  min_weekly_km: number;
  min_nonzero_weekly_km: number | null;
  completed_weeks: number;
  training_consistency: number;
  average_weekly_time_seconds: number;
  max_weekly_time_seconds: number;
  longest_run_distance_km_8w: number | null;
  longest_run_duration_seconds_8w: number | null;
  longest_run_activity_id: string | null;
  average_long_run_distance_km: number | null;
  median_long_run_distance_km: number | null;
  long_run_share_of_weekly_volume_avg: number | null;
  long_run_share_of_weekly_volume_max: number | null;
  average_weekly_elevation_gain_meters: number;
  recent_ramp_ratio: number | null;
  recent_ramp_category: StravaTrainingLoadRampCategory;
  load_trend_direction: StravaTrainingLoadTrendDirection;
  data_quality: StravaTrainingLoadDataQuality;
};

export type StravaTrainingLoadMetrics = {
  has_data: boolean;
  lookback_days: number;
  window_start: string;
  window_end: string;
  included_activity_count: number;
  excluded_short_run_count: number;
  excluded_invalid_activity_count: number;
  suspicious_activity_count: number;
  weekly_summaries: StravaTrainingLoadWeeklySummary[];
  aggregate_metrics: StravaTrainingLoadAggregateMetrics;
  warnings: string[];
};

export type StravaPerformanceBestEffort = {
  distance_km: number;
  time_seconds: number;
  pace_seconds_per_km: number;
  activity_id: string;
  source_method: "stream_best_effort" | "activity_distance_proxy";
  detection_confidence: StravaPerformanceDetectionConfidence;
  effort_classification: StravaPerformanceEffortClassification;
  effort_confidence: StravaPerformanceEffortConfidence;
  usable_as: StravaPerformanceUsableAs;
  reasons: string[];
  /**
   * Legacy alias kept while old callers/snapshots are normalized.
   * New UI should display detection_confidence and effort_confidence separately.
   */
  confidence: StravaPerformanceConfidence;
};

export type StravaPerformanceLongRunPace = {
  activity_id: string;
  distance_km: number;
  moving_time_seconds: number;
  pace_seconds_per_km: number;
  average_hr: number | null;
  max_hr: number | null;
  confidence: StravaPerformanceConfidence;
};

export type StravaPerformanceBestEfforts = {
  fastest_recent_5k_effort: StravaPerformanceBestEffort | null;
  fastest_recent_10k_effort: StravaPerformanceBestEffort | null;
  fastest_recent_hm_like_effort: StravaPerformanceBestEffort | null;
  best_long_run_pace_10k_plus: StravaPerformanceLongRunPace | null;
  best_long_run_pace_16k_plus: StravaPerformanceLongRunPace | null;
  longest_run: StravaPerformanceLongRunPace | null;
};

export type StravaPerformanceEasyPaceEstimate = {
  easy_pace_seconds_per_km_min: number;
  easy_pace_seconds_per_km_max: number;
  easy_pace_seconds_per_km_median: number;
  candidate_count: number;
  confidence: StravaPerformanceConfidence;
} | null;

export type StravaPerformanceThresholdEstimate = {
  manual_context_threshold_pace_seconds_per_km: number | null;
  threshold_pace_seconds_per_km: number | null;
  threshold_pace_range_min: number | null;
  threshold_pace_range_max: number | null;
  source_method:
    | "manual_threshold_pace"
    | "manual_context"
    | "strava_race_or_time_trial"
    | "strava_hard_workout"
    | "strava_controlled_effort_floor"
    | "strava_10k_best_effort"
    | "strava_5k_best_effort"
    | "strava_hm_like_effort"
    | "easy_pace_fallback"
    | "unavailable";
  confidence: StravaPerformanceConfidence;
  reasons: string[];
};

export type StravaPerformanceRaceEstimateAnchor = {
  source_method: string;
  confidence: StravaPerformanceConfidence;
  effort_classification?: StravaPerformanceEffortClassification | null;
  usable_as?: StravaPerformanceUsableAs | null;
  half_marathon_estimate_seconds: number | null;
  marathon_estimate_seconds: number | null;
  reasons: string[];
};

export type StravaPerformanceRaceEstimateBasis =
  | "race_or_time_trial"
  | "hard_workout"
  | "threshold"
  | "easy_fallback"
  | "insufficient_max_effort_evidence";

export type StravaPerformanceCapabilityFloor = {
  source_method: string;
  activity_id: string | null;
  distance_km: number;
  observed_time_seconds: number | null;
  observed_pace_seconds_per_km: number | null;
  half_marathon_floor_seconds: number | null;
  marathon_floor_seconds: number | null;
  reasons: string[];
};

export type StravaPerformanceCapabilityFloors = {
  observed_5k_floor: StravaPerformanceCapabilityFloor | null;
  observed_10k_floor: StravaPerformanceCapabilityFloor | null;
  observed_hm_floor: StravaPerformanceCapabilityFloor | null;
  observed_long_run_floor: StravaPerformanceCapabilityFloor | null;
};

export type StravaPerformanceRaceEstimate = {
  selected_half_marathon_estimate_seconds: number | null;
  selected_half_marathon_pace_seconds_per_km: number | null;
  selected_marathon_estimate_seconds: number | null;
  selected_marathon_pace_seconds_per_km: number | null;
  half_marathon_range_low_seconds: number | null;
  half_marathon_range_high_seconds: number | null;
  marathon_range_low_seconds: number | null;
  marathon_range_high_seconds: number | null;
  estimate_confidence: StravaPerformanceConfidence;
  estimate_basis: StravaPerformanceRaceEstimateBasis;
  capability_floors: StravaPerformanceCapabilityFloors;
  current_half_marathon_estimate_seconds: number | null;
  current_half_marathon_pace_seconds_per_km: number | null;
  current_marathon_estimate_seconds: number | null;
  current_marathon_pace_seconds_per_km: number | null;
  optimistic_bound_seconds: number | null;
  conservative_bound_seconds: number | null;
  selected_source_method: string | null;
  confidence: StravaPerformanceConfidence;
  anchor_estimates: StravaPerformanceRaceEstimateAnchor[];
  warnings: string[];
};

export type StravaPerformancePaceEstimates = {
  easy_pace_estimate: StravaPerformanceEasyPaceEstimate;
  threshold_pace_estimate: StravaPerformanceThresholdEstimate;
  current_race_estimate: StravaPerformanceRaceEstimate;
};

export type StravaPerformanceDataAvailability = {
  hr_activity_count: number;
  hr_activity_share: number;
  hr_stream_activity_count: number;
  hr_stream_share: number;
  stream_activity_count: number;
  stream_activity_share: number;
  velocity_stream_activity_count: number;
  velocity_stream_share: number;
};

export type StravaPerformanceDurabilityIndicators = {
  average_pace_fade_percent_long_runs: number | null;
  worst_pace_fade_percent: number | null;
  pace_fade_activity_count: number;
  average_hr_drift_percent: number | null;
  worst_hr_drift_percent: number | null;
  hr_drift_activity_count: number;
  marathon_durability_rating: "high" | "medium" | "low" | "unknown";
  half_marathon_durability_rating: "high" | "medium" | "low" | "unknown";
  reasons: string[];
};

export type StravaPerformanceHardEffortCandidate = {
  activity_id: string;
  date: string;
  distance_km: number;
  pace_seconds_per_km: number;
  effort_classification: StravaPerformanceEffortClassification;
  effort_confidence: StravaPerformanceEffortConfidence;
  usable_as: StravaPerformanceUsableAs;
  /**
   * Compatibility alias for older UI/tests. New code should use
   * effort_classification and effort_confidence.
   */
  classification: StravaPerformanceEffortClassification;
  confidence: StravaPerformanceConfidence;
  reasons: string[];
};

export type StravaPerformanceEffortSummary = StravaPerformanceDataAvailability & {
  hard_effort_candidates: StravaPerformanceHardEffortCandidate[];
  possible_race_or_time_trial_count: number;
  possible_hard_workout_count: number;
  controlled_fast_run_count: number;
  easy_or_unknown_count: number;
};

export type StravaPerformanceMetrics = {
  has_data: boolean;
  lookback_days: number;
  window_start: string;
  window_end: string;
  included_activity_count: number;
  data_quality: StravaTrainingLoadDataQuality;
  performance_anchor_candidates: StravaPerformanceHardEffortCandidate[];
  best_efforts: StravaPerformanceBestEfforts;
  pace_estimates: StravaPerformancePaceEstimates;
  durability_indicators: StravaPerformanceDurabilityIndicators;
  effort_classification_summary: StravaPerformanceEffortSummary;
  confidence: StravaPerformanceConfidence;
  warnings: string[];
};

export type StravaActivityHistoryStatusResponse = {
  ok: boolean;
  authenticated: boolean;
  connected: boolean;
  message: string;
  lookback_days: number;
  last_refreshed_at: string | null;
  recent_run_count: number;
  training_load_metrics: StravaTrainingLoadMetrics | null;
  performance_metrics: StravaPerformanceMetrics | null;
};

export type StravaWebhookSubscriptionInfo = {
  exists: boolean;
  subscriptionId: string | null;
  callbackUrl: string | null;
};

export type StravaWebhookSubscriptionResponse =
  StravaWebhookSubscriptionInfo & {
    ok: boolean;
    authenticated: boolean;
    message: string;
  };

export type StravaWebhookProcessingStatus =
  | "pending"
  | "processing"
  | "processed"
  | "ignored"
  | "failed";

export type StravaWebhookRecentEvent = {
  id: string;
  receivedAt: string;
  eventType: string;
  objectId: string;
  processingStatus: StravaWebhookProcessingStatus;
  actionTaken: string | null;
  shortError: string | null;
};

export type StravaWebhookStatusResponse = {
  ok: boolean;
  authenticated: boolean;
  connected: boolean;
  message: string;
  pendingEvents: number;
  failedEvents: number;
  recentEvents: StravaWebhookRecentEvent[];
};

export type StravaWebhookProcessPendingResponse = {
  ok: boolean;
  authenticated: boolean;
  connected: boolean;
  message: string;
  processed: number;
  imported: number;
  skipped: number;
  failed: number;
  errors: string[];
};
