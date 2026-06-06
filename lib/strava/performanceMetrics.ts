import {
  fetchStravaPerformanceActivityRows,
  type StravaPerformanceActivityRow,
} from "../db/stravaPerformanceSnapshots.ts";
import type { createSupabaseServerClient } from "../supabase/server.ts";
import type { Profile } from "../../types/training.ts";
import type {
  StravaPerformanceBestEffort,
  StravaPerformanceBestEfforts,
  StravaPerformanceCapabilityFloor,
  StravaPerformanceCapabilityFloors,
  StravaPerformanceConfidence,
  StravaPerformanceDetectionConfidence,
  StravaPerformanceDataAvailability,
  StravaPerformanceDurabilityIndicators,
  StravaPerformanceEffortClassification,
  StravaPerformanceEffortConfidence,
  StravaPerformanceEffortSummary,
  StravaPerformanceHardEffortCandidate,
  StravaPerformanceLongRunPace,
  StravaPerformanceMetrics,
  StravaPerformancePaceEstimates,
  StravaPerformanceRaceEstimate,
  StravaPerformanceRaceEstimateAnchor,
  StravaPerformanceThresholdEstimate,
  StravaPerformanceUsableAs,
  StravaTrainingLoadDataQuality,
  StravaTrainingLoadMetrics,
} from "../../types/strava.ts";

type SupabaseServerClient = Awaited<
  ReturnType<typeof createSupabaseServerClient>
>;
type SupabasePerformanceClient = Pick<SupabaseServerClient, "from">;

type CalculateDependencies = {
  fetchActivityRows?: typeof fetchStravaPerformanceActivityRows;
  now?: () => Date;
};

export type CalculateStravaPerformanceMetricsOptions = {
  supabase: SupabasePerformanceClient;
  referenceDate?: Date | string;
  lookbackDays?: number;
  minRunDistanceKm?: number;
  profile?: Pick<
    Profile,
    | "threshold_pace_sec_per_km"
    | "max_heart_rate"
    | "lactate_threshold_heart_rate"
    | "hr_zone_1_min"
    | "hr_zone_1_max"
    | "hr_zone_2_min"
    | "hr_zone_2_max"
    | "hr_zone_3_min"
    | "hr_zone_3_max"
    | "hr_zone_4_min"
    | "hr_zone_4_max"
    | "hr_zone_5_min"
    | "hr_zone_5_max"
  > | null;
  trainingLoadMetrics?: StravaTrainingLoadMetrics | null;
  dependencies?: CalculateDependencies;
};

type StreamData = {
  time: number[] | null;
  distance: number[] | null;
  heartrate: number[] | null;
  velocitySmooth: number[] | null;
  moving: boolean[] | null;
};

type IncludedActivity = {
  activityId: string;
  name: string;
  date: string;
  sportType: string | null;
  activityType: string | null;
  distanceKm: number;
  movingTimeSec: number;
  elapsedTimeSec: number;
  paceSecPerKm: number;
  averageHr: number | null;
  maxHr: number | null;
  hasHr: boolean;
  workoutType: number | null;
  achievementCount: number;
  rawDetail: Record<string, unknown> | null;
  rawStreams: Record<string, unknown> | null;
  streams: StreamData;
  latestTimestamp: number;
};

type WindowDates = {
  windowStart: string;
  windowEnd: string;
  windowEndExclusive: string;
  queryWindowStartIso: string;
  queryWindowEndIso: string;
};

export const STRAVA_PERFORMANCE_LOOKBACK_DAYS = 56;
export const STRAVA_PERFORMANCE_MIN_RUN_DISTANCE_KM = 1.0;
export const STRAVA_PERFORMANCE_FASTEST_VALID_PACE_SEC_PER_KM = 150;
export const STRAVA_PERFORMANCE_SLOWEST_VALID_PACE_SEC_PER_KM = 900;

const runningActivityTypes = new Set(["Run", "TrailRun"]);
const dateOnlyPattern = /^\d{4}-\d{2}-\d{2}$/;
const halfMarathonKm = 21.0975;
const marathonKm = 42.195;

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

function getWindow(referenceDate: Date, lookbackDays: number): WindowDates {
  const referenceDateOnly = toDateOnly(referenceDate);
  const windowEndExclusive = addDays(referenceDateOnly, 1);
  const windowStart = addDays(windowEndExclusive, -lookbackDays);

  return {
    windowStart,
    windowEnd: referenceDateOnly,
    windowEndExclusive,
    queryWindowStartIso: toIsoStartOfDate(addDays(windowStart, -1)),
    queryWindowEndIso: toIsoStartOfDate(addDays(windowEndExclusive, 1)),
  };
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

function getActivityLocalDate(row: StravaPerformanceActivityRow): string | null {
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

function toNullableNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }

  const numericValue =
    typeof value === "number" ? value : Number.parseFloat(value);

  return Number.isFinite(numericValue) ? numericValue : null;
}

function isRunningActivity(row: StravaPerformanceActivityRow): boolean {
  return (
    (row.sport_type !== null && runningActivityTypes.has(row.sport_type)) ||
    (row.activity_type !== null && runningActivityTypes.has(row.activity_type))
  );
}

function getLatestTimestamp(row: StravaPerformanceActivityRow): number {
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
  rows: StravaPerformanceActivityRow[],
  warnings: string[],
): StravaPerformanceActivityRow[] {
  const byActivityId = new Map<string, StravaPerformanceActivityRow>();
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

function getStreamValue(
  rawStreams: Record<string, unknown> | null,
  key: string,
): unknown {
  if (!rawStreams) {
    return null;
  }

  return rawStreams[key] ?? rawStreams[toCamelCase(key)] ?? null;
}

function toCamelCase(value: string): string {
  return value.replace(/_([a-z])/g, (_match, letter: string) =>
    letter.toUpperCase(),
  );
}

function parseNumberStream(
  rawStreams: Record<string, unknown> | null,
  key: string,
): number[] | null {
  const value = getStreamValue(rawStreams, key);
  const data =
    value && typeof value === "object" && "data" in value
      ? (value as { data?: unknown }).data
      : value;

  if (!Array.isArray(data)) {
    return null;
  }

  const values = data
    .map((item) => (typeof item === "number" ? item : Number(item)))
    .filter((item) => Number.isFinite(item));

  return values.length > 0 ? values : null;
}

function parseBooleanStream(
  rawStreams: Record<string, unknown> | null,
  key: string,
): boolean[] | null {
  const value = getStreamValue(rawStreams, key);
  const data =
    value && typeof value === "object" && "data" in value
      ? (value as { data?: unknown }).data
      : value;

  if (!Array.isArray(data)) {
    return null;
  }

  const values = data
    .map((item) => {
      if (typeof item === "boolean") {
        return item;
      }

      if (item === "true") {
        return true;
      }

      if (item === "false") {
        return false;
      }

      return null;
    })
    .filter((item): item is boolean => item !== null);

  return values.length > 0 ? values : null;
}

function parseStreams(rawStreams: Record<string, unknown> | null): StreamData {
  return {
    time: parseNumberStream(rawStreams, "time"),
    distance: parseNumberStream(rawStreams, "distance"),
    heartrate: parseNumberStream(rawStreams, "heartrate"),
    velocitySmooth: parseNumberStream(rawStreams, "velocity_smooth"),
    moving: parseBooleanStream(rawStreams, "moving"),
  };
}

function hasNameSignal(name: string, pattern: RegExp): boolean {
  return pattern.test(name);
}

function hasRaceNameSignal(name: string): boolean {
  return hasNameSignal(name, /\b(race|time trial|tt|all out|max effort|pr|pb)\b/i);
}

function hasWorkoutNameSignal(name: string): boolean {
  return hasNameSignal(name, /\b(tempo|threshold|interval|workout|fartlek|progression|hard)\b/i);
}

function buildIncludedActivity(
  row: StravaPerformanceActivityRow,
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
  const averageHr = toNullableNumber(row.average_heart_rate);
  const maxHr = toNullableNumber(row.max_heart_rate);
  const rawStreams = row.raw_streams_json;
  const streams = parseStreams(rawStreams);

  return {
    activityId: row.strava_activity_id,
    name: row.activity_name,
    date: localDate,
    sportType: row.sport_type,
    activityType: row.activity_type,
    distanceKm: distanceM / 1000,
    movingTimeSec,
    elapsedTimeSec:
      elapsedTimeSec !== null && elapsedTimeSec > 0
        ? elapsedTimeSec
        : movingTimeSec,
    paceSecPerKm: movingTimeSec / (distanceM / 1000),
    averageHr,
    maxHr,
    hasHr:
      row.has_heartrate === true ||
      averageHr !== null ||
      maxHr !== null ||
      Boolean(streams.heartrate),
    workoutType: row.workout_type,
    achievementCount: row.achievement_count ?? 0,
    rawDetail: row.raw_detail_json,
    rawStreams,
    streams,
    latestTimestamp: getLatestTimestamp(row),
  };
}

function isValidPace(paceSecPerKm: number): boolean {
  return (
    paceSecPerKm >= STRAVA_PERFORMANCE_FASTEST_VALID_PACE_SEC_PER_KM &&
    paceSecPerKm <= STRAVA_PERFORMANCE_SLOWEST_VALID_PACE_SEC_PER_KM
  );
}

function mean(values: number[]): number {
  if (values.length === 0) {
    return 0;
  }

  return values.reduce((total, value) => total + value, 0) / values.length;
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

function percentile(values: number[], percentileValue: number): number | null {
  if (values.length === 0) {
    return null;
  }

  const sortedValues = [...values].sort((left, right) => left - right);
  const index = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.floor((sortedValues.length - 1) * percentileValue)),
  );

  return sortedValues[index];
}

function round(value: number, decimals = 2): number {
  const multiplier = 10 ** decimals;

  return Math.round(value * multiplier) / multiplier;
}

function getDataQuality(
  includedActivityCount: number,
  trainingLoadMetrics: StravaTrainingLoadMetrics | null | undefined,
): StravaTrainingLoadDataQuality {
  if (trainingLoadMetrics) {
    return trainingLoadMetrics.aggregate_metrics.data_quality;
  }

  if (includedActivityCount === 0) {
    return "none";
  }

  if (includedActivityCount < 6) {
    return "low";
  }

  if (includedActivityCount >= 12) {
    return "high";
  }

  return "medium";
}

function confidenceRank(confidence: StravaPerformanceConfidence): number {
  return {
    none: 0,
    low: 1,
    medium: 2,
    high: 3,
  }[confidence];
}

function lowerConfidence(
  confidence: StravaPerformanceConfidence,
): StravaPerformanceConfidence {
  if (confidence === "high") {
    return "medium";
  }

  if (confidence === "medium") {
    return "low";
  }

  return confidence;
}

function buildObservedSegment(input: {
  distanceKm: number;
  timeSeconds: number;
  paceSecPerKm: number;
  activityId: string;
  sourceMethod: StravaPerformanceBestEffort["source_method"];
  detectionConfidence: StravaPerformanceDetectionConfidence;
  reasons?: string[];
}): StravaPerformanceBestEffort {
  return {
    distance_km: input.distanceKm,
    time_seconds: Math.round(input.timeSeconds),
    pace_seconds_per_km: input.paceSecPerKm,
    activity_id: input.activityId,
    source_method: input.sourceMethod,
    detection_confidence: input.detectionConfidence,
    effort_classification: "easy_or_unknown",
    effort_confidence: "unknown",
    usable_as: "audit_only",
    reasons: input.reasons ?? ["Fastest observed segment detected."],
    confidence: input.detectionConfidence,
  };
}

function bestRollingEffort(
  activity: IncludedActivity,
  targetDistanceKm: number,
): StravaPerformanceBestEffort | null {
  const time = activity.streams.time;
  const distance = activity.streams.distance;

  if (!time || !distance || time.length < 2 || distance.length < 2) {
    return null;
  }

  const length = Math.min(time.length, distance.length);
  const targetM = targetDistanceKm * 1000;
  let bestSeconds: number | null = null;

  for (let startIndex = 0; startIndex < length - 1; startIndex += 1) {
    for (let endIndex = startIndex + 1; endIndex < length; endIndex += 1) {
      const distanceDelta = distance[endIndex] - distance[startIndex];

      if (distanceDelta < targetM) {
        continue;
      }

      const durationSeconds = time[endIndex] - time[startIndex];
      const paceSecPerKm = durationSeconds / targetDistanceKm;

      if (durationSeconds > 0 && isValidPace(paceSecPerKm)) {
        bestSeconds =
          bestSeconds === null
            ? durationSeconds
            : Math.min(bestSeconds, durationSeconds);
      }

      break;
    }
  }

  if (bestSeconds === null) {
    return null;
  }

  return buildObservedSegment({
    distanceKm: targetDistanceKm,
    timeSeconds: bestSeconds,
    paceSecPerKm: bestSeconds / targetDistanceKm,
    activityId: activity.activityId,
    sourceMethod: "stream_best_effort",
    detectionConfidence:
      length >= 10 && activity.distanceKm >= targetDistanceKm + 0.2
        ? "high"
        : "medium",
    reasons: ["Fastest observed segment detected from Strava streams."],
  });
}

function activityProxyEffort(
  activities: IncludedActivity[],
  input: {
    targetDistanceKm: number;
    minDistanceKm: number;
    maxDistanceKm: number;
  },
): StravaPerformanceBestEffort | null {
  let selectedEffort: StravaPerformanceBestEffort | null = null;

  for (const activity of activities) {
    if (
      activity.distanceKm < input.minDistanceKm ||
      activity.distanceKm > input.maxDistanceKm
    ) {
      continue;
    }

    const timeSeconds = activity.paceSecPerKm * input.targetDistanceKm;

    if (!isValidPace(timeSeconds / input.targetDistanceKm)) {
      continue;
    }

    const detectionConfidence: StravaPerformanceDetectionConfidence =
      activity.achievementCount > 0 ? "medium" : "low";
    const effort = buildObservedSegment({
      distanceKm: input.targetDistanceKm,
      timeSeconds,
      paceSecPerKm: activity.paceSecPerKm,
      activityId: activity.activityId,
      sourceMethod: "activity_distance_proxy",
      detectionConfidence,
      reasons: ["Fastest observed segment estimated from whole-activity distance."],
    });

    if (
      !selectedEffort ||
      effort.time_seconds < selectedEffort.time_seconds ||
      (effort.time_seconds === selectedEffort.time_seconds &&
        confidenceRank(effort.detection_confidence) >
          confidenceRank(selectedEffort.detection_confidence))
    ) {
      selectedEffort = effort;
    }
  }

  return selectedEffort;
}

function bestEffortForDistance(
  activities: IncludedActivity[],
  input: {
    targetDistanceKm: number;
    minDistanceKm: number;
    maxDistanceKm: number;
  },
): StravaPerformanceBestEffort | null {
  const streamEfforts = activities
    .map((activity) => bestRollingEffort(activity, input.targetDistanceKm))
    .filter((effort): effort is StravaPerformanceBestEffort => effort !== null);

  if (streamEfforts.length > 0) {
    return streamEfforts.sort((left, right) => {
      if (left.time_seconds !== right.time_seconds) {
        return left.time_seconds - right.time_seconds;
      }

      return (
        confidenceRank(right.detection_confidence) -
        confidenceRank(left.detection_confidence)
      );
    })[0];
  }

  return activityProxyEffort(activities, input);
}

function buildLongRunPace(
  activities: IncludedActivity[],
  minDistanceKm: number,
): StravaPerformanceLongRunPace | null {
  const candidates = activities.filter(
    (activity) => activity.distanceKm >= minDistanceKm,
  );

  if (candidates.length === 0) {
    return null;
  }

  const selected = candidates.sort((left, right) => {
    if (left.paceSecPerKm !== right.paceSecPerKm) {
      return left.paceSecPerKm - right.paceSecPerKm;
    }

    return right.distanceKm - left.distanceKm;
  })[0];

  return {
    activity_id: selected.activityId,
    distance_km: selected.distanceKm,
    moving_time_seconds: Math.round(selected.movingTimeSec),
    pace_seconds_per_km: selected.paceSecPerKm,
    average_hr: selected.averageHr,
    max_hr: selected.maxHr,
    confidence: selected.hasHr || selected.rawStreams ? "medium" : "low",
  };
}

function buildLongestRun(
  activities: IncludedActivity[],
): StravaPerformanceLongRunPace | null {
  if (activities.length === 0) {
    return null;
  }

  const selected = activities.sort((left, right) => {
    if (left.distanceKm !== right.distanceKm) {
      return right.distanceKm - left.distanceKm;
    }

    return right.movingTimeSec - left.movingTimeSec;
  })[0];

  return {
    activity_id: selected.activityId,
    distance_km: selected.distanceKm,
    moving_time_seconds: Math.round(selected.movingTimeSec),
    pace_seconds_per_km: selected.paceSecPerKm,
    average_hr: selected.averageHr,
    max_hr: selected.maxHr,
    confidence: selected.distanceKm >= 10 ? "medium" : "low",
  };
}

function buildBestEfforts(
  activities: IncludedActivity[],
): StravaPerformanceBestEfforts {
  return {
    fastest_recent_5k_effort: bestEffortForDistance(activities, {
      targetDistanceKm: 5,
      minDistanceKm: 4.8,
      maxDistanceKm: 6.5,
    }),
    fastest_recent_10k_effort: bestEffortForDistance(activities, {
      targetDistanceKm: 10,
      minDistanceKm: 9.5,
      maxDistanceKm: 13,
    }),
    fastest_recent_hm_like_effort: bestEffortForDistance(activities, {
      targetDistanceKm: halfMarathonKm,
      minDistanceKm: 18,
      maxDistanceKm: 24,
    }),
    best_long_run_pace_10k_plus: buildLongRunPace(activities, 10),
    best_long_run_pace_16k_plus: buildLongRunPace(activities, 16),
    longest_run: buildLongestRun(activities),
  };
}

function buildDataAvailability(
  activities: IncludedActivity[],
): StravaPerformanceDataAvailability {
  const includedActivityCount = activities.length;
  const hrActivityCount = activities.filter((activity) => activity.hasHr).length;
  const streamActivityCount = activities.filter(
    (activity) => activity.streams.time && activity.streams.distance,
  ).length;
  const hrStreamActivityCount = activities.filter(
    (activity) =>
      activity.streams.time &&
      activity.streams.distance &&
      activity.streams.heartrate,
  ).length;
  const velocityStreamActivityCount = activities.filter(
    (activity) => activity.streams.velocitySmooth,
  ).length;

  return {
    hr_activity_count: hrActivityCount,
    hr_activity_share:
      includedActivityCount > 0 ? hrActivityCount / includedActivityCount : 0,
    hr_stream_activity_count: hrStreamActivityCount,
    hr_stream_share:
      includedActivityCount > 0
        ? hrStreamActivityCount / includedActivityCount
        : 0,
    stream_activity_count: streamActivityCount,
    stream_activity_share:
      includedActivityCount > 0
        ? streamActivityCount / includedActivityCount
        : 0,
    velocity_stream_activity_count: velocityStreamActivityCount,
    velocity_stream_share:
      includedActivityCount > 0
        ? velocityStreamActivityCount / includedActivityCount
        : 0,
  };
}

type HrEffortLevel = "very_high" | "hard" | "controlled" | "easy" | "unknown";

type HrEffortAssessment = {
  level: HrEffortLevel;
  confidence: StravaPerformanceEffortConfidence;
  source:
    | "manual_hr_zones"
    | "manual_lactate_threshold_hr"
    | "manual_max_hr"
    | "recent_strava_hr_distribution"
    | "unavailable";
  reasons: string[];
};

type ActivityEffortAssessment = {
  effortClassification: StravaPerformanceEffortClassification;
  effortConfidence: StravaPerformanceEffortConfidence;
  usableAs: StravaPerformanceUsableAs;
  reasons: string[];
};

function activityAverageHr(activity: IncludedActivity): number | null {
  if (activity.averageHr !== null) {
    return activity.averageHr;
  }

  const streamHr = activity.streams.heartrate?.filter((value) => value > 0) ?? [];

  return streamHr.length > 0 ? mean(streamHr) : null;
}

function activityMaxHr(activity: IncludedActivity): number | null {
  if (activity.maxHr !== null) {
    return activity.maxHr;
  }

  const streamHr = activity.streams.heartrate?.filter((value) => value > 0) ?? [];

  return streamHr.length > 0 ? Math.max(...streamHr) : null;
}

function hasCompleteHrZones(
  profile: CalculateStravaPerformanceMetricsOptions["profile"] | undefined,
): boolean {
  if (!profile) {
    return false;
  }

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
  ].every((value) => value !== null && value !== undefined);
}

function classifyHrEffort(input: {
  activity: IncludedActivity;
  profile?: CalculateStravaPerformanceMetricsOptions["profile"];
  recentHrValues: number[];
}): HrEffortAssessment {
  const averageHr = activityAverageHr(input.activity);
  const maxHr = activityMaxHr(input.activity);

  if (averageHr === null && maxHr === null) {
    return {
      level: "unknown",
      confidence: "unknown",
      source: "unavailable",
      reasons: ["No HR data available for effort classification."],
    };
  }

  const profile = input.profile;

  if (hasCompleteHrZones(profile)) {
    const zone2Max = profile?.hr_zone_2_max ?? 0;
    const zone3Max = profile?.hr_zone_3_max ?? 0;
    const zone4Min = profile?.hr_zone_4_min ?? 0;
    const zone4Max = profile?.hr_zone_4_max ?? 0;
    const zone5Min = profile?.hr_zone_5_min ?? Number.POSITIVE_INFINITY;
    const comparedHr = averageHr ?? maxHr ?? 0;
    const reasons = ["Manual HR zones used for effort classification."];

    if (comparedHr <= zone2Max) {
      return {
        level: "easy",
        confidence: "high",
        source: "manual_hr_zones",
        reasons: [...reasons, "Average HR is mostly Zone 1-2."],
      };
    }

    if (comparedHr <= zone3Max) {
      return {
        level: "controlled",
        confidence: "high",
        source: "manual_hr_zones",
        reasons: [...reasons, "Average HR is Zone 3."],
      };
    }

    if (comparedHr >= zone5Min || (maxHr !== null && maxHr >= zone5Min)) {
      return {
        level: "very_high",
        confidence: "high",
        source: "manual_hr_zones",
        reasons: [...reasons, "HR reached Zone 5."],
      };
    }

    if (comparedHr >= zone4Min && comparedHr <= zone4Max) {
      return {
        level: "hard",
        confidence: "high",
        source: "manual_hr_zones",
        reasons: [...reasons, "Average HR is Zone 4."],
      };
    }
  }

  if (profile?.lactate_threshold_heart_rate) {
    const lthr = profile.lactate_threshold_heart_rate;
    const comparedHr = averageHr ?? maxHr ?? 0;
    const reasons = ["Manual lactate threshold HR used for effort classification."];

    if (comparedHr >= lthr * 0.98 || (maxHr !== null && maxHr >= lthr * 1.03)) {
      return {
        level: "very_high",
        confidence: "high",
        source: "manual_lactate_threshold_hr",
        reasons: [...reasons, "HR is at or above lactate-threshold effort."],
      };
    }

    if (comparedHr >= lthr * 0.95) {
      return {
        level: "hard",
        confidence: "high",
        source: "manual_lactate_threshold_hr",
        reasons: [...reasons, "Average HR is at least 95% of LTHR."],
      };
    }

    if (comparedHr >= lthr * 0.88) {
      return {
        level: "controlled",
        confidence: "medium",
        source: "manual_lactate_threshold_hr",
        reasons: [...reasons, "Average HR is 88-95% of LTHR."],
      };
    }

    return {
      level: "easy",
      confidence: "medium",
      source: "manual_lactate_threshold_hr",
      reasons: [...reasons, "Average HR is below 88% of LTHR."],
    };
  }

  if (profile?.max_heart_rate) {
    const maxHeartRate = profile.max_heart_rate;
    const comparedHr = averageHr ?? maxHr ?? 0;
    const reasons = ["Manual max HR used for effort classification."];

    if (
      comparedHr >= maxHeartRate * 0.92 ||
      (maxHr !== null && maxHr >= maxHeartRate * 0.97)
    ) {
      return {
        level: "very_high",
        confidence: "medium",
        source: "manual_max_hr",
        reasons: [...reasons, "HR is very high relative to max HR."],
      };
    }

    if (comparedHr >= maxHeartRate * 0.9) {
      return {
        level: "hard",
        confidence: "medium",
        source: "manual_max_hr",
        reasons: [...reasons, "Average HR is at least 90% of max HR."],
      };
    }

    if (comparedHr >= maxHeartRate * 0.8) {
      return {
        level: "controlled",
        confidence: "medium",
        source: "manual_max_hr",
        reasons: [...reasons, "Average HR is 80-90% of max HR."],
      };
    }

    return {
      level: "easy",
      confidence: "medium",
      source: "manual_max_hr",
      reasons: [...reasons, "Average HR is below 80% of max HR."],
    };
  }

  const recent75 = percentile(input.recentHrValues, 0.75);
  const recent90 = percentile(input.recentHrValues, 0.9);
  const comparedHr = averageHr ?? maxHr ?? 0;

  if (recent90 !== null && comparedHr >= recent90) {
    return {
      level: "hard",
      confidence: "low",
      source: "recent_strava_hr_distribution",
      reasons: ["HR is in the top 10% of recent Strava HR readings."],
    };
  }

  if (recent75 !== null && comparedHr >= recent75) {
    return {
      level: "controlled",
      confidence: "low",
      source: "recent_strava_hr_distribution",
      reasons: ["HR is in the top 25% of recent Strava HR readings."],
    };
  }

  return {
    level: "easy",
    confidence: "low",
    source: "recent_strava_hr_distribution",
    reasons: ["HR is not high relative to recent Strava HR readings."],
  };
}

function confidenceFromEffort(
  effortConfidence: StravaPerformanceEffortConfidence,
): StravaPerformanceConfidence {
  return effortConfidence === "unknown" ? "low" : effortConfidence;
}

function hasMeaningfulCapabilityDistance(activity: IncludedActivity): boolean {
  return activity.distanceKm >= 5;
}

function classifyActivityEffort(input: {
  activity: IncludedActivity;
  hrEffort: HrEffortAssessment;
  isFastest10Pace: boolean;
  isFastest20Pace: boolean;
  isObservedSegmentActivity: boolean;
}): ActivityEffortAssessment {
  const activity = input.activity;
  const reasons: string[] = [...input.hrEffort.reasons];
  const raceNameSignal = hasRaceNameSignal(activity.name);
  const workoutNameSignal = hasWorkoutNameSignal(activity.name);
  const raceWorkoutSignal = activity.workoutType === 1;
  const hardWorkoutSignal =
    activity.workoutType !== null && activity.workoutType > 1;
  const achievementSignal = activity.achievementCount > 0;
  const paceSignal = input.isFastest10Pace || input.isFastest20Pace;
  const objectiveSignalCount = [
    input.isFastest10Pace,
    input.isObservedSegmentActivity,
    raceWorkoutSignal,
    hardWorkoutSignal,
    achievementSignal,
  ].filter(Boolean).length;

  if (input.isFastest10Pace) {
    reasons.push("Pace is in fastest 10% of recent runs.");
  } else if (input.isFastest20Pace) {
    reasons.push("Pace is in fastest 20% of recent runs.");
  }

  if (input.isObservedSegmentActivity) {
    reasons.push("Activity contains a fastest observed segment candidate.");
  }

  if (raceWorkoutSignal) {
    reasons.push("Strava workout_type indicates race context.");
  } else if (hardWorkoutSignal) {
    reasons.push(`Strava workout_type ${activity.workoutType} indicates workout context.`);
  }

  if (achievementSignal) {
    reasons.push(`${activity.achievementCount} Strava achievement signal(s).`);
  }

  if (raceNameSignal) {
    reasons.push("Weak race/time-trial name signal.");
  } else if (workoutNameSignal) {
    reasons.push("Weak workout name signal.");
  }

  if (input.hrEffort.level === "very_high") {
    if (raceWorkoutSignal || (raceNameSignal && achievementSignal)) {
      return {
        effortClassification: "race_or_time_trial",
        effortConfidence: input.hrEffort.confidence === "high" ? "high" : "medium",
        usableAs: "race_estimate_anchor",
        reasons: [...reasons, "Very high HR plus race context supports race/time-trial use."],
      };
    }

    return {
      effortClassification: "hard_workout",
      effortConfidence: input.hrEffort.confidence === "high" ? "high" : "medium",
      usableAs: "threshold_anchor",
      reasons: [...reasons, "Very high HR supports hard-workout threshold context."],
    };
  }

  if (input.hrEffort.level === "hard") {
    if (raceWorkoutSignal && (achievementSignal || paceSignal)) {
      return {
        effortClassification: "race_or_time_trial",
        effortConfidence: input.hrEffort.confidence === "high" ? "high" : "medium",
        usableAs: "race_estimate_anchor",
        reasons: [...reasons, "Hard HR plus race context supports race/time-trial use."],
      };
    }

    return {
      effortClassification: "hard_workout",
      effortConfidence: input.hrEffort.confidence === "high" ? "high" : "medium",
      usableAs: "threshold_anchor",
      reasons: [...reasons, "Hard HR supports threshold-anchor use."],
    };
  }

  if (input.hrEffort.level === "controlled") {
    if (objectiveSignalCount >= 3 && (achievementSignal || hardWorkoutSignal)) {
      return {
        effortClassification: "hard_workout",
        effortConfidence: "medium",
        usableAs: "threshold_anchor",
        reasons: [...reasons, "Controlled-to-high HR plus multiple objective signals supports cautious hard-workout use."],
      };
    }

    return {
      effortClassification: paceSignal || input.isObservedSegmentActivity
        ? "controlled_fast"
        : "easy_or_unknown",
      effortConfidence: input.hrEffort.confidence === "unknown" ? "low" : input.hrEffort.confidence,
      usableAs:
        hasMeaningfulCapabilityDistance(activity) && (paceSignal || input.isObservedSegmentActivity)
          ? "capability_floor"
          : "audit_only",
      reasons: [...reasons, "HR does not support treating this as a max effort."],
    };
  }

  if (input.hrEffort.level === "easy") {
    return {
      effortClassification:
        paceSignal || input.isObservedSegmentActivity || workoutNameSignal
          ? "controlled_fast"
          : "easy_or_unknown",
      effortConfidence: input.hrEffort.confidence === "high" ? "medium" : "low",
      usableAs:
        hasMeaningfulCapabilityDistance(activity) && (paceSignal || input.isObservedSegmentActivity)
          ? "capability_floor"
          : "audit_only",
      reasons: [...reasons, "HR evidence blocks max-effort classification."],
    };
  }

  if (
    raceWorkoutSignal &&
    achievementSignal &&
    (paceSignal || input.isObservedSegmentActivity)
  ) {
    return {
      effortClassification: "race_or_time_trial",
      effortConfidence: "medium",
      usableAs: "race_estimate_anchor",
      reasons: [...reasons, "Race context and objective signals support race/time-trial use without HR."],
    };
  }

  if (objectiveSignalCount >= 3 && (achievementSignal || hardWorkoutSignal)) {
    return {
      effortClassification: "hard_workout",
      effortConfidence: "low",
      usableAs: "capability_floor",
      reasons: [...reasons, "Multiple non-HR signals suggest hard effort, but effort confidence is low."],
    };
  }

  if (
    objectiveSignalCount > 0 ||
    raceNameSignal ||
    workoutNameSignal ||
    paceSignal
  ) {
    return {
      effortClassification: "controlled_fast",
      effortConfidence: "low",
      usableAs: hasMeaningfulCapabilityDistance(activity)
        ? "capability_floor"
        : "audit_only",
      reasons: [...reasons, "Non-HR signals are not enough for max-effort classification."],
    };
  }

  return {
    effortClassification: "easy_or_unknown",
    effortConfidence: "unknown",
    usableAs: activity.distanceKm >= 10 ? "capability_floor" : "audit_only",
    reasons,
  };
}

function buildHardEffortCandidates(
  activities: IncludedActivity[],
  input: {
    profile?: CalculateStravaPerformanceMetricsOptions["profile"];
    bestEfforts: StravaPerformanceBestEfforts;
  },
): StravaPerformanceHardEffortCandidate[] {
  const hasEnoughPaceContext = activities.length >= 5;
  const paces = activities.map((activity) => activity.paceSecPerKm);
  const fastest20Pace = hasEnoughPaceContext ? percentile(paces, 0.2) : null;
  const fastest10Pace = hasEnoughPaceContext ? percentile(paces, 0.1) : null;
  const bestEffortIds = new Set(
    [
      input.bestEfforts.fastest_recent_5k_effort,
      input.bestEfforts.fastest_recent_10k_effort,
      input.bestEfforts.fastest_recent_hm_like_effort,
    ]
      .filter((effort): effort is NonNullable<typeof effort> => {
        if (!effort) {
          return false;
        }

        return (
          effort.source_method === "stream_best_effort" ||
          confidenceRank(effort.detection_confidence) >= confidenceRank("medium")
        );
      })
      .map((effort) => effort.activity_id),
  );
  const recentHrValues = activities
    .flatMap((activity) => {
      const summaryHr = activityAverageHr(activity);

      return summaryHr !== null ? [summaryHr] : [];
    })
    .filter((value) => value > 0);

  return activities.map((activity) => {
    const assessment = classifyActivityEffort({
      activity,
      hrEffort: classifyHrEffort({
        activity,
        profile: input.profile,
        recentHrValues,
      }),
      isFastest10Pace: fastest10Pace !== null && activity.paceSecPerKm <= fastest10Pace,
      isFastest20Pace: fastest20Pace !== null && activity.paceSecPerKm <= fastest20Pace,
      isObservedSegmentActivity: bestEffortIds.has(activity.activityId),
    });

    return {
      activity_id: activity.activityId,
      date: activity.date,
      distance_km: activity.distanceKm,
      pace_seconds_per_km: activity.paceSecPerKm,
      effort_classification: assessment.effortClassification,
      effort_confidence: assessment.effortConfidence,
      usable_as: assessment.usableAs,
      classification: assessment.effortClassification,
      confidence: confidenceFromEffort(assessment.effortConfidence),
      reasons: assessment.reasons,
    };
  });
}

function buildEffortSummary(
  activities: IncludedActivity[],
  candidates: StravaPerformanceHardEffortCandidate[],
): StravaPerformanceEffortSummary {
  const availability = buildDataAvailability(activities);

  return {
    ...availability,
    hard_effort_candidates: candidates,
    possible_race_or_time_trial_count: candidates.filter(
      (candidate) => candidate.effort_classification === "race_or_time_trial",
    ).length,
    possible_hard_workout_count: candidates.filter(
      (candidate) => candidate.effort_classification === "hard_workout",
    ).length,
    controlled_fast_run_count: candidates.filter(
      (candidate) => candidate.effort_classification === "controlled_fast",
    ).length,
    easy_or_unknown_count: candidates.filter(
      (candidate) => candidate.effort_classification === "easy_or_unknown",
    ).length,
  };
}

function enrichObservedSegment(
  effort: StravaPerformanceBestEffort | null,
  candidatesByActivityId: Map<string, StravaPerformanceHardEffortCandidate>,
): StravaPerformanceBestEffort | null {
  if (!effort) {
    return null;
  }

  const candidate = candidatesByActivityId.get(effort.activity_id);

  if (!candidate) {
    return effort;
  }

  return {
    ...effort,
    effort_classification: candidate.effort_classification,
    effort_confidence: candidate.effort_confidence,
    usable_as:
      candidate.usable_as === "audit_only" && effort.distance_km >= 5
        ? "capability_floor"
        : candidate.usable_as,
    reasons: Array.from(new Set([...effort.reasons, ...candidate.reasons])),
  };
}

function enrichBestEffortsWithClassifications(
  bestEfforts: StravaPerformanceBestEfforts,
  candidates: StravaPerformanceHardEffortCandidate[],
): StravaPerformanceBestEfforts {
  const candidatesByActivityId = new Map(
    candidates.map((candidate) => [candidate.activity_id, candidate]),
  );

  return {
    ...bestEfforts,
    fastest_recent_5k_effort: enrichObservedSegment(
      bestEfforts.fastest_recent_5k_effort,
      candidatesByActivityId,
    ),
    fastest_recent_10k_effort: enrichObservedSegment(
      bestEfforts.fastest_recent_10k_effort,
      candidatesByActivityId,
    ),
    fastest_recent_hm_like_effort: enrichObservedSegment(
      bestEfforts.fastest_recent_hm_like_effort,
      candidatesByActivityId,
    ),
  };
}

function buildEasyPaceEstimate(
  activities: IncludedActivity[],
  candidates: StravaPerformanceHardEffortCandidate[],
  input: {
    profile?: CalculateStravaPerformanceMetricsOptions["profile"];
  },
): StravaPerformancePaceEstimates["easy_pace_estimate"] {
  const paces = activities.map((activity) => activity.paceSecPerKm);
  const fastest25Pace = percentile(paces, 0.25);
  const hardCandidateIds = new Set(
    candidates
      .filter(
        (candidate) =>
          candidate.effort_classification === "race_or_time_trial" ||
          candidate.effort_classification === "hard_workout",
      )
      .map((candidate) => candidate.activity_id),
  );
  const easyCandidatePaces = activities
    .filter((activity) => {
      if (activity.distanceKm < 3 || hardCandidateIds.has(activity.activityId)) {
        return false;
      }

      const hrSupportsEasy =
        input.profile?.max_heart_rate && activity.averageHr
          ? activity.averageHr < input.profile.max_heart_rate * 0.8
          : input.profile?.hr_zone_3_min && activity.averageHr
            ? activity.averageHr < input.profile.hr_zone_3_min
            : false;

      if (
        fastest25Pace !== null &&
        activity.paceSecPerKm <= fastest25Pace &&
        !hrSupportsEasy
      ) {
        return false;
      }

      return true;
    })
    .map((activity) => activity.paceSecPerKm);

  if (easyCandidatePaces.length < 3) {
    return null;
  }

  const hasHrSupport = activities.some((activity) => activity.hasHr);
  const confidence: StravaPerformanceConfidence =
    easyCandidatePaces.length >= 8 && hasHrSupport
      ? "high"
      : easyCandidatePaces.length >= 5
        ? "medium"
        : "low";

  return {
    easy_pace_seconds_per_km_min:
      percentile(easyCandidatePaces, easyCandidatePaces.length >= 5 ? 0.25 : 0) ??
      Math.min(...easyCandidatePaces),
    easy_pace_seconds_per_km_max:
      percentile(easyCandidatePaces, easyCandidatePaces.length >= 5 ? 0.75 : 1) ??
      Math.max(...easyCandidatePaces),
    easy_pace_seconds_per_km_median: median(easyCandidatePaces) ?? 0,
    candidate_count: easyCandidatePaces.length,
    confidence,
  };
}

function buildThresholdEstimate(input: {
  profile?: CalculateStravaPerformanceMetricsOptions["profile"];
  bestEfforts: StravaPerformanceBestEfforts;
  easyPaceEstimate: StravaPerformancePaceEstimates["easy_pace_estimate"];
}): StravaPerformanceThresholdEstimate {
  const manualContext = input.profile?.threshold_pace_sec_per_km ?? null;
  const reasons: string[] = [];

  if (manualContext) {
    const hasSupportingPhysiology =
      hasCompleteHrZones(input.profile) ||
      Boolean(input.profile?.lactate_threshold_heart_rate);
    const hasHardAnchor = [
      input.bestEfforts.fastest_recent_10k_effort,
      input.bestEfforts.fastest_recent_5k_effort,
      input.bestEfforts.fastest_recent_hm_like_effort,
    ].some(
      (effort) =>
        effort?.usable_as === "race_estimate_anchor" ||
        effort?.usable_as === "threshold_anchor",
    );

    return {
      manual_context_threshold_pace_seconds_per_km: manualContext,
      threshold_pace_seconds_per_km: manualContext,
      threshold_pace_range_min: manualContext * 0.97,
      threshold_pace_range_max: manualContext * 1.03,
      source_method: "manual_threshold_pace",
      confidence: hasSupportingPhysiology || hasHardAnchor ? "high" : "medium",
      reasons: [
        "Manual threshold pace is used before Strava-derived fallbacks.",
        ...(hasSupportingPhysiology
          ? ["Manual physiology supports the threshold context."]
          : []),
        ...(hasHardAnchor
          ? ["Recent hard/race Strava evidence supports the manual threshold."]
          : []),
      ],
    };
  }

  const supportedAnchors = [
    input.bestEfforts.fastest_recent_10k_effort,
    input.bestEfforts.fastest_recent_5k_effort,
    input.bestEfforts.fastest_recent_hm_like_effort,
  ].filter((effort): effort is StravaPerformanceBestEffort => {
    if (!effort) {
      return false;
    }

    return (
      (effort.usable_as === "race_estimate_anchor" ||
        effort.usable_as === "threshold_anchor") &&
      effort.effort_confidence !== "unknown" &&
      confidenceRank(confidenceFromEffort(effort.effort_confidence)) >=
        confidenceRank("medium")
    );
  });

  const selectedAnchor =
    supportedAnchors.find(
      (effort) => effort.usable_as === "race_estimate_anchor",
    ) ?? supportedAnchors[0] ?? null;

  if (selectedAnchor) {
    const sourceMethod =
      selectedAnchor.usable_as === "race_estimate_anchor"
        ? "strava_race_or_time_trial"
        : "strava_hard_workout";
    const confidence = confidenceFromEffort(selectedAnchor.effort_confidence);
    let pace = selectedAnchor.pace_seconds_per_km;
    let rangeMin = selectedAnchor.pace_seconds_per_km * 0.98;
    let rangeMax = selectedAnchor.pace_seconds_per_km * 1.05;

    if (selectedAnchor.distance_km <= 5.5) {
      pace = selectedAnchor.pace_seconds_per_km * 1.12;
      rangeMin = selectedAnchor.pace_seconds_per_km * 1.08;
      rangeMax = selectedAnchor.pace_seconds_per_km * 1.15;
    } else if (selectedAnchor.distance_km <= 13) {
      pace = selectedAnchor.pace_seconds_per_km * 1.07;
      rangeMin = selectedAnchor.pace_seconds_per_km * 1.05;
      rangeMax = selectedAnchor.pace_seconds_per_km * 1.1;
    } else {
      pace = selectedAnchor.pace_seconds_per_km * 0.95;
      rangeMin = selectedAnchor.pace_seconds_per_km * 0.92;
      rangeMax = selectedAnchor.pace_seconds_per_km * 0.98;
    }

    return {
      manual_context_threshold_pace_seconds_per_km: manualContext,
      threshold_pace_seconds_per_km: pace,
      threshold_pace_range_min: rangeMin,
      threshold_pace_range_max: rangeMax,
      source_method: sourceMethod,
      confidence:
        sourceMethod === "strava_hard_workout"
          ? lowerConfidence(confidence)
          : confidence,
      reasons: [
        ...reasons,
        sourceMethod === "strava_race_or_time_trial"
          ? "Recent race/time-trial effort supports threshold estimate."
          : "Recent hard workout supports cautious threshold estimate.",
        ...selectedAnchor.reasons,
      ],
    };
  }

  const controlledFloor = [
    input.bestEfforts.fastest_recent_10k_effort,
    input.bestEfforts.fastest_recent_5k_effort,
    input.bestEfforts.fastest_recent_hm_like_effort,
  ].find((effort) => effort?.usable_as === "capability_floor");

  if (controlledFloor) {
    reasons.push(
      "Fastest observed segment is only classified as a capability floor, not a threshold anchor.",
    );
  }

  if (input.easyPaceEstimate) {
    const pace = input.easyPaceEstimate.easy_pace_seconds_per_km_median * 0.86;

    return {
      manual_context_threshold_pace_seconds_per_km: manualContext,
      threshold_pace_seconds_per_km: pace,
      threshold_pace_range_min:
        input.easyPaceEstimate.easy_pace_seconds_per_km_median * 0.82,
      threshold_pace_range_max:
        input.easyPaceEstimate.easy_pace_seconds_per_km_median * 0.9,
      source_method: "easy_pace_fallback",
      confidence: "low",
      reasons: [...reasons, "Only easy pace evidence supports threshold fallback."],
    };
  }

  return {
    manual_context_threshold_pace_seconds_per_km: manualContext,
    threshold_pace_seconds_per_km: null,
    threshold_pace_range_min: null,
    threshold_pace_range_max: null,
    source_method: controlledFloor
      ? "strava_controlled_effort_floor"
      : "unavailable",
    confidence: "none",
    reasons:
      reasons.length > 0 ? reasons : ["No useful threshold evidence found."],
  };
}

function estimateSecondsFromPace(paceSecPerKm: number, distanceKm: number): number {
  return Math.round(paceSecPerKm * distanceKm);
}

function buildCapabilityFloorFromEffort(
  effort: StravaPerformanceBestEffort | null,
  sourceMethod: string,
): StravaPerformanceCapabilityFloor | null {
  if (!effort) {
    return null;
  }

  let halfMultiplier = 1.18;
  let marathonMultiplier = 1.35;

  if (effort.distance_km >= 9.5 && effort.distance_km <= 13) {
    halfMultiplier = 1.1;
    marathonMultiplier = 1.25;
  } else if (effort.distance_km >= 18) {
    halfMultiplier = halfMarathonKm / effort.distance_km;
    marathonMultiplier = 1.16;
  }

  return {
    source_method: sourceMethod,
    activity_id: effort.activity_id,
    distance_km: effort.distance_km,
    observed_time_seconds: effort.time_seconds,
    observed_pace_seconds_per_km: effort.pace_seconds_per_km,
    half_marathon_floor_seconds: estimateSecondsFromPace(
      effort.pace_seconds_per_km * halfMultiplier,
      halfMarathonKm,
    ),
    marathon_floor_seconds: estimateSecondsFromPace(
      effort.pace_seconds_per_km * marathonMultiplier,
      marathonKm,
    ),
    reasons: [
      "Observed segment is retained as a capability floor, not proof of max fitness.",
      ...effort.reasons,
    ],
  };
}

function buildCapabilityFloorFromLongRun(
  effort: StravaPerformanceLongRunPace | null,
): StravaPerformanceCapabilityFloor | null {
  if (!effort) {
    return null;
  }

  return {
    source_method: "observed_long_run_floor",
    activity_id: effort.activity_id,
    distance_km: effort.distance_km,
    observed_time_seconds: effort.moving_time_seconds,
    observed_pace_seconds_per_km: effort.pace_seconds_per_km,
    half_marathon_floor_seconds: estimateSecondsFromPace(
      effort.pace_seconds_per_km * 0.98,
      halfMarathonKm,
    ),
    marathon_floor_seconds: estimateSecondsFromPace(
      effort.pace_seconds_per_km * 1.05,
      marathonKm,
    ),
    reasons: ["Observed long-run pace is retained as a capability floor."],
  };
}

function buildCapabilityFloors(
  bestEfforts: StravaPerformanceBestEfforts,
): StravaPerformanceCapabilityFloors {
  return {
    observed_5k_floor: buildCapabilityFloorFromEffort(
      bestEfforts.fastest_recent_5k_effort,
      "observed_5k_floor",
    ),
    observed_10k_floor: buildCapabilityFloorFromEffort(
      bestEfforts.fastest_recent_10k_effort,
      "observed_10k_floor",
    ),
    observed_hm_floor: buildCapabilityFloorFromEffort(
      bestEfforts.fastest_recent_hm_like_effort,
      "observed_hm_floor",
    ),
    observed_long_run_floor: buildCapabilityFloorFromLongRun(
      bestEfforts.best_long_run_pace_16k_plus ??
        bestEfforts.best_long_run_pace_10k_plus,
    ),
  };
}

function estimateRaceFromEffort(
  effort: StravaPerformanceBestEffort,
): Pick<
  StravaPerformanceRaceEstimateAnchor,
  "half_marathon_estimate_seconds" | "marathon_estimate_seconds"
> {
  if (effort.distance_km >= 18) {
    return {
      half_marathon_estimate_seconds: Math.round(effort.time_seconds),
      marathon_estimate_seconds: estimateSecondsFromPace(
        effort.pace_seconds_per_km * 1.16,
        marathonKm,
      ),
    };
  }

  if (effort.distance_km >= 9.5) {
    return {
      half_marathon_estimate_seconds: estimateSecondsFromPace(
        effort.pace_seconds_per_km * 1.1,
        halfMarathonKm,
      ),
      marathon_estimate_seconds: estimateSecondsFromPace(
        effort.pace_seconds_per_km * 1.25,
        marathonKm,
      ),
    };
  }

  return {
    half_marathon_estimate_seconds: estimateSecondsFromPace(
      effort.pace_seconds_per_km * 1.18,
      halfMarathonKm,
    ),
    marathon_estimate_seconds: estimateSecondsFromPace(
      effort.pace_seconds_per_km * 1.35,
      marathonKm,
    ),
  };
}

function buildRaceEstimate(input: {
  bestEfforts: StravaPerformanceBestEfforts;
  thresholdEstimate: StravaPerformanceThresholdEstimate;
  dataQuality: StravaTrainingLoadDataQuality;
}): StravaPerformanceRaceEstimate {
  const anchors: StravaPerformanceRaceEstimateAnchor[] = [];
  const capabilityFloors = buildCapabilityFloors(input.bestEfforts);

  const addAnchor = (
    anchor: Omit<StravaPerformanceRaceEstimateAnchor, "reasons"> & {
      reasons?: string[];
    },
  ) => {
    anchors.push({
      ...anchor,
      reasons: anchor.reasons ?? [],
    });
  };

  for (const effort of [
    input.bestEfforts.fastest_recent_hm_like_effort,
    input.bestEfforts.fastest_recent_10k_effort,
    input.bestEfforts.fastest_recent_5k_effort,
  ]) {
    if (
      !effort ||
      (effort.usable_as !== "race_estimate_anchor" &&
        effort.usable_as !== "threshold_anchor")
    ) {
      continue;
    }

    const raceEstimates = estimateRaceFromEffort(effort);
    const baseConfidence = confidenceFromEffort(effort.effort_confidence);

    addAnchor({
      source_method:
        effort.usable_as === "race_estimate_anchor"
          ? "strava_race_or_time_trial"
          : "strava_hard_workout",
      confidence:
        effort.usable_as === "threshold_anchor"
          ? lowerConfidence(baseConfidence)
          : baseConfidence,
      effort_classification: effort.effort_classification,
      usable_as: effort.usable_as,
      ...raceEstimates,
      reasons: effort.reasons,
    });
  }

  if (
    input.thresholdEstimate.threshold_pace_seconds_per_km &&
    input.thresholdEstimate.source_method !== "easy_pace_fallback" &&
    input.thresholdEstimate.source_method !== "strava_controlled_effort_floor"
  ) {
    addAnchor({
      source_method: input.thresholdEstimate.source_method,
      confidence: input.thresholdEstimate.confidence,
      effort_classification:
        input.thresholdEstimate.source_method === "strava_race_or_time_trial"
          ? "race_or_time_trial"
          : "hard_workout",
      usable_as:
        input.thresholdEstimate.source_method === "strava_race_or_time_trial"
          ? "race_estimate_anchor"
          : "threshold_anchor",
      half_marathon_estimate_seconds: estimateSecondsFromPace(
        input.thresholdEstimate.threshold_pace_seconds_per_km * 1.07,
        halfMarathonKm,
      ),
      marathon_estimate_seconds: estimateSecondsFromPace(
        input.thresholdEstimate.threshold_pace_seconds_per_km * 1.17,
        marathonKm,
      ),
      reasons: [
        "Threshold estimate converted with bounded race multipliers.",
        ...input.thresholdEstimate.reasons,
      ],
    });
  }

  const selectedAnchor = [...anchors].sort((left, right) => {
    const leftUsabilityRank =
      left.usable_as === "race_estimate_anchor"
        ? 3
        : left.source_method === "manual_threshold_pace"
          ? 2
          : 1;
    const rightUsabilityRank =
      right.usable_as === "race_estimate_anchor"
        ? 3
        : right.source_method === "manual_threshold_pace"
          ? 2
          : 1;

    if (leftUsabilityRank !== rightUsabilityRank) {
      return rightUsabilityRank - leftUsabilityRank;
    }

    if (confidenceRank(left.confidence) !== confidenceRank(right.confidence)) {
      return confidenceRank(right.confidence) - confidenceRank(left.confidence);
    }

    return (
      (left.half_marathon_estimate_seconds ?? Number.POSITIVE_INFINITY) -
      (right.half_marathon_estimate_seconds ?? Number.POSITIVE_INFINITY)
    );
  })[0] ?? null;

  if (!selectedAnchor) {
    return {
      selected_half_marathon_estimate_seconds: null,
      selected_half_marathon_pace_seconds_per_km: null,
      selected_marathon_estimate_seconds: null,
      selected_marathon_pace_seconds_per_km: null,
      half_marathon_range_low_seconds: null,
      half_marathon_range_high_seconds: null,
      marathon_range_low_seconds: null,
      marathon_range_high_seconds: null,
      estimate_confidence: "none",
      estimate_basis: "insufficient_max_effort_evidence",
      capability_floors: capabilityFloors,
      current_half_marathon_estimate_seconds: null,
      current_half_marathon_pace_seconds_per_km: null,
      current_marathon_estimate_seconds: null,
      current_marathon_pace_seconds_per_km: null,
      optimistic_bound_seconds: null,
      conservative_bound_seconds: null,
      selected_source_method: null,
      confidence: "none",
      anchor_estimates: [],
      warnings: [
        "No recent max race/time-trial or hard workout evidence supports a selected race estimate.",
      ],
    };
  }

  const confidence =
    input.dataQuality === "none" || input.dataQuality === "low"
      ? lowerConfidence(selectedAnchor.confidence)
      : selectedAnchor.confidence;
  const boundMultiplier =
    confidence === "high" ? 0.07 : confidence === "medium" ? 0.1 : 0.15;
  const selectedHm = selectedAnchor.half_marathon_estimate_seconds;
  const selectedMarathon = selectedAnchor.marathon_estimate_seconds;
  const basis =
    selectedAnchor.usable_as === "race_estimate_anchor"
      ? "race_or_time_trial"
      : selectedAnchor.source_method === "manual_threshold_pace"
        ? "threshold"
        : "hard_workout";
  const hmLow =
    selectedHm !== null ? Math.round(selectedHm * (1 - boundMultiplier)) : null;
  const hmHigh =
    selectedHm !== null ? Math.round(selectedHm * (1 + boundMultiplier)) : null;
  const marathonLow =
    selectedMarathon !== null
      ? Math.round(selectedMarathon * (1 - boundMultiplier))
      : null;
  const marathonHigh =
    selectedMarathon !== null
      ? Math.round(selectedMarathon * (1 + boundMultiplier))
      : null;

  return {
    selected_half_marathon_estimate_seconds: selectedHm,
    selected_half_marathon_pace_seconds_per_km:
      selectedHm !== null ? selectedHm / halfMarathonKm : null,
    selected_marathon_estimate_seconds: selectedMarathon,
    selected_marathon_pace_seconds_per_km:
      selectedMarathon !== null ? selectedMarathon / marathonKm : null,
    half_marathon_range_low_seconds: hmLow,
    half_marathon_range_high_seconds: hmHigh,
    marathon_range_low_seconds: marathonLow,
    marathon_range_high_seconds: marathonHigh,
    estimate_confidence: confidence,
    estimate_basis: basis,
    capability_floors: capabilityFloors,
    current_half_marathon_estimate_seconds: selectedHm,
    current_half_marathon_pace_seconds_per_km:
      selectedHm !== null ? selectedHm / halfMarathonKm : null,
    current_marathon_estimate_seconds: selectedMarathon,
    current_marathon_pace_seconds_per_km:
      selectedMarathon !== null ? selectedMarathon / marathonKm : null,
    optimistic_bound_seconds: marathonLow ?? hmLow,
    conservative_bound_seconds: marathonHigh ?? hmHigh,
    selected_source_method: selectedAnchor.source_method,
    confidence,
    anchor_estimates: anchors,
    warnings:
      confidence === "low"
        ? ["Current race estimate has low confidence."]
        : [],
  };
}

function getPaceFadePercent(activity: IncludedActivity): number | null {
  const time = activity.streams.time;
  const distance = activity.streams.distance;

  if (!time || !distance || time.length < 4 || activity.distanceKm < 10) {
    return null;
  }

  const length = Math.min(time.length, distance.length);
  const lastIndex = length - 1;
  const totalDistance = distance[lastIndex] - distance[0];

  if (totalDistance <= 1000) {
    return null;
  }

  const midpointDistance = distance[0] + totalDistance / 2;
  const midpointIndex = distance.findIndex(
    (value) => value >= midpointDistance,
  );

  if (midpointIndex <= 0 || midpointIndex >= lastIndex) {
    return null;
  }

  const firstHalfPace =
    (time[midpointIndex] - time[0]) /
    ((distance[midpointIndex] - distance[0]) / 1000);
  const secondHalfPace =
    (time[lastIndex] - time[midpointIndex]) /
    ((distance[lastIndex] - distance[midpointIndex]) / 1000);

  if (!isValidPace(firstHalfPace) || !isValidPace(secondHalfPace)) {
    return null;
  }

  return ((secondHalfPace - firstHalfPace) / firstHalfPace) * 100;
}

function getHrDriftPercent(activity: IncludedActivity): number | null {
  const time = activity.streams.time;
  const distance = activity.streams.distance;
  const heartrate = activity.streams.heartrate;

  if (
    !time ||
    !distance ||
    !heartrate ||
    time.length < 4 ||
    distance.length < 4 ||
    heartrate.length < 4 ||
    activity.movingTimeSec < 45 * 60
  ) {
    return null;
  }

  const length = Math.min(time.length, distance.length, heartrate.length);
  const lastIndex = length - 1;
  const totalDistance = distance[lastIndex] - distance[0];

  if (totalDistance <= 1000) {
    return null;
  }

  const midpointDistance = distance[0] + totalDistance / 2;
  const midpointIndex = distance.findIndex(
    (value) => value >= midpointDistance,
  );

  if (midpointIndex <= 0 || midpointIndex >= lastIndex) {
    return null;
  }

  const firstHalfHr = mean(
    heartrate.slice(0, midpointIndex).filter((value) => value > 0),
  );
  const secondHalfHr = mean(
    heartrate.slice(midpointIndex, lastIndex + 1).filter((value) => value > 0),
  );

  if (firstHalfHr <= 0 || secondHalfHr <= 0) {
    return null;
  }

  return ((secondHalfHr - firstHalfHr) / firstHalfHr) * 100;
}

function getDurabilityRating(input: {
  target: "marathon" | "half_marathon";
  trainingLoadMetrics?: StravaTrainingLoadMetrics | null;
  paceFadeValues: number[];
  hrDriftValues: number[];
}): {
  rating: StravaPerformanceDurabilityIndicators["marathon_durability_rating"];
  reasons: string[];
} {
  const load = input.trainingLoadMetrics?.aggregate_metrics ?? null;

  if (!load || load.data_quality === "none") {
    return {
      rating: "unknown",
      reasons: ["Training-load data is unavailable."],
    };
  }

  const longestRun = load.longest_run_distance_km_8w ?? 0;
  const consistency = load.training_consistency;
  const longRunShare = load.long_run_share_of_weekly_volume_avg ?? 0;
  const worstFade = input.paceFadeValues.length > 0 ? Math.max(...input.paceFadeValues) : null;
  const worstDrift = input.hrDriftValues.length > 0 ? Math.max(...input.hrDriftValues) : null;
  const highThreshold = input.target === "marathon" ? 24 : 16;
  const mediumThreshold = input.target === "marathon" ? 16 : 10;
  const reasons: string[] = [];

  if (longestRun >= highThreshold && consistency >= 0.6) {
    reasons.push(`Longest run supports ${input.target} durability.`);

    if ((worstFade === null || worstFade <= 8) && (worstDrift === null || worstDrift <= 8)) {
      return { rating: "high", reasons };
    }
  }

  if (longestRun >= mediumThreshold && consistency >= 0.25) {
    reasons.push(`Recent long run meets minimum ${input.target} durability context.`);

    if (longRunShare > 0.65 || (worstFade !== null && worstFade > 12) || (worstDrift !== null && worstDrift > 12)) {
      reasons.push("Long-run share, pace fade, or HR drift suggests caution.");

      return { rating: "low", reasons };
    }

    return { rating: "medium", reasons };
  }

  reasons.push(`Longest recent run is below ${input.target} durability threshold.`);

  return { rating: "low", reasons };
}

function buildDurabilityIndicators(
  activities: IncludedActivity[],
  trainingLoadMetrics: StravaTrainingLoadMetrics | null | undefined,
): StravaPerformanceDurabilityIndicators {
  if (activities.length === 0) {
    return {
      average_pace_fade_percent_long_runs: null,
      worst_pace_fade_percent: null,
      pace_fade_activity_count: 0,
      average_hr_drift_percent: null,
      worst_hr_drift_percent: null,
      hr_drift_activity_count: 0,
      marathon_durability_rating: "unknown",
      half_marathon_durability_rating: "unknown",
      reasons: ["No valid Strava runs were available for durability context."],
    };
  }

  const paceFadeValues = activities
    .map(getPaceFadePercent)
    .filter((value): value is number => value !== null);
  const hrDriftValues = activities
    .map(getHrDriftPercent)
    .filter((value): value is number => value !== null);
  const marathon = getDurabilityRating({
    target: "marathon",
    trainingLoadMetrics,
    paceFadeValues,
    hrDriftValues,
  });
  const halfMarathon = getDurabilityRating({
    target: "half_marathon",
    trainingLoadMetrics,
    paceFadeValues,
    hrDriftValues,
  });

  return {
    average_pace_fade_percent_long_runs:
      paceFadeValues.length > 0 ? round(mean(paceFadeValues), 2) : null,
    worst_pace_fade_percent:
      paceFadeValues.length > 0 ? round(Math.max(...paceFadeValues), 2) : null,
    pace_fade_activity_count: paceFadeValues.length,
    average_hr_drift_percent:
      hrDriftValues.length > 0 ? round(mean(hrDriftValues), 2) : null,
    worst_hr_drift_percent:
      hrDriftValues.length > 0 ? round(Math.max(...hrDriftValues), 2) : null,
    hr_drift_activity_count: hrDriftValues.length,
    marathon_durability_rating: marathon.rating,
    half_marathon_durability_rating: halfMarathon.rating,
    reasons: [...marathon.reasons, ...halfMarathon.reasons],
  };
}

function getOverallConfidence(input: {
  includedActivityCount: number;
  bestEfforts: StravaPerformanceBestEfforts;
  easyPaceEstimate: StravaPerformancePaceEstimates["easy_pace_estimate"];
  effortSummary: StravaPerformanceEffortSummary;
  raceEstimate: StravaPerformanceRaceEstimate;
  dataQuality: StravaTrainingLoadDataQuality;
}): StravaPerformanceConfidence {
  if (input.includedActivityCount === 0) {
    return "none";
  }

  if (
    input.raceEstimate.estimate_confidence === "high" &&
    (input.dataQuality === "high" || input.dataQuality === "medium")
  ) {
    return "high";
  }

  if (
    input.raceEstimate.estimate_confidence === "medium" ||
    input.effortSummary.possible_race_or_time_trial_count > 0 ||
    input.effortSummary.possible_hard_workout_count > 0
  ) {
    return "medium";
  }

  const usefulAnchorCount = [
    input.bestEfforts.fastest_recent_5k_effort,
    input.bestEfforts.fastest_recent_10k_effort,
    input.bestEfforts.fastest_recent_hm_like_effort,
    input.bestEfforts.best_long_run_pace_10k_plus,
    input.easyPaceEstimate,
  ].filter(Boolean).length;

  if (usefulAnchorCount >= 3 && input.dataQuality !== "none") {
    return "medium";
  }

  return "low";
}

function buildWarnings(input: {
  includedActivityCount: number;
  excludedShortRunCount: number;
  excludedInvalidActivityCount: number;
  suspiciousActivityCount: number;
  profile?: CalculateStravaPerformanceMetricsOptions["profile"];
  bestEfforts: StravaPerformanceBestEfforts;
  dataQuality: StravaTrainingLoadDataQuality;
  effortSummary: StravaPerformanceEffortSummary;
  thresholdEstimate: StravaPerformanceThresholdEstimate;
  raceEstimate: StravaPerformanceRaceEstimate;
  warnings: string[];
}): string[] {
  const warnings = [...input.warnings];

  if (input.includedActivityCount === 0) {
    warnings.push("No valid Strava runs found for performance metrics.");
  }

  if (input.includedActivityCount > 0 && input.includedActivityCount < 6) {
    warnings.push("Low number of Strava runs for performance estimates.");
  }

  if (input.dataQuality === "low") {
    warnings.push("Training-load data quality is low.");
  }

  if (input.excludedShortRunCount > 0) {
    warnings.push(`${input.excludedShortRunCount} short Strava run(s) excluded.`);
  }

  if (input.suspiciousActivityCount > 0) {
    warnings.push(`${input.suspiciousActivityCount} suspicious Strava pace(s) excluded.`);
  }

  if (input.excludedInvalidActivityCount > 0) {
    warnings.push(`${input.excludedInvalidActivityCount} invalid/non-run Strava activit${
      input.excludedInvalidActivityCount === 1 ? "y" : "ies"
    } excluded.`);
  }

  if (input.effortSummary.hr_activity_count === 0 && input.includedActivityCount > 0) {
    warnings.push("no_hr_data_for_effort_classification: No HR data available in recent Strava runs.");
  } else if (input.effortSummary.hr_activity_count > 0) {
    warnings.push("hr_data_used_for_effort_classification: HR data was used for effort classification.");

    if (!hasCompleteHrZones(input.profile)) {
      warnings.push("hr_data_available_but_incomplete_zones: HR data is available, but complete manual HR zones are not saved.");
    }
  }

  if (input.effortSummary.stream_activity_count === 0 && input.includedActivityCount > 0) {
    warnings.push("No Strava stream data available for recent runs.");
  }

  if (
    input.effortSummary.possible_race_or_time_trial_count === 0 &&
    input.includedActivityCount > 0
  ) {
    warnings.push("no_recent_race_or_time_trial: No recent race/time-trial effort detected.");
  }

  if (
    input.effortSummary.possible_race_or_time_trial_count === 0 &&
    input.effortSummary.possible_hard_workout_count === 0 &&
    input.includedActivityCount > 0
  ) {
    warnings.push("no_recent_hard_effort: No recent hard effort detected.");
  }

  const observedSegments = [
    input.bestEfforts.fastest_recent_5k_effort,
    input.bestEfforts.fastest_recent_10k_effort,
    input.bestEfforts.fastest_recent_hm_like_effort,
  ].filter((effort): effort is StravaPerformanceBestEffort => effort !== null);

  if (
    observedSegments.length > 0 &&
    observedSegments.every(
      (effort) =>
        effort.usable_as !== "race_estimate_anchor" &&
        effort.usable_as !== "threshold_anchor",
    )
  ) {
    warnings.push("fastest_segments_are_not_max_efforts: Fastest observed segments are not classified as max efforts.");
  }

  if (input.thresholdEstimate.source_method === "easy_pace_fallback") {
    warnings.push("threshold_based_on_easy_fallback: Threshold estimate is based only on easy pace fallback.");
  }

  if (input.thresholdEstimate.source_method === "strava_controlled_effort_floor") {
    warnings.push("threshold_based_on_controlled_effort_only: Controlled-fast segments are not used as direct threshold anchors.");
  }

  if (input.thresholdEstimate.source_method === "manual_threshold_pace") {
    warnings.push("manual_threshold_used: Manual threshold pace was used for the threshold estimate.");
  }

  if (input.raceEstimate.estimate_confidence === "low") {
    warnings.push("race_estimate_low_confidence: Current race estimate has low confidence.");
  }

  return Array.from(new Set(warnings));
}

export async function calculateStravaPerformanceMetrics(
  userId: string,
  options: CalculateStravaPerformanceMetricsOptions,
): Promise<StravaPerformanceMetrics> {
  const dependencies = options.dependencies ?? {};
  const referenceDate = parseReferenceDate(
    options.referenceDate,
    dependencies.now ?? (() => new Date()),
  );
  const lookbackDays = options.lookbackDays ?? STRAVA_PERFORMANCE_LOOKBACK_DAYS;
  const minRunDistanceKm =
    options.minRunDistanceKm ?? STRAVA_PERFORMANCE_MIN_RUN_DISTANCE_KM;
  const window = getWindow(referenceDate, lookbackDays);
  const warnings: string[] = [];
  const fetchActivityRows =
    dependencies.fetchActivityRows ?? fetchStravaPerformanceActivityRows;
  const rows = deduplicateRows(
    await fetchActivityRows(options.supabase, {
      userId,
      windowStartIso: window.queryWindowStartIso,
      windowEndIso: window.queryWindowEndIso,
    }),
    warnings,
  );
  const includedActivities: IncludedActivity[] = [];
  let excludedShortRunCount = 0;
  let excludedInvalidActivityCount = 0;
  let suspiciousActivityCount = 0;

  for (const row of rows) {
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

    const activity = buildIncludedActivity(row, localDate);

    if (!activity) {
      excludedInvalidActivityCount += 1;
      continue;
    }

    if (activity.distanceKm < minRunDistanceKm) {
      excludedShortRunCount += 1;
      continue;
    }

    if (!isValidPace(activity.paceSecPerKm)) {
      suspiciousActivityCount += 1;
      continue;
    }

    includedActivities.push(activity);
  }

  const dataQuality = getDataQuality(
    includedActivities.length,
    options.trainingLoadMetrics,
  );
  const detectedBestEfforts = buildBestEfforts(includedActivities);
  const hardEffortCandidates = buildHardEffortCandidates(includedActivities, {
    profile: options.profile,
    bestEfforts: detectedBestEfforts,
  });
  const bestEfforts = enrichBestEffortsWithClassifications(
    detectedBestEfforts,
    hardEffortCandidates,
  );
  const effortSummary = buildEffortSummary(
    includedActivities,
    hardEffortCandidates,
  );
  const easyPaceEstimate = buildEasyPaceEstimate(
    includedActivities,
    hardEffortCandidates,
    {
      profile: options.profile,
    },
  );
  const thresholdEstimate = buildThresholdEstimate({
    profile: options.profile,
    bestEfforts,
    easyPaceEstimate,
  });
  const raceEstimate = buildRaceEstimate({
    bestEfforts,
    thresholdEstimate,
    dataQuality,
  });
  const paceEstimates: StravaPerformancePaceEstimates = {
    easy_pace_estimate: easyPaceEstimate,
    threshold_pace_estimate: thresholdEstimate,
    current_race_estimate: raceEstimate,
  };
  const durabilityIndicators = buildDurabilityIndicators(
    includedActivities,
    options.trainingLoadMetrics,
  );
  const confidence = getOverallConfidence({
    includedActivityCount: includedActivities.length,
    bestEfforts,
    easyPaceEstimate,
    effortSummary,
    raceEstimate,
    dataQuality,
  });
  const finalWarnings = buildWarnings({
    includedActivityCount: includedActivities.length,
    excludedShortRunCount,
    excludedInvalidActivityCount,
    suspiciousActivityCount,
    profile: options.profile,
    bestEfforts,
    dataQuality,
    effortSummary,
    thresholdEstimate,
    raceEstimate,
    warnings,
  });

  return {
    has_data: includedActivities.length > 0,
    lookback_days: lookbackDays,
    window_start: window.windowStart,
    window_end: window.windowEnd,
    included_activity_count: includedActivities.length,
    data_quality: dataQuality,
    performance_anchor_candidates: hardEffortCandidates.filter(
      (candidate) =>
        candidate.usable_as === "race_estimate_anchor" ||
        candidate.usable_as === "threshold_anchor",
    ),
    best_efforts: bestEfforts,
    pace_estimates: paceEstimates,
    durability_indicators: durabilityIndicators,
    effort_classification_summary: effortSummary,
    confidence,
    warnings: finalWarnings,
  };
}

export function buildStravaPerformanceSnapshotInput(input: {
  userId: string;
  profileId: string;
  referenceDate: Date | string;
  metrics: StravaPerformanceMetrics;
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
    data_quality: input.metrics.data_quality,
    confidence: input.metrics.confidence,
    performance_anchor_candidates_json:
      input.metrics.performance_anchor_candidates,
    best_efforts_json: input.metrics.best_efforts,
    pace_estimates_json: input.metrics.pace_estimates,
    durability_indicators_json: input.metrics.durability_indicators,
    effort_classification_summary_json:
      input.metrics.effort_classification_summary,
    warnings_json: input.metrics.warnings,
  };
}
