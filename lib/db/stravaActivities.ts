import type { createSupabaseServerClient } from "@/lib/supabase/server";

type SupabaseServerClient = Awaited<
  ReturnType<typeof createSupabaseServerClient>
>;
type SupabaseStravaActivityClient = Pick<SupabaseServerClient, "from">;

type StravaActivityImportRow = {
  strava_activity_id: string;
  logged_workout_id: string | null;
};

type LoggedWorkoutSourceActivityRow = {
  source_activity_id: string | null;
};

type ExistingStravaActivityHistoryRow = {
  strava_activity_id: string;
};

type LatestStravaActivityRefreshRow = {
  fetched_at: string | null;
};

export type StravaActivityHistoryFetchStatus =
  | "not_attempted"
  | "fetched"
  | "unavailable"
  | "failed";

export type SaveStravaActivityInput = {
  user_id: string;
  strava_activity_id: string;
  logged_workout_id: string;
  planned_workout_id: string | null;
  activity_name: string;
  sport_type: string;
  start_date: string;
  distance_m: number;
  moving_time_sec: number;
  elapsed_time_sec: number;
  total_elevation_gain_m: number | null;
  average_heart_rate: number | null;
  max_heart_rate: number | null;
  raw_summary_json: Record<string, unknown>;
};

export type SaveStravaActivityHistoryInput = {
  user_id: string;
  strava_activity_id: string;
  source: "strava";
  activity_name: string;
  sport_type: string;
  activity_type: string | null;
  start_date: string;
  start_date_local: string | null;
  timezone: string | null;
  distance_m: number;
  moving_time_sec: number;
  elapsed_time_sec: number;
  average_pace_sec_per_km: number | null;
  total_elevation_gain_m: number | null;
  average_heart_rate: number | null;
  max_heart_rate: number | null;
  has_heartrate: boolean | null;
  average_watts: number | null;
  weighted_average_watts: number | null;
  max_watts: number | null;
  device_watts: boolean | null;
  average_cadence: number | null;
  achievement_count: number | null;
  kudos_count: number | null;
  suffer_score: number | null;
  perceived_exertion: number | null;
  workout_type: number | null;
  gear_id: string | null;
  raw_summary_json: Record<string, unknown>;
  raw_detail_json: Record<string, unknown> | null;
  raw_streams_json: Record<string, unknown> | null;
  detail_fetch_status: StravaActivityHistoryFetchStatus;
  streams_fetch_status: StravaActivityHistoryFetchStatus;
  fetched_at: string;
  detail_fetched_at: string | null;
  streams_fetched_at: string | null;
};

export type StravaActivityHistoryStatus = {
  last_refreshed_at: string | null;
  recent_run_count: number;
};

export async function fetchExistingStravaImportIds(
  supabase: SupabaseStravaActivityClient,
  input: {
    userId: string;
    stravaActivityIds: string[];
  },
): Promise<Set<string>> {
  const uniqueActivityIds = Array.from(new Set(input.stravaActivityIds)).filter(
    (activityId) => activityId.trim() !== "",
  );

  if (uniqueActivityIds.length === 0) {
    return new Set();
  }

  const existingActivityIds = new Set<string>();

  const { data: stravaActivityRows, error: stravaActivityError } = await supabase
    .from("strava_activities")
    .select("strava_activity_id, logged_workout_id")
    .eq("user_id", input.userId)
    .in("strava_activity_id", uniqueActivityIds);

  if (stravaActivityError) {
    throw new Error(stravaActivityError.message);
  }

  for (const row of (stravaActivityRows ?? []) as StravaActivityImportRow[]) {
    if (row.logged_workout_id) {
      existingActivityIds.add(row.strava_activity_id);
    }
  }

  const { data: loggedWorkoutRows, error: loggedWorkoutError } = await supabase
    .from("logged_workouts")
    .select("source_activity_id")
    .eq("user_id", input.userId)
    .eq("source", "strava")
    .in("source_activity_id", uniqueActivityIds);

  if (loggedWorkoutError) {
    throw new Error(loggedWorkoutError.message);
  }

  for (const row of (loggedWorkoutRows ?? []) as LoggedWorkoutSourceActivityRow[]) {
    if (row.source_activity_id) {
      existingActivityIds.add(row.source_activity_id);
    }
  }

  return existingActivityIds;
}

export async function fetchExistingStravaActivityHistoryIds(
  supabase: SupabaseStravaActivityClient,
  input: {
    userId: string;
    stravaActivityIds: string[];
  },
): Promise<Set<string>> {
  const uniqueActivityIds = Array.from(new Set(input.stravaActivityIds)).filter(
    (activityId) => activityId.trim() !== "",
  );

  if (uniqueActivityIds.length === 0) {
    return new Set();
  }

  const { data, error } = await supabase
    .from("strava_activities")
    .select("strava_activity_id")
    .eq("user_id", input.userId)
    .in("strava_activity_id", uniqueActivityIds);

  if (error) {
    throw new Error(error.message);
  }

  return new Set(
    ((data ?? []) as ExistingStravaActivityHistoryRow[]).map(
      (row) => row.strava_activity_id,
    ),
  );
}

export async function saveStravaActivity(
  supabase: SupabaseStravaActivityClient,
  activity: SaveStravaActivityInput,
): Promise<void> {
  const { error } = await supabase
    .from("strava_activities")
    .upsert(activity, { onConflict: "user_id,strava_activity_id" });

  if (error) {
    throw new Error(error.message);
  }
}

export async function saveStravaActivityHistory(
  supabase: SupabaseStravaActivityClient,
  activity: SaveStravaActivityHistoryInput,
): Promise<void> {
  const { error } = await supabase
    .from("strava_activities")
    .upsert(activity, { onConflict: "user_id,strava_activity_id" });

  if (error) {
    throw new Error(error.message);
  }
}

export async function fetchStravaActivityHistoryStatus(
  supabase: SupabaseStravaActivityClient,
  input: {
    userId: string;
    windowStartIso: string;
  },
): Promise<StravaActivityHistoryStatus> {
  const { data: latestRows, error: latestError } = await supabase
    .from("strava_activities")
    .select("fetched_at")
    .eq("user_id", input.userId)
    .not("fetched_at", "is", null)
    .order("fetched_at", { ascending: false })
    .limit(1);

  if (latestError) {
    throw new Error(latestError.message);
  }

  const { count, error: countError } = await supabase
    .from("strava_activities")
    .select("id", { count: "exact", head: true })
    .eq("user_id", input.userId)
    .gte("start_date", input.windowStartIso)
    .not("fetched_at", "is", null);

  if (countError) {
    throw new Error(countError.message);
  }

  const latestRow = ((latestRows ?? []) as LatestStravaActivityRefreshRow[])[0];

  return {
    last_refreshed_at: latestRow?.fetched_at ?? null,
    recent_run_count: count ?? 0,
  };
}

export async function updateStravaActivityRawSummary(
  supabase: SupabaseStravaActivityClient,
  input: {
    userId: string;
    stravaActivityId: string;
    rawSummaryJson: Record<string, unknown>;
  },
): Promise<void> {
  const { error } = await supabase
    .from("strava_activities")
    .update({
      raw_summary_json: input.rawSummaryJson,
    })
    .eq("user_id", input.userId)
    .eq("strava_activity_id", input.stravaActivityId);

  if (error) {
    throw new Error(error.message);
  }
}
