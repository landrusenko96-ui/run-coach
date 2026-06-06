import type { createSupabaseServerClient } from "../supabase/server.ts";
import type {
  StravaPerformanceBestEfforts,
  StravaPerformanceConfidence,
  StravaPerformanceDurabilityIndicators,
  StravaPerformanceEffortSummary,
  StravaPerformanceHardEffortCandidate,
  StravaPerformanceMetrics,
  StravaPerformancePaceEstimates,
  StravaPerformanceRaceEstimate,
  StravaTrainingLoadDataQuality,
} from "../../types/strava.ts";

type SupabaseServerClient = Awaited<
  ReturnType<typeof createSupabaseServerClient>
>;
type SupabasePerformanceClient = Pick<SupabaseServerClient, "from">;

function isMissingPerformanceSnapshotTableError(error: {
  code?: string;
  message?: string;
}): boolean {
  const message = error.message ?? "";

  return (
    error.code === "42P01" ||
    error.code === "PGRST205" ||
    (message.includes("strava_performance_metric_snapshots") &&
      (message.includes("does not exist") ||
        message.includes("schema cache") ||
        message.includes("Could not find the table")))
  );
}

export type StravaPerformanceActivityRow = {
  id?: string;
  strava_activity_id: string;
  activity_name: string;
  sport_type: string | null;
  activity_type: string | null;
  start_date: string;
  start_date_local: string | null;
  distance_m: number | string | null;
  moving_time_sec: number | null;
  elapsed_time_sec: number | null;
  average_heart_rate: number | string | null;
  max_heart_rate: number | string | null;
  has_heartrate: boolean | null;
  workout_type: number | null;
  achievement_count: number | null;
  raw_detail_json: Record<string, unknown> | null;
  raw_streams_json: Record<string, unknown> | null;
  fetched_at?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

export type StravaPerformanceSnapshot = {
  id: string;
  user_id: string;
  profile_id: string;
  reference_date: string;
  lookback_days: number;
  window_start: string;
  window_end: string;
  included_activity_count: number;
  data_quality: StravaTrainingLoadDataQuality;
  confidence: StravaPerformanceConfidence;
  performance_anchor_candidates_json: StravaPerformanceHardEffortCandidate[];
  best_efforts_json: StravaPerformanceBestEfforts;
  pace_estimates_json: StravaPerformancePaceEstimates;
  durability_indicators_json: StravaPerformanceDurabilityIndicators;
  effort_classification_summary_json: StravaPerformanceEffortSummary;
  warnings_json: string[];
  created_at: string;
  updated_at: string;
};

export type SaveStravaPerformanceSnapshotInput = {
  user_id: string;
  profile_id: string;
  reference_date: string;
  lookback_days: number;
  window_start: string;
  window_end: string;
  included_activity_count: number;
  data_quality: StravaTrainingLoadDataQuality;
  confidence: StravaPerformanceConfidence;
  performance_anchor_candidates_json: StravaPerformanceHardEffortCandidate[];
  best_efforts_json: StravaPerformanceBestEfforts;
  pace_estimates_json: StravaPerformancePaceEstimates;
  durability_indicators_json: StravaPerformanceDurabilityIndicators;
  effort_classification_summary_json: StravaPerformanceEffortSummary;
  warnings_json: string[];
};

export async function fetchStravaPerformanceActivityRows(
  supabase: SupabasePerformanceClient,
  input: {
    userId: string;
    windowStartIso: string;
    windowEndIso: string;
  },
): Promise<StravaPerformanceActivityRow[]> {
  const { data, error } = await supabase
    .from("strava_activities")
    .select(
      [
        "id",
        "strava_activity_id",
        "activity_name",
        "sport_type",
        "activity_type",
        "start_date",
        "start_date_local",
        "distance_m",
        "moving_time_sec",
        "elapsed_time_sec",
        "average_heart_rate",
        "max_heart_rate",
        "has_heartrate",
        "workout_type",
        "achievement_count",
        "raw_detail_json",
        "raw_streams_json",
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

  return (data ?? []) as unknown as StravaPerformanceActivityRow[];
}

export async function saveStravaPerformanceSnapshot(
  supabase: SupabasePerformanceClient,
  snapshot: SaveStravaPerformanceSnapshotInput,
): Promise<StravaPerformanceSnapshot> {
  const { data, error } = await supabase
    .from("strava_performance_metric_snapshots")
    .upsert(snapshot, {
      onConflict: "user_id,profile_id,reference_date,lookback_days",
    })
    .select("*")
    .single();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    throw new Error(
      "Supabase did not return the saved Strava performance snapshot.",
    );
  }

  return data as StravaPerformanceSnapshot;
}

export async function fetchLatestStravaPerformanceSnapshot(
  supabase: SupabasePerformanceClient,
  input: {
    userId: string;
    profileId?: string | null;
  },
): Promise<StravaPerformanceSnapshot | null> {
  let query = supabase
    .from("strava_performance_metric_snapshots")
    .select("*")
    .eq("user_id", input.userId)
    .order("reference_date", { ascending: false })
    .limit(1);

  if (input.profileId) {
    query = query.eq("profile_id", input.profileId);
  }

  const { data, error } = await query.maybeSingle();

  if (error && isMissingPerformanceSnapshotTableError(error)) {
    return null;
  }

  if (error) {
    throw new Error(error.message);
  }

  return (data as StravaPerformanceSnapshot | null) ?? null;
}

export function snapshotToStravaPerformanceMetrics(
  snapshot: StravaPerformanceSnapshot | null,
): StravaPerformanceMetrics | null {
  if (!snapshot) {
    return null;
  }

  const bestEfforts = normalizeBestEfforts(snapshot.best_efforts_json);
  const paceEstimates = normalizePaceEstimates(
    snapshot.pace_estimates_json,
    bestEfforts,
  );
  const effortSummary = normalizeEffortSummary(
    snapshot.effort_classification_summary_json,
  );

  return {
    has_data: snapshot.included_activity_count > 0,
    lookback_days: snapshot.lookback_days,
    window_start: snapshot.window_start,
    window_end: snapshot.window_end,
    included_activity_count: snapshot.included_activity_count,
    data_quality: snapshot.data_quality,
    performance_anchor_candidates: snapshot.performance_anchor_candidates_json.map(
      normalizeCandidate,
    ),
    best_efforts: bestEfforts,
    pace_estimates: paceEstimates,
    durability_indicators: snapshot.durability_indicators_json,
    effort_classification_summary: effortSummary,
    confidence: snapshot.confidence,
    warnings: snapshot.warnings_json,
  };
}

function normalizeCandidate(
  candidate: StravaPerformanceHardEffortCandidate,
): StravaPerformanceHardEffortCandidate {
  const legacyClassification = String(candidate.classification ?? "");
  const effortClassification =
    candidate.effort_classification ??
    (legacyClassification === "possible_race_or_time_trial"
      ? "race_or_time_trial"
      : legacyClassification === "possible_hard_workout"
        ? "hard_workout"
        : legacyClassification === "controlled_fast_run"
          ? "controlled_fast"
          : legacyClassification === "suspicious"
            ? "suspicious"
            : "easy_or_unknown");
  const effortConfidence =
    candidate.effort_confidence ??
    (candidate.confidence === "high" ||
    candidate.confidence === "medium" ||
    candidate.confidence === "low"
      ? candidate.confidence
      : "unknown");
  const usableAs =
    candidate.usable_as ??
    (effortClassification === "race_or_time_trial"
      ? "race_estimate_anchor"
      : effortClassification === "hard_workout"
        ? "threshold_anchor"
        : effortClassification === "controlled_fast"
          ? "capability_floor"
          : effortClassification === "suspicious"
            ? "excluded"
            : "audit_only");

  return {
    ...candidate,
    effort_classification: effortClassification,
    effort_confidence: effortConfidence,
    usable_as: usableAs,
    classification: effortClassification,
    confidence:
      effortConfidence === "unknown" ? "low" : effortConfidence,
    reasons: candidate.reasons ?? [
      "Legacy snapshot did not include detailed effort classification.",
    ],
  };
}

function normalizeBestEffort(
  effort: StravaPerformanceBestEfforts["fastest_recent_5k_effort"],
) {
  if (!effort) {
    return null;
  }

  const detectionConfidence =
    effort.detection_confidence ??
    (effort.confidence === "high" ||
    effort.confidence === "medium" ||
    effort.confidence === "low"
      ? effort.confidence
      : "low");

  return {
    ...effort,
    detection_confidence: detectionConfidence,
    effort_classification: effort.effort_classification ?? "easy_or_unknown",
    effort_confidence: effort.effort_confidence ?? "unknown",
    usable_as:
      effort.usable_as ??
      (effort.distance_km >= 5 ? "capability_floor" : "audit_only"),
    reasons: effort.reasons ?? [
      "Legacy snapshot did not include effort classification.",
    ],
    confidence: detectionConfidence,
  };
}

function normalizeBestEfforts(
  bestEfforts: StravaPerformanceBestEfforts,
): StravaPerformanceBestEfforts {
  return {
    ...bestEfforts,
    fastest_recent_5k_effort: normalizeBestEffort(
      bestEfforts.fastest_recent_5k_effort,
    ),
    fastest_recent_10k_effort: normalizeBestEffort(
      bestEfforts.fastest_recent_10k_effort,
    ),
    fastest_recent_hm_like_effort: normalizeBestEffort(
      bestEfforts.fastest_recent_hm_like_effort,
    ),
  };
}

function buildLegacyCapabilityFloors(bestEfforts: StravaPerformanceBestEfforts) {
  const floor = (
    effort: StravaPerformanceBestEfforts["fastest_recent_5k_effort"],
    sourceMethod: string,
  ) =>
    effort
      ? {
          source_method: sourceMethod,
          activity_id: effort.activity_id,
          distance_km: effort.distance_km,
          observed_time_seconds: effort.time_seconds,
          observed_pace_seconds_per_km: effort.pace_seconds_per_km,
          half_marathon_floor_seconds: null,
          marathon_floor_seconds: null,
          reasons: ["Legacy snapshot capability floor."],
        }
      : null;

  return {
    observed_5k_floor: floor(bestEfforts.fastest_recent_5k_effort, "observed_5k_floor"),
    observed_10k_floor: floor(bestEfforts.fastest_recent_10k_effort, "observed_10k_floor"),
    observed_hm_floor: floor(bestEfforts.fastest_recent_hm_like_effort, "observed_hm_floor"),
    observed_long_run_floor: null,
  };
}

function normalizeRaceEstimate(
  estimate: StravaPerformanceRaceEstimate,
  bestEfforts: StravaPerformanceBestEfforts,
): StravaPerformanceRaceEstimate {
  const selectedHm =
    estimate.selected_half_marathon_estimate_seconds ??
    estimate.current_half_marathon_estimate_seconds ??
    null;
  const selectedMarathon =
    estimate.selected_marathon_estimate_seconds ??
    estimate.current_marathon_estimate_seconds ??
    null;
  const estimateConfidence =
    estimate.estimate_confidence ?? estimate.confidence ?? "none";
  const capabilityFloors =
    estimate.capability_floors ?? buildLegacyCapabilityFloors(bestEfforts);

  return {
    ...estimate,
    selected_half_marathon_estimate_seconds: selectedHm,
    selected_half_marathon_pace_seconds_per_km:
      estimate.selected_half_marathon_pace_seconds_per_km ??
      estimate.current_half_marathon_pace_seconds_per_km ??
      null,
    selected_marathon_estimate_seconds: selectedMarathon,
    selected_marathon_pace_seconds_per_km:
      estimate.selected_marathon_pace_seconds_per_km ??
      estimate.current_marathon_pace_seconds_per_km ??
      null,
    half_marathon_range_low_seconds:
      estimate.half_marathon_range_low_seconds ?? null,
    half_marathon_range_high_seconds:
      estimate.half_marathon_range_high_seconds ?? null,
    marathon_range_low_seconds:
      estimate.marathon_range_low_seconds ??
      estimate.optimistic_bound_seconds ??
      null,
    marathon_range_high_seconds:
      estimate.marathon_range_high_seconds ??
      estimate.conservative_bound_seconds ??
      null,
    estimate_confidence: estimateConfidence,
    estimate_basis:
      estimate.estimate_basis ??
      (estimate.selected_source_method ? "threshold" : "insufficient_max_effort_evidence"),
    capability_floors: capabilityFloors,
    current_half_marathon_estimate_seconds: selectedHm,
    current_marathon_estimate_seconds: selectedMarathon,
    confidence: estimateConfidence,
    warnings: estimate.warnings ?? [],
  };
}

function normalizePaceEstimates(
  paceEstimates: StravaPerformancePaceEstimates,
  bestEfforts: StravaPerformanceBestEfforts,
): StravaPerformancePaceEstimates {
  return {
    ...paceEstimates,
    current_race_estimate: normalizeRaceEstimate(
      paceEstimates.current_race_estimate,
      bestEfforts,
    ),
  };
}

function normalizeEffortSummary(
  summary: StravaPerformanceEffortSummary,
): StravaPerformanceEffortSummary {
  const candidates = summary.hard_effort_candidates.map(normalizeCandidate);

  return {
    ...summary,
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
