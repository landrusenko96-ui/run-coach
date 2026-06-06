import type { createSupabaseServerClient } from "../supabase/server.ts";
import type {
  StravaTrainingLoadAggregateMetrics,
  StravaTrainingLoadDataQuality,
  StravaTrainingLoadMetrics,
  StravaTrainingLoadWeeklySummary,
} from "../../types/strava.ts";

type SupabaseServerClient = Awaited<
  ReturnType<typeof createSupabaseServerClient>
>;
type SupabaseTrainingLoadClient = Pick<SupabaseServerClient, "from">;

export type StravaTrainingLoadActivityRow = {
  id?: string;
  strava_activity_id: string;
  sport_type: string | null;
  activity_type: string | null;
  start_date: string;
  start_date_local: string | null;
  distance_m: number | string | null;
  moving_time_sec: number | null;
  elapsed_time_sec: number | null;
  total_elevation_gain_m: number | string | null;
  average_heart_rate: number | string | null;
  max_heart_rate: number | string | null;
  has_heartrate: boolean | null;
  fetched_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

export type StravaTrainingLoadSnapshot = {
  id: string;
  user_id: string;
  profile_id: string;
  reference_date: string;
  lookback_days: number;
  window_start: string;
  window_end: string;
  included_activity_count: number;
  excluded_short_run_count: number;
  excluded_invalid_activity_count: number;
  suspicious_activity_count: number;
  weekly_summaries_json: StravaTrainingLoadWeeklySummary[];
  aggregate_metrics_json: StravaTrainingLoadAggregateMetrics;
  data_quality: StravaTrainingLoadDataQuality;
  warnings_json: string[];
  created_at: string;
  updated_at: string;
};

export type SaveStravaTrainingLoadSnapshotInput = {
  user_id: string;
  profile_id: string;
  reference_date: string;
  lookback_days: number;
  window_start: string;
  window_end: string;
  included_activity_count: number;
  excluded_short_run_count: number;
  excluded_invalid_activity_count: number;
  suspicious_activity_count: number;
  weekly_summaries_json: StravaTrainingLoadWeeklySummary[];
  aggregate_metrics_json: StravaTrainingLoadAggregateMetrics;
  data_quality: StravaTrainingLoadDataQuality;
  warnings_json: string[];
};

export async function fetchStravaTrainingLoadActivityRows(
  supabase: SupabaseTrainingLoadClient,
  input: {
    userId: string;
    windowStartIso: string;
    windowEndIso: string;
  },
): Promise<StravaTrainingLoadActivityRow[]> {
  const { data, error } = await supabase
    .from("strava_activities")
    .select(
      [
        "id",
        "strava_activity_id",
        "sport_type",
        "activity_type",
        "start_date",
        "start_date_local",
        "distance_m",
        "moving_time_sec",
        "elapsed_time_sec",
        "total_elevation_gain_m",
        "average_heart_rate",
        "max_heart_rate",
        "has_heartrate",
        "fetched_at",
        "created_at",
        "updated_at",
      ].join(","),
    )
    .eq("user_id", input.userId)
    .eq("source", "strava")
    .gte("start_date", input.windowStartIso)
    .lt("start_date", input.windowEndIso)
    .order("start_date", { ascending: true });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as unknown as StravaTrainingLoadActivityRow[];
}

export async function saveStravaTrainingLoadSnapshot(
  supabase: SupabaseTrainingLoadClient,
  snapshot: SaveStravaTrainingLoadSnapshotInput,
): Promise<StravaTrainingLoadSnapshot> {
  const { data, error } = await supabase
    .from("strava_training_load_snapshots")
    .upsert(snapshot, {
      onConflict: "user_id,profile_id,reference_date,lookback_days",
    })
    .select("*")
    .single();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    throw new Error("Supabase did not return the saved Strava load snapshot.");
  }

  return data as StravaTrainingLoadSnapshot;
}

export async function fetchLatestStravaTrainingLoadSnapshot(
  supabase: SupabaseTrainingLoadClient,
  input: {
    userId: string;
    profileId?: string | null;
  },
): Promise<StravaTrainingLoadSnapshot | null> {
  let query = supabase
    .from("strava_training_load_snapshots")
    .select("*")
    .eq("user_id", input.userId)
    .order("reference_date", { ascending: false })
    .limit(1);

  if (input.profileId) {
    query = query.eq("profile_id", input.profileId);
  }

  const { data, error } = await query.maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return (data as StravaTrainingLoadSnapshot | null) ?? null;
}

export function snapshotToStravaTrainingLoadMetrics(
  snapshot: StravaTrainingLoadSnapshot | null,
): StravaTrainingLoadMetrics | null {
  if (!snapshot) {
    return null;
  }

  return {
    has_data: snapshot.included_activity_count > 0,
    lookback_days: snapshot.lookback_days,
    window_start: snapshot.window_start,
    window_end: snapshot.window_end,
    included_activity_count: snapshot.included_activity_count,
    excluded_short_run_count: snapshot.excluded_short_run_count,
    excluded_invalid_activity_count: snapshot.excluded_invalid_activity_count,
    suspicious_activity_count: snapshot.suspicious_activity_count,
    weekly_summaries: snapshot.weekly_summaries_json,
    aggregate_metrics: snapshot.aggregate_metrics_json,
    warnings: snapshot.warnings_json,
  };
}
