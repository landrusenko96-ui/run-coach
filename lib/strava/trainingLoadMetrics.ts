import {
  fetchStravaTrainingLoadActivityRows,
  type StravaTrainingLoadActivityRow,
} from "../db/stravaTrainingLoadSnapshots.ts";
import type { createSupabaseServerClient } from "../supabase/server.ts";
import type {
  StravaTrainingLoadAggregateMetrics,
  StravaTrainingLoadDataQuality,
  StravaTrainingLoadMetrics,
  StravaTrainingLoadRampCategory,
  StravaTrainingLoadTrendDirection,
  StravaTrainingLoadWeeklySummary,
} from "../../types/strava.ts";

type SupabaseServerClient = Awaited<
  ReturnType<typeof createSupabaseServerClient>
>;
type SupabaseTrainingLoadClient = Pick<SupabaseServerClient, "from">;

type CalculateDependencies = {
  fetchActivityRows?: typeof fetchStravaTrainingLoadActivityRows;
  now?: () => Date;
};

export type CalculateStravaTrainingLoadMetricsOptions = {
  supabase: SupabaseTrainingLoadClient;
  referenceDate?: Date | string;
  lookbackDays?: number;
  minRunDistanceKm?: number;
  dependencies?: CalculateDependencies;
};

type IncludedActivity = {
  stravaActivityId: string;
  localDate: string;
  distanceKm: number;
  movingTimeSec: number;
  elapsedTimeSec: number;
  elevationGainM: number | null;
  hasHeartRateData: boolean;
};

type WeekRange = {
  week_index: number;
  week_start_date: string;
  week_end_date: string;
  week_end_exclusive_date: string;
};

export const STRAVA_TRAINING_LOAD_LOOKBACK_DAYS = 56;
export const STRAVA_TRAINING_LOAD_WEEK_COUNT = 8;
export const STRAVA_TRAINING_LOAD_MIN_RUN_DISTANCE_KM = 1.0;
export const STRAVA_TRAINING_LOAD_FASTEST_VALID_PACE_SEC_PER_KM = 150;
export const STRAVA_TRAINING_LOAD_SLOWEST_VALID_PACE_SEC_PER_KM = 900;

const runningActivityTypes = new Set(["Run", "TrailRun"]);
const dateOnlyPattern = /^\d{4}-\d{2}-\d{2}$/;

function parseReferenceDate(input: Date | string | undefined, now: () => Date): Date {
  const referenceDate = input === undefined ? now() : new Date(input);

  if (Number.isNaN(referenceDate.getTime())) {
    throw new Error("Reference date must be a valid date.");
  }

  return referenceDate;
}

function toDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function parseDateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

function addDays(dateOnly: string, days: number): string {
  const date = parseDateOnly(dateOnly);

  date.setUTCDate(date.getUTCDate() + days);

  return toDateOnly(date);
}

function toIsoStartOfDate(dateOnly: string): string {
  return `${dateOnly}T00:00:00.000Z`;
}

function getActivityLocalDate(row: StravaTrainingLoadActivityRow): string | null {
  const localDate = row.start_date_local?.slice(0, 10);

  if (localDate && dateOnlyPattern.test(localDate)) {
    return localDate;
  }

  const parsedUtcDate = new Date(row.start_date);

  if (Number.isNaN(parsedUtcDate.getTime())) {
    return null;
  }

  return toDateOnly(parsedUtcDate);
}

function compareDateOnly(left: string, right: string): number {
  if (left < right) {
    return -1;
  }

  if (left > right) {
    return 1;
  }

  return 0;
}

function isDateInRange(
  dateOnly: string,
  startInclusive: string,
  endExclusive: string,
): boolean {
  return (
    compareDateOnly(dateOnly, startInclusive) >= 0 &&
    compareDateOnly(dateOnly, endExclusive) < 0
  );
}

function toNullableNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }

  const numericValue =
    typeof value === "number" ? value : Number.parseFloat(value);

  if (!Number.isFinite(numericValue)) {
    return null;
  }

  return numericValue;
}

function isRunningActivity(row: StravaTrainingLoadActivityRow): boolean {
  return (
    (row.sport_type !== null && runningActivityTypes.has(row.sport_type)) ||
    (row.activity_type !== null && runningActivityTypes.has(row.activity_type))
  );
}

function getLatestTimestamp(row: StravaTrainingLoadActivityRow): number {
  const candidates = [
    row.updated_at,
    row.fetched_at,
    row.created_at,
    row.start_date,
  ].filter((value): value is string => Boolean(value));

  for (const candidate of candidates) {
    const parsed = Date.parse(candidate);

    if (!Number.isNaN(parsed)) {
      return parsed;
    }
  }

  return 0;
}

function deduplicateRows(
  rows: StravaTrainingLoadActivityRow[],
  warnings: string[],
): StravaTrainingLoadActivityRow[] {
  const byActivityId = new Map<string, StravaTrainingLoadActivityRow>();
  const duplicateActivityIds = new Set<string>();

  for (const row of rows) {
    const existingRow = byActivityId.get(row.strava_activity_id);

    if (!existingRow) {
      byActivityId.set(row.strava_activity_id, row);
      continue;
    }

    duplicateActivityIds.add(row.strava_activity_id);

    if (getLatestTimestamp(row) >= getLatestTimestamp(existingRow)) {
      byActivityId.set(row.strava_activity_id, row);
    }
  }

  for (const activityId of duplicateActivityIds) {
    warnings.push(
      `Duplicate Strava activity rows found for ${activityId}; latest row used.`,
    );
  }

  return Array.from(byActivityId.values());
}

function buildWeekRanges(input: {
  windowStart: string;
}): WeekRange[] {
  return Array.from({ length: STRAVA_TRAINING_LOAD_WEEK_COUNT }, (_, index) => {
    const weekStartDate = addDays(input.windowStart, index * 7);
    const weekEndExclusiveDate = addDays(weekStartDate, 7);

    return {
      week_index: index + 1,
      week_start_date: weekStartDate,
      week_end_date: addDays(weekEndExclusiveDate, -1),
      week_end_exclusive_date: weekEndExclusiveDate,
    };
  });
}

function emptyWeeklySummary(range: WeekRange): StravaTrainingLoadWeeklySummary {
  return {
    week_index: range.week_index,
    week_start_date: range.week_start_date,
    week_end_date: range.week_end_date,
    run_count: 0,
    total_distance_km: 0,
    total_moving_time_seconds: 0,
    total_elapsed_time_seconds: 0,
    average_pace_seconds_per_km: null,
    longest_run_distance_km: 0,
    longest_run_duration_seconds: null,
    long_run_activity_id: null,
    elevation_gain_meters: 0,
    elevation_data_missing_count: 0,
    has_hr_data_count: 0,
    activity_ids: [],
  };
}

function addActivityToWeek(
  summary: StravaTrainingLoadWeeklySummary,
  activity: IncludedActivity,
): void {
  summary.run_count += 1;
  summary.total_distance_km += activity.distanceKm;
  summary.total_moving_time_seconds += activity.movingTimeSec;
  summary.total_elapsed_time_seconds += activity.elapsedTimeSec;
  summary.activity_ids.push(activity.stravaActivityId);

  if (activity.elevationGainM === null) {
    summary.elevation_data_missing_count += 1;
  } else {
    summary.elevation_gain_meters += activity.elevationGainM;
  }

  if (activity.hasHeartRateData) {
    summary.has_hr_data_count += 1;
  }

  const isLongerDistance =
    activity.distanceKm > summary.longest_run_distance_km;
  const isSameDistanceLongerDuration =
    activity.distanceKm === summary.longest_run_distance_km &&
    (summary.longest_run_duration_seconds === null ||
      activity.movingTimeSec > summary.longest_run_duration_seconds);

  if (isLongerDistance || isSameDistanceLongerDuration) {
    summary.longest_run_distance_km = activity.distanceKm;
    summary.longest_run_duration_seconds = activity.movingTimeSec;
    summary.long_run_activity_id = activity.stravaActivityId;
  }
}

function finalizeWeeklySummary(
  summary: StravaTrainingLoadWeeklySummary,
): StravaTrainingLoadWeeklySummary {
  return {
    ...summary,
    average_pace_seconds_per_km:
      summary.total_distance_km > 0
        ? summary.total_moving_time_seconds / summary.total_distance_km
        : null,
  };
}

function mean(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function median(values: number[]): number | null {
  if (values.length === 0) {
    return null;
  }

  const sortedValues = [...values].sort((left, right) => left - right);
  const middleIndex = Math.floor(sortedValues.length / 2);

  if (sortedValues.length % 2 === 1) {
    return sortedValues[middleIndex];
  }

  return (sortedValues[middleIndex - 1] + sortedValues[middleIndex]) / 2;
}

function getDataQuality(input: {
  includedActivityCount: number;
  completedWeeks: number;
}): StravaTrainingLoadDataQuality {
  if (input.includedActivityCount === 0) {
    return "none";
  }

  if (input.completedWeeks <= 2 || input.includedActivityCount < 6) {
    return "low";
  }

  if (input.completedWeeks >= 6 && input.includedActivityCount >= 12) {
    return "high";
  }

  return "medium";
}

function getRecentRampCategory(
  ratio: number | null,
): StravaTrainingLoadRampCategory {
  if (ratio === null) {
    return "unknown";
  }

  if (ratio <= 0.75) {
    return "decreasing";
  }

  if (ratio <= 1.25) {
    return "stable";
  }

  if (ratio <= 1.5) {
    return "increasing";
  }

  return "high_ramp";
}

function getLoadTrendDirection(
  weeklyKmByWeek: number[],
): StravaTrainingLoadTrendDirection {
  const first4wAverage = mean(weeklyKmByWeek.slice(0, 4));
  const last4wAverage = mean(weeklyKmByWeek.slice(4, 8));

  if (first4wAverage < 5 && last4wAverage < 5) {
    return "insufficient_data";
  }

  if (last4wAverage >= first4wAverage * 1.15) {
    return "up";
  }

  if (last4wAverage <= first4wAverage * 0.85) {
    return "down";
  }

  return "flat";
}

function buildAggregateMetrics(
  weeklySummaries: StravaTrainingLoadWeeklySummary[],
  warnings: string[],
): StravaTrainingLoadAggregateMetrics {
  const weeklyKmByWeek = weeklySummaries.map(
    (summary) => summary.total_distance_km,
  );
  const weeklyTimeByWeek = weeklySummaries.map(
    (summary) => summary.total_moving_time_seconds,
  );
  const nonzeroWeeklyKm = weeklyKmByWeek.filter((distanceKm) => distanceKm > 0);
  const completedWeeks = weeklySummaries.filter(
    (summary) => summary.run_count >= 1,
  ).length;
  const totalRuns = weeklySummaries.reduce(
    (sum, summary) => sum + summary.run_count,
    0,
  );
  const totalDistanceKm = weeklyKmByWeek.reduce((sum, value) => sum + value, 0);
  const totalMovingTimeSeconds = weeklyTimeByWeek.reduce(
    (sum, value) => sum + value,
    0,
  );
  const longestRunWeek = weeklySummaries.reduce<
    StravaTrainingLoadWeeklySummary | null
  >((selectedWeek, currentWeek) => {
    if (!currentWeek.long_run_activity_id) {
      return selectedWeek;
    }

    if (!selectedWeek) {
      return currentWeek;
    }

    const currentIsLonger =
      currentWeek.longest_run_distance_km >
      selectedWeek.longest_run_distance_km;
    const currentIsSameDistanceLonger =
      currentWeek.longest_run_distance_km ===
        selectedWeek.longest_run_distance_km &&
      (currentWeek.longest_run_duration_seconds ?? 0) >
        (selectedWeek.longest_run_duration_seconds ?? 0);

    return currentIsLonger || currentIsSameDistanceLonger
      ? currentWeek
      : selectedWeek;
  }, null);
  const weeklyLongRuns = weeklySummaries
    .filter((summary) => summary.run_count > 0)
    .map((summary) => summary.longest_run_distance_km);
  const weeklyLongRunShares = weeklySummaries
    .filter((summary) => summary.total_distance_km > 0)
    .map(
      (summary) =>
        summary.longest_run_distance_km / summary.total_distance_km,
    );
  const recent2wAverage = mean(weeklyKmByWeek.slice(6, 8));
  const earlier6wAverage = mean(weeklyKmByWeek.slice(0, 6));
  let recentRampRatio: number | null = null;

  if (earlier6wAverage < 5) {
    warnings.push("Insufficient earlier volume for ramp ratio.");
  } else {
    recentRampRatio = recent2wAverage / earlier6wAverage;
  }

  const dataQuality = getDataQuality({
    includedActivityCount: totalRuns,
    completedWeeks,
  });

  return {
    total_runs_8w: totalRuns,
    total_distance_km_8w: totalDistanceKm,
    total_moving_time_seconds_8w: totalMovingTimeSeconds,
    average_runs_per_week: totalRuns / STRAVA_TRAINING_LOAD_WEEK_COUNT,
    weekly_km_by_week: weeklyKmByWeek,
    average_weekly_km: mean(weeklyKmByWeek),
    median_weekly_km: median(weeklyKmByWeek) ?? 0,
    max_weekly_km: Math.max(...weeklyKmByWeek),
    min_weekly_km: Math.min(...weeklyKmByWeek),
    min_nonzero_weekly_km:
      nonzeroWeeklyKm.length > 0 ? Math.min(...nonzeroWeeklyKm) : null,
    completed_weeks: completedWeeks,
    training_consistency: completedWeeks / STRAVA_TRAINING_LOAD_WEEK_COUNT,
    average_weekly_time_seconds: mean(weeklyTimeByWeek),
    max_weekly_time_seconds: Math.max(...weeklyTimeByWeek),
    longest_run_distance_km_8w:
      longestRunWeek?.longest_run_distance_km ?? null,
    longest_run_duration_seconds_8w:
      longestRunWeek?.longest_run_duration_seconds ?? null,
    longest_run_activity_id: longestRunWeek?.long_run_activity_id ?? null,
    average_long_run_distance_km:
      weeklyLongRuns.length > 0 ? mean(weeklyLongRuns) : null,
    median_long_run_distance_km: median(weeklyLongRuns),
    long_run_share_of_weekly_volume_avg:
      weeklyLongRunShares.length > 0 ? mean(weeklyLongRunShares) : null,
    long_run_share_of_weekly_volume_max:
      weeklyLongRunShares.length > 0
        ? Math.max(...weeklyLongRunShares)
        : null,
    average_weekly_elevation_gain_meters: mean(
      weeklySummaries.map((summary) => summary.elevation_gain_meters),
    ),
    recent_ramp_ratio: recentRampRatio,
    recent_ramp_category: getRecentRampCategory(recentRampRatio),
    load_trend_direction: getLoadTrendDirection(weeklyKmByWeek),
    data_quality: dataQuality,
  };
}

function buildIncludedActivity(
  row: StravaTrainingLoadActivityRow,
  localDate: string,
): IncludedActivity | null {
  const distanceM = toNullableNumber(row.distance_m);
  const movingTimeSec = toNullableNumber(row.moving_time_sec);

  if (
    distanceM === null ||
    distanceM <= 0 ||
    movingTimeSec === null ||
    movingTimeSec <= 0
  ) {
    return null;
  }

  const elapsedTimeSec = toNullableNumber(row.elapsed_time_sec);
  const averageHeartRate = toNullableNumber(row.average_heart_rate);
  const maxHeartRate = toNullableNumber(row.max_heart_rate);

  return {
    stravaActivityId: row.strava_activity_id,
    localDate,
    distanceKm: distanceM / 1000,
    movingTimeSec,
    elapsedTimeSec:
      elapsedTimeSec !== null && elapsedTimeSec > 0
        ? elapsedTimeSec
        : movingTimeSec,
    elevationGainM: toNullableNumber(row.total_elevation_gain_m),
    hasHeartRateData:
      row.has_heartrate === true ||
      averageHeartRate !== null ||
      maxHeartRate !== null,
  };
}

function getWindow(input: {
  referenceDate: Date;
  lookbackDays: number;
}): {
  windowStart: string;
  windowEnd: string;
  windowEndExclusive: string;
  queryWindowStartIso: string;
  queryWindowEndIso: string;
} {
  const referenceDateOnly = toDateOnly(input.referenceDate);
  const windowEndExclusive = addDays(referenceDateOnly, 1);
  const windowStart = addDays(windowEndExclusive, -input.lookbackDays);

  return {
    windowStart,
    windowEnd: referenceDateOnly,
    windowEndExclusive,
    // Query one extra day on each side because exact filtering uses local dates.
    queryWindowStartIso: toIsoStartOfDate(addDays(windowStart, -1)),
    queryWindowEndIso: toIsoStartOfDate(addDays(windowEndExclusive, 1)),
  };
}

export async function calculateStravaTrainingLoadMetrics(
  userId: string,
  options: CalculateStravaTrainingLoadMetricsOptions,
): Promise<StravaTrainingLoadMetrics> {
  const dependencies = options.dependencies ?? {};
  const referenceDate = parseReferenceDate(
    options.referenceDate,
    dependencies.now ?? (() => new Date()),
  );
  const lookbackDays =
    options.lookbackDays ?? STRAVA_TRAINING_LOAD_LOOKBACK_DAYS;
  const minRunDistanceKm =
    options.minRunDistanceKm ?? STRAVA_TRAINING_LOAD_MIN_RUN_DISTANCE_KM;
  const warnings: string[] = [];
  const window = getWindow({ referenceDate, lookbackDays });
  const weekRanges = buildWeekRanges({ windowStart: window.windowStart });
  const fetchActivityRows =
    dependencies.fetchActivityRows ?? fetchStravaTrainingLoadActivityRows;
  const rows = await fetchActivityRows(options.supabase, {
    userId,
    windowStartIso: window.queryWindowStartIso,
    windowEndIso: window.queryWindowEndIso,
  });
  const deduplicatedRows = deduplicateRows(rows, warnings);
  const weeklySummaries = weekRanges.map(emptyWeeklySummary);
  let excludedShortRunCount = 0;
  let excludedInvalidActivityCount = 0;
  let suspiciousActivityCount = 0;

  for (const row of deduplicatedRows) {
    const localDate = getActivityLocalDate(row);

    if (
      !localDate ||
      !isDateInRange(localDate, window.windowStart, window.windowEndExclusive)
    ) {
      continue;
    }

    if (!isRunningActivity(row)) {
      excludedInvalidActivityCount += 1;
      continue;
    }

    const includedActivity = buildIncludedActivity(row, localDate);

    if (!includedActivity) {
      excludedInvalidActivityCount += 1;
      continue;
    }

    if (includedActivity.distanceKm < minRunDistanceKm) {
      excludedShortRunCount += 1;
      continue;
    }

    const averagePaceSecPerKm =
      includedActivity.movingTimeSec / includedActivity.distanceKm;

    if (
      averagePaceSecPerKm <
        STRAVA_TRAINING_LOAD_FASTEST_VALID_PACE_SEC_PER_KM ||
      averagePaceSecPerKm >
        STRAVA_TRAINING_LOAD_SLOWEST_VALID_PACE_SEC_PER_KM
    ) {
      suspiciousActivityCount += 1;
      continue;
    }

    const weekIndex = weekRanges.findIndex((range) =>
      isDateInRange(
        includedActivity.localDate,
        range.week_start_date,
        range.week_end_exclusive_date,
      ),
    );

    if (weekIndex === -1) {
      continue;
    }

    addActivityToWeek(weeklySummaries[weekIndex], includedActivity);
  }

  const finalizedWeeklySummaries = weeklySummaries.map(finalizeWeeklySummary);

  if (excludedShortRunCount > 0) {
    warnings.push(`${excludedShortRunCount} short Strava run(s) excluded.`);
  }

  if (suspiciousActivityCount > 0) {
    warnings.push(
      `${suspiciousActivityCount} suspicious Strava activity pace(s) excluded.`,
    );
  }

  if (excludedInvalidActivityCount > 0) {
    warnings.push(
      `${excludedInvalidActivityCount} invalid or non-running Strava activit${
        excludedInvalidActivityCount === 1 ? "y" : "ies"
      } excluded.`,
    );
  }

  const aggregateMetrics = buildAggregateMetrics(
    finalizedWeeklySummaries,
    warnings,
  );

  if (aggregateMetrics.data_quality === "none") {
    warnings.push("No valid Strava runs found in the 8-week window.");
  } else if (aggregateMetrics.data_quality === "low") {
    warnings.push("Strava training-load data quality is low.");
  }

  return {
    has_data: aggregateMetrics.total_runs_8w > 0,
    lookback_days: lookbackDays,
    window_start: window.windowStart,
    window_end: window.windowEnd,
    included_activity_count: aggregateMetrics.total_runs_8w,
    excluded_short_run_count: excludedShortRunCount,
    excluded_invalid_activity_count: excludedInvalidActivityCount,
    suspicious_activity_count: suspiciousActivityCount,
    weekly_summaries: finalizedWeeklySummaries,
    aggregate_metrics: aggregateMetrics,
    warnings,
  };
}

export function buildStravaTrainingLoadSnapshotInput(input: {
  userId: string;
  profileId: string;
  referenceDate: Date | string;
  metrics: StravaTrainingLoadMetrics;
}) {
  const referenceDate = parseReferenceDate(input.referenceDate, () => new Date());

  return {
    user_id: input.userId,
    profile_id: input.profileId,
    reference_date: referenceDate.toISOString(),
    lookback_days: input.metrics.lookback_days,
    window_start: input.metrics.window_start,
    window_end: input.metrics.window_end,
    included_activity_count: input.metrics.included_activity_count,
    excluded_short_run_count: input.metrics.excluded_short_run_count,
    excluded_invalid_activity_count:
      input.metrics.excluded_invalid_activity_count,
    suspicious_activity_count: input.metrics.suspicious_activity_count,
    weekly_summaries_json: input.metrics.weekly_summaries,
    aggregate_metrics_json: input.metrics.aggregate_metrics,
    data_quality: input.metrics.aggregate_metrics.data_quality,
    warnings_json: input.metrics.warnings,
  };
}
