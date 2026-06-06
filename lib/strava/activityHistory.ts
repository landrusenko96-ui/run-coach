import {
  fetchExistingStravaActivityHistoryIds,
  saveStravaActivityHistory,
  type SaveStravaActivityHistoryInput,
  type StravaActivityHistoryFetchStatus,
} from "../db/stravaActivities.ts";
import {
  fetchPrivateStravaConnectionForUser,
  updateStravaConnectionTokens,
  type PrivateStravaConnection,
} from "../db/stravaConnections.ts";
import type { createSupabaseServerClient } from "../supabase/server.ts";
import {
  fetchRecentStravaActivities,
  fetchStravaActivityDetailById,
  fetchStravaActivityStreams,
  refreshStravaAccessToken,
  shouldRefreshStravaToken,
  StravaApiError,
  type StravaActivityStreams,
  type StravaDetailedActivity,
  type StravaSummaryActivity,
} from "./client.ts";
import type { StravaActivityHistoryRefreshResponse } from "../../types/strava.ts";

type SupabaseServerClient = Awaited<
  ReturnType<typeof createSupabaseServerClient>
>;
type SupabaseStravaHistoryClient = Pick<SupabaseServerClient, "from">;

type RefreshDependencies = {
  fetchConnection?: (
    userId: string,
  ) => Promise<PrivateStravaConnection | null>;
  updateConnectionTokens?: typeof updateStravaConnectionTokens;
  refreshAccessToken?: typeof refreshStravaAccessToken;
  fetchRecentActivities?: typeof fetchRecentStravaActivities;
  fetchActivityDetail?: typeof fetchStravaActivityDetailById;
  fetchActivityStreams?: typeof fetchStravaActivityStreams;
  fetchExistingActivityIds?: typeof fetchExistingStravaActivityHistoryIds;
  saveActivityHistory?: typeof saveStravaActivityHistory;
  now?: () => Date;
};

export type RefreshStravaActivityHistoryInput = {
  userId: string;
  supabase: SupabaseStravaHistoryClient;
  privateSupabase: SupabaseStravaHistoryClient;
  lookbackDays?: number;
  referenceDate?: Date;
  dependencies?: RefreshDependencies;
};

export const STRAVA_ACTIVITY_HISTORY_LOOKBACK_DAYS = 56;
export const STRAVA_ACTIVITY_HISTORY_PER_PAGE = 100;

const block6RunSportTypes = new Set(["Run", "TrailRun"]);
const streamKeys = [
  "time",
  "distance",
  "heartrate",
  "velocity_smooth",
  "altitude",
  "grade_smooth",
  "cadence",
  "watts",
  "moving",
] as const;

function buildEmptyRefreshSummary(input: {
  connected: boolean;
  lookbackDays: number;
  message: string;
  warnings?: string[];
}): StravaActivityHistoryRefreshResponse {
  return {
    ok: true,
    authenticated: true,
    connected: input.connected,
    message: input.message,
    lookback_days: input.lookbackDays,
    fetched_summary_count: 0,
    running_activity_count: 0,
    imported_new_count: 0,
    updated_existing_count: 0,
    skipped_non_run_count: 0,
    skipped_duplicate_count: 0,
    detail_fetched_count: 0,
    detail_failed_count: 0,
    streams_fetched_count: 0,
    streams_failed_count: 0,
    last_refreshed_at: null,
    warnings: input.warnings ?? [],
  };
}

function getReferenceDate(input: RefreshStravaActivityHistoryInput): Date {
  return input.referenceDate ?? input.dependencies?.now?.() ?? new Date();
}

function getWindowStart(referenceDate: Date, lookbackDays: number): Date {
  return new Date(referenceDate.getTime() - lookbackDays * 24 * 60 * 60 * 1000);
}

function getAfterEpochSeconds(date: Date): number {
  return Math.floor(date.getTime() / 1000);
}

function isBlock6Run(activity: StravaSummaryActivity): boolean {
  return block6RunSportTypes.has(activity.sportType);
}

function isWithinWindow(activity: StravaSummaryActivity, windowStart: Date): boolean {
  return Date.parse(activity.startDate) >= windowStart.getTime();
}

async function fetchAllRecentActivities(input: {
  accessToken: string;
  afterEpochSeconds: number;
  fetchRecentActivities: typeof fetchRecentStravaActivities;
}): Promise<StravaSummaryActivity[]> {
  const activities: StravaSummaryActivity[] = [];

  for (let page = 1; ; page += 1) {
    const pageActivities = await input.fetchRecentActivities({
      accessToken: input.accessToken,
      afterEpochSeconds: input.afterEpochSeconds,
      page,
      perPage: STRAVA_ACTIVITY_HISTORY_PER_PAGE,
    });

    activities.push(...pageActivities);

    if (pageActivities.length < STRAVA_ACTIVITY_HISTORY_PER_PAGE) {
      break;
    }
  }

  return activities;
}

function roundNullableNumber(
  value: number | null | undefined,
  decimals = 2,
): number | null {
  if (value === null || value === undefined) {
    return null;
  }

  const multiplier = 10 ** decimals;

  return Math.round(value * multiplier) / multiplier;
}

function getNonNegativeInteger(value: number | null | undefined): number | null {
  if (value === null || value === undefined || value < 0) {
    return null;
  }

  return Math.round(value);
}

function getAveragePaceSecPerKm(activity: {
  distanceM: number | null;
  movingTimeSec: number | null;
}): number | null {
  if (
    activity.distanceM === null ||
    activity.distanceM <= 0 ||
    activity.movingTimeSec === null ||
    activity.movingTimeSec <= 0
  ) {
    return null;
  }

  return Math.round(activity.movingTimeSec / (activity.distanceM / 1000));
}

function getDetailStatusForError(error: unknown): StravaActivityHistoryFetchStatus {
  if (error instanceof StravaApiError && error.status === 404) {
    return "unavailable";
  }

  return "failed";
}

async function fetchActivityDetail(input: {
  accessToken: string;
  activityId: string;
  fetchActivityDetail: typeof fetchStravaActivityDetailById;
  summary: StravaActivityHistoryRefreshResponse;
}): Promise<{
  detail: StravaDetailedActivity | null;
  status: StravaActivityHistoryFetchStatus;
}> {
  try {
    const detail = await input.fetchActivityDetail({
      accessToken: input.accessToken,
      activityId: input.activityId,
      includeAllEfforts: true,
    });

    input.summary.detail_fetched_count += 1;

    return { detail, status: "fetched" };
  } catch (error) {
    input.summary.detail_failed_count += 1;
    input.summary.warnings.push(
      `Could not fetch Strava detail for activity ${input.activityId}.`,
    );

    return {
      detail: null,
      status: getDetailStatusForError(error),
    };
  }
}

async function fetchActivityStreams(input: {
  accessToken: string;
  activityId: string;
  fetchActivityStreams: typeof fetchStravaActivityStreams;
  summary: StravaActivityHistoryRefreshResponse;
}): Promise<{
  streams: StravaActivityStreams | null;
  status: StravaActivityHistoryFetchStatus;
}> {
  try {
    const streams = await input.fetchActivityStreams({
      accessToken: input.accessToken,
      activityId: input.activityId,
      keys: [...streamKeys],
    });

    input.summary.streams_fetched_count += 1;

    return { streams, status: "fetched" };
  } catch (error) {
    input.summary.streams_failed_count += 1;
    input.summary.warnings.push(
      `Could not fetch Strava streams for activity ${input.activityId}.`,
    );

    return {
      streams: null,
      status: getDetailStatusForError(error),
    };
  }
}

function buildHistoryInput(input: {
  userId: string;
  activity: StravaSummaryActivity;
  detail: StravaDetailedActivity | null;
  streams: StravaActivityStreams | null;
  detailStatus: StravaActivityHistoryFetchStatus;
  streamsStatus: StravaActivityHistoryFetchStatus;
  fetchedAt: string;
}): SaveStravaActivityHistoryInput {
  const source = input.detail ?? input.activity;

  return {
    user_id: input.userId,
    strava_activity_id: input.activity.id,
    source: "strava",
    activity_name: source.name,
    sport_type: source.sportType,
    activity_type: source.activityType ?? null,
    start_date: source.startDate,
    start_date_local: source.startDateLocal ?? null,
    timezone: source.timezone ?? null,
    distance_m: roundNullableNumber(source.distanceM ?? 0, 2) ?? 0,
    moving_time_sec: Math.round(source.movingTimeSec ?? 0),
    elapsed_time_sec: Math.round(
      source.elapsedTimeSec ?? source.movingTimeSec ?? 0,
    ),
    average_pace_sec_per_km: getAveragePaceSecPerKm(source),
    total_elevation_gain_m: roundNullableNumber(source.totalElevationGainM, 2),
    average_heart_rate: roundNullableNumber(source.averageHeartRate, 2),
    max_heart_rate: roundNullableNumber(source.maxHeartRate, 2),
    has_heartrate:
      source.hasHeartRate ??
      (source.averageHeartRate != null || source.maxHeartRate != null),
    average_watts: roundNullableNumber(input.detail?.averageWatts ?? null, 2),
    weighted_average_watts: roundNullableNumber(
      input.detail?.weightedAverageWatts ?? null,
      2,
    ),
    max_watts: roundNullableNumber(input.detail?.maxWatts ?? null, 2),
    device_watts: input.detail?.deviceWatts ?? null,
    average_cadence: roundNullableNumber(source.averageCadence, 2),
    achievement_count: getNonNegativeInteger(source.achievementCount),
    kudos_count: getNonNegativeInteger(source.kudosCount),
    suffer_score: roundNullableNumber(source.sufferScore, 2),
    perceived_exertion: roundNullableNumber(
      input.detail?.perceivedExertion ?? null,
      2,
    ),
    workout_type: getNonNegativeInteger(source.workoutType),
    gear_id: source.gearId ?? null,
    raw_summary_json: input.activity.rawSummary,
    raw_detail_json: input.detail?.rawDetail ?? null,
    raw_streams_json: input.streams?.rawStreams ?? null,
    detail_fetch_status: input.detailStatus,
    streams_fetch_status: input.streamsStatus,
    fetched_at: input.fetchedAt,
    detail_fetched_at: input.detail ? input.fetchedAt : null,
    streams_fetched_at: input.streams ? input.fetchedAt : null,
  };
}

async function getAccessToken(input: {
  userId: string;
  privateSupabase: SupabaseStravaHistoryClient;
  connection: PrivateStravaConnection;
  dependencies: RefreshDependencies;
}): Promise<string> {
  if (!shouldRefreshStravaToken(input.connection.tokenExpiresAt)) {
    return input.connection.accessToken;
  }

  const refreshAccessToken =
    input.dependencies.refreshAccessToken ?? refreshStravaAccessToken;
  const updateConnectionTokens =
    input.dependencies.updateConnectionTokens ?? updateStravaConnectionTokens;
  const refreshedToken = await refreshAccessToken(input.connection.refreshToken);

  await updateConnectionTokens(input.privateSupabase, {
    userId: input.userId,
    accessToken: refreshedToken.accessToken,
    refreshToken: refreshedToken.refreshToken,
    tokenExpiresAt: refreshedToken.tokenExpiresAt,
  });

  return refreshedToken.accessToken;
}

export async function refreshStravaActivityHistoryForUser(
  input: RefreshStravaActivityHistoryInput,
): Promise<StravaActivityHistoryRefreshResponse> {
  const lookbackDays = input.lookbackDays ?? STRAVA_ACTIVITY_HISTORY_LOOKBACK_DAYS;
  const referenceDate = getReferenceDate(input);
  const windowStart = getWindowStart(referenceDate, lookbackDays);
  const dependencies = input.dependencies ?? {};
  const fetchConnection =
    dependencies.fetchConnection ??
    ((userId: string) =>
      fetchPrivateStravaConnectionForUser(input.privateSupabase, userId));
  const connection = await fetchConnection(input.userId);

  if (!connection) {
    return buildEmptyRefreshSummary({
      connected: false,
      lookbackDays,
      message: "Strava is not connected.",
      warnings: ["Connect Strava before refreshing raw activity history."],
    });
  }

  const summary = buildEmptyRefreshSummary({
    connected: true,
    lookbackDays,
    message: "Strava raw activity history refreshed.",
  });

  let accessToken: string;

  try {
    accessToken = await getAccessToken({
      userId: input.userId,
      privateSupabase: input.privateSupabase,
      connection,
      dependencies,
    });
  } catch {
    summary.message = "Could not refresh the Strava connection.";
    summary.warnings.push(
      "Reconnect Strava, then refresh raw activity history again.",
    );

    return summary;
  }

  let activities: StravaSummaryActivity[];

  try {
    activities = await fetchAllRecentActivities({
      accessToken,
      afterEpochSeconds: getAfterEpochSeconds(windowStart),
      fetchRecentActivities:
        dependencies.fetchRecentActivities ?? fetchRecentStravaActivities,
    });
  } catch {
    summary.message = "Could not fetch recent Strava activities.";
    summary.warnings.push("Strava activity summary fetch failed.");

    return summary;
  }

  summary.fetched_summary_count = activities.length;

  const seenActivityIds = new Set<string>();
  const candidateRuns: StravaSummaryActivity[] = [];

  for (const activity of activities) {
    if (seenActivityIds.has(activity.id)) {
      summary.skipped_duplicate_count += 1;
      continue;
    }

    seenActivityIds.add(activity.id);

    if (!isWithinWindow(activity, windowStart) || !isBlock6Run(activity)) {
      summary.skipped_non_run_count += 1;
      continue;
    }

    candidateRuns.push(activity);
  }

  summary.running_activity_count = candidateRuns.length;

  const existingIds = await (
    dependencies.fetchExistingActivityIds ??
    fetchExistingStravaActivityHistoryIds
  )(input.supabase, {
    userId: input.userId,
    stravaActivityIds: candidateRuns.map((activity) => activity.id),
  });
  const saveActivityHistory =
    dependencies.saveActivityHistory ?? saveStravaActivityHistory;
  const fetchActivityDetailDependency =
    dependencies.fetchActivityDetail ?? fetchStravaActivityDetailById;
  const fetchActivityStreamsDependency =
    dependencies.fetchActivityStreams ?? fetchStravaActivityStreams;
  const fetchedAt = referenceDate.toISOString();

  for (const activity of candidateRuns) {
    const { detail, status: detailStatus } = await fetchActivityDetail({
      accessToken,
      activityId: activity.id,
      fetchActivityDetail: fetchActivityDetailDependency,
      summary,
    });
    const { streams, status: streamsStatus } = await fetchActivityStreams({
      accessToken,
      activityId: activity.id,
      fetchActivityStreams: fetchActivityStreamsDependency,
      summary,
    });
    const wasExisting = existingIds.has(activity.id);

    try {
      await saveActivityHistory(
        input.supabase,
        buildHistoryInput({
          userId: input.userId,
          activity,
          detail,
          streams,
          detailStatus,
          streamsStatus,
          fetchedAt,
        }),
      );

      if (wasExisting) {
        summary.updated_existing_count += 1;
      } else {
        summary.imported_new_count += 1;
        existingIds.add(activity.id);
      }
    } catch (error) {
      summary.warnings.push(
        `Could not save Strava activity ${activity.id}: ${
          error instanceof Error ? error.message : "unknown error"
        }`,
      );
    }
  }

  summary.last_refreshed_at =
    summary.imported_new_count + summary.updated_existing_count > 0
      ? fetchedAt
      : null;

  return summary;
}
