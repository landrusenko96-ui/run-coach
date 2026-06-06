import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  evaluatePlanGoalAdjustment,
  generateTrainingPlan,
} from "../lib/training/planGenerator.ts";

const baseProfile = {
  id: "profile-1",
  user_id: "user-1",
  username: "runner",
  display_name: "Runner",
  birth_year: 1990,
  sex: "prefer_not_to_say",
  height_cm: null,
  weight_kg: null,
  current_weekly_mileage_km: 35,
  longest_recent_run_km: 18,
  easy_pace_sec_per_km: 360,
  threshold_pace_sec_per_km: 315,
  max_heart_rate: null,
  resting_heart_rate: null,
  lactate_threshold_heart_rate: null,
  aerobic_threshold_heart_rate: null,
  user_hr_zones: null,
  aerobic_threshold_pace_sec_per_km: null,
  threshold_power_watts: null,
  critical_power_watts: null,
  easy_power_min_watts: null,
  easy_power_max_watts: null,
  user_power_zones: null,
  vo2max: null,
  vo2max_source: null,
  zones_source_priority: null,
  physiology_updated_at: null,
  available_training_days: ["monday", "wednesday", "saturday"],
  running_days_per_week: 3,
  preferred_long_run_day: "saturday",
  terrain_available: ["flat"],
  training_aggressiveness: "moderate",
  injury_notes: null,
  maximum_weekday_session_duration_min: null,
  maximum_weekend_session_duration_min: null,
  running_experience_level: null,
  previous_half_marathon_history: null,
  previous_marathon_history: null,
  current_pain_or_injury: false,
  serious_recent_injury: false,
  injury_risk_notes: null,
  preferred_rest_day: null,
  preferred_workout_days: [],
  cross_training_available: false,
  double_run_willingness: false,
  typical_surface: null,
  typical_elevation_profile: null,
  manual_six_week_history: null,
  manual_six_week_history_updated_at: null,
  created_at: "2026-05-04T00:00:00.000Z",
  updated_at: "2026-05-04T00:00:00.000Z",
};

const baseRaceGoal = {
  id: "goal-1",
  user_id: "user-1",
  profile_id: "profile-1",
  race_name: "Spring Marathon",
  race_date: "2030-10-20",
  distance: "marathon",
  target_finish_time_sec: 14400,
  target_priority: "finish",
  race_priority: "casual",
  goal_flexibility: "finish_only",
  race_course_profile: null,
  course_elevation_notes: null,
  expected_weather_notes: null,
  is_active: true,
  created_at: "2026-05-04T00:00:00.000Z",
  updated_at: "2026-05-04T00:00:00.000Z",
};

const dbSafeWorkoutTypes = new Set(["easy", "long_run", "rest"]);

function makeProfile(overrides = {}) {
  return {
    ...baseProfile,
    ...overrides,
  };
}

function makeRaceGoal(overrides = {}) {
  return {
    ...baseRaceGoal,
    ...overrides,
  };
}

function runWorkouts(generatedPlan) {
  return generatedPlan.plannedWorkouts.filter(
    (workout) => workout.workout_type !== "rest",
  );
}

describe("generateTrainingPlan v2 skeleton", () => {
  it("returns a route-compatible v2 skeleton plan", () => {
    const generatedPlan = generateTrainingPlan(baseProfile, baseRaceGoal, {
      startDate: "2030-10-07",
    });
    const { trainingPlan } = generatedPlan;

    assert.equal(trainingPlan.generator_version, "rule_based_v2_skeleton");
    assert.equal(trainingPlan.generated_by, "rule_based_v2_skeleton");
    assert.equal(trainingPlan.profile_id, baseProfile.id);
    assert.equal(trainingPlan.race_goal_id, baseRaceGoal.id);
    assert.equal(trainingPlan.status, "paused");
    assert.equal(trainingPlan.start_date, "2030-10-07");
    assert.equal(trainingPlan.end_date, baseRaceGoal.race_date);
    assert.equal(trainingPlan.total_weeks, 2);
    assert.equal(generatedPlan.plannedWorkouts.length, 14);
    assert.ok(trainingPlan.assumptions.length > 0);
    assert.ok(trainingPlan.warnings.length > 0);
    assert.deepEqual(
      trainingPlan.generation_assumptions,
      trainingPlan.assumptions,
    );
    assert.deepEqual(trainingPlan.generation_warnings, trainingPlan.warnings);
    assert.ok(Array.isArray(trainingPlan.phase_summaries));
    assert.equal(trainingPlan.weekly_summaries.length, trainingPlan.total_weeks);
    assert.notEqual(trainingPlan.peak_summary, null);
    assert.equal(trainingPlan.taper_summary, null);
    assert.equal(trainingPlan.feasibility_rating, null);
    assert.equal(trainingPlan.fitness_confidence, null);
    assert.equal(trainingPlan.fitness_anchor_summary, null);
    assert.equal(trainingPlan.aerobic_efficiency_summary, null);
    assert.equal(trainingPlan.goal_readiness_summary, null);
  });

  it("uses only DB-safe placeholder workout types", () => {
    const generatedPlan = generateTrainingPlan(baseProfile, baseRaceGoal, {
      startDate: "2030-10-07",
    });

    for (const workout of generatedPlan.plannedWorkouts) {
      assert.ok(
        dbSafeWorkoutTypes.has(workout.workout_type),
        `${workout.workout_type} should be DB-safe for v2 skeleton`,
      );
      assert.equal(workout.profile_id, baseProfile.id);
      assert.equal(workout.race_goal_id, baseRaceGoal.id);
      assert.equal(workout.status, "planned");
    }
  });

  it("respects available running days and preferred long-run day", () => {
    const generatedPlan = generateTrainingPlan(baseProfile, baseRaceGoal, {
      startDate: "2030-10-07",
    });
    const nonRaceRuns = runWorkouts(generatedPlan).filter(
      (workout) => workout.workout_date !== baseRaceGoal.race_date,
    );

    assert.ok(nonRaceRuns.length > 0);
    assert.ok(
      nonRaceRuns.every((workout) =>
        baseProfile.available_training_days.includes(workout.day_label),
      ),
    );
    assert.ok(
      nonRaceRuns
        .filter((workout) => workout.day_label === baseProfile.preferred_long_run_day)
        .every((workout) => workout.workout_type === "long_run"),
    );
  });

  it("creates export-safe structured workout v1 documents when easy pace exists", () => {
    const generatedPlan = generateTrainingPlan(baseProfile, baseRaceGoal, {
      startDate: "2030-10-07",
    });

    for (const workout of runWorkouts(generatedPlan)) {
      assert.notEqual(workout.structured_workout, null);
      assert.equal(workout.structured_workout.version, 1);
      assert.equal(workout.structured_workout.sport, "Run");
      assert.equal(workout.structured_workout.exportSafe, true);
      assert.deepEqual(workout.structured_workout.exportWarnings, []);
      assert.ok(workout.structured_workout.steps.length > 0);
    }
  });

  it("keeps rest rows non-exportable and free of run targets", () => {
    const generatedPlan = generateTrainingPlan(baseProfile, baseRaceGoal, {
      startDate: "2030-10-07",
    });
    const restWorkouts = generatedPlan.plannedWorkouts.filter(
      (workout) => workout.workout_type === "rest",
    );

    assert.ok(restWorkouts.length > 0);

    for (const workout of restWorkouts) {
      assert.equal(workout.distance_km, null);
      assert.equal(workout.duration_min, null);
      assert.equal(workout.target_pace_min_sec_per_km, null);
      assert.equal(workout.target_pace_max_sec_per_km, null);
      assert.equal(workout.terrain, null);
      assert.equal(workout.structured_workout, null);
    }
  });

  it("omits structured workout documents when easy pace is unavailable", () => {
    const generatedPlan = generateTrainingPlan(
      makeProfile({ easy_pace_sec_per_km: null }),
      baseRaceGoal,
      { startDate: "2030-10-07" },
    );

    assert.ok(
      generatedPlan.trainingPlan.warnings.some((warning) =>
        warning.includes("Easy pace is missing"),
      ),
    );

    for (const workout of runWorkouts(generatedPlan)) {
      assert.equal(workout.target_pace_min_sec_per_km, null);
      assert.equal(workout.target_pace_max_sec_per_km, null);
      assert.equal(workout.structured_workout, null);
    }
  });

  it("keeps the goal adjustment contract but does not run v1 readiness logic", () => {
    const suggestion = evaluatePlanGoalAdjustment(baseProfile, baseRaceGoal, {
      startDate: "2030-10-07",
    });

    assert.equal(suggestion, null);
  });

  it("still validates unsupported race distances", () => {
    assert.throws(
      () =>
        generateTrainingPlan(
          baseProfile,
          makeRaceGoal({ distance: "10k" }),
          { startDate: "2030-10-07" },
        ),
      /only supports marathon and half marathon/,
    );
  });

  it("accepts historical race results without using them for skeleton decisions", () => {
    const generatedPlan = generateTrainingPlan(baseProfile, baseRaceGoal, {
      startDate: "2030-10-07",
      historicalRaceResults: [
        {
          id: "race-result-1",
          user_id: "user-1",
          profile_id: "profile-1",
          distance: "marathon",
          finish_time_seconds: 14400,
          race_date: "2029-10-20",
          source: "manual",
          created_at: "2030-01-01T00:00:00.000Z",
          updated_at: "2030-01-01T00:00:00.000Z",
        },
        {
          id: "race-result-2",
          user_id: "user-1",
          profile_id: "profile-1",
          distance: "10k",
          finish_time_seconds: 3000,
          race_date: "2029-05-01",
          source: "manual",
          created_at: "2030-01-01T00:00:00.000Z",
          updated_at: "2030-01-01T00:00:00.000Z",
        },
      ],
    });

    assert.equal(generatedPlan.trainingPlan.generator_version, "rule_based_v2_skeleton");
    assert.ok(
      generatedPlan.trainingPlan.assumptions.some((assumption) =>
        assumption.includes("Historical race results were accepted"),
      ),
    );
    assert.ok(
      generatedPlan.plannedWorkouts.every((workout) =>
        dbSafeWorkoutTypes.has(workout.workout_type),
      ),
    );
  });
});
