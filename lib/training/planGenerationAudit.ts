import {
  fetchOrCreateHiddenProfile,
} from "../db/profiles.ts";
import { fetchActiveRaceGoal } from "../db/raceGoals.ts";
import { fetchRaceResults } from "../db/raceResults.ts";
import {
  fetchStravaActivityHistoryStatus,
  type StravaActivityHistoryStatus,
} from "../db/stravaActivities.ts";
import { fetchSafeStravaConnectionForUser } from "../db/stravaConnections.ts";
import {
  fetchLatestStravaPerformanceSnapshot,
  saveStravaPerformanceSnapshot,
  snapshotToStravaPerformanceMetrics,
} from "../db/stravaPerformanceSnapshots.ts";
import {
  fetchLatestStravaTrainingLoadSnapshot,
  saveStravaTrainingLoadSnapshot,
  snapshotToStravaTrainingLoadMetrics,
} from "../db/stravaTrainingLoadSnapshots.ts";
import { refreshStravaActivityHistoryForUser } from "../strava/activityHistory.ts";
import {
  buildStravaPerformanceSnapshotInput,
  calculateStravaPerformanceMetrics,
} from "../strava/performanceMetrics.ts";
import {
  buildStravaTrainingLoadSnapshotInput,
  calculateStravaTrainingLoadMetrics,
} from "../strava/trainingLoadMetrics.ts";
import type { createSupabaseServerClient } from "../supabase/server.ts";
import type {
  PlanGenerationAudit,
  PlanGenerationAuditDataQuality,
  PlanGenerationAuditEnvironment,
  PlanGenerationAuditGeneratorPreview,
  PlanGenerationAuditGoal,
  PlanGenerationAuditHistoricalResults,
  PlanGenerationAuditMessage,
  PlanGenerationAuditMissingData,
  PlanGenerationAuditPerformance,
  PlanGenerationAuditPhysiology,
  PlanGenerationAuditPhysiologyQuality,
  PlanGenerationAuditRaceResultSummary,
  PlanGenerationAuditRefreshSummary,
  PlanGenerationAuditSchedule,
  PlanGenerationAuditStravaRawHistory,
  PlanGenerationAuditSurfaceMatchQuality,
  PlanGenerationAuditTrainingLoad,
  PlanGenerationAuditWarning,
} from "../../types/planAudit.ts";
import type {
  Profile,
  RaceDistance,
  RaceGoal,
  RaceResult,
  RaceResultDistance,
} from "../../types/training.ts";
import type {
  StravaPerformanceMetrics,
  StravaTrainingLoadMetrics,
} from "../../types/strava.ts";

type SupabaseServerClient = Awaited<
  ReturnType<typeof createSupabaseServerClient>
>;
type SupabaseAuditClient = Pick<SupabaseServerClient, "auth" | "from" | "rpc">;

type AuditDependencies = {
  fetchProfile?: typeof fetchOrCreateHiddenProfile;
  fetchRaceGoal?: typeof fetchActiveRaceGoal;
  fetchRaceResults?: typeof fetchRaceResults;
  fetchStravaConnection?: typeof fetchSafeStravaConnectionForUser;
  fetchStravaHistoryStatus?: typeof fetchStravaActivityHistoryStatus;
  refreshStravaHistory?: typeof refreshStravaActivityHistoryForUser;
  fetchLatestTrainingLoadSnapshot?: typeof fetchLatestStravaTrainingLoadSnapshot;
  fetchLatestPerformanceSnapshot?: typeof fetchLatestStravaPerformanceSnapshot;
  calculateTrainingLoadMetrics?: typeof calculateStravaTrainingLoadMetrics;
  calculatePerformanceMetrics?: typeof calculateStravaPerformanceMetrics;
  saveTrainingLoadSnapshot?: typeof saveStravaTrainingLoadSnapshot;
  savePerformanceSnapshot?: typeof saveStravaPerformanceSnapshot;
};

export type BuildPlanGenerationAuditOptions = {
  supabase: SupabaseAuditClient;
  privateSupabase?: SupabaseAuditClient | null;
  referenceDate?: Date | string;
  lookbackDays?: number;
  refreshStrava?: boolean;
  includeRawDebug?: boolean;
  refreshUnavailableMessage?: string | null;
  dependencies?: AuditDependencies;
};

const defaultLookbackDays = 56;
const millisecondsPerDay = 24 * 60 * 60 * 1000;
const millisecondsPerWeek = 7 * millisecondsPerDay;
const marathonKm = 42.195;
const halfMarathonKm = 21.0975;

function parseReferenceDate(input: Date | string | undefined): Date {
  const parsed = input === undefined ? new Date() : new Date(input);

  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Reference date must be valid.");
  }

  return parsed;
}

function toDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseDateOnly(value: string | null | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getWindowStartIso(referenceDate: Date, lookbackDays: number): string {
  return new Date(
    referenceDate.getTime() - lookbackDays * millisecondsPerDay,
  ).toISOString();
}

function getWeeksUntilRace(referenceDate: Date, raceDate: string | null): number | null {
  const parsedRaceDate = parseDateOnly(raceDate);

  if (!parsedRaceDate) {
    return null;
  }

  const referenceDateOnly = parseDateOnly(toDateOnly(referenceDate));

  if (!referenceDateOnly) {
    return null;
  }

  return Math.floor(
    (parsedRaceDate.getTime() - referenceDateOnly.getTime()) /
      millisecondsPerWeek,
  );
}

function raceDistanceKm(distance: RaceDistance | null): number | null {
  if (distance === "marathon") {
    return marathonKm;
  }

  if (distance === "half_marathon") {
    return halfMarathonKm;
  }

  return null;
}

function summarizeRaceResult(
  result: RaceResult | null | undefined,
): PlanGenerationAuditRaceResultSummary | null {
  if (!result) {
    return null;
  }

  return {
    id: result.id,
    distance: result.distance,
    finish_time_seconds: result.finish_time_seconds,
    race_date: result.race_date,
    source: result.source,
  };
}

function addUniqueWarning(
  warnings: PlanGenerationAuditWarning[],
  warning: PlanGenerationAuditWarning,
) {
  if (!warnings.some((existing) => existing.code === warning.code)) {
    warnings.push(warning);
  }
}

function addUniqueMissingData(
  missingData: PlanGenerationAuditMissingData[],
  item: PlanGenerationAuditMissingData,
) {
  if (!missingData.some((existing) => existing.code === item.code)) {
    missingData.push(item);
  }
}

function addMissingWithWarning(
  missingData: PlanGenerationAuditMissingData[],
  warnings: PlanGenerationAuditWarning[],
  input: PlanGenerationAuditMissingData & {
    severity: PlanGenerationAuditWarning["severity"];
    message: string;
  },
) {
  addUniqueMissingData(missingData, {
    code: input.code,
    label: input.label,
    impact: input.impact,
  });
  addUniqueWarning(warnings, {
    code: input.code,
    severity: input.severity,
    message: input.message,
  });
}

function buildGoalSection(
  raceGoal: RaceGoal | null,
  referenceDate: Date,
): PlanGenerationAuditGoal {
  const raceDistance = raceGoal?.distance ?? null;
  const targetTimeSeconds = raceGoal?.target_finish_time_sec ?? null;
  const distanceKm = raceDistanceKm(raceDistance);

  return {
    race_distance: raceDistance,
    race_date: raceGoal?.race_date ?? null,
    weeks_until_race: getWeeksUntilRace(referenceDate, raceGoal?.race_date ?? null),
    goal_mode: raceGoal?.goal_mode ?? null,
    target_time_seconds: targetTimeSeconds,
    target_pace_seconds_per_km:
      targetTimeSeconds !== null && distanceKm !== null
        ? targetTimeSeconds / distanceKm
        : null,
    race_course_profile: raceGoal?.race_course_profile ?? null,
    race_surface: raceGoal?.race_surface ?? null,
  };
}

function buildScheduleSection(profile: Profile): PlanGenerationAuditSchedule {
  const availableRunningDays = profile.available_running_days ?? [];
  const notes: string[] = [];

  if (availableRunningDays.length < 3) {
    notes.push("Select at least 3 available running days.");
  }

  if (
    profile.desired_runs_per_week !== null &&
    profile.desired_runs_per_week > availableRunningDays.length
  ) {
    notes.push("Desired runs per week exceeds available running days.");
  }

  if (
    profile.preferred_long_run_day &&
    !availableRunningDays.includes(profile.preferred_long_run_day)
  ) {
    notes.push("Preferred long-run day must be one of the available running days.");
  }

  if (
    profile.max_weekday_session_duration_minutes !== null &&
    profile.max_weekend_session_duration_minutes !== null &&
    profile.max_weekend_session_duration_minutes <
      profile.max_weekday_session_duration_minutes
  ) {
    notes.push("Weekend max duration should be at least weekday max duration.");
  }

  const scheduleValid =
    availableRunningDays.length >= 3 &&
    profile.desired_runs_per_week !== null &&
    profile.desired_runs_per_week <= availableRunningDays.length &&
    profile.preferred_long_run_day !== null &&
    availableRunningDays.includes(profile.preferred_long_run_day) &&
    profile.max_weekday_session_duration_minutes !== null &&
    profile.max_weekend_session_duration_minutes !== null &&
    profile.max_weekend_session_duration_minutes >=
      profile.max_weekday_session_duration_minutes;

  return {
    available_running_days: availableRunningDays,
    desired_runs_per_week: profile.desired_runs_per_week,
    preferred_long_run_day: profile.preferred_long_run_day,
    max_weekday_session_duration_minutes:
      profile.max_weekday_session_duration_minutes,
    max_weekend_session_duration_minutes:
      profile.max_weekend_session_duration_minutes,
    strength_training_available: profile.strength_training_available,
    cross_training_available: profile.cross_training_available,
    available_day_count: availableRunningDays.length,
    schedule_valid: scheduleValid,
    schedule_notes: notes,
  };
}

function getSurfaceMatchQuality(input: {
  raceSurface: string | null;
  typicalTrainingSurface: string | null;
}): PlanGenerationAuditSurfaceMatchQuality {
  if (
    !input.raceSurface ||
    !input.typicalTrainingSurface ||
    input.raceSurface === "unknown" ||
    input.typicalTrainingSurface === "unknown"
  ) {
    return "unknown";
  }

  if (input.raceSurface === input.typicalTrainingSurface) {
    return "good";
  }

  if (input.raceSurface === "mixed" || input.typicalTrainingSurface === "mixed") {
    return "partial";
  }

  return "mismatch";
}

function buildEnvironmentSection(
  profile: Profile,
  goal: PlanGenerationAuditGoal,
): PlanGenerationAuditEnvironment {
  return {
    flat_route_available: profile.flat_route_available,
    hills_available: profile.hills_available,
    track_available: profile.track_available,
    treadmill_available: profile.treadmill_available,
    typical_training_surface: profile.typical_training_surface,
    race_course_profile: goal.race_course_profile,
    race_surface: goal.race_surface,
    has_flat_specificity_support:
      profile.flat_route_available ||
      profile.track_available ||
      profile.treadmill_available,
    has_hill_specificity_support: profile.hills_available,
    surface_match_quality: getSurfaceMatchQuality({
      raceSurface: goal.race_surface,
      typicalTrainingSurface: profile.typical_training_surface,
    }),
  };
}

function hasCompleteHrZones(profile: Profile): boolean {
  return [
    profile.hr_zone_1_min,
    profile.hr_zone_1_max,
    profile.hr_zone_2_min,
    profile.hr_zone_2_max,
    profile.hr_zone_3_min,
    profile.hr_zone_3_max,
    profile.hr_zone_4_min,
    profile.hr_zone_4_max,
    profile.hr_zone_5_min,
    profile.hr_zone_5_max,
  ].every((value) => value !== null);
}

function buildPhysiologySection(profile: Profile): PlanGenerationAuditPhysiology {
  const hasThresholdPace = profile.threshold_pace_sec_per_km !== null;
  const hasHrZones = hasCompleteHrZones(profile);
  const useful =
    hasThresholdPace ||
    profile.lactate_threshold_heart_rate !== null ||
    hasHrZones;
  const partial =
    profile.max_heart_rate !== null ||
    profile.resting_heart_rate !== null ||
    profile.vo2max !== null;
  const physiologyDataQuality: PlanGenerationAuditPhysiologyQuality = useful
    ? "useful"
    : partial
      ? "partial"
      : "none";

  return {
    has_threshold_pace: hasThresholdPace,
    threshold_pace_seconds_per_km: profile.threshold_pace_sec_per_km,
    has_hr_zones: hasHrZones,
    max_hr: profile.max_heart_rate,
    resting_hr: profile.resting_heart_rate,
    lactate_threshold_hr: profile.lactate_threshold_heart_rate,
    vo2max: profile.vo2max,
    physiology_data_quality: physiologyDataQuality,
  };
}

function getBestRaceResult(
  results: RaceResult[],
  distance: RaceResultDistance,
): RaceResult | null {
  return (
    results
      .filter((result) => result.distance === distance)
      .sort(
        (left, right) =>
          left.finish_time_seconds - right.finish_time_seconds ||
          right.race_date.localeCompare(left.race_date),
      )[0] ?? null
  );
}

function mapRaceGoalDistanceToResultDistance(
  distance: RaceDistance | null,
): RaceResultDistance | null {
  if (distance === "marathon" || distance === "half_marathon") {
    return distance;
  }

  return null;
}

function buildHistoricalResultsSection(input: {
  raceResults: RaceResult[];
  raceDistance: RaceDistance | null;
  referenceDate: Date;
  warnings: PlanGenerationAuditWarning[];
}): PlanGenerationAuditHistoricalResults {
  const referenceDateText = toDateOnly(input.referenceDate);
  const validResults = input.raceResults.filter((result) => {
    if (result.race_date > referenceDateText) {
      addUniqueWarning(input.warnings, {
        code: "future_historical_result_ignored",
        severity: "caution",
        message: "A future-dated historical race result was ignored.",
      });

      return false;
    }

    return true;
  });
  const latestResult = [...validResults].sort((left, right) =>
    right.race_date.localeCompare(left.race_date),
  )[0] ?? null;
  const sameDistance = mapRaceGoalDistanceToResultDistance(input.raceDistance);
  const sameDistanceResults = sameDistance
    ? validResults
        .filter((result) => result.distance === sameDistance)
        .sort((left, right) => right.race_date.localeCompare(left.race_date))
    : [];

  return {
    result_count: validResults.length,
    latest_result_date: latestResult?.race_date ?? null,
    best_5k_result: summarizeRaceResult(getBestRaceResult(validResults, "5k")),
    best_10k_result: summarizeRaceResult(getBestRaceResult(validResults, "10k")),
    best_half_marathon_result: summarizeRaceResult(
      getBestRaceResult(validResults, "half_marathon"),
    ),
    best_marathon_result: summarizeRaceResult(
      getBestRaceResult(validResults, "marathon"),
    ),
    most_recent_same_distance_result: summarizeRaceResult(
      sameDistanceResults[0] ?? null,
    ),
    has_same_distance_history: sameDistanceResults.length > 0,
  };
}

function buildStravaRawHistorySection(input: {
  connected: boolean;
  status: StravaActivityHistoryStatus | null;
  refreshSummary: PlanGenerationAuditRefreshSummary | null;
  lookbackDays: number;
}): PlanGenerationAuditStravaRawHistory {
  const runningActivityCount =
    input.refreshSummary?.running_activity_count ??
    input.status?.recent_run_count ??
    0;

  return {
    strava_connected: input.connected,
    last_refresh_at:
      input.refreshSummary?.last_refreshed_at ??
      input.status?.last_refreshed_at ??
      null,
    lookback_days: input.refreshSummary?.lookback_days ?? input.lookbackDays,
    fetched_summary_count: input.refreshSummary?.fetched_summary_count ?? null,
    running_activity_count: runningActivityCount,
    imported_new_count: input.refreshSummary?.imported_new_count ?? null,
    updated_existing_count: input.refreshSummary?.updated_existing_count ?? null,
    skipped_non_run_count: input.refreshSummary?.skipped_non_run_count ?? null,
    detail_fetched_count: input.refreshSummary?.detail_fetched_count ?? null,
    detail_failed_count: input.refreshSummary?.detail_failed_count ?? null,
    streams_fetched_count: input.refreshSummary?.streams_fetched_count ?? null,
    streams_failed_count: input.refreshSummary?.streams_failed_count ?? null,
    raw_history_available: runningActivityCount > 0,
  };
}

function buildTrainingLoadSection(
  metrics: StravaTrainingLoadMetrics | null,
): PlanGenerationAuditTrainingLoad {
  const aggregate = metrics?.aggregate_metrics ?? null;

  return {
    data_quality: aggregate?.data_quality ?? "none",
    total_runs_8w: aggregate?.total_runs_8w ?? null,
    total_distance_km_8w: aggregate?.total_distance_km_8w ?? null,
    average_runs_per_week: aggregate?.average_runs_per_week ?? null,
    weekly_km_by_week: aggregate?.weekly_km_by_week ?? [],
    average_weekly_km: aggregate?.average_weekly_km ?? null,
    median_weekly_km: aggregate?.median_weekly_km ?? null,
    max_weekly_km: aggregate?.max_weekly_km ?? null,
    min_weekly_km: aggregate?.min_weekly_km ?? null,
    completed_weeks: aggregate?.completed_weeks ?? null,
    training_consistency: aggregate?.training_consistency ?? null,
    average_weekly_time_seconds: aggregate?.average_weekly_time_seconds ?? null,
    max_weekly_time_seconds: aggregate?.max_weekly_time_seconds ?? null,
    longest_run_distance_km_8w: aggregate?.longest_run_distance_km_8w ?? null,
    longest_run_duration_seconds_8w:
      aggregate?.longest_run_duration_seconds_8w ?? null,
    average_long_run_distance_km: aggregate?.average_long_run_distance_km ?? null,
    median_long_run_distance_km: aggregate?.median_long_run_distance_km ?? null,
    long_run_share_of_weekly_volume_avg:
      aggregate?.long_run_share_of_weekly_volume_avg ?? null,
    long_run_share_of_weekly_volume_max:
      aggregate?.long_run_share_of_weekly_volume_max ?? null,
    average_weekly_elevation_gain_meters:
      aggregate?.average_weekly_elevation_gain_meters ?? null,
    recent_ramp_ratio: aggregate?.recent_ramp_ratio ?? null,
    recent_ramp_category: aggregate?.recent_ramp_category ?? "unknown",
    load_trend_direction: aggregate?.load_trend_direction ?? "insufficient_data",
  };
}

function buildPerformanceSection(
  metrics: StravaPerformanceMetrics | null,
): PlanGenerationAuditPerformance {
  const bestEfforts = metrics?.best_efforts ?? null;
  const paceEstimates = metrics?.pace_estimates ?? null;
  const raceEstimate = paceEstimates?.current_race_estimate ?? null;
  const effortSummary = metrics?.effort_classification_summary ?? null;
  const durability = metrics?.durability_indicators ?? null;

  return {
    performance_confidence: metrics?.confidence ?? "none",
    fastest_recent_5k_effort: bestEfforts?.fastest_recent_5k_effort ?? null,
    fastest_recent_10k_effort: bestEfforts?.fastest_recent_10k_effort ?? null,
    fastest_recent_hm_like_effort:
      bestEfforts?.fastest_recent_hm_like_effort ?? null,
    best_recent_long_run_pace_seconds_per_km:
      bestEfforts?.best_long_run_pace_16k_plus?.pace_seconds_per_km ??
      bestEfforts?.best_long_run_pace_10k_plus?.pace_seconds_per_km ??
      null,
    easy_pace_estimate: paceEstimates?.easy_pace_estimate ?? null,
    threshold_pace_estimate: paceEstimates?.threshold_pace_estimate ?? null,
    race_estimate_basis:
      raceEstimate?.estimate_basis ?? "insufficient_max_effort_evidence",
    race_estimate_confidence: raceEstimate?.estimate_confidence ?? "none",
    half_marathon_range_low_seconds:
      raceEstimate?.half_marathon_range_low_seconds ?? null,
    half_marathon_range_high_seconds:
      raceEstimate?.half_marathon_range_high_seconds ?? null,
    marathon_range_low_seconds: raceEstimate?.marathon_range_low_seconds ?? null,
    marathon_range_high_seconds: raceEstimate?.marathon_range_high_seconds ?? null,
    capability_floors: raceEstimate?.capability_floors ?? null,
    current_half_marathon_estimate:
      raceEstimate?.current_half_marathon_estimate_seconds ?? null,
    current_marathon_estimate:
      raceEstimate?.current_marathon_estimate_seconds ?? null,
    hr_activity_count: effortSummary?.hr_activity_count ?? 0,
    hr_activity_share: effortSummary?.hr_activity_share ?? 0,
    hr_stream_activity_count: effortSummary?.hr_stream_activity_count ?? 0,
    hr_stream_share: effortSummary?.hr_stream_share ?? 0,
    stream_activity_count: effortSummary?.stream_activity_count ?? 0,
    stream_activity_share: effortSummary?.stream_activity_share ?? 0,
    average_pace_fade_percent_long_runs:
      durability?.average_pace_fade_percent_long_runs ?? null,
    worst_pace_fade_percent: durability?.worst_pace_fade_percent ?? null,
    pace_fade_activity_count: durability?.pace_fade_activity_count ?? 0,
    average_hr_drift_percent: durability?.average_hr_drift_percent ?? null,
    worst_hr_drift_percent: durability?.worst_hr_drift_percent ?? null,
    hr_drift_activity_count: durability?.hr_drift_activity_count ?? 0,
    hard_effort_candidates: effortSummary?.hard_effort_candidates ?? [],
    marathon_durability_rating:
      durability?.marathon_durability_rating ?? "unknown",
    half_marathon_durability_rating:
      durability?.half_marathon_durability_rating ?? "unknown",
  };
}

function buildBlockingReasons(input: {
  goal: PlanGenerationAuditGoal;
  schedule: PlanGenerationAuditSchedule;
}): PlanGenerationAuditMessage[] {
  const blockers: PlanGenerationAuditMessage[] = [];

  if (!input.goal.race_distance) {
    blockers.push({
      code: "missing_race_distance",
      message: "Race distance is required before a plan can be generated.",
    });
  }

  const parsedRaceDate = parseDateOnly(input.goal.race_date);

  if (!parsedRaceDate) {
    blockers.push({
      code: "missing_race_date",
      message: "Race date is required before a plan can be generated.",
    });
  }

  if (input.goal.weeks_until_race !== null && input.goal.weeks_until_race < 0) {
    blockers.push({
      code: "race_date_in_past",
      message: "Race date must not be in the past.",
    });
  }

  if (!input.goal.goal_mode) {
    blockers.push({
      code: "missing_goal_mode",
      message: "Goal mode is required before a plan can be generated.",
    });
  }

  if (
    input.goal.goal_mode === "target_time" &&
    input.goal.target_time_seconds === null
  ) {
    blockers.push({
      code: "missing_target_time",
      message: "Target time is required when goal mode is target time.",
    });
  }

  if (input.schedule.available_running_days.length < 3) {
    blockers.push({
      code: "missing_available_running_days",
      message: "Select at least 3 available running days.",
    });
  }

  if (input.schedule.desired_runs_per_week === null) {
    blockers.push({
      code: "missing_desired_runs_per_week",
      message: "Desired runs per week is required.",
    });
  } else if (
    input.schedule.desired_runs_per_week >
    input.schedule.available_running_days.length
  ) {
    blockers.push({
      code: "desired_runs_exceeds_available_days",
      message: "Desired runs per week cannot exceed available running days.",
    });
  }

  if (!input.schedule.preferred_long_run_day) {
    blockers.push({
      code: "missing_preferred_long_run_day",
      message: "Preferred long-run day is required.",
    });
  } else if (
    !input.schedule.available_running_days.includes(
      input.schedule.preferred_long_run_day,
    )
  ) {
    blockers.push({
      code: "preferred_long_run_day_unavailable",
      message: "Preferred long-run day must be one of the available running days.",
    });
  }

  if (input.schedule.max_weekday_session_duration_minutes === null) {
    blockers.push({
      code: "missing_max_weekday_session_duration",
      message: "Maximum weekday session duration is required.",
    });
  }

  if (input.schedule.max_weekend_session_duration_minutes === null) {
    blockers.push({
      code: "missing_max_weekend_session_duration",
      message: "Maximum weekend session duration is required.",
    });
  }

  if (
    input.schedule.max_weekday_session_duration_minutes !== null &&
    input.schedule.max_weekend_session_duration_minutes !== null &&
    input.schedule.max_weekend_session_duration_minutes <
      input.schedule.max_weekday_session_duration_minutes
  ) {
    blockers.push({
      code: "weekend_duration_less_than_weekday",
      message: "Maximum weekend duration must be at least weekday duration.",
    });
  }

  return blockers;
}

function addWarningAndMissingData(input: {
  warnings: PlanGenerationAuditWarning[];
  missingData: PlanGenerationAuditMissingData[];
  goal: PlanGenerationAuditGoal;
  environment: PlanGenerationAuditEnvironment;
  physiology: PlanGenerationAuditPhysiology;
  historicalResults: PlanGenerationAuditHistoricalResults;
  stravaRawHistory: PlanGenerationAuditStravaRawHistory;
  trainingLoad: PlanGenerationAuditTrainingLoad;
  performance: PlanGenerationAuditPerformance;
  trainingLoadMetrics: StravaTrainingLoadMetrics | null;
  performanceMetrics: StravaPerformanceMetrics | null;
}) {
  if (!input.stravaRawHistory.strava_connected) {
    addMissingWithWarning(input.missingData, input.warnings, {
      code: "no_strava_connection",
      label: "Strava is not connected",
      impact: "The future generator will rely more heavily on manual inputs.",
      severity: "info",
      message: "Strava is not connected.",
    });
  }

  if (
    input.stravaRawHistory.strava_connected &&
    !input.stravaRawHistory.raw_history_available
  ) {
    addMissingWithWarning(input.missingData, input.warnings, {
      code: "no_recent_strava_runs",
      label: "No recent Strava runs",
      impact: "Training load and performance estimates will be unavailable.",
      severity: "caution",
      message: "No valid Strava runs found in the last 8 weeks.",
    });
  }

  if (input.performance.hr_activity_count === 0) {
    addMissingWithWarning(input.missingData, input.warnings, {
      code: "no_hr_data",
      label: "No recent HR data",
      impact: "Effort classification and physiology confidence will be lower.",
      severity: "info",
      message: "No HR data found in recent runs.",
    });
  }

  if (input.performance.stream_activity_count === 0) {
    addMissingWithWarning(input.missingData, input.warnings, {
      code: "no_stream_data",
      label: "No recent stream data",
      impact: "Best-effort detection may be limited to activity-distance proxies.",
      severity: "info",
      message: "No stream data found; best-effort detection may be limited.",
    });
  }

  const hardEffortCount = input.performance.hard_effort_candidates.filter(
    (candidate) =>
      candidate.effort_classification === "race_or_time_trial" ||
      candidate.effort_classification === "hard_workout",
  ).length;

  if (hardEffortCount === 0) {
    addMissingWithWarning(input.missingData, input.warnings, {
      code: "no_recent_hard_effort",
      label: "No recent hard effort detected",
      impact: "Current fitness may be estimated with lower confidence.",
      severity: "caution",
      message: "No recent hard effort or race-like activity detected.",
    });
  }

  if (
    !input.physiology.has_threshold_pace &&
    !input.performance.threshold_pace_estimate?.threshold_pace_seconds_per_km
  ) {
    addMissingWithWarning(input.missingData, input.warnings, {
      code: "no_threshold_pace",
      label: "No threshold pace",
      impact: "Workout pace targets will need lower-confidence estimates.",
      severity: "info",
      message: "No threshold pace is available.",
    });
  }

  if (!input.physiology.has_hr_zones) {
    addMissingWithWarning(input.missingData, input.warnings, {
      code: "no_hr_zones",
      label: "No complete HR zones",
      impact: "Heart-rate based workout targets may be less specific.",
      severity: "info",
      message: "No complete HR zones are available.",
    });
  }

  if (input.historicalResults.result_count === 0) {
    addMissingWithWarning(input.missingData, input.warnings, {
      code: "no_historical_race_results",
      label: "No historical race results",
      impact: "The future generator will not have manual race history context.",
      severity: "info",
      message: "No historical race results entered.",
    });
  }

  if (input.goal.race_course_profile === "unknown") {
    addMissingWithWarning(input.missingData, input.warnings, {
      code: "unknown_course_profile",
      label: "Race course profile is unknown",
      impact: "Course-specific adjustments may be limited.",
      severity: "info",
      message: "Race course profile is unknown.",
    });
  }

  if (input.environment.typical_training_surface === "unknown") {
    addMissingWithWarning(input.missingData, input.warnings, {
      code: "unknown_training_surface",
      label: "Typical training surface is unknown",
      impact: "Surface-specific planning may be less precise.",
      severity: "info",
      message: "Typical training surface is unknown.",
    });
  }

  if (input.trainingLoad.data_quality === "low") {
    addUniqueWarning(input.warnings, {
      code: "strava_load_quality_low",
      severity: "caution",
      message: "Strava data quality is low.",
    });
  }

  if (input.trainingLoad.recent_ramp_category === "high_ramp") {
    addUniqueWarning(input.warnings, {
      code: "recent_ramp_high",
      severity: "important",
      message: "Recent training ramp is high.",
    });
  }

  if (
    input.trainingLoad.training_consistency !== null &&
    input.trainingLoad.training_consistency < 0.5
  ) {
    addUniqueWarning(input.warnings, {
      code: "training_consistency_low",
      severity: "caution",
      message: "Training consistency is low.",
    });
  }

  const selectedDurability =
    input.goal.race_distance === "half_marathon"
      ? input.performance.half_marathon_durability_rating
      : input.performance.marathon_durability_rating;

  if (selectedDurability === "low" || selectedDurability === "unknown") {
    addUniqueWarning(input.warnings, {
      code: "long_run_durability_limited",
      severity: selectedDurability === "low" ? "important" : "caution",
      message: `Long-run durability is ${selectedDurability}.`,
    });
  }

  if (input.trainingLoadMetrics?.excluded_short_run_count) {
    addUniqueWarning(input.warnings, {
      code: "short_strava_runs_excluded",
      severity: "info",
      message: `${input.trainingLoadMetrics.excluded_short_run_count} short Strava run(s) were excluded.`,
    });
  }

  if (input.trainingLoadMetrics?.suspicious_activity_count) {
    addUniqueWarning(input.warnings, {
      code: "suspicious_strava_runs_excluded",
      severity: "caution",
      message: `${input.trainingLoadMetrics.suspicious_activity_count} suspicious Strava activit${
        input.trainingLoadMetrics.suspicious_activity_count === 1 ? "y" : "ies"
      } were excluded.`,
    });
  }

  if (
    input.performanceMetrics?.pace_estimates.threshold_pace_estimate
      .source_method === "easy_pace_fallback"
  ) {
    addUniqueWarning(input.warnings, {
      code: "threshold_easy_pace_fallback",
      severity: "caution",
      message: "Threshold estimate is based only on easy pace.",
    });
  }

  if (
    input.performance.performance_confidence === "low" ||
    input.performance.race_estimate_confidence === "low"
  ) {
    addUniqueWarning(input.warnings, {
      code: "performance_confidence_low",
      severity: "caution",
      message: "Current race estimate has low confidence.",
    });
  }
}

function buildDataQuality(input: {
  manualInputsComplete: boolean;
  trainingLoad: PlanGenerationAuditTrainingLoad;
  performance: PlanGenerationAuditPerformance;
  physiology: PlanGenerationAuditPhysiology;
  historicalResults: PlanGenerationAuditHistoricalResults;
}): PlanGenerationAuditDataQuality {
  const hasPerformance =
    input.performance.performance_confidence !== "none" ||
    input.performance.current_half_marathon_estimate !== null ||
    input.performance.current_marathon_estimate !== null;
  const hasUsefulContext =
    input.performance.hr_activity_count > 0 ||
    input.physiology.physiology_data_quality === "useful" ||
    input.historicalResults.result_count > 0;
  let overall: PlanGenerationAuditDataQuality["overall_input_quality"] =
    "minimal";

  if (
    input.manualInputsComplete &&
    input.trainingLoad.data_quality === "high" &&
    (input.performance.performance_confidence === "medium" ||
      input.performance.performance_confidence === "high") &&
    hasUsefulContext
  ) {
    overall = "strong";
  } else if (
    input.manualInputsComplete &&
    (input.trainingLoad.data_quality === "medium" ||
      input.trainingLoad.data_quality === "high") &&
    hasPerformance
  ) {
    overall = "good";
  } else if (
    input.manualInputsComplete &&
    (input.trainingLoad.data_quality === "low" ||
      input.trainingLoad.data_quality === "medium")
  ) {
    overall = "basic";
  }

  return {
    manual_inputs_complete: input.manualInputsComplete,
    strava_load_quality: input.trainingLoad.data_quality,
    strava_performance_confidence: input.performance.performance_confidence,
    physiology_quality: input.physiology.physiology_data_quality,
    historical_results_available: input.historicalResults.result_count > 0,
    overall_input_quality: overall,
  };
}

function buildGeneratorPreview(input: {
  goal: PlanGenerationAuditGoal;
  schedule: PlanGenerationAuditSchedule;
  environment: PlanGenerationAuditEnvironment;
  physiology: PlanGenerationAuditPhysiology;
  historicalResults: PlanGenerationAuditHistoricalResults;
  trainingLoad: PlanGenerationAuditTrainingLoad;
  performance: PlanGenerationAuditPerformance;
}): PlanGenerationAuditGeneratorPreview {
  const longRunDurabilityRating =
    input.goal.race_distance === "half_marathon"
      ? input.performance.half_marathon_durability_rating
      : input.performance.marathon_durability_rating;

  return {
    race_distance: input.goal.race_distance,
    race_date: input.goal.race_date,
    weeks_until_race: input.goal.weeks_until_race,
    goal_mode: input.goal.goal_mode,
    target_time_seconds: input.goal.target_time_seconds,
    target_pace_seconds_per_km: input.goal.target_pace_seconds_per_km,
    desired_runs_per_week: input.schedule.desired_runs_per_week,
    available_running_days: input.schedule.available_running_days,
    preferred_long_run_day: input.schedule.preferred_long_run_day,
    max_weekday_session_duration_minutes:
      input.schedule.max_weekday_session_duration_minutes,
    max_weekend_session_duration_minutes:
      input.schedule.max_weekend_session_duration_minutes,
    average_weekly_km: input.trainingLoad.average_weekly_km,
    median_weekly_km: input.trainingLoad.median_weekly_km,
    max_weekly_km: input.trainingLoad.max_weekly_km,
    average_runs_per_week: input.trainingLoad.average_runs_per_week,
    training_consistency: input.trainingLoad.training_consistency,
    recent_ramp_category: input.trainingLoad.recent_ramp_category,
    longest_run_distance_km_8w: input.trainingLoad.longest_run_distance_km_8w,
    average_long_run_distance_km: input.trainingLoad.average_long_run_distance_km,
    easy_pace_estimate: input.performance.easy_pace_estimate,
    threshold_pace_estimate: input.performance.threshold_pace_estimate,
    current_half_marathon_estimate:
      input.performance.current_half_marathon_estimate,
    current_marathon_estimate: input.performance.current_marathon_estimate,
    race_estimate_basis: input.performance.race_estimate_basis,
    race_estimate_confidence: input.performance.race_estimate_confidence,
    performance_confidence: input.performance.performance_confidence,
    long_run_durability_rating: longRunDurabilityRating,
    terrain_support: {
      has_flat_specificity_support:
        input.environment.has_flat_specificity_support,
      has_hill_specificity_support:
        input.environment.has_hill_specificity_support,
      surface_match_quality: input.environment.surface_match_quality,
    },
    physiology_available: {
      has_threshold_pace: input.physiology.has_threshold_pace,
      has_hr_zones: input.physiology.has_hr_zones,
      has_lactate_threshold_hr: input.physiology.lactate_threshold_hr !== null,
      has_vo2max: input.physiology.vo2max !== null,
    },
    historical_same_distance_result:
      input.historicalResults.most_recent_same_distance_result,
  };
}

async function maybeRefreshStrava(input: {
  userId: string;
  options: BuildPlanGenerationAuditOptions;
  profile: Profile;
  referenceDate: Date;
  warnings: PlanGenerationAuditWarning[];
}): Promise<{
  refreshSummary: PlanGenerationAuditRefreshSummary | null;
  trainingLoadMetrics: StravaTrainingLoadMetrics | null;
  performanceMetrics: StravaPerformanceMetrics | null;
}> {
  if (!input.options.refreshStrava) {
    return {
      refreshSummary: null,
      trainingLoadMetrics: null,
      performanceMetrics: null,
    };
  }

  if (!input.options.privateSupabase) {
    addUniqueWarning(input.warnings, {
      code: "strava_refresh_unavailable",
      severity: "important",
      message:
        input.options.refreshUnavailableMessage ??
        "Strava refresh could not run because private Supabase access is unavailable.",
    });

    return {
      refreshSummary: null,
      trainingLoadMetrics: null,
      performanceMetrics: null,
    };
  }

  const dependencies = input.options.dependencies ?? {};

  try {
    const refreshSummary = await (dependencies.refreshStravaHistory ??
      refreshStravaActivityHistoryForUser)({
      userId: input.userId,
      supabase: input.options.supabase,
      privateSupabase: input.options.privateSupabase,
      referenceDate: input.referenceDate,
    });

    for (const warning of refreshSummary.warnings) {
      addUniqueWarning(input.warnings, {
        code: `strava_refresh_${warning
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "_")
          .replace(/^_|_$/g, "")
          .slice(0, 60) || "warning"}`,
        severity: "caution",
        message: warning,
      });
    }

    if (!refreshSummary.connected) {
      return {
        refreshSummary,
        trainingLoadMetrics: null,
        performanceMetrics: null,
      };
    }

    const trainingLoadMetrics = await (dependencies.calculateTrainingLoadMetrics ??
      calculateStravaTrainingLoadMetrics)(input.userId, {
      supabase: input.options.supabase,
      referenceDate: input.referenceDate,
    });
    const trainingLoadSnapshot = await (dependencies.saveTrainingLoadSnapshot ??
      saveStravaTrainingLoadSnapshot)(
      input.options.supabase,
      buildStravaTrainingLoadSnapshotInput({
        userId: input.userId,
        profileId: input.profile.id,
        referenceDate: input.referenceDate,
        metrics: trainingLoadMetrics,
      }),
    );
    const savedTrainingLoadMetrics =
      snapshotToStravaTrainingLoadMetrics(trainingLoadSnapshot);
    const performanceMetrics = await (dependencies.calculatePerformanceMetrics ??
      calculateStravaPerformanceMetrics)(input.userId, {
      supabase: input.options.supabase,
      referenceDate: input.referenceDate,
      profile: input.profile,
      trainingLoadMetrics: savedTrainingLoadMetrics,
    });
    const performanceSnapshot = await (dependencies.savePerformanceSnapshot ??
      saveStravaPerformanceSnapshot)(
      input.options.supabase,
      buildStravaPerformanceSnapshotInput({
        userId: input.userId,
        profileId: input.profile.id,
        referenceDate: input.referenceDate,
        metrics: performanceMetrics,
      }),
    );

    return {
      refreshSummary,
      trainingLoadMetrics: savedTrainingLoadMetrics,
      performanceMetrics: snapshotToStravaPerformanceMetrics(performanceSnapshot),
    };
  } catch (error) {
    addUniqueWarning(input.warnings, {
      code: "strava_refresh_failed",
      severity: "important",
      message:
        error instanceof Error
          ? `Strava refresh failed: ${error.message}`
          : "Strava refresh failed.",
    });

    return {
      refreshSummary: null,
      trainingLoadMetrics: null,
      performanceMetrics: null,
    };
  }
}

export async function buildPlanGenerationAudit(
  userId: string,
  options: BuildPlanGenerationAuditOptions,
): Promise<PlanGenerationAudit> {
  const dependencies = options.dependencies ?? {};
  const referenceDate = parseReferenceDate(options.referenceDate);
  const lookbackDays = options.lookbackDays ?? defaultLookbackDays;
  const warnings: PlanGenerationAuditWarning[] = [];
  const missingData: PlanGenerationAuditMissingData[] = [];
  const profile = await (dependencies.fetchProfile ?? fetchOrCreateHiddenProfile)({
    supabase: options.supabase,
    userId,
  });
  const raceGoal = await (dependencies.fetchRaceGoal ?? fetchActiveRaceGoal)(
    profile.id,
    {
      supabase: options.supabase,
      userId,
    },
  );
  const raceResults = await (dependencies.fetchRaceResults ?? fetchRaceResults)(
    profile.id,
    {
      supabase: options.supabase,
      userId,
    },
  );
  const connection = await (dependencies.fetchStravaConnection ??
    fetchSafeStravaConnectionForUser)(options.supabase, userId);
  const refreshResult = await maybeRefreshStrava({
    userId,
    options,
    profile,
    referenceDate,
    warnings,
  });
  const historyStatus = await (dependencies.fetchStravaHistoryStatus ??
    fetchStravaActivityHistoryStatus)(options.supabase, {
    userId,
    windowStartIso: getWindowStartIso(referenceDate, lookbackDays),
  });
  let trainingLoadMetrics = refreshResult.trainingLoadMetrics;

  if (!trainingLoadMetrics) {
    const snapshot = await (dependencies.fetchLatestTrainingLoadSnapshot ??
      fetchLatestStravaTrainingLoadSnapshot)(options.supabase, {
      userId,
      profileId: profile.id,
    });

    trainingLoadMetrics = snapshotToStravaTrainingLoadMetrics(snapshot);
  }

  let performanceMetrics = refreshResult.performanceMetrics;

  if (!performanceMetrics) {
    const snapshot = await (dependencies.fetchLatestPerformanceSnapshot ??
      fetchLatestStravaPerformanceSnapshot)(options.supabase, {
      userId,
      profileId: profile.id,
    });

    performanceMetrics = snapshotToStravaPerformanceMetrics(snapshot);
  }

  const goal = buildGoalSection(raceGoal, referenceDate);
  const schedule = buildScheduleSection(profile);
  const environment = buildEnvironmentSection(profile, goal);
  const physiology = buildPhysiologySection(profile);
  const historicalResults = buildHistoricalResultsSection({
    raceResults,
    raceDistance: goal.race_distance,
    referenceDate,
    warnings,
  });
  const stravaRawHistory = buildStravaRawHistorySection({
    connected: Boolean(connection),
    status: historyStatus,
    refreshSummary: refreshResult.refreshSummary,
    lookbackDays,
  });
  const trainingLoad = buildTrainingLoadSection(trainingLoadMetrics);
  const performance = buildPerformanceSection(performanceMetrics);
  const blockingReasons = buildBlockingReasons({ goal, schedule });

  addWarningAndMissingData({
    warnings,
    missingData,
    goal,
    environment,
    physiology,
    historicalResults,
    stravaRawHistory,
    trainingLoad,
    performance,
    trainingLoadMetrics,
    performanceMetrics,
  });

  const manualInputsComplete = blockingReasons.length === 0;
  const dataQuality = buildDataQuality({
    manualInputsComplete,
    trainingLoad,
    performance,
    physiology,
    historicalResults,
  });
  const generatorInputsPreview = buildGeneratorPreview({
    goal,
    schedule,
    environment,
    physiology,
    historicalResults,
    trainingLoad,
    performance,
  });
  const readinessStatus =
    blockingReasons.length > 0
      ? "blocked"
      : warnings.length > 0
        ? "ready_with_warnings"
        : "ready";
  const audit: PlanGenerationAudit = {
    reference_date: referenceDate.toISOString(),
    lookback_days: lookbackDays,
    readiness_status: readinessStatus,
    blocking_reasons: blockingReasons,
    warnings,
    goal,
    schedule,
    environment,
    physiology,
    historical_results: historicalResults,
    strava_raw_history: stravaRawHistory,
    training_load: trainingLoad,
    performance,
    missing_data: missingData,
    data_quality: dataQuality,
    generator_inputs_preview: generatorInputsPreview,
  };

  if (options.includeRawDebug) {
    audit.raw_debug = {
      profile,
      race_goal: raceGoal,
      race_results: raceResults,
      strava_refresh_summary: refreshResult.refreshSummary,
      training_load_metrics: trainingLoadMetrics,
      performance_metrics: performanceMetrics,
    };
  }

  return audit;
}

export function buildPlanGenerationAuditResponseMessage(
  audit: PlanGenerationAudit,
): string {
  if (audit.readiness_status === "blocked") {
    return "Plan input audit found required setup blockers.";
  }

  if (audit.readiness_status === "ready_with_warnings") {
    return "Plan input audit is ready with warnings.";
  }

  return "Plan input audit is ready.";
}
