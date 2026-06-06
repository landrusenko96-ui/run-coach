import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPlanGenerationAudit } from "../lib/training/planGenerationAudit.ts";

const referenceDate = new Date("2026-06-05T12:00:00.000Z");

const baseProfile = {
  id: "profile-1",
  user_id: "user-1",
  username: "runner-user-1",
  display_name: "Runner",
  available_running_days: ["tuesday", "thursday", "saturday", "sunday"],
  desired_runs_per_week: 4,
  preferred_long_run_day: "sunday",
  max_weekday_session_duration_minutes: 75,
  max_weekend_session_duration_minutes: 180,
  strength_training_available: true,
  cross_training_available: false,
  flat_route_available: true,
  hills_available: false,
  track_available: false,
  treadmill_available: false,
  typical_training_surface: "road",
  max_heart_rate: null,
  resting_heart_rate: null,
  lactate_threshold_heart_rate: null,
  threshold_pace_sec_per_km: null,
  vo2max: null,
  hr_zone_1_min: null,
  hr_zone_1_max: null,
  hr_zone_2_min: null,
  hr_zone_2_max: null,
  hr_zone_3_min: null,
  hr_zone_3_max: null,
  hr_zone_4_min: null,
  hr_zone_4_max: null,
  hr_zone_5_min: null,
  hr_zone_5_max: null,
  created_at: "2026-06-01T00:00:00.000Z",
  updated_at: "2026-06-01T00:00:00.000Z",
};

const baseRaceGoal = {
  id: "goal-1",
  user_id: "user-1",
  profile_id: "profile-1",
  distance: "marathon",
  race_date: "2026-10-18",
  goal_mode: "target_time",
  target_finish_time_sec: 13500,
  race_course_profile: "flat",
  race_surface: "road",
  is_active: true,
  created_at: "2026-06-01T00:00:00.000Z",
  updated_at: "2026-06-01T00:00:00.000Z",
};

function raceResult(overrides) {
  return {
    id: overrides.id,
    user_id: "user-1",
    profile_id: "profile-1",
    distance: overrides.distance,
    finish_time_seconds: overrides.finish_time_seconds,
    race_date: overrides.race_date,
    source: "manual",
    created_at: "2026-06-01T00:00:00.000Z",
    updated_at: "2026-06-01T00:00:00.000Z",
    ...overrides,
  };
}

function trainingLoadSnapshot(overrides = {}) {
  const aggregate = {
    total_runs_8w: 28,
    total_distance_km_8w: 282.4,
    total_moving_time_seconds_8w: 96000,
    average_runs_per_week: 3.5,
    weekly_km_by_week: [30, 32, 34, 34, 36, 35, 46.1, 39.3],
    average_weekly_km: 35.3,
    median_weekly_km: 34.8,
    max_weekly_km: 46.1,
    min_weekly_km: 30,
    min_nonzero_weekly_km: 30,
    completed_weeks: 8,
    training_consistency: 1,
    average_weekly_time_seconds: 12000,
    max_weekly_time_seconds: 15600,
    longest_run_distance_km_8w: 24.2,
    longest_run_duration_seconds_8w: 8700,
    longest_run_activity_id: "long-24",
    average_long_run_distance_km: 18.2,
    median_long_run_distance_km: 18,
    long_run_share_of_weekly_volume_avg: 0.45,
    long_run_share_of_weekly_volume_max: 0.54,
    average_weekly_elevation_gain_meters: 120,
    recent_ramp_ratio: 1.05,
    recent_ramp_category: "stable",
    load_trend_direction: "flat",
    data_quality: "high",
    ...overrides.aggregate_metrics_json,
  };

  return {
    id: "load-snapshot-1",
    user_id: "user-1",
    profile_id: "profile-1",
    reference_date: "2026-06-05T12:00:00.000Z",
    lookback_days: 56,
    window_start: "2026-04-11",
    window_end: "2026-06-05",
    included_activity_count: aggregate.total_runs_8w,
    excluded_short_run_count: 0,
    excluded_invalid_activity_count: 0,
    suspicious_activity_count: 0,
    weekly_summaries_json: [],
    aggregate_metrics_json: aggregate,
    data_quality: aggregate.data_quality,
    warnings_json: [],
    created_at: "2026-06-05T12:00:00.000Z",
    updated_at: "2026-06-05T12:00:00.000Z",
    ...overrides,
  };
}

function performanceSnapshot(overrides = {}) {
  const effortSummary = {
    hr_activity_count: 19,
    hr_activity_share: 19 / 28,
    hr_stream_activity_count: 18,
    hr_stream_share: 18 / 28,
    stream_activity_count: 18,
    stream_activity_share: 18 / 28,
    velocity_stream_activity_count: 18,
    velocity_stream_share: 18 / 28,
    hard_effort_candidates: [
      {
        activity_id: "hard-1",
        date: "2026-05-20",
        distance_km: 10,
        pace_seconds_per_km: 310,
        classification: "possible_race_or_time_trial",
        confidence: "medium",
        reasons: ["best-effort segment/activity candidate"],
      },
    ],
    possible_race_or_time_trial_count: 1,
    possible_hard_workout_count: 0,
    controlled_fast_run_count: 0,
    easy_or_unknown_count: 27,
    ...overrides.effort_classification_summary_json,
  };
  const durability = {
    average_pace_fade_percent_long_runs: 2,
    worst_pace_fade_percent: 4,
    pace_fade_activity_count: 3,
    average_hr_drift_percent: 3,
    worst_hr_drift_percent: 6,
    hr_drift_activity_count: 3,
    marathon_durability_rating: "medium",
    half_marathon_durability_rating: "high",
    reasons: [],
    ...overrides.durability_indicators_json,
  };
  const paceEstimates = {
    easy_pace_estimate: {
      easy_pace_seconds_per_km_min: 375,
      easy_pace_seconds_per_km_max: 405,
      easy_pace_seconds_per_km_median: 390,
      candidate_count: 12,
      confidence: "medium",
    },
    threshold_pace_estimate: {
      manual_context_threshold_pace_seconds_per_km: null,
      threshold_pace_seconds_per_km: 335,
      threshold_pace_range_min: 325,
      threshold_pace_range_max: 350,
      source_method: "strava_10k_best_effort",
      confidence: "medium",
      reasons: ["Recent 10K best effort supports threshold estimate."],
    },
    current_race_estimate: {
      current_half_marathon_estimate_seconds: 8100,
      current_half_marathon_pace_seconds_per_km: 384,
      current_marathon_estimate_seconds: 15400,
      current_marathon_pace_seconds_per_km: 365,
      optimistic_bound_seconds: 14168,
      conservative_bound_seconds: 16632,
      selected_source_method: "strava_10k_best_effort",
      confidence: "medium",
      anchor_estimates: [],
      warnings: [],
    },
    ...overrides.pace_estimates_json,
  };

  return {
    id: "performance-snapshot-1",
    user_id: "user-1",
    profile_id: "profile-1",
    reference_date: "2026-06-05T12:00:00.000Z",
    lookback_days: 56,
    window_start: "2026-04-11",
    window_end: "2026-06-05",
    included_activity_count: 28,
    data_quality: "high",
    confidence: "medium",
    performance_anchor_candidates_json: effortSummary.hard_effort_candidates,
    best_efforts_json: {
      fastest_recent_5k_effort: null,
      fastest_recent_10k_effort: {
        distance_km: 10,
        time_seconds: 3100,
        pace_seconds_per_km: 310,
        activity_id: "hard-1",
        source_method: "stream_best_effort",
        confidence: "medium",
      },
      fastest_recent_hm_like_effort: null,
      best_long_run_pace_10k_plus: null,
      best_long_run_pace_16k_plus: {
        activity_id: "long-24",
        distance_km: 24.2,
        moving_time_seconds: 8700,
        pace_seconds_per_km: 360,
        average_hr: 148,
        max_hr: 166,
        confidence: "medium",
      },
      longest_run: null,
      ...overrides.best_efforts_json,
    },
    pace_estimates_json: paceEstimates,
    durability_indicators_json: durability,
    effort_classification_summary_json: effortSummary,
    warnings_json: [],
    created_at: "2026-06-05T12:00:00.000Z",
    updated_at: "2026-06-05T12:00:00.000Z",
    ...overrides,
  };
}

async function buildAudit(overrides = {}) {
  const calls = {
    refresh: 0,
    calculateLoad: 0,
    saveLoad: 0,
    calculatePerformance: 0,
    savePerformance: 0,
  };
  const profile = {
    ...baseProfile,
    ...overrides.profile,
  };
  const raceGoal =
    overrides.raceGoal === null
      ? null
      : {
          ...baseRaceGoal,
          ...overrides.raceGoal,
        };
  const raceResults = overrides.raceResults ?? [];
  const loadSnapshot = Object.hasOwn(overrides, "loadSnapshot")
    ? overrides.loadSnapshot
    : trainingLoadSnapshot();
  const perfSnapshot = Object.hasOwn(overrides, "performanceSnapshot")
    ? overrides.performanceSnapshot
    : performanceSnapshot();
  const audit = await buildPlanGenerationAudit("user-1", {
    supabase: {},
    privateSupabase: overrides.privateSupabase ?? {},
    referenceDate,
    refreshStrava: overrides.refreshStrava ?? false,
    dependencies: {
      fetchProfile: async () => profile,
      fetchRaceGoal: async () => raceGoal,
      fetchRaceResults: async () => raceResults,
      fetchStravaConnection: async () =>
        overrides.connected === false ? null : { id: "connection-1" },
      fetchStravaHistoryStatus: async () =>
        overrides.historyStatus ?? {
          last_refreshed_at: "2026-06-05T12:00:00.000Z",
          recent_run_count: 28,
        },
      fetchLatestTrainingLoadSnapshot: async () => loadSnapshot,
      fetchLatestPerformanceSnapshot: async () => perfSnapshot,
      refreshStravaHistory: async () => {
        calls.refresh += 1;

        if (overrides.refreshError) {
          throw new Error(overrides.refreshError);
        }

        return (
          overrides.refreshSummary ?? {
            connected: true,
            lookback_days: 56,
            fetched_summary_count: 30,
            running_activity_count: 28,
            imported_new_count: 2,
            updated_existing_count: 26,
            skipped_non_run_count: 1,
            skipped_duplicate_count: 0,
            detail_fetched_count: 28,
            detail_failed_count: 0,
            streams_fetched_count: 27,
            streams_failed_count: 1,
            last_refreshed_at: "2026-06-05T12:00:00.000Z",
            warnings: [],
          }
        );
      },
      calculateTrainingLoadMetrics: async () => {
        calls.calculateLoad += 1;

        return {
          has_data: true,
          lookback_days: 56,
          window_start: "2026-04-11",
          window_end: "2026-06-05",
          included_activity_count: 28,
          excluded_short_run_count: 0,
          excluded_invalid_activity_count: 0,
          suspicious_activity_count: 0,
          weekly_summaries: [],
          aggregate_metrics: trainingLoadSnapshot().aggregate_metrics_json,
          warnings: [],
        };
      },
      saveTrainingLoadSnapshot: async (_supabase, snapshot) => {
        calls.saveLoad += 1;

        return trainingLoadSnapshot({ ...snapshot });
      },
      calculatePerformanceMetrics: async () => {
        calls.calculatePerformance += 1;

        return {
          has_data: true,
          lookback_days: 56,
          window_start: "2026-04-11",
          window_end: "2026-06-05",
          included_activity_count: 28,
          data_quality: "high",
          performance_anchor_candidates:
            performanceSnapshot().performance_anchor_candidates_json,
          best_efforts: performanceSnapshot().best_efforts_json,
          pace_estimates: performanceSnapshot().pace_estimates_json,
          durability_indicators: performanceSnapshot().durability_indicators_json,
          effort_classification_summary:
            performanceSnapshot().effort_classification_summary_json,
          confidence: "medium",
          warnings: [],
        };
      },
      savePerformanceSnapshot: async (_supabase, snapshot) => {
        calls.savePerformance += 1;

        return performanceSnapshot({ ...snapshot });
      },
      ...overrides.dependencies,
    },
  });

  return { audit, calls };
}

function codes(items) {
  return items.map((item) => item.code);
}

describe("plan generation audit", () => {
  it("blocks when required race goal inputs are missing", async () => {
    const { audit } = await buildAudit({
      raceGoal: {
        distance: null,
        race_date: null,
        goal_mode: null,
      },
    });

    assert.equal(audit.readiness_status, "blocked");
    assert.deepEqual(codes(audit.blocking_reasons).slice(0, 3), [
      "missing_race_distance",
      "missing_race_date",
      "missing_goal_mode",
    ]);
  });

  it("blocks target-time mode without target time", async () => {
    const { audit } = await buildAudit({
      raceGoal: {
        goal_mode: "target_time",
        target_finish_time_sec: null,
      },
    });

    assert.equal(
      codes(audit.blocking_reasons).includes("missing_target_time"),
      true,
    );
  });

  it("blocks missing and invalid schedule inputs", async () => {
    const { audit } = await buildAudit({
      profile: {
        available_running_days: ["monday", "wednesday"],
        desired_runs_per_week: 4,
        preferred_long_run_day: "sunday",
        max_weekday_session_duration_minutes: null,
        max_weekend_session_duration_minutes: null,
      },
    });
    const blockerCodes = codes(audit.blocking_reasons);

    assert.equal(audit.readiness_status, "blocked");
    assert.equal(blockerCodes.includes("missing_available_running_days"), true);
    assert.equal(
      blockerCodes.includes("desired_runs_exceeds_available_days"),
      true,
    );
    assert.equal(
      blockerCodes.includes("preferred_long_run_day_unavailable"),
      true,
    );
    assert.equal(
      blockerCodes.includes("missing_max_weekday_session_duration"),
      true,
    );
    assert.equal(
      blockerCodes.includes("missing_max_weekend_session_duration"),
      true,
    );
    assert.equal(audit.schedule.schedule_valid, false);
  });

  it("treats missing optional data as warnings without blocking", async () => {
    const { audit } = await buildAudit({
      connected: false,
      raceResults: [],
      loadSnapshot: null,
      performanceSnapshot: null,
      historyStatus: {
        last_refreshed_at: null,
        recent_run_count: 0,
      },
    });
    const missingCodes = codes(audit.missing_data);

    assert.equal(audit.readiness_status, "ready_with_warnings");
    assert.deepEqual(audit.blocking_reasons, []);
    assert.equal(missingCodes.includes("no_strava_connection"), true);
    assert.equal(missingCodes.includes("no_hr_data"), true);
    assert.equal(missingCodes.includes("no_stream_data"), true);
    assert.equal(missingCodes.includes("no_historical_race_results"), true);
    assert.equal(missingCodes.includes("no_hr_zones"), true);
  });

  it("calculates goal weeks and marathon target pace", async () => {
    const { audit } = await buildAudit();

    assert.equal(audit.goal.weeks_until_race, 19);
    assert.equal(Math.round(audit.goal.target_pace_seconds_per_km), 320);
  });

  it("calculates half-marathon target pace and finish-mode null pace", async () => {
    const half = await buildAudit({
      raceGoal: {
        distance: "half_marathon",
        target_finish_time_sec: 7200,
      },
    });
    const finish = await buildAudit({
      raceGoal: {
        distance: "half_marathon",
        goal_mode: "finish",
        target_finish_time_sec: null,
      },
    });

    assert.equal(Math.round(half.audit.goal.target_pace_seconds_per_km), 341);
    assert.equal(finish.audit.goal.target_pace_seconds_per_km, null);
  });

  it("summarizes schedule and environment flags", async () => {
    const { audit } = await buildAudit({
      profile: {
        flat_route_available: false,
        hills_available: true,
        track_available: true,
        typical_training_surface: "trail",
      },
      raceGoal: {
        race_surface: "mixed",
      },
    });

    assert.equal(audit.schedule.available_day_count, 4);
    assert.equal(audit.schedule.schedule_valid, true);
    assert.equal(audit.environment.has_flat_specificity_support, true);
    assert.equal(audit.environment.has_hill_specificity_support, true);
    assert.equal(audit.environment.surface_match_quality, "partial");
  });

  it("assigns physiology quality as none, partial, or useful", async () => {
    const none = await buildAudit();
    const partial = await buildAudit({
      profile: {
        max_heart_rate: 190,
      },
    });
    const threshold = await buildAudit({
      profile: {
        threshold_pace_sec_per_km: 330,
      },
    });
    const zones = await buildAudit({
      profile: {
        hr_zone_1_min: 100,
        hr_zone_1_max: 120,
        hr_zone_2_min: 121,
        hr_zone_2_max: 140,
        hr_zone_3_min: 141,
        hr_zone_3_max: 160,
        hr_zone_4_min: 161,
        hr_zone_4_max: 175,
        hr_zone_5_min: 176,
        hr_zone_5_max: 190,
      },
    });

    assert.equal(none.audit.physiology.physiology_data_quality, "none");
    assert.equal(partial.audit.physiology.physiology_data_quality, "partial");
    assert.equal(threshold.audit.physiology.physiology_data_quality, "useful");
    assert.equal(zones.audit.physiology.has_hr_zones, true);
    assert.equal(zones.audit.physiology.physiology_data_quality, "useful");
  });

  it("summarizes historical race results and ignores future results", async () => {
    const { audit } = await buildAudit({
      raceResults: [
        raceResult({
          id: "result-5k-fast",
          distance: "5k",
          finish_time_seconds: 1200,
          race_date: "2026-05-01",
        }),
        raceResult({
          id: "result-5k-slow",
          distance: "5k",
          finish_time_seconds: 1300,
          race_date: "2026-05-20",
        }),
        raceResult({
          id: "result-marathon",
          distance: "marathon",
          finish_time_seconds: 15000,
          race_date: "2026-04-10",
        }),
        raceResult({
          id: "future",
          distance: "marathon",
          finish_time_seconds: 14000,
          race_date: "2026-12-01",
        }),
      ],
    });

    assert.equal(audit.historical_results.result_count, 3);
    assert.equal(audit.historical_results.latest_result_date, "2026-05-20");
    assert.equal(audit.historical_results.best_5k_result.id, "result-5k-fast");
    assert.equal(
      audit.historical_results.most_recent_same_distance_result.id,
      "result-marathon",
    );
    assert.equal(
      codes(audit.warnings).includes("future_historical_result_ignored"),
      true,
    );
  });

  it("includes Block 7 and Block 8 snapshot summaries", async () => {
    const { audit } = await buildAudit();

    assert.equal(audit.training_load.total_runs_8w, 28);
    assert.equal(audit.training_load.average_weekly_km, 35.3);
    assert.equal(audit.training_load.recent_ramp_category, "stable");
    assert.equal(audit.performance.performance_confidence, "medium");
    assert.equal(audit.performance.hr_activity_count, 19);
    assert.equal(audit.performance.current_marathon_estimate, 15400);
  });

  it("works when Block 7 and Block 8 snapshots are missing", async () => {
    const { audit } = await buildAudit({
      loadSnapshot: null,
      performanceSnapshot: null,
      historyStatus: {
        last_refreshed_at: null,
        recent_run_count: 0,
      },
    });

    assert.equal(audit.training_load.data_quality, "none");
    assert.equal(audit.training_load.average_weekly_km, null);
    assert.equal(audit.performance.performance_confidence, "none");
    assert.equal(audit.performance.current_marathon_estimate, null);
  });

  it("assigns minimal, basic, good, and strong input quality", async () => {
    const minimal = await buildAudit({
      loadSnapshot: null,
      performanceSnapshot: null,
    });
    const basic = await buildAudit({
      loadSnapshot: trainingLoadSnapshot({
        aggregate_metrics_json: {
          data_quality: "low",
        },
      }),
      performanceSnapshot: null,
    });
    const good = await buildAudit({
      loadSnapshot: trainingLoadSnapshot({
        aggregate_metrics_json: {
          data_quality: "medium",
        },
      }),
      performanceSnapshot: performanceSnapshot({
        confidence: "low",
      }),
    });
    const strong = await buildAudit({
      profile: {
        threshold_pace_sec_per_km: 330,
      },
    });

    assert.equal(minimal.audit.data_quality.overall_input_quality, "minimal");
    assert.equal(basic.audit.data_quality.overall_input_quality, "basic");
    assert.equal(good.audit.data_quality.overall_input_quality, "good");
    assert.equal(strong.audit.data_quality.overall_input_quality, "strong");
  });

  it("refreshes Strava, recalculates snapshots, and returns refresh counts", async () => {
    const { audit, calls } = await buildAudit({
      refreshStrava: true,
    });

    assert.equal(calls.refresh, 1);
    assert.equal(calls.calculateLoad, 1);
    assert.equal(calls.saveLoad, 1);
    assert.equal(calls.calculatePerformance, 1);
    assert.equal(calls.savePerformance, 1);
    assert.equal(audit.strava_raw_history.fetched_summary_count, 30);
    assert.equal(audit.strava_raw_history.streams_failed_count, 1);
  });

  it("keeps refresh failures nonfatal", async () => {
    const { audit } = await buildAudit({
      refreshStrava: true,
      refreshError: "Strava API unavailable",
    });

    assert.equal(audit.readiness_status, "ready_with_warnings");
    assert.equal(codes(audit.warnings).includes("strava_refresh_failed"), true);
  });
});
