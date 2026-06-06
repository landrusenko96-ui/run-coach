import { getEffectiveRunningDaysPerWeek } from "../runningDays.ts";
import { getLocalDateText } from "../planStart.ts";
import { buildStructuredWorkout } from "../structuredWorkout.ts";
import {
  analyzeTrainingEvidence,
  type TrainingEvidence,
} from "../trainingEvidence.ts";
import {
  getRoleForSubtype,
  getStressForSubtype,
  getTitleForSubtype,
  getWorkoutTypeForSubtype,
  resolveWorkoutPrescription,
  type PlanWorkoutSubtype,
  type WorkoutLibraryRole,
  type WorkoutLibraryStress,
  type WorkoutLibraryVariables,
} from "../workoutLibrary.ts";
import {
  summarizePlanIntensity,
  summarizeWeeklyIntensity,
  type WeeklyIntensitySummary,
} from "../loadRisk.ts";
import {
  buildAdvancedWorkoutTargets,
  type AdvancedWorkoutTargets,
} from "../physiology.ts";
import type {
  GeneratedPlannedWorkout,
  GeneratedTrainingPlan,
  LoggedWorkout,
  PlanGenerationAerobicEfficiencySummary,
  PlanGenerationDecisionTrace,
  PlanGenerationFeasibilityRating,
  PlanGenerationFitnessAnchorSummary,
  PlanGenerationFitnessConfidence,
  PlanGenerationGoalOverrideAction,
  PlanGenerationGoalPaceStrategy,
  PlanGenerationGoalReadinessRating,
  PlanGenerationGoalReadinessSummary,
  PlanGenerationHistoricalCapabilityTrace,
  PlanGenerationPeakSummary,
  PlanGenerationPhaseLabel,
  PlanGenerationPhaseSummary,
  PlanGenerationTaperSummary,
  PlanGoalAdjustmentSuggestion,
  RaceDistance,
  RaceGoal,
  RecentTrainingWeekInput,
  RunnerProfile,
  RunningDaysPerWeek,
  StructuredWorkout,
  TerrainAvailable,
  TrainingAggressiveness,
  TrainingDay,
  WorkoutType,
} from "@/types/training";
import type { StravaActivityEvidence } from "../../strava/activityEvidence.ts";

type PlanGeneratorOptions = {
  startDate?: string;
  recentHistory?: RecentTrainingWeekInput[];
  recentHistoryWorkouts?: LoggedWorkout[];
  stravaActivityEvidence?: StravaActivityEvidence[];
  recentHistoryEvidenceWarnings?: string[];
  goalAdjustmentSuggestion?: PlanGoalAdjustmentSuggestion | null;
  goalOverrideAction?: PlanGenerationGoalOverrideAction;
};

type LegacyRunnerProfile = RunnerProfile & {
  injury_notes?: string | null;
  injury_risk_notes?: string | null;
  previous_half_marathon_history?: string | null;
  previous_marathon_history?: string | null;
};

type PlanMode = "relaxed" | "moderate" | "aggressive" | "very_aggressive";

type RacePriority = "A" | "B" | "casual";

type GoalFlexibility = "fixed" | "flexible" | "finish_only";

type FitnessConfidence = PlanGenerationFitnessConfidence;

type GoalFeasibilityRating = PlanGenerationFeasibilityRating;

type VolumeCategory =
  | "low_base"
  | "developing"
  | "intermediate"
  | "strong_hobby"
  | "advanced_hobby";

type FrequencyCategory =
  | "minimal"
  | "basic_structured"
  | "standard_performance"
  | "advanced_hobby";

type PhaseLabel = PlanGenerationPhaseLabel;

type GoalProfile = {
  raceType: RaceDistance;
  raceDate: string;
  targetFinishTimeSec: number | null;
  racePriority: RacePriority;
  goalFlexibility: GoalFlexibility;
  planMode: PlanMode;
};

type AvailabilityProfile = {
  availableRunsPerWeek: RunningDaysPerWeek;
  maximumTrainingDaysPerWeek: number;
  availableTrainingDays: TrainingDay[];
  selectedRunningDays: TrainingDay[];
  preferredLongRunDay: TrainingDay | null;
  preferredRestDay: TrainingDay | null;
  preferredWorkoutDays: TrainingDay[];
  longRunDay: TrainingDay;
  unavailableDays: TrainingDay[];
  maximumWeekdaySessionDurationMin: number | null;
  maximumWeekendSessionDurationMin: number | null;
  crossTrainingAvailable: boolean;
  doubleRunWillingness: boolean;
};

type AthleteProfile = {
  age: number | null;
  sex: RunnerProfile["sex"];
  heightCm: number | null;
  weightKg: number | null;
  easyPaceSecPerKm: number | null;
  thresholdPaceSecPerKm: number | null;
  vo2max: number | null;
  advancedTargets: AdvancedWorkoutTargets;
  runningExperienceLevel: RunnerProfile["running_experience_level"];
  injurySignal: "none" | "note" | "current_or_serious";
};

type EnvironmentProfile = {
  terrainAvailable: TerrainAvailable[];
  flatRoutesAvailable: boolean;
  hillsAvailable: boolean;
  treadmillAvailable: boolean;
  trailAccess: boolean;
  raceCourseProfile: RaceGoal["race_course_profile"];
  raceCourseNotes: string | null;
  expectedWeatherNotes: string | null;
  raceCourseProfileKnown: boolean;
  raceCourseLooksFlat: boolean;
  raceCourseLooksRolling: boolean;
  raceCourseLooksHilly: boolean;
  weatherCaution: boolean;
  effortTargetBias: boolean;
};

type RecentTrainingHistory = TrainingEvidence;

type DerivedMetrics = {
  volumeCategory: VolumeCategory;
  frequencyCategory: FrequencyCategory;
  startLoadKm: number;
  peakLoadKm: number;
  easySecPerKm: number;
  thresholdSecPerKm: number;
  currentRacePaceSecPerKm: number;
  currentRacePaceBreakdown: CurrentRacePaceBreakdown;
  goalRacePaceSecPerKm: number | null;
  bridgeRacePaceSecPerKm: number;
  feasibilityRating: GoalFeasibilityRating;
  fitnessConfidence: FitnessConfidence;
  fitnessAnchorSummary: PlanGenerationFitnessAnchorSummary | null;
  aerobicEfficiencySummary: PlanGenerationAerobicEfficiencySummary;
  taperWeeks: number;
  cutbackIntervalWeeks: number;
  weeklyIncreaseCap: number;
  initialLongRunKm: number;
  peakLongRunKm: number;
};

type HistoricalRaceCapability = {
  distance: RaceDistance;
  sourceField: "previous_marathon_history" | "previous_half_marathon_history";
  finishTimeSec: number;
  year: number | null;
  ageMonths: number | null;
};

type CurrentRacePaceBreakdown = {
  baseMultiplier: number;
  durabilityPenalty: number;
  frequencyPenalty: number;
  sourcePenalty: number;
  shortAnchorPenalty: number;
  longRunSharePenalty: number;
  evidencePenalty: number;
  durabilityEvidencePenalty: number;
  rawCurrentRacePaceSecPerKm: number;
  currentRacePaceSecPerKm: number;
  historicalCapApplied: boolean;
  historicalCapPaceSecPerKm: number | null;
  historicalCapReason: string | null;
  historicalCapabilityTrace: PlanGenerationHistoricalCapabilityTrace | null;
};

type NormalizedPlanInput = {
  profileId: string;
  raceGoalId: string;
  goal: GoalProfile;
  availability: AvailabilityProfile;
  athlete: AthleteProfile;
  environment: EnvironmentProfile;
  history: RecentTrainingHistory;
  historicalCapability: HistoricalRaceCapability | null;
  goalOverrideAction: PlanGenerationGoalOverrideAction;
  profileSnapshot: PlanGenerationDecisionTrace["profile_snapshot"];
  assumptions: string[];
  warnings: string[];
};

type WeekPlan = {
  weekNumber: number;
  phase: PhaseLabel;
  volumeKm: number;
  longRunKm: number;
  isCutback: boolean;
  isTaper: boolean;
  isRaceWeek: boolean;
};

type PlannedDay = {
  date: Date;
  dateText: string;
  dayLabel: TrainingDay;
  weekNumber: number;
};

type WorkoutPrescription = PlannedDay & {
  subtype: PlanWorkoutSubtype;
  role: WorkoutLibraryRole;
  stress: WorkoutLibraryStress;
  workoutType: WorkoutType;
  title: string;
  description: string;
  distanceKm: number | null;
  durationMin: number | null;
  targetPaceMinSecPerKm: number | null;
  targetPaceMaxSecPerKm: number | null;
  targetHrZone: string | null;
  terrain: TerrainAvailable | null;
  purpose: string;
  instructions: string;
  structuredWorkout: StructuredWorkout | null;
  variables: WorkoutLibraryVariables;
};

type WeekWorkoutDraft = {
  day: PlannedDay;
  workoutType: WorkoutType;
  subtype: PlanWorkoutSubtype;
  role: WorkoutLibraryRole;
  stress: WorkoutLibraryStress;
  title: string;
};

type ResolvedWorkoutDraft = {
  draft: WeekWorkoutDraft;
  prescription: WorkoutPrescription;
};

type PlanIntensityAudit = {
  weeklySummaries: WeeklyIntensitySummary[];
  planSummary: ReturnType<typeof summarizePlanIntensity>;
};

type GoalReadinessCounts = {
  thresholdWorkoutCount: number;
  racePaceWorkoutCount: number;
  raceSpecificLongRunCount: number;
  mediumLongWorkoutCount: number;
  terrainSpecificWorkoutCount: number;
  taperWeekCount: number;
};

const dayOrder: TrainingDay[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

const fallbackTrainingDaysByCount: Record<RunningDaysPerWeek, TrainingDay[]> = {
  2: ["tuesday", "saturday"],
  3: ["tuesday", "thursday", "saturday"],
  4: ["monday", "wednesday", "friday", "saturday"],
  5: ["monday", "tuesday", "wednesday", "friday", "saturday"],
  6: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"],
};

const defaultTerrain: TerrainAvailable[] = ["flat", "treadmill"];

const distanceKmByRace: Record<RaceDistance, number> = {
  marathon: 42.2,
  half_marathon: 21.1,
};

const runWorkoutTypes = new Set<WorkoutType>([
  "calibration",
  "easy",
  "long_run",
  "tempo",
  "interval",
  "marathon_pace",
  "recovery",
]);

export function generateTrainingPlan(
  runnerProfile: LegacyRunnerProfile,
  raceGoal: RaceGoal,
  options: PlanGeneratorOptions = {},
): GeneratedTrainingPlan {
  if (raceGoal.distance !== "marathon" && raceGoal.distance !== "half_marathon") {
    throw new Error("Plan Generator v1 only supports marathon and half marathon goals.");
  }

  const startDateText = options.startDate ?? getLocalDateText();
  validateGeneratorDates({
    startDateText,
    raceDateText: raceGoal.race_date,
  });

  const startDate = parseDateOnly(startDateText);
  const raceDate = parseDateOnly(raceGoal.race_date);
  const totalWeeks = Math.max(1, Math.ceil((daysBetween(startDate, raceDate) + 1) / 7));
  const normalizedInput = normalizePlanInput({
    runnerProfile,
    raceGoal,
    startDate,
    recentHistory: options.recentHistory,
    recentHistoryWorkouts: options.recentHistoryWorkouts,
    stravaActivityEvidence: options.stravaActivityEvidence,
    recentHistoryEvidenceWarnings: options.recentHistoryEvidenceWarnings,
    goalAdjustmentSuggestion: options.goalAdjustmentSuggestion ?? null,
    goalOverrideAction: options.goalOverrideAction ?? "none",
  });
  const derivedMetrics = deriveMetrics({
    input: normalizedInput,
    totalWeeks,
  });
  const weekPlans = buildWeekPlans({
    totalWeeks,
    raceDistance: normalizedInput.goal.raceType,
    planMode: normalizedInput.goal.planMode,
    metrics: derivedMetrics,
  });
  const plannedDays = buildPlannedDays(startDate, raceDate);
  const prescriptionBuild = buildWorkoutPrescriptions({
    input: normalizedInput,
    metrics: derivedMetrics,
    weekPlans,
    plannedDays,
  });
  const plannedWorkouts = prescriptionBuild.prescriptions.map((prescription) =>
    buildGeneratedWorkout({
      prescription,
      profileId: normalizedInput.profileId,
      raceGoalId: normalizedInput.raceGoalId,
    }),
  );

  addPlanSummaryWarnings({
    input: normalizedInput,
    metrics: derivedMetrics,
    weekPlans,
    intensityAudit: prescriptionBuild.intensityAudit,
  });
  const generationMetadata = buildPlanGenerationMetadata({
    metrics: derivedMetrics,
    weekPlans,
    intensityAudit: prescriptionBuild.intensityAudit,
    goalReadinessSummary: prescriptionBuild.goalReadinessSummary,
    assumptions: normalizedInput.assumptions,
    warnings: normalizedInput.warnings,
  });

  return {
    trainingPlan: {
      profile_id: runnerProfile.id,
      race_goal_id: raceGoal.id,
      name: buildDefaultTrainingPlanName(raceGoal),
      status: "paused",
      start_date: formatDateOnly(startDate),
      end_date: raceGoal.race_date,
      total_weeks: totalWeeks,
      assumptions: normalizedInput.assumptions,
      warnings: normalizedInput.warnings,
      generator_version: generationMetadata.generator_version,
      feasibility_rating: generationMetadata.feasibility_rating,
      fitness_confidence: generationMetadata.fitness_confidence,
      generation_assumptions: generationMetadata.generation_assumptions,
      generation_warnings: generationMetadata.generation_warnings,
      phase_summaries: generationMetadata.phase_summaries,
      weekly_summaries: generationMetadata.weekly_summaries,
      peak_summary: generationMetadata.peak_summary,
      taper_summary: generationMetadata.taper_summary,
      fitness_anchor_summary: generationMetadata.fitness_anchor_summary,
      aerobic_efficiency_summary:
        generationMetadata.aerobic_efficiency_summary,
      goal_readiness_summary: generationMetadata.goal_readiness_summary,
      generated_by: "rule_based_v1",
    },
    plannedWorkouts,
  };
}

export function evaluatePlanGoalAdjustment(
  runnerProfile: LegacyRunnerProfile,
  raceGoal: RaceGoal,
  options: Omit<PlanGeneratorOptions, "goalAdjustmentSuggestion"> = {},
): PlanGoalAdjustmentSuggestion | null {
  if (raceGoal.distance !== "marathon" && raceGoal.distance !== "half_marathon") {
    throw new Error("Plan Generator v1 only supports marathon and half marathon goals.");
  }

  const startDateText = options.startDate ?? getLocalDateText();
  validateGeneratorDates({
    startDateText,
    raceDateText: raceGoal.race_date,
  });

  const startDate = parseDateOnly(startDateText);
  const raceDate = parseDateOnly(raceGoal.race_date);
  const totalWeeks = Math.max(1, Math.ceil((daysBetween(startDate, raceDate) + 1) / 7));
  const normalizedInput = normalizePlanInput({
    runnerProfile,
    raceGoal,
    startDate,
    recentHistory: options.recentHistory,
    recentHistoryWorkouts: options.recentHistoryWorkouts,
    stravaActivityEvidence: options.stravaActivityEvidence,
    recentHistoryEvidenceWarnings: options.recentHistoryEvidenceWarnings,
    goalAdjustmentSuggestion: null,
    goalOverrideAction: "none",
  });
  const metrics = deriveMetrics({
    input: normalizedInput,
    totalWeeks,
  });

  return buildGoalAdjustmentSuggestion({
    input: normalizedInput,
    metrics,
  });
}

function normalizePlanInput(input: {
  runnerProfile: LegacyRunnerProfile;
  raceGoal: RaceGoal;
  startDate: Date;
  recentHistory?: RecentTrainingWeekInput[];
  recentHistoryWorkouts?: LoggedWorkout[];
  stravaActivityEvidence?: StravaActivityEvidence[];
  recentHistoryEvidenceWarnings?: string[];
  goalAdjustmentSuggestion: PlanGoalAdjustmentSuggestion | null;
  goalOverrideAction: PlanGenerationGoalOverrideAction;
}): NormalizedPlanInput {
  const assumptions: string[] = [];
  const warnings: string[] = [];
  const planMode = getPlanMode(input.runnerProfile.training_aggressiveness);
  const effectiveRunningDaysPerWeek = getEffectiveRunningDaysPerWeek(
    input.runnerProfile,
  );
  const availableTrainingDays = getAvailableTrainingDays(
    input.runnerProfile,
    effectiveRunningDaysPerWeek,
    assumptions,
    warnings,
  );
  const selectedRunningDays = selectRunningDaysForPlan({
    availableTrainingDays,
    runningDaysPerWeek: effectiveRunningDaysPerWeek,
    preferredLongRunDay: input.runnerProfile.preferred_long_run_day,
    preferredRestDay: input.runnerProfile.preferred_rest_day,
    assumptions,
  });
  const longRunDay = getLongRunDay(
    input.runnerProfile,
    selectedRunningDays,
    assumptions,
  );
  const terrainAvailable = getTerrainAvailable(input.runnerProfile, assumptions);
  const athlete = buildAthleteProfile(
    input.runnerProfile,
    input.startDate,
    assumptions,
    warnings,
  );
  const historicalCapability = getBestHistoricalRaceCapability({
    runnerProfile: input.runnerProfile,
    raceGoal: input.raceGoal,
    startDate: input.startDate,
  });
  let normalizedPlanMode = planMode;

  if (
    athlete.injurySignal === "current_or_serious" &&
    isAggressivePlanMode(normalizedPlanMode)
  ) {
    normalizedPlanMode = "relaxed";
    warnings.push(
      "Injury notes look current or serious, so aggressive mode is blocked and the generated plan uses relaxed load progression.",
    );
  }

  if (
    !input.runnerProfile.maximum_weekday_session_duration_min &&
    !input.runnerProfile.maximum_weekend_session_duration_min
  ) {
    assumptions.push(
      "Maximum weekday and weekend session durations are missing, so session duration is treated as uncapped.",
    );
  }

  if (input.goalAdjustmentSuggestion) {
    assumptions.push(
      `The saved target time was not supported by current evidence, so this plan uses the confirmed suggested goal of ${formatFinishTime(input.goalAdjustmentSuggestion.suggestedTargetFinishTimeSec)}.`,
    );
    warnings.push(
      "The saved Race Goal record was not edited; this generated plan uses the confirmed adjusted target in its generation metadata.",
    );
  }

  if (input.goalOverrideAction === "keep_requested") {
    assumptions.push(
      "The requested target was kept after confirmation, so early race-pace decisions use bridge/current-fitness paces until the plan can safely support goal pace.",
    );
    warnings.push(
      "Requested-goal override was accepted; goal feasibility and readiness constraints should be reviewed before treating goal pace as currently proven.",
    );
  }

  const legacyRaceCourseNotes = input.raceGoal.course_elevation_notes ?? null;
  const legacyExpectedWeatherNotes =
    input.raceGoal.expected_weather_notes ?? null;

  return {
    profileId: input.runnerProfile.id,
    raceGoalId: input.raceGoal.id,
    goal: {
      raceType: input.raceGoal.distance,
      raceDate: input.raceGoal.race_date,
      targetFinishTimeSec:
        input.goalAdjustmentSuggestion?.suggestedTargetFinishTimeSec ??
        input.raceGoal.target_finish_time_sec,
      racePriority: getRacePriority(input.raceGoal),
      goalFlexibility: getGoalFlexibility(input.raceGoal),
      planMode: normalizedPlanMode,
    },
    availability: {
      availableRunsPerWeek: effectiveRunningDaysPerWeek,
      maximumTrainingDaysPerWeek: selectedRunningDays.length,
      availableTrainingDays,
      selectedRunningDays,
      preferredLongRunDay: input.runnerProfile.preferred_long_run_day,
      preferredRestDay: input.runnerProfile.preferred_rest_day,
      preferredWorkoutDays: sortTrainingDays(input.runnerProfile.preferred_workout_days),
      longRunDay,
      unavailableDays: dayOrder.filter((day) => !selectedRunningDays.includes(day)),
      maximumWeekdaySessionDurationMin:
        input.runnerProfile.maximum_weekday_session_duration_min,
      maximumWeekendSessionDurationMin:
        input.runnerProfile.maximum_weekend_session_duration_min,
      crossTrainingAvailable: input.runnerProfile.cross_training_available,
      doubleRunWillingness: input.runnerProfile.double_run_willingness,
    },
    athlete,
    historicalCapability,
    goalOverrideAction: input.goalOverrideAction,
    profileSnapshot: {
      race_type: input.raceGoal.distance,
      race_date: input.raceGoal.race_date,
      requested_target_finish_time_sec: input.raceGoal.target_finish_time_sec,
      selected_aggressiveness: input.runnerProfile.training_aggressiveness,
      available_run_days: selectedRunningDays,
      max_weekday_duration_min:
        input.runnerProfile.maximum_weekday_session_duration_min,
      max_weekend_duration_min:
        input.runnerProfile.maximum_weekend_session_duration_min,
      age: athlete.age,
      sex: input.runnerProfile.sex,
      height_cm: input.runnerProfile.height_cm,
      weight_kg: input.runnerProfile.weight_kg,
      saved_easy_pace_sec_per_km: input.runnerProfile.easy_pace_sec_per_km,
      saved_threshold_pace_sec_per_km:
        input.runnerProfile.threshold_pace_sec_per_km,
      max_heart_rate: input.runnerProfile.max_heart_rate,
      resting_heart_rate: input.runnerProfile.resting_heart_rate,
      lactate_threshold_heart_rate:
        input.runnerProfile.lactate_threshold_heart_rate,
      has_hr_zones: Boolean(input.runnerProfile.user_hr_zones?.length),
      has_power_zones: Boolean(input.runnerProfile.user_power_zones?.length),
      vo2max: input.runnerProfile.vo2max,
      current_pain_or_injury: input.runnerProfile.current_pain_or_injury,
      serious_recent_injury: input.runnerProfile.serious_recent_injury,
      previous_marathon_history_present: Boolean(
        input.runnerProfile.previous_marathon_history?.trim(),
      ),
      previous_half_marathon_history_present: Boolean(
        input.runnerProfile.previous_half_marathon_history?.trim(),
      ),
    },
    environment: {
      terrainAvailable,
      flatRoutesAvailable: terrainAvailable.includes("flat") || terrainAvailable.includes("track"),
      hillsAvailable: terrainAvailable.includes("hills"),
      treadmillAvailable: terrainAvailable.includes("treadmill"),
      trailAccess: terrainAvailable.includes("trails"),
      raceCourseProfile: input.raceGoal.race_course_profile,
      raceCourseNotes: legacyRaceCourseNotes,
      expectedWeatherNotes: legacyExpectedWeatherNotes,
      raceCourseProfileKnown:
        Boolean(input.raceGoal.race_course_profile) ||
        Boolean(legacyRaceCourseNotes?.trim()),
      raceCourseLooksFlat:
        input.raceGoal.race_course_profile === "flat" ||
        hasFlatSignal(legacyRaceCourseNotes),
      raceCourseLooksRolling: input.raceGoal.race_course_profile === "rolling",
      raceCourseLooksHilly:
        input.raceGoal.race_course_profile === "hilly" ||
        input.raceGoal.race_course_profile === "mountainous" ||
        input.raceGoal.race_course_profile === "rolling" ||
        hasHillSignal(legacyRaceCourseNotes),
      weatherCaution: hasWeatherCautionSignal(legacyExpectedWeatherNotes),
      effortTargetBias:
        (!terrainAvailable.includes("flat") &&
          !terrainAvailable.includes("track") &&
          !terrainAvailable.includes("treadmill")) ||
        terrainAvailable.includes("trails") ||
        input.raceGoal.race_course_profile === "hilly" ||
        input.raceGoal.race_course_profile === "mountainous" ||
        input.raceGoal.race_course_profile === "rolling" ||
        hasWeatherCautionSignal(legacyExpectedWeatherNotes),
    },
    history: buildRecentTrainingHistory({
      runnerProfile: input.runnerProfile,
      raceGoal: input.raceGoal,
      runningDaysPerWeek: selectedRunningDays.length,
      recentHistory: input.recentHistory,
      recentHistoryWorkouts: input.recentHistoryWorkouts,
      stravaActivityEvidence: input.stravaActivityEvidence,
      evidenceWarnings: input.recentHistoryEvidenceWarnings,
      assumptions,
      warnings,
    }),
    assumptions,
    warnings,
  };
}

function getBestHistoricalRaceCapability(input: {
  runnerProfile: LegacyRunnerProfile;
  raceGoal: RaceGoal;
  startDate: Date;
}): HistoricalRaceCapability | null {
  const candidates = [
    parseHistoricalRaceCapability({
      text: input.runnerProfile.previous_marathon_history ?? null,
      distance: "marathon",
      sourceField: "previous_marathon_history",
      startDate: input.startDate,
    }),
    parseHistoricalRaceCapability({
      text: input.runnerProfile.previous_half_marathon_history ?? null,
      distance: "half_marathon",
      sourceField: "previous_half_marathon_history",
      startDate: input.startDate,
    }),
  ].filter((candidate): candidate is HistoricalRaceCapability => candidate !== null);
  const sameDistanceCandidates = candidates.filter(
    (candidate) => candidate.distance === input.raceGoal.distance,
  );
  const relevantCandidates =
    sameDistanceCandidates.length > 0 ? sameDistanceCandidates : candidates;

  return relevantCandidates.reduce<HistoricalRaceCapability | null>(
    (best, candidate) =>
      best === null || candidate.finishTimeSec < best.finishTimeSec
        ? candidate
        : best,
    null,
  );
}

function parseHistoricalRaceCapability(input: {
  text: string | null;
  distance: RaceDistance;
  sourceField: HistoricalRaceCapability["sourceField"];
  startDate: Date;
}): HistoricalRaceCapability | null {
  const text = input.text?.trim();

  if (!text) {
    return null;
  }

  const finishTimeSec = getFastestPlausibleHistoricalFinishTimeSec(
    text,
    input.distance,
  );

  if (finishTimeSec === null) {
    return null;
  }

  const year = getHistoricalRaceYear(text);
  const ageMonths =
    year !== null ? Math.max(0, (input.startDate.getFullYear() - year) * 12) : null;

  return {
    distance: input.distance,
    sourceField: input.sourceField,
    finishTimeSec,
    year,
    ageMonths,
  };
}

function getFastestPlausibleHistoricalFinishTimeSec(
  text: string,
  distance: RaceDistance,
): number | null {
  const candidates: number[] = [];
  const colonTimePattern = /\b([1-8]):([0-5]\d)(?::([0-5]\d))?\b/g;
  const hourTextPattern =
    /\b([1-8])\s*h(?:ours?)?\s*(\d{1,2})(?:\s*m(?:in(?:ute)?s?)?)?\s*(?:(\d{1,2})\s*s(?:ec(?:ond)?s?)?)?/gi;
  let match: RegExpExecArray | null;

  while ((match = colonTimePattern.exec(text)) !== null) {
    const hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = match[3] ? Number(match[3]) : 0;
    candidates.push(hours * 3600 + minutes * 60 + seconds);
  }

  while ((match = hourTextPattern.exec(text)) !== null) {
    const hours = Number(match[1]);
    const minutes = match[2] ? Number(match[2]) : 0;
    const seconds = match[3] ? Number(match[3]) : 0;
    candidates.push(hours * 3600 + minutes * 60 + seconds);
  }

  const plausibleCandidates = candidates.filter((finishTimeSec) =>
    isPlausibleHistoricalFinishTime(finishTimeSec, distance),
  );

  return plausibleCandidates.length > 0
    ? Math.min(...plausibleCandidates)
    : null;
}

function isPlausibleHistoricalFinishTime(
  finishTimeSec: number,
  distance: RaceDistance,
): boolean {
  if (distance === "marathon") {
    return finishTimeSec >= 2 * 3600 && finishTimeSec <= 8 * 3600;
  }

  return finishTimeSec >= 3600 && finishTimeSec <= 5 * 3600;
}

function getHistoricalRaceYear(text: string): number | null {
  const match = text.match(/\b(20\d{2}|19\d{2})\b/);

  return match ? Number(match[1]) : null;
}

function getPlanMode(
  trainingAggressiveness: TrainingAggressiveness | "conservative" | "balanced",
): PlanMode {
  if (trainingAggressiveness === "conservative") {
    return "relaxed";
  }

  if (trainingAggressiveness === "balanced") {
    return "moderate";
  }

  return trainingAggressiveness;
}

function isAggressivePlanMode(planMode: PlanMode): boolean {
  return planMode === "aggressive" || planMode === "very_aggressive";
}

function getRacePriority(raceGoal: RaceGoal): RacePriority {
  if (raceGoal.race_priority) {
    return raceGoal.race_priority;
  }

  if (raceGoal.target_priority === "aggressive") {
    return "A";
  }

  if (raceGoal.target_priority === "personal_best") {
    return "B";
  }

  return "casual";
}

function getGoalFlexibility(raceGoal: RaceGoal): GoalFlexibility {
  if (raceGoal.goal_flexibility) {
    return raceGoal.goal_flexibility;
  }

  if (raceGoal.target_finish_time_sec === null || raceGoal.target_priority === "finish") {
    return raceGoal.target_finish_time_sec === null ? "finish_only" : "flexible";
  }

  return raceGoal.target_priority === "aggressive" ? "fixed" : "flexible";
}

function buildAthleteProfile(
  runnerProfile: LegacyRunnerProfile,
  startDate: Date,
  assumptions: string[],
  warnings: string[],
): AthleteProfile {
  const age = runnerProfile.birth_year
    ? Math.max(0, startDate.getFullYear() - runnerProfile.birth_year)
    : null;
  const injurySignal =
    runnerProfile.current_pain_or_injury || runnerProfile.serious_recent_injury
      ? "current_or_serious"
      : getInjurySignal(
          [runnerProfile.injury_notes, runnerProfile.injury_risk_notes]
            .filter(Boolean)
            .join(" "),
        );

  if (injurySignal === "note") {
    warnings.push(
      "Injury notes are present, but they do not look like a clear current-pain signal. The plan adds caution without treating the runner as injured.",
    );
  }

  if (injurySignal === "current_or_serious") {
    warnings.push(
      "Injury notes mention current pain, serious injury, or a high-risk area. The plan uses conservative progression and avoids stacking stress.",
    );
  }

  const advancedTargets = buildAdvancedWorkoutTargets(runnerProfile);
  assumptions.push(...advancedTargets.assumptions);

  return {
    age,
    sex: runnerProfile.sex,
    heightCm: runnerProfile.height_cm,
    weightKg: runnerProfile.weight_kg,
    easyPaceSecPerKm: runnerProfile.easy_pace_sec_per_km,
    thresholdPaceSecPerKm: runnerProfile.threshold_pace_sec_per_km,
    vo2max: runnerProfile.vo2max,
    advancedTargets,
    runningExperienceLevel: runnerProfile.running_experience_level,
    injurySignal,
  };
}

function getInjurySignal(injuryNotes: string | null): AthleteProfile["injurySignal"] {
  if (!injuryNotes?.trim()) {
    return "none";
  }

  const normalizedNotes = injuryNotes.toLowerCase();
  const currentOrSeriousSignals = [
    "current pain",
    "pain while running",
    "hurts while running",
    "can't run",
    "cannot run",
    "injured now",
    "stress fracture",
    "fracture",
    "achilles",
    "plantar",
    "shin splint",
    "serious injury",
    "recent injury",
  ];

  return currentOrSeriousSignals.some((signal) => normalizedNotes.includes(signal))
    ? "current_or_serious"
    : "note";
}

function buildRecentTrainingHistory(input: {
  runnerProfile: RunnerProfile;
  raceGoal: RaceGoal;
  runningDaysPerWeek: number;
  recentHistory?: RecentTrainingWeekInput[];
  recentHistoryWorkouts?: LoggedWorkout[];
  stravaActivityEvidence?: StravaActivityEvidence[];
  evidenceWarnings?: string[];
  assumptions: string[];
  warnings: string[];
}): RecentTrainingHistory {
  const evidence = analyzeTrainingEvidence({
    runnerProfile: input.runnerProfile,
    raceGoal: input.raceGoal,
    selectedRunningDaysPerWeek: input.runningDaysPerWeek,
    recentHistory: input.recentHistory,
    recentHistoryWorkouts: input.recentHistoryWorkouts,
    stravaActivityEvidence: input.stravaActivityEvidence,
    evidenceWarnings: input.evidenceWarnings,
  });

  input.assumptions.push(...evidence.assumptions);
  input.warnings.push(...evidence.warnings);

  return evidence;
}

function deriveMetrics(input: {
  input: NormalizedPlanInput;
  totalWeeks: number;
}): DerivedMetrics {
  const volumeCategory = getVolumeCategory(
    input.input.goal.raceType,
    input.input.history.avgKm6w,
  );
  const frequencyCategory = getFrequencyCategory(
    input.input.availability.selectedRunningDays.length,
  );
  const easySecPerKm = getEasyPace(input.input);
  const thresholdSecPerKm = getThresholdPace(input.input, easySecPerKm);
  const raceProjectionFitnessConfidence =
    getFitnessConfidenceBeforeAerobicEfficiency(input.input.history);
  const currentRacePaceBreakdown = getCurrentRacePaceBreakdown({
    raceDistance: input.input.goal.raceType,
    thresholdSecPerKm,
    history: input.input.history,
    volumeCategory,
    frequencyCategory,
    fitnessConfidence: raceProjectionFitnessConfidence,
    historicalCapability: input.input.historicalCapability,
  });
  const currentRacePaceSecPerKm =
    currentRacePaceBreakdown.currentRacePaceSecPerKm;
  const goalRacePaceSecPerKm = input.input.goal.targetFinishTimeSec
    ? Math.round(
        input.input.goal.targetFinishTimeSec /
          distanceKmByRace[input.input.goal.raceType],
      )
    : null;
  const feasibilityRating = getGoalFeasibility({
    goalRacePaceSecPerKm,
    currentRacePaceSecPerKm,
    goalFlexibility: input.input.goal.goalFlexibility,
  });
  const fitnessConfidence = getFitnessConfidence(input.input);
  let startLoadKm = getStartLoadKm(input.input);
  let peakLoadKm = getPeakLoadKm({
    raceDistance: input.input.goal.raceType,
    planMode: input.input.goal.planMode,
    avgKm6w: input.input.history.avgKm6w,
    runDaysPerWeek: input.input.availability.selectedRunningDays.length,
    injurySignal: input.input.athlete.injurySignal,
    runningExperienceLevel: input.input.athlete.runningExperienceLevel,
    age: input.input.athlete.age,
    heightCm: input.input.athlete.heightCm,
    weightKg: input.input.athlete.weightKg,
    doubleRunWillingness: input.input.availability.doubleRunWillingness,
  });
  const weeklyDurationCapacityKm = getWeeklyDurationCapacityKm(input.input, easySecPerKm);

  if (weeklyDurationCapacityKm !== null && peakLoadKm > weeklyDurationCapacityKm) {
    input.input.warnings.push(
      `Max session duration limits reduce peak load from ${peakLoadKm} km/week to about ${weeklyDurationCapacityKm} km/week.`,
    );
    peakLoadKm = Math.max(
      input.input.goal.raceType === "marathon" ? 14 : 8,
      Math.round(weeklyDurationCapacityKm),
    );
    startLoadKm = Math.min(startLoadKm, Math.max(8, Math.round(peakLoadKm * 0.82)));
  }
  const cutbackIntervalWeeks = getCutbackIntervalWeeks({
    planMode: input.input.goal.planMode,
    age: input.input.athlete.age,
    injurySignal: input.input.athlete.injurySignal,
    runningExperienceLevel: input.input.athlete.runningExperienceLevel,
  });
  const taperWeeks = getTaperWeeks({
    raceDistance: input.input.goal.raceType,
    totalWeeks: input.totalWeeks,
    planMode: input.input.goal.planMode,
    volumeCategory,
    injurySignal: input.input.athlete.injurySignal,
  });
  const weeklyIncreaseCap = getWeeklyIncreaseCap({
    volumeCategory,
    planMode: input.input.goal.planMode,
    loadConsistency: input.input.history.loadConsistency,
    injurySignal: input.input.athlete.injurySignal,
    runningExperienceLevel: input.input.athlete.runningExperienceLevel,
    age: input.input.athlete.age,
    heightCm: input.input.athlete.heightCm,
    weightKg: input.input.athlete.weightKg,
    avgKm6w: input.input.history.avgKm6w,
    durabilityTrend: input.input.history.durabilityTrend,
    aerobicEfficiencySummary: input.input.history.aerobicEfficiencySummary,
  });
  const peakLongRunKm = getPeakLongRunKm({
    raceDistance: input.input.goal.raceType,
    volumeCategory,
    planMode: input.input.goal.planMode,
    peakLoadKm,
    easySecPerKm,
    longRunDayDurationCapMin: getSessionDurationCapMin(
      input.input.availability.longRunDay,
      input.input.availability,
    ),
    durabilityTrend: input.input.history.durabilityTrend,
  });
  const initialLongRunKm = getInitialLongRunKm({
    raceDistance: input.input.goal.raceType,
    planMode: input.input.goal.planMode,
    volumeCategory,
    startLoadKm,
    peakLongRunKm,
    longestRunKm6w: input.input.history.longestRunKm6w,
    durabilityTrend: input.input.history.durabilityTrend,
  });

  addDerivedMetricMessages({
    input: input.input,
    feasibilityRating,
    fitnessConfidence,
    currentRacePaceSecPerKm,
    currentRacePaceBreakdown,
    goalRacePaceSecPerKm,
    bridgeRacePaceSecPerKm: getBridgeRacePace(
      currentRacePaceSecPerKm,
      goalRacePaceSecPerKm,
      feasibilityRating,
    ),
    peakLoadKm,
    peakLongRunKm,
  });

  return {
    volumeCategory,
    frequencyCategory,
    startLoadKm,
    peakLoadKm,
    easySecPerKm,
    thresholdSecPerKm,
    currentRacePaceSecPerKm,
    currentRacePaceBreakdown,
    goalRacePaceSecPerKm,
    bridgeRacePaceSecPerKm: getBridgeRacePace(
      currentRacePaceSecPerKm,
      goalRacePaceSecPerKm,
      feasibilityRating,
    ),
    feasibilityRating,
    fitnessConfidence,
    fitnessAnchorSummary: input.input.history.fitnessAnchorSummary,
    aerobicEfficiencySummary: input.input.history.aerobicEfficiencySummary,
    taperWeeks,
    cutbackIntervalWeeks,
    weeklyIncreaseCap,
    initialLongRunKm,
    peakLongRunKm,
  };
}

function getEasyPace(input: NormalizedPlanInput): number {
  if (input.athlete.easyPaceSecPerKm !== null) {
    return input.athlete.easyPaceSecPerKm;
  }

  input.assumptions.push(
    "No easy pace was saved, so easy and long-run targets assume 6:30 per km.",
  );

  return 390;
}

function getThresholdPace(
  input: NormalizedPlanInput,
  easySecPerKm: number,
): number {
  if (input.athlete.thresholdPaceSecPerKm !== null) {
    return input.athlete.thresholdPaceSecPerKm;
  }

  if (input.history.thresholdEstimateSecPerKm !== null) {
    return input.history.thresholdEstimateSecPerKm;
  }

  const estimatedThresholdPace = Math.round(easySecPerKm * 0.88);

  input.assumptions.push(
    `No threshold pace was saved, so quality workout targets estimate threshold at ${formatPaceLabel(estimatedThresholdPace)} per km from easy pace.`,
  );

  return estimatedThresholdPace;
}

function getCurrentRacePaceBreakdown(input: {
  raceDistance: RaceDistance;
  thresholdSecPerKm: number;
  history: RecentTrainingHistory;
  volumeCategory: VolumeCategory;
  frequencyCategory: FrequencyCategory;
  fitnessConfidence: FitnessConfidence;
  historicalCapability: HistoricalRaceCapability | null;
}): CurrentRacePaceBreakdown {
  const baseMultiplier = input.raceDistance === "marathon" ? 1.18 : 1.08;
  const durabilityPenalty =
    input.raceDistance === "marathon"
      ? getMarathonDurabilityPenalty(input.history, input.volumeCategory)
      : getHalfMarathonDurabilityPenalty(input.history, input.volumeCategory);
  const frequencyPenalty =
    input.frequencyCategory === "minimal"
      ? 1.04
      : input.frequencyCategory === "basic_structured"
        ? 1.02
        : 1;
  const sourcePenalty = getFitnessAnchorSourcePenalty(input.history);
  const shortAnchorPenalty = getShortAnchorProjectionPenalty(input);
  const longRunSharePenalty =
    input.history.maxLongRunShare6w !== null && input.history.maxLongRunShare6w > 0.42
      ? 1.02
      : 1;
  const evidencePenalty =
    input.fitnessConfidence === "low"
      ? 1.03
      : input.fitnessConfidence === "medium"
        ? 1.01
        : 1;
  const durabilityEvidencePenalty =
    input.history.durabilityTrend === "poor"
      ? 1.04
      : input.history.durabilityTrend === "caution"
        ? 1.02
        : 1;
  const rawCurrentRacePaceSecPerKm = Math.round(
    input.thresholdSecPerKm *
      baseMultiplier *
      durabilityPenalty *
      frequencyPenalty *
      sourcePenalty *
      shortAnchorPenalty *
      longRunSharePenalty *
      evidencePenalty *
      durabilityEvidencePenalty,
  );
  const historicalCap = getHistoricalCapabilityCurrentPaceCap({
    raceDistance: input.raceDistance,
    history: input.history,
    historicalCapability: input.historicalCapability,
    rawCurrentRacePaceSecPerKm,
  });

  return {
    baseMultiplier,
    durabilityPenalty,
    frequencyPenalty,
    sourcePenalty,
    shortAnchorPenalty,
    longRunSharePenalty,
    evidencePenalty,
    durabilityEvidencePenalty,
    rawCurrentRacePaceSecPerKm,
    currentRacePaceSecPerKm: historicalCap.applied
      ? Math.min(rawCurrentRacePaceSecPerKm, historicalCap.capPaceSecPerKm ?? rawCurrentRacePaceSecPerKm)
      : rawCurrentRacePaceSecPerKm,
    historicalCapApplied: historicalCap.applied,
    historicalCapPaceSecPerKm: historicalCap.capPaceSecPerKm,
    historicalCapReason: historicalCap.reason,
    historicalCapabilityTrace: historicalCap.trace,
  };
}

function getHistoricalCapabilityCurrentPaceCap(input: {
  raceDistance: RaceDistance;
  history: RecentTrainingHistory;
  historicalCapability: HistoricalRaceCapability | null;
  rawCurrentRacePaceSecPerKm: number;
}): {
  applied: boolean;
  capPaceSecPerKm: number | null;
  reason: string | null;
  trace: PlanGenerationHistoricalCapabilityTrace | null;
} {
  const capability = input.historicalCapability;

  if (!capability) {
    return {
      applied: false,
      capPaceSecPerKm: null,
      reason: "No parseable historical race result was saved.",
      trace: null,
    };
  }

  const baseTrace = (override: {
    applied: boolean;
    capMultiplier: number | null;
    capFinishTimeSec: number | null;
    reason: string;
  }): PlanGenerationHistoricalCapabilityTrace => ({
    distance: capability.distance,
    source_field: capability.sourceField,
    finish_time_sec: capability.finishTimeSec,
    year: capability.year,
    age_months: capability.ageMonths,
    applied_as_cap: override.applied,
    cap_multiplier: override.capMultiplier,
    cap_finish_time_sec: override.capFinishTimeSec,
    reason: override.reason,
  });

  if (capability.distance !== input.raceDistance) {
    const reason =
      "Historical result is a different distance, so it is shown as context but not used as the current estimate cap.";

    return {
      applied: false,
      capPaceSecPerKm: null,
      reason,
      trace: baseTrace({
        applied: false,
        capMultiplier: null,
        capFinishTimeSec: null,
        reason,
      }),
    };
  }

  const declineReason = getHistoricalCapabilityDeclineReason(input.history);

  if (declineReason) {
    return {
      applied: false,
      capPaceSecPerKm: null,
      reason: declineReason,
      trace: baseTrace({
        applied: false,
        capMultiplier: null,
        capFinishTimeSec: null,
        reason: declineReason,
      }),
    };
  }

  const capMultiplier = getHistoricalCapabilityCapMultiplier({
    avgKm6w: input.history.avgKm6w,
    ageMonths: capability.ageMonths,
  });

  if (capMultiplier === null) {
    const reason =
      "Historical result is too old or current recent volume is too low to cap the estimate.";

    return {
      applied: false,
      capPaceSecPerKm: null,
      reason,
      trace: baseTrace({
        applied: false,
        capMultiplier: null,
        capFinishTimeSec: null,
        reason,
      }),
    };
  }

  const capFinishTimeSec = Math.round(capability.finishTimeSec * capMultiplier);
  const capPaceSecPerKm = Math.round(capFinishTimeSec / distanceKmByRace[input.raceDistance]);
  const applied = input.rawCurrentRacePaceSecPerKm > capPaceSecPerKm;
  const reason = applied
    ? "Historical same-distance capability prevents an unexplained excessive slowdown in the current estimate."
    : "Current estimate is already within the historical capability buffer.";

  return {
    applied,
    capPaceSecPerKm: applied ? capPaceSecPerKm : null,
    reason,
    trace: baseTrace({
      applied,
      capMultiplier,
      capFinishTimeSec,
      reason,
    }),
  };
}

function getHistoricalCapabilityDeclineReason(
  history: RecentTrainingHistory,
): string | null {
  if (history.completedWeeks6w < 4) {
    return "Historical result is not used as a cap because recent running coverage is incomplete.";
  }

  if (history.avgKm6w < 20) {
    return "Historical result is not used as a cap because recent weekly running volume is below 20 km.";
  }

  if (history.recentRamp < 0.5) {
    return "Historical result is not used as a cap because recent load has dropped sharply.";
  }

  if (
    history.durabilityTrend === "poor" &&
    history.longestRunToGoalDistanceRatio < 0.25
  ) {
    return "Historical result is not used as a cap because current durability evidence is poor.";
  }

  return null;
}

function getHistoricalCapabilityCapMultiplier(input: {
  avgKm6w: number;
  ageMonths: number | null;
}): number | null {
  const ageMonths = input.ageMonths ?? 18;

  if (ageMonths <= 18) {
    if (input.avgKm6w >= 30) {
      return 1.1;
    }

    if (input.avgKm6w >= 20) {
      return 1.15;
    }
  }

  if (ageMonths <= 36) {
    if (input.avgKm6w >= 30) {
      return 1.15;
    }

    if (input.avgKm6w >= 20) {
      return 1.2;
    }
  }

  return null;
}

function getMarathonDurabilityPenalty(
  history: RecentTrainingHistory,
  volumeCategory: VolumeCategory,
): number {
  let penalty = 1;

  if (volumeCategory === "low_base") {
    penalty *= 1.08;
  } else if (volumeCategory === "developing") {
    penalty *= 1.05;
  }

  if (history.longestRunToGoalDistanceRatio < 0.35) {
    penalty *= 1.08;
  } else if (history.longestRunToGoalDistanceRatio < 0.45) {
    penalty *= 1.04;
  }

  if (history.loadConsistency < 0.67) {
    penalty *= 1.03;
  }

  if (history.durabilityTrend === "poor") {
    penalty *= 1.05;
  } else if (history.durabilityTrend === "caution") {
    penalty *= 1.025;
  }

  return penalty;
}

function getHalfMarathonDurabilityPenalty(
  history: RecentTrainingHistory,
  volumeCategory: VolumeCategory,
): number {
  let penalty = volumeCategory === "low_base" ? 1.04 : 1;

  if (history.longestRunToGoalDistanceRatio < 0.45) {
    penalty *= 1.04;
  }

  if (history.loadConsistency < 0.67) {
    penalty *= 1.02;
  }

  if (history.durabilityTrend === "poor") {
    penalty *= 1.03;
  } else if (history.durabilityTrend === "caution") {
    penalty *= 1.015;
  }

  return penalty;
}

function getFitnessAnchorSourcePenalty(history: RecentTrainingHistory): number {
  if (history.thresholdEstimateSource === "race_time_trial") {
    return 0.99;
  }

  if (
    history.thresholdEstimateSource === "saved_threshold" ||
    history.thresholdEstimateSource === "near_max_effort"
  ) {
    return 1;
  }

  if (history.thresholdEstimateSource === "hard_workout") {
    return 1.02;
  }

  if (history.thresholdEstimateSource === "easy_pace_estimate") {
    return 1.03;
  }

  return 1.05;
}

function getShortAnchorProjectionPenalty(input: {
  raceDistance: RaceDistance;
  history: RecentTrainingHistory;
}): number {
  const anchorDistanceKm = input.history.fitnessAnchorDistanceKm;

  if (
    anchorDistanceKm === null ||
    (input.history.thresholdEstimateSource !== "race_time_trial" &&
      input.history.thresholdEstimateSource !== "near_max_effort" &&
      input.history.thresholdEstimateSource !== "hard_workout")
  ) {
    return 1;
  }

  if (
    input.raceDistance === "marathon" &&
    anchorDistanceKm < 10 &&
    (input.history.longestRunToGoalDistanceRatio < 0.45 ||
      input.history.avgKm6w < 45)
  ) {
    return anchorDistanceKm < 5 ? 1.06 : 1.04;
  }

  if (
    input.raceDistance === "half_marathon" &&
    anchorDistanceKm < 5 &&
    input.history.longestRunToGoalDistanceRatio < 0.5
  ) {
    return 1.03;
  }

  return 1;
}

function getGoalFeasibility(input: {
  goalRacePaceSecPerKm: number | null;
  currentRacePaceSecPerKm: number;
  goalFlexibility: GoalFlexibility;
}): GoalFeasibilityRating {
  if (input.goalRacePaceSecPerKm === null || input.goalFlexibility === "finish_only") {
    return "finish_only";
  }

  const improvementPct =
    (input.currentRacePaceSecPerKm - input.goalRacePaceSecPerKm) /
    input.currentRacePaceSecPerKm;

  if (improvementPct <= 0.03) {
    return "realistic";
  }

  if (improvementPct <= 0.07) {
    return "ambitious";
  }

  if (improvementPct <= 0.12) {
    return "very_ambitious";
  }

  if (improvementPct <= 0.18) {
    return "low_confidence";
  }

  return "not_credible";
}

function buildGoalAdjustmentSuggestion(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
}): PlanGoalAdjustmentSuggestion | null {
  const originalTargetFinishTimeSec = input.input.goal.targetFinishTimeSec;

  if (
    originalTargetFinishTimeSec === null ||
    input.metrics.feasibilityRating !== "not_credible"
  ) {
    return null;
  }

  const raceDistanceKm = distanceKmByRace[input.input.goal.raceType];
  const currentEstimatedFinishTimeSec = Math.round(
    input.metrics.currentRacePaceSecPerKm * raceDistanceKm,
  );
  const cap = getSuggestedGoalImprovementCap(input.input, input.metrics);
  const suggestedTargetFinishTimeSec = roundToNearestMinute(
    currentEstimatedFinishTimeSec * (1 - cap.improvementPct),
  );
  const suggestedPaceSecPerKm = Math.round(
    suggestedTargetFinishTimeSec / raceDistanceKm,
  );
  const feasibilityRating = getGoalFeasibility({
    goalRacePaceSecPerKm: suggestedPaceSecPerKm,
    currentRacePaceSecPerKm: input.metrics.currentRacePaceSecPerKm,
    goalFlexibility: "fixed",
  });
  const requiredImprovementPct =
    (input.metrics.currentRacePaceSecPerKm - input.metrics.goalRacePaceSecPerKm!) /
    input.metrics.currentRacePaceSecPerKm;
  const overrideBlockReason = getRequestedGoalOverrideBlockReason({
    input: input.input,
    metrics: input.metrics,
    requiredImprovementPct,
  });

  return {
    originalTargetFinishTimeSec,
    suggestedTargetFinishTimeSec,
    currentEstimatedFinishTimeSec,
    feasibilityRating,
    fitnessConfidence: input.metrics.fitnessConfidence,
    requiredImprovementPct: roundToHundredth(requiredImprovementPct * 100),
    suggestedImprovementPct: roundToHundredth(cap.improvementPct * 100),
    keepRequestedGoalAllowed: overrideBlockReason === null,
    keepRequestedGoalBlockReason: overrideBlockReason,
    reason: cap.reason,
    decisionTrace: buildPlanGenerationDecisionTrace({
      input: input.input,
      metrics: input.metrics,
      currentEstimatedFinishTimeSec,
      suggestedTargetFinishTimeSec,
      requiredImprovementPct,
      suggestedImprovementPct: cap.improvementPct,
      suggestionReason: cap.reason,
      keepRequestedGoalBlockReason: overrideBlockReason,
    }),
  };
}

function getSuggestedGoalImprovementCap(
  input: NormalizedPlanInput,
  metrics: DerivedMetrics,
): { improvementPct: number; reason: string } {
  const hasWeakDurability =
    input.goal.raceType === "marathon"
      ? input.history.longestRunToGoalDistanceRatio < 0.45 ||
        input.history.longestRunToWeeklyVolumeRatio > 0.42
      : input.history.longestRunToGoalDistanceRatio < 0.5;
  const hasWeakBase =
    metrics.volumeCategory === "low_base" ||
    input.availability.selectedRunningDays.length <= 3 ||
    input.history.loadConsistency < 0.67;
  const hasHardRisk =
    input.athlete.injurySignal === "current_or_serious" ||
    (input.goal.raceType === "marathon" && input.history.avgKm6w < 15) ||
    input.history.completedWeeks6w < 4 ||
    input.availability.selectedRunningDays.length < 3;

  if (hasHardRisk) {
    return {
      improvementPct: 0.03,
      reason:
        "The original target is not supported by current evidence. Because injury, very low base, limited coverage, or availability creates a hard risk signal, the suggested fastest target is capped at the realistic range.",
    };
  }

  if (
    metrics.fitnessConfidence === "high" &&
    metrics.volumeCategory !== "developing" &&
    metrics.frequencyCategory !== "minimal" &&
    input.history.longestRunToGoalDistanceRatio >=
      (input.goal.raceType === "marathon" ? 0.5 : 0.65)
  ) {
    return {
      improvementPct: 0.12,
      reason:
      "The original target is not supported by current evidence. Evidence is strong enough to suggest the fastest supportable goal at the edge of very ambitious.",
    };
  }

  if (hasWeakBase || hasWeakDurability || metrics.fitnessConfidence === "low") {
    if (input.goal.planMode === "very_aggressive") {
      return {
        improvementPct: 0.1,
        reason:
          "The original target is not supported by current evidence. Because you selected very aggressive mode and there is no hard block, the suggested target reaches the upper ambitious range while keeping warnings for weak base, durability, or confidence.",
      };
    }

    if (input.goal.planMode === "aggressive") {
      return {
        improvementPct: 0.07,
        reason:
          "The original target is not supported by current evidence. Aggressive mode supports an ambitious suggested target, but weak base, durability, or confidence still prevents treating the original target as proven.",
      };
    }

    if (input.goal.planMode === "moderate") {
      return {
        improvementPct: 0.05,
        reason:
          "The original target is not supported by current evidence. Moderate mode supports a realistic-to-ambitious suggested target while preserving current safety limits.",
      };
    }

    return {
      improvementPct: 0.03,
      reason:
        "The original target is not supported by current evidence. Relaxed mode keeps the suggested target near the realistic range.",
    };
  }

  return {
    improvementPct: 0.07,
    reason:
      "The original target is not supported by current evidence. The suggested target keeps the goal ambitious while staying inside the currently supportable range.",
  };
}

function getRequestedGoalOverrideBlockReason(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  requiredImprovementPct: number;
}): string | null {
  if (input.input.athlete.injurySignal === "current_or_serious") {
    return "Current pain or serious recent injury blocks requested-goal override.";
  }

  if (input.input.availability.selectedRunningDays.length < 3) {
    return "Fewer than three available running days blocks requested-goal override.";
  }

  if (
    input.input.goal.raceType === "marathon" &&
    input.input.history.avgKm6w < 15
  ) {
    return "Recent marathon base is below 15 km/week, so the requested target is hard-blocked.";
  }

  if (
    input.requiredImprovementPct > 0.25 &&
    !input.metrics.currentRacePaceBreakdown.historicalCapApplied
  ) {
    return "Requested target requires more than 25% improvement from the current estimate without supporting historical capability.";
  }

  return null;
}

function buildPlanGenerationDecisionTrace(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  currentEstimatedFinishTimeSec: number;
  suggestedTargetFinishTimeSec: number;
  requiredImprovementPct: number;
  suggestedImprovementPct: number;
  suggestionReason: string;
  keepRequestedGoalBlockReason: string | null;
}): PlanGenerationDecisionTrace {
  const history = input.input.history;
  const breakdown = input.metrics.currentRacePaceBreakdown;
  const historicalTrace = breakdown.historicalCapabilityTrace;
  const requestedGoalPace = input.metrics.goalRacePaceSecPerKm;

  return {
    profile_snapshot: input.input.profileSnapshot,
    imported_history: {
      strava_connected: null,
      app_logs_fetched: null,
      strava_activities_fetched: history.stravaEvidenceActivityCount,
      canonical_activities_used: history.effortClassifications.length,
      duplicates_merged: null,
      strava_detail_or_stream_runs: history.stravaEvidenceActivityCount,
      weeks_covered: history.completedWeeks6w,
    },
    six_week_load: {
      avg_km_6w: history.avgKm6w,
      median_km_6w: history.medianKm6w,
      max_week_6w: history.maxWeekKm6w,
      min_nonzero_week_6w: history.minNonzeroWeekKm6w,
      avg_time_min_6w: history.avgTimeMin6w,
      runs_per_week_6w: history.runsPerWeek6w,
      load_consistency: history.loadConsistency,
      recent_ramp: history.recentRamp,
      longest_run_6w: history.longestRunKm6w,
      longest_run_duration_min_6w: history.longestRunDurationMin6w,
      long_run_share: history.longestRunToWeeklyVolumeRatio,
    },
    fitness_anchor_candidates: history.fitnessAnchorCandidates,
    selected_fitness_estimate: {
      selected_anchor_workout_id: history.fitnessAnchorWorkoutId,
      selected_anchor_date: history.fitnessAnchorSummary?.workout_date ?? null,
      selected_anchor_classification:
        history.fitnessAnchorSummary?.classification ?? null,
      selected_anchor_recency_bucket:
        history.fitnessAnchorSummary?.recency_bucket ?? null,
      threshold_pace_source: history.thresholdEstimateSource,
      estimated_threshold_pace_sec_per_km: input.metrics.thresholdSecPerKm,
      raw_current_race_pace_sec_per_km:
        breakdown.rawCurrentRacePaceSecPerKm,
      current_race_pace_sec_per_km:
        breakdown.currentRacePaceSecPerKm,
      current_finish_time_sec: input.currentEstimatedFinishTimeSec,
      penalties: {
        base_multiplier: breakdown.baseMultiplier,
        durability_penalty: breakdown.durabilityPenalty,
        frequency_penalty: breakdown.frequencyPenalty,
        source_penalty: breakdown.sourcePenalty,
        short_anchor_penalty: breakdown.shortAnchorPenalty,
        long_run_share_penalty: breakdown.longRunSharePenalty,
        evidence_penalty: breakdown.evidencePenalty,
        durability_evidence_penalty: breakdown.durabilityEvidencePenalty,
      },
      historical_cap_applied: breakdown.historicalCapApplied,
      historical_cap_reason: breakdown.historicalCapReason,
    },
    goal_feasibility: {
      requested_goal_pace_sec_per_km: requestedGoalPace,
      current_estimated_pace_sec_per_km: input.metrics.currentRacePaceSecPerKm,
      required_improvement_pct: roundToHundredth(
        input.requiredImprovementPct * 100,
      ),
      feasibility_rating: input.metrics.feasibilityRating,
      suggested_goal_finish_time_sec: input.suggestedTargetFinishTimeSec,
      suggested_goal_cap_pct: roundToHundredth(
        input.suggestedImprovementPct * 100,
      ),
      suggested_goal_reason: input.suggestionReason,
      prior_marathon_considered:
        historicalTrace?.distance === "marathon" ? true : false,
      previous_marathon_ignored_reason:
        historicalTrace?.distance === "marathon" && !historicalTrace.applied_as_cap
          ? historicalTrace.reason
          : null,
      keep_requested_allowed: input.keepRequestedGoalBlockReason === null,
      keep_requested_block_reason: input.keepRequestedGoalBlockReason,
    },
    historical_capability: historicalTrace,
  };
}

function getFitnessConfidence(input: NormalizedPlanInput): FitnessConfidence {
  return input.history.fitnessConfidence;
}

function getFitnessConfidenceBeforeAerobicEfficiency(
  history: RecentTrainingHistory,
): FitnessConfidence {
  return history.aerobicEfficiencySummary.fitness_confidence_adjustment.from;
}

function getStartLoadKm(input: NormalizedPlanInput): number {
  const consistencyMultiplier = input.history.loadConsistency < 0.75 ? 0.85 : 1;
  const rampMultiplier =
    input.history.recentRamp > 1.35
      ? 0.9
      : input.history.recentRamp < 0.7
        ? 0.92
        : 1;
  const modeMultiplier =
    input.goal.planMode === "relaxed"
      ? 0.95
      : isAggressivePlanMode(input.goal.planMode)
        ? 1.03
        : 1;
  const injuryMultiplier =
    input.athlete.injurySignal === "current_or_serious" ? 0.85 : 1;
  const beginnerMultiplier =
    input.athlete.runningExperienceLevel === "beginner" ? 0.92 : 1;
  const bodyLoadMultiplier = getBodyLoadToleranceMultiplier({
    athlete: input.athlete,
    avgKm6w: input.history.avgKm6w,
    planMode: input.goal.planMode,
  });

  return Math.max(
    input.goal.raceType === "marathon" ? 16 : 10,
    Math.round(
      input.history.avgKm6w *
        consistencyMultiplier *
        rampMultiplier *
        modeMultiplier *
        injuryMultiplier *
        beginnerMultiplier *
        bodyLoadMultiplier,
    ),
  );
}

function getBodyLoadToleranceMultiplier(input: {
  athlete: {
    heightCm: number | null;
    weightKg: number | null;
    runningExperienceLevel: AthleteProfile["runningExperienceLevel"];
  };
  avgKm6w: number;
  planMode: PlanMode;
}): number {
  const bmi = getBodyMassIndex(input.athlete.heightCm, input.athlete.weightKg);

  if (bmi === null) {
    return 1;
  }

  const lowBaseOrBeginner =
    input.avgKm6w < 30 || input.athlete.runningExperienceLevel === "beginner";

  if (bmi >= 30 && lowBaseOrBeginner) {
    return 0.93;
  }

  if (bmi >= 27 && input.avgKm6w < 25) {
    return 0.96;
  }

  if (bmi < 18.5 && isAggressivePlanMode(input.planMode)) {
    return 0.95;
  }

  return 1;
}

function getBodyMassIndex(
  heightCm: number | null,
  weightKg: number | null,
): number | null {
  if (!heightCm || !weightKg || heightCm <= 0 || weightKg <= 0) {
    return null;
  }

  const heightM = heightCm / 100;

  return weightKg / (heightM * heightM);
}

function getPeakLoadKm(input: {
  raceDistance: RaceDistance;
  planMode: PlanMode;
  avgKm6w: number;
  runDaysPerWeek: number;
  injurySignal: AthleteProfile["injurySignal"];
  runningExperienceLevel: AthleteProfile["runningExperienceLevel"];
  age: number | null;
  heightCm: number | null;
  weightKg: number | null;
  doubleRunWillingness: boolean;
}): number {
  const [low, high] = getPeakLoadRange(input.raceDistance, input.avgKm6w, input.planMode);
  const modePosition =
    input.planMode === "relaxed"
      ? 0.35
      : input.planMode === "very_aggressive"
        ? 1
        : input.planMode === "aggressive"
          ? 0.9
          : 0.6;
  const rawPeak = low + (high - low) * modePosition;
  const sessionCapacityCap =
    input.runDaysPerWeek *
    getRealisticAverageSessionKm({
      avgKm6w: input.avgKm6w,
      runDaysPerWeek: input.runDaysPerWeek,
      runningExperienceLevel: input.runningExperienceLevel,
      doubleRunWillingness: input.doubleRunWillingness,
      planMode: input.planMode,
    });
  const ageLoadMultiplier = input.age !== null && input.age >= 55 ? 0.92 : input.age !== null && input.age >= 45 ? 0.96 : 1;
  const injuryLoadMultiplier = input.injurySignal === "current_or_serious" ? 0.85 : 1;
  const experienceLoadMultiplier =
    input.runningExperienceLevel === "beginner"
      ? 0.9
      : input.runningExperienceLevel === "advanced"
        ? 1.03
        : 1;
  const bodyLoadMultiplier = getBodyLoadToleranceMultiplier({
    athlete: {
      heightCm: input.heightCm,
      weightKg: input.weightKg,
      runningExperienceLevel: input.runningExperienceLevel,
    },
    avgKm6w: input.avgKm6w,
    planMode: input.planMode,
  });

  return Math.max(
    Math.round(input.avgKm6w),
    Math.round(
      Math.min(rawPeak, sessionCapacityCap) *
        ageLoadMultiplier *
        injuryLoadMultiplier *
        experienceLoadMultiplier *
        bodyLoadMultiplier,
    ),
  );
}

function getPeakLoadRange(
  raceDistance: RaceDistance,
  avgKm6w: number,
  planMode: PlanMode,
): [number, number] {
  if (raceDistance === "marathon") {
    if (avgKm6w < 20) {
      return planMode === "relaxed" ? [30, 38] : planMode === "moderate" ? [35, 45] : [40, 50];
    }

    if (avgKm6w < 30) {
      return planMode === "relaxed" ? [35, 45] : planMode === "moderate" ? [45, 55] : [50, 65];
    }

    if (avgKm6w < 45) {
      return planMode === "relaxed" ? [45, 60] : planMode === "moderate" ? [55, 70] : [65, 80];
    }

    if (avgKm6w < 60) {
      return planMode === "relaxed" ? [60, 75] : planMode === "moderate" ? [70, 85] : [80, 95];
    }

    if (avgKm6w < 75) {
      return planMode === "relaxed" ? [75, 90] : planMode === "moderate" ? [85, 100] : [95, 115];
    }

    return planMode === "relaxed" ? [90, 110] : planMode === "moderate" ? [100, 125] : [115, 140];
  }

  if (avgKm6w < 15) {
    return planMode === "relaxed" ? [20, 30] : planMode === "moderate" ? [25, 35] : [30, 40];
  }

  if (avgKm6w < 30) {
    return planMode === "relaxed" ? [30, 40] : planMode === "moderate" ? [35, 50] : [45, 60];
  }

  if (avgKm6w < 45) {
    return planMode === "relaxed" ? [40, 55] : planMode === "moderate" ? [50, 65] : [60, 75];
  }

  if (avgKm6w < 60) {
    return planMode === "relaxed" ? [55, 70] : planMode === "moderate" ? [65, 80] : [75, 90];
  }

  return planMode === "relaxed" ? [70, 90] : planMode === "moderate" ? [80, 100] : [95, 115];
}

function getRealisticAverageSessionKm(input: {
  avgKm6w: number;
  runDaysPerWeek?: number;
  runningExperienceLevel?: AthleteProfile["runningExperienceLevel"];
  doubleRunWillingness?: boolean;
  planMode?: PlanMode;
}): number {
  let sessionKm: number;

  if (input.avgKm6w < 20) {
    sessionKm = 10;
  } else if (input.avgKm6w < 45) {
    sessionKm = 14;
  } else if (input.avgKm6w < 70) {
    sessionKm = 17;
  } else {
    sessionKm = 20;
  }

  const doubleRunCapacitySignal =
    Boolean(input.doubleRunWillingness) &&
    input.runningExperienceLevel === "advanced" &&
    (input.runDaysPerWeek ?? 0) >= 5 &&
    input.avgKm6w >= 60 &&
    isAggressivePlanMode(input.planMode ?? "moderate");

  return doubleRunCapacitySignal ? sessionKm * 1.06 : sessionKm;
}

function getCutbackIntervalWeeks(input: {
  planMode: PlanMode;
  age: number | null;
  injurySignal: AthleteProfile["injurySignal"];
  runningExperienceLevel: AthleteProfile["runningExperienceLevel"];
}): number {
  let intervalWeeks: number;

  if (input.planMode === "relaxed") {
    intervalWeeks = 3;
  } else if (isAggressivePlanMode(input.planMode)) {
    intervalWeeks = 5;
  } else {
    intervalWeeks = 4;
  }

  if (
    input.injurySignal === "current_or_serious" ||
    input.runningExperienceLevel === "beginner" ||
    (input.age !== null && input.age >= 55)
  ) {
    intervalWeeks -= 1;
  }

  return Math.max(2, intervalWeeks);
}

function getTaperWeeks(input: {
  raceDistance: RaceDistance;
  totalWeeks: number;
  planMode: PlanMode;
  volumeCategory: VolumeCategory;
  injurySignal: AthleteProfile["injurySignal"];
}): number {
  if (input.raceDistance === "half_marathon") {
    if (input.totalWeeks < 6) {
      return 1;
    }

    return isAggressivePlanMode(input.planMode) || input.volumeCategory !== "low_base" ? 2 : 1;
  }

  if (input.totalWeeks < 8) {
    return 1;
  }

  if (
    isAggressivePlanMode(input.planMode) ||
    input.volumeCategory === "strong_hobby" ||
    input.volumeCategory === "advanced_hobby" ||
    input.injurySignal === "current_or_serious"
  ) {
    return 3;
  }

  return 2;
}

function getWeeklyIncreaseCap(input: {
  volumeCategory: VolumeCategory;
  planMode: PlanMode;
  loadConsistency: number;
  injurySignal: AthleteProfile["injurySignal"];
  runningExperienceLevel: AthleteProfile["runningExperienceLevel"];
  age: number | null;
  heightCm: number | null;
  weightKg: number | null;
  avgKm6w: number;
  durabilityTrend: RecentTrainingHistory["durabilityTrend"];
  aerobicEfficiencySummary: PlanGenerationAerobicEfficiencySummary;
}): number {
  const baseCaps: Record<VolumeCategory, number> = {
    low_base: isAggressivePlanMode(input.planMode) ? 0.05 : 0.04,
    developing: input.planMode === "relaxed" ? 0.04 : isAggressivePlanMode(input.planMode) ? 0.07 : 0.06,
    intermediate: input.planMode === "relaxed" ? 0.05 : isAggressivePlanMode(input.planMode) ? 0.09 : 0.07,
    strong_hobby: input.planMode === "relaxed" ? 0.06 : isAggressivePlanMode(input.planMode) ? 0.1 : 0.08,
    advanced_hobby: input.planMode === "relaxed" ? 0.07 : input.planMode === "very_aggressive" ? 0.12 : input.planMode === "aggressive" ? 0.1 : 0.09,
  };
  let cap = baseCaps[input.volumeCategory];

  if (input.loadConsistency < 0.75) {
    cap = Math.min(cap, 0.05);
  }

  if (input.durabilityTrend === "poor") {
    cap = Math.min(cap, 0.04);
  } else if (input.durabilityTrend === "caution") {
    cap = Math.min(cap, 0.055);
  }

  if (input.injurySignal === "current_or_serious") {
    cap = Math.min(cap, 0.04);
  }

  if (input.runningExperienceLevel === "beginner") {
    cap = Math.min(cap, 0.045);
  }

  if (input.age !== null && input.age >= 55) {
    cap = Math.min(cap, 0.06);
  } else if (input.age !== null && input.age >= 45) {
    cap = Math.min(cap, 0.08);
  }

  if (
    getBodyLoadToleranceMultiplier({
      athlete: {
        heightCm: input.heightCm,
        weightKg: input.weightKg,
        runningExperienceLevel: input.runningExperienceLevel,
      },
      avgKm6w: input.avgKm6w,
      planMode: input.planMode,
    }) < 1
  ) {
    cap = Math.min(cap, 0.05);
  }

  if (
    input.aerobicEfficiencySummary.trend === "declining" &&
    input.aerobicEfficiencySummary.method !== "pace_only" &&
    input.aerobicEfficiencySummary.method !== "unknown" &&
    (input.aerobicEfficiencySummary.confidence === "medium" ||
      input.aerobicEfficiencySummary.confidence === "high")
  ) {
    cap = Math.min(cap, 0.055);
  }

  if (
    input.aerobicEfficiencySummary.fitness_confidence_adjustment.direction ===
      "upgraded" &&
    !isAggressivePlanMode(input.planMode)
  ) {
    cap = Math.min(cap + 0.005, 0.09);
  }

  return cap;
}

function getPeakLongRunKm(input: {
  raceDistance: RaceDistance;
  volumeCategory: VolumeCategory;
  planMode: PlanMode;
  peakLoadKm: number;
  easySecPerKm: number;
  longRunDayDurationCapMin: number | null;
  durabilityTrend: RecentTrainingHistory["durabilityTrend"];
}): number {
  const [low, high] = getLongRunPeakRange(input.raceDistance, input.volumeCategory);
  const modePosition =
    input.planMode === "relaxed"
      ? 0.25
      : input.planMode === "very_aggressive"
        ? 1
        : input.planMode === "aggressive"
          ? 0.9
          : 0.6;
  const durabilityMultiplier =
    input.durabilityTrend === "poor"
      ? 0.9
      : 1;
  const categoryPeak = (low + (high - low) * modePosition) * durabilityMultiplier;
  const longRunShareCap = getLongRunShareCap(input.volumeCategory) * input.peakLoadKm;
  const durationCapMin = getLongRunDurationCapMin(input.raceDistance, input.volumeCategory);
  const durationPeak = (durationCapMin * 60) / (input.easySecPerKm + 45);
  const profileDurationPeak =
    input.longRunDayDurationCapMin !== null
      ? (input.longRunDayDurationCapMin * 60) / (input.easySecPerKm + 65)
      : Number.POSITIVE_INFINITY;

  return roundDistance(
    Math.min(categoryPeak, longRunShareCap, durationPeak, profileDurationPeak),
  );
}

function getInitialLongRunKm(input: {
  raceDistance: RaceDistance;
  planMode: PlanMode;
  volumeCategory: VolumeCategory;
  startLoadKm: number;
  peakLongRunKm: number;
  longestRunKm6w: number;
  durabilityTrend: RecentTrainingHistory["durabilityTrend"];
}): number {
  let initialIncreaseCap =
    isAggressivePlanMode(input.planMode) &&
    (input.volumeCategory === "strong_hobby" ||
      input.volumeCategory === "advanced_hobby")
      ? 1.25
      : isAggressivePlanMode(input.planMode)
        ? 1.2
        : 1.12;

  if (input.durabilityTrend === "poor") {
    initialIncreaseCap = Math.min(initialIncreaseCap, 1.05);
  } else if (input.durabilityTrend === "caution") {
    initialIncreaseCap = Math.min(initialIncreaseCap, 1.08);
  }

  const shareCap = getLongRunShareCap(input.volumeCategory) * input.startLoadKm;
  const distanceFloor = input.raceDistance === "marathon" ? 7 : 5;

  return roundDistance(
    Math.max(
      distanceFloor,
      Math.min(
        input.longestRunKm6w * initialIncreaseCap,
        shareCap,
        input.peakLongRunKm,
      ),
    ),
  );
}

function getLongRunPeakRange(
  raceDistance: RaceDistance,
  volumeCategory: VolumeCategory,
): [number, number] {
  if (raceDistance === "half_marathon") {
    const ranges: Record<VolumeCategory, [number, number]> = {
      low_base: [12, 16],
      developing: [16, 20],
      intermediate: [18, 24],
      strong_hobby: [22, 28],
      advanced_hobby: [24, 30],
    };

    return ranges[volumeCategory];
  }

  const ranges: Record<VolumeCategory, [number, number]> = {
    low_base: [22, 28],
    developing: [26, 30],
    intermediate: [28, 34],
    strong_hobby: [30, 36],
    advanced_hobby: [32, 38],
  };

  return ranges[volumeCategory];
}

function getLongRunShareCap(volumeCategory: VolumeCategory): number {
  const caps: Record<VolumeCategory, number> = {
    low_base: 0.4,
    developing: 0.35,
    intermediate: 0.32,
    strong_hobby: 0.3,
    advanced_hobby: 0.28,
  };

  return caps[volumeCategory];
}

function getLongRunDurationCapMin(
  raceDistance: RaceDistance,
  volumeCategory: VolumeCategory,
): number {
  if (raceDistance === "half_marathon") {
    return 150;
  }

  const caps: Record<VolumeCategory, number> = {
    low_base: 180,
    developing: 190,
    intermediate: 200,
    strong_hobby: 195,
    advanced_hobby: 190,
  };

  return caps[volumeCategory];
}

function getWeeklyDurationCapacityKm(
  input: NormalizedPlanInput,
  easySecPerKm: number,
): number | null {
  const hasAnyCap =
    input.availability.maximumWeekdaySessionDurationMin !== null ||
    input.availability.maximumWeekendSessionDurationMin !== null;

  if (!hasAnyCap) {
    return null;
  }

  const capacityKm = input.availability.selectedRunningDays.reduce(
    (total, trainingDay) => {
      const durationCapMin = getSessionDurationCapMin(
        trainingDay,
        input.availability,
      );

      if (durationCapMin === null) {
        return total + getUncappedSessionCapacityKm(input.history.avgKm6w);
      }

      return total + (durationCapMin * 60) / (easySecPerKm + 35);
    },
    0,
  );

  return roundDistance(capacityKm);
}

function getSessionDurationCapMin(
  trainingDay: TrainingDay,
  availability: AvailabilityProfile,
): number | null {
  if (trainingDay === "saturday" || trainingDay === "sunday") {
    return availability.maximumWeekendSessionDurationMin;
  }

  return availability.maximumWeekdaySessionDurationMin;
}

function getUncappedSessionCapacityKm(avgKm6w: number): number {
  return getRealisticAverageSessionKm({ avgKm6w });
}

function getVolumeCategory(
  raceDistance: RaceDistance,
  avgKm6w: number,
): VolumeCategory {
  if (raceDistance === "half_marathon") {
    if (avgKm6w < 15) {
      return "low_base";
    }

    if (avgKm6w < 30) {
      return "developing";
    }

    if (avgKm6w < 45) {
      return "intermediate";
    }

    if (avgKm6w < 65) {
      return "strong_hobby";
    }

    return "advanced_hobby";
  }

  if (avgKm6w < 25) {
    return "low_base";
  }

  if (avgKm6w < 40) {
    return "developing";
  }

  if (avgKm6w < 60) {
    return "intermediate";
  }

  if (avgKm6w < 80) {
    return "strong_hobby";
  }

  return "advanced_hobby";
}

function getFrequencyCategory(runDaysPerWeek: number): FrequencyCategory {
  if (runDaysPerWeek <= 3) {
    return "minimal";
  }

  if (runDaysPerWeek === 4) {
    return "basic_structured";
  }

  if (runDaysPerWeek === 5) {
    return "standard_performance";
  }

  return "advanced_hobby";
}

function getBridgeRacePace(
  currentRacePaceSecPerKm: number,
  goalRacePaceSecPerKm: number | null,
  feasibilityRating: GoalFeasibilityRating,
): number {
  if (goalRacePaceSecPerKm === null || feasibilityRating === "finish_only") {
    return currentRacePaceSecPerKm;
  }

  if (feasibilityRating === "realistic" || feasibilityRating === "ambitious") {
    return Math.round((currentRacePaceSecPerKm + goalRacePaceSecPerKm) / 2);
  }

  return Math.round(currentRacePaceSecPerKm * 0.97);
}

function addDerivedMetricMessages(input: {
  input: NormalizedPlanInput;
  feasibilityRating: GoalFeasibilityRating;
  fitnessConfidence: FitnessConfidence;
  currentRacePaceSecPerKm: number;
  currentRacePaceBreakdown: CurrentRacePaceBreakdown;
  goalRacePaceSecPerKm: number | null;
  bridgeRacePaceSecPerKm: number;
  peakLoadKm: number;
  peakLongRunKm: number;
}): void {
  input.input.assumptions.push(
    `Current race ability is estimated at roughly ${formatPaceLabel(input.currentRacePaceSecPerKm)} per km with ${input.fitnessConfidence} confidence.`,
  );
  if (input.currentRacePaceBreakdown.historicalCapApplied) {
    input.input.assumptions.push(
      "Previous same-distance race history was used as capability context to prevent an unexplained excessive slowdown in the current estimate.",
    );
  }
  input.input.assumptions.push(
    `Peak load is planned around ${input.peakLoadKm} km/week with a peak long run around ${input.peakLongRunKm} km.`,
  );

  if (input.goalRacePaceSecPerKm !== null) {
    input.input.assumptions.push(
      `Goal pace is ${formatPaceLabel(input.goalRacePaceSecPerKm)} per km; bridge pace starts around ${formatPaceLabel(input.bridgeRacePaceSecPerKm)} per km when goal pace is not yet justified.`,
    );
  }

  if (input.feasibilityRating === "very_ambitious") {
    input.input.warnings.push(
      "The target finish time is very ambitious compared with the current estimate, so goal pace appears later and in controlled doses.",
    );
  }

  if (input.feasibilityRating === "low_confidence") {
    input.input.warnings.push(
      "The target finish time requires a large jump from the current estimate. The plan allows the goal but uses bridge pace before goal pace.",
    );
  }

  if (input.feasibilityRating === "not_credible") {
    input.input.warnings.push(
      "The target finish time is more than 18% faster than the current estimate. The plan does not use dream-goal pace as the main training target.",
    );
  }

  if (!input.input.environment.flatRoutesAvailable && !input.input.environment.treadmillAvailable) {
    input.input.warnings.push(
      "Flat routes and treadmill access are missing, so pace targets should be treated as secondary to controlled effort on hilly or trail terrain.",
    );
  }

  if (
    input.input.environment.raceCourseLooksFlat &&
    !input.input.environment.flatRoutesAvailable &&
    !input.input.environment.treadmillAvailable &&
    !input.input.environment.terrainAvailable.includes("track")
  ) {
    input.input.warnings.push(
      "The race course looks flat, but saved terrain does not include flat routes, track, or treadmill access. Race-specific sessions keep effort guidance conservative.",
    );
  }

  if (input.input.environment.raceCourseLooksHilly && !input.input.environment.hillsAvailable) {
    input.input.warnings.push(
      "The race course looks hilly, but the profile does not list hill access. The plan keeps terrain notes conservative until hill exposure is available.",
    );
  }

  if (
    input.input.environment.raceCourseLooksHilly &&
    (input.input.history.elevationTolerance === "unknown" ||
      input.input.history.elevationTolerance === "low")
  ) {
    input.input.warnings.push(
      "The race course looks hilly, but recent elevation exposure is low or unknown.",
    );
  }

  if (input.input.history.durabilityTrend === "poor") {
    input.input.warnings.push(
      "Recent durability evidence shows high long-run share, pace fade, or heart-rate drift, so long-run intensity and progression are kept conservative.",
    );
  } else if (input.input.history.durabilityTrend === "caution") {
    input.input.warnings.push(
      "Recent durability evidence suggests caution, so the plan avoids stacking long-run growth with demanding terrain or pace work.",
    );
  }

  if (input.input.environment.weatherCaution) {
    input.input.warnings.push(
      "Expected weather notes mention heat, humidity, wind, cold, rain, or exposure, so workout instructions emphasize effort control when conditions affect pace.",
    );
  }

  if (input.input.athlete.age !== null && input.input.athlete.age >= 55) {
    input.input.assumptions.push(
      "Age is used as a recovery signal, so progression and high-intensity exposure are kept more conservative.",
    );
  } else if (input.input.athlete.age !== null && input.input.athlete.age >= 45) {
    input.input.assumptions.push(
      "Age is used as a mild recovery signal when selecting progression and hard-session exposure.",
    );
  }

  if (
    getBodyLoadToleranceMultiplier({
      athlete: input.input.athlete,
      avgKm6w: input.input.history.avgKm6w,
      planMode: input.input.goal.planMode,
    }) < 1
  ) {
    input.input.warnings.push(
      "Height and weight are used only as a load-tolerance signal here, so the plan slightly reduces progression because body data and current base suggest extra impact caution.",
    );
  }

  if (input.input.availability.doubleRunWillingness) {
    input.input.assumptions.push(
      "Double-run willingness is treated only as a small capacity signal for supported advanced plans; this schema still schedules at most one workout per date.",
    );
  }
}

function buildWeekPlans(input: {
  totalWeeks: number;
  raceDistance: RaceDistance;
  planMode: PlanMode;
  metrics: DerivedMetrics;
}): WeekPlan[] {
  const weekPlans: WeekPlan[] = [];
  const minimumFullBuildWeeks = input.raceDistance === "marathon" ? 8 : 6;
  let lastBuildVolumeKm = input.metrics.startLoadKm;
  let previousLongRunKm = input.metrics.initialLongRunKm;

  for (let weekNumber = 1; weekNumber <= input.totalWeeks; weekNumber += 1) {
    const weeksUntilRace = input.totalWeeks - weekNumber + 1;
    const isRaceWeek = weekNumber === input.totalWeeks;
    const phase = getPhaseForWeek({
      weekNumber,
      totalWeeks: input.totalWeeks,
      raceDistance: input.raceDistance,
      taperWeeks: input.metrics.taperWeeks,
    });
    const isTaper = phase === "taper";
    const isRacePrep = input.totalWeeks < minimumFullBuildWeeks;
    const isCutback =
      !isRacePrep &&
      !isTaper &&
      weekNumber > 1 &&
      weekNumber % input.metrics.cutbackIntervalWeeks === 0;
    let volumeKm: number;

    if (isRacePrep) {
      volumeKm = Math.round(input.metrics.startLoadKm * (weeksUntilRace === 1 ? 0.65 : 0.9));
    } else if (isTaper) {
      volumeKm = Math.round(lastBuildVolumeKm * getTaperVolumeMultiplier(weeksUntilRace));
    } else if (weekNumber === 1) {
      volumeKm = input.metrics.startLoadKm;
    } else if (isCutback) {
      volumeKm = Math.round(lastBuildVolumeKm * getCutbackVolumeMultiplier(input.planMode));
    } else {
      lastBuildVolumeKm = Math.min(
        input.metrics.peakLoadKm,
        Math.round(lastBuildVolumeKm * (1 + input.metrics.weeklyIncreaseCap)),
      );
      volumeKm = lastBuildVolumeKm;
    }

    const longRunKm = getWeekLongRunKm({
      weekNumber,
      totalWeeks: input.totalWeeks,
      raceDistance: input.raceDistance,
      phase,
      volumeKm,
      metrics: input.metrics,
      isCutback,
      isRaceWeek,
      previousLongRunKm,
    });

    if (!isRaceWeek) {
      previousLongRunKm = longRunKm;
    }

    weekPlans.push({
      weekNumber,
      phase,
      volumeKm,
      longRunKm,
      isCutback,
      isTaper,
      isRaceWeek,
    });
  }

  return weekPlans;
}

function getPhaseForWeek(input: {
  weekNumber: number;
  totalWeeks: number;
  raceDistance: RaceDistance;
  taperWeeks: number;
}): PhaseLabel {
  const weeksUntilRace = input.totalWeeks - input.weekNumber + 1;
  const racePrepCutoff = input.raceDistance === "marathon" ? 8 : 6;

  if (input.totalWeeks < racePrepCutoff) {
    return "race_prep";
  }

  if (weeksUntilRace <= input.taperWeeks) {
    return "taper";
  }

  const lastBuildWeek = input.totalWeeks - input.taperWeeks;

  if (input.weekNumber === lastBuildWeek) {
    return "peak";
  }

  if (input.raceDistance === "marathon") {
    if (input.totalWeeks >= 18) {
      const baseEnd = Math.max(2, Math.round(lastBuildWeek * 0.22));
      const buildEnd = Math.max(baseEnd + 1, Math.round(lastBuildWeek * 0.52));

      if (input.weekNumber <= baseEnd) {
        return "base";
      }

      return input.weekNumber <= buildEnd ? "build" : "specific";
    }

    const buildEnd = Math.max(2, Math.round(lastBuildWeek * 0.35));
    return input.weekNumber <= buildEnd ? "build" : "specific";
  }

  if (input.totalWeeks >= 16) {
    const baseEnd = Math.max(2, Math.round(lastBuildWeek * 0.25));
    const buildEnd = Math.max(baseEnd + 1, Math.round(lastBuildWeek * 0.55));

    if (input.weekNumber <= baseEnd) {
      return "base";
    }

    return input.weekNumber <= buildEnd ? "build" : "specific";
  }

  const buildEnd = Math.max(1, Math.round(lastBuildWeek * 0.4));
  return input.weekNumber <= buildEnd ? "build" : "specific";
}

function getTaperVolumeMultiplier(weeksUntilRace: number): number {
  if (weeksUntilRace >= 3) {
    return 0.8;
  }

  if (weeksUntilRace === 2) {
    return 0.62;
  }

  return 0.45;
}

function getCutbackVolumeMultiplier(planMode: PlanMode): number {
  if (planMode === "relaxed") {
    return 0.75;
  }

  if (isAggressivePlanMode(planMode)) {
    return 0.86;
  }

  return 0.82;
}

function getWeekLongRunKm(input: {
  weekNumber: number;
  totalWeeks: number;
  raceDistance: RaceDistance;
  phase: PhaseLabel;
  volumeKm: number;
  metrics: DerivedMetrics;
  isCutback: boolean;
  isRaceWeek: boolean;
  previousLongRunKm: number;
}): number {
  if (input.isRaceWeek) {
    return distanceKmByRace[input.raceDistance];
  }

  if (input.weekNumber === 1) {
    return input.metrics.initialLongRunKm;
  }

  const buildWeeks = Math.max(1, input.totalWeeks - input.metrics.taperWeeks - 1);
  const progress = clamp((input.weekNumber - 1) / buildWeeks, 0, 1);
  const shareLimitedLongRunKm =
    input.volumeKm * getLongRunShareCap(input.metrics.volumeCategory);
  const phaseLongRunTarget =
    input.metrics.peakLongRunKm * (0.72 + progress * 0.28);
  const desiredLongRunKm = Math.min(phaseLongRunTarget, shareLimitedLongRunKm);
  const maxIncreaseMultiplier =
    input.metrics.volumeCategory === "strong_hobby" ||
    input.metrics.volumeCategory === "advanced_hobby"
      ? 1.14
      : 1.1;
  let longRunKm = Math.min(
    desiredLongRunKm,
    input.previousLongRunKm * maxIncreaseMultiplier,
  );

  if (input.isCutback) {
    longRunKm *= 0.82;
  }

  if (input.phase === "taper") {
    longRunKm *= 0.7;
  }

  return roundDistance(Math.max(input.raceDistance === "marathon" ? 7 : 5, longRunKm));
}

function buildPlannedDays(startDate: Date, raceDate: Date): PlannedDay[] {
  const plannedDays: PlannedDay[] = [];
  const totalDays = daysBetween(startDate, raceDate) + 1;

  for (let dayOffset = 0; dayOffset < totalDays; dayOffset += 1) {
    const date = addDays(startDate, dayOffset);

    plannedDays.push({
      date,
      dateText: formatDateOnly(date),
      dayLabel: getTrainingDay(date),
      weekNumber: Math.floor(dayOffset / 7) + 1,
    });
  }

  return plannedDays;
}

function buildWorkoutPrescriptions(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
  plannedDays: PlannedDay[];
}): {
  prescriptions: WorkoutPrescription[];
  intensityAudit: PlanIntensityAudit;
  goalReadinessSummary: PlanGenerationGoalReadinessSummary;
} {
  const drafts: WeekWorkoutDraft[] = [];

  for (const weekPlan of input.weekPlans) {
    const weekDays = input.plannedDays.filter(
      (plannedDay) => plannedDay.weekNumber === weekPlan.weekNumber,
    );
    const weekDrafts = buildWeekDrafts({
      input: input.input,
      metrics: input.metrics,
      weekPlan,
      weekDays,
    });

    drafts.push(...weekDrafts);
  }

  const readinessAdjustment = applyGoalReadinessPass({
    drafts,
    input: input.input,
    metrics: input.metrics,
    weekPlans: input.weekPlans,
  });

  softenUnsafeHardWorkoutSpacing(drafts);
  enforceIntensityDistributionAndLoadRisk({
    drafts,
    input: input.input,
    metrics: input.metrics,
    weekPlans: input.weekPlans,
  });

  const resolvedDrafts = resolveWorkoutDrafts({
    drafts,
    input: input.input,
    metrics: input.metrics,
    weekPlans: input.weekPlans,
  });

  return {
    prescriptions: resolvedDrafts.map((resolvedDraft) => resolvedDraft.prescription),
    intensityAudit: buildIntensityAudit({
      resolvedDrafts,
      weekPlans: input.weekPlans,
    }),
    goalReadinessSummary: buildGoalReadinessSummary({
      input: input.input,
      metrics: input.metrics,
      weekPlans: input.weekPlans,
      resolvedDrafts,
      planRevisedForReadiness: readinessAdjustment.changed,
    }),
  };
}

function resolveWorkoutDrafts(input: {
  drafts: WeekWorkoutDraft[];
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
}): ResolvedWorkoutDraft[] {
  return input.drafts.map((draft) => ({
    draft,
    prescription: buildPrescriptionFromDraft({
      draft,
      weekDrafts: input.drafts.filter(
        (candidate) => candidate.day.weekNumber === draft.day.weekNumber,
      ),
      weekPlan: input.weekPlans[draft.day.weekNumber - 1],
      input: input.input,
      metrics: input.metrics,
    }),
  }));
}

function buildWeekDrafts(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlan: WeekPlan;
  weekDays: PlannedDay[];
}): WeekWorkoutDraft[] {
  const drafts = input.weekDays.map((day): WeekWorkoutDraft => ({
    day,
    workoutType: "rest",
    subtype: "rest",
    role: "rest",
    stress: "none",
    title: "Rest day",
  }));
  const runDays = input.weekDays.filter((day) =>
    input.input.availability.selectedRunningDays.includes(day.dayLabel),
  );
  const raceDay = input.weekDays.find(
    (day) => day.dateText === input.input.goal.raceDate,
  );
  const effectiveRunDays =
    raceDay && !runDays.some((day) => day.dateText === raceDay.dateText)
      ? [...runDays, raceDay].sort((first, second) => first.date.getTime() - second.date.getTime())
      : runDays;

  if (effectiveRunDays.length === 0) {
    assignOptionalSupportDraft({
      drafts,
      input: input.input,
      weekPlan: input.weekPlan,
    });
    return drafts;
  }

  const longRunDay = getLongRunDraftDay({
    runDays: effectiveRunDays,
    raceDay,
    preferredLongRunDay: input.input.availability.longRunDay,
  });

  for (const runDay of effectiveRunDays) {
    const draft = getDraftForDay(drafts, runDay);

    if (raceDay && runDay.dateText === raceDay.dateText) {
      applyWorkoutSubtype(draft, "race_day");
      continue;
    }

    if (runDay.dateText === longRunDay.dateText) {
      applyWorkoutSubtype(
        draft,
        getLongRunSubtype({
          input: input.input,
          metrics: input.metrics,
          weekPlan: input.weekPlan,
          runDaysPerWeek: effectiveRunDays.length,
        }),
      );
      continue;
    }

    applyWorkoutSubtype(draft, "easy_base");
  }

  assignQualityDrafts({
    drafts,
    input: input.input,
    metrics: input.metrics,
    weekPlan: input.weekPlan,
    runDays: effectiveRunDays,
    longRunDay,
  });
  assignMediumLongDraft({
    drafts,
    input: input.input,
    metrics: input.metrics,
    weekPlan: input.weekPlan,
    runDays: effectiveRunDays,
    longRunDay,
  });
  assignRecoveryDrafts({
    drafts,
    weekPlan: input.weekPlan,
    runDays: effectiveRunDays,
  });
  assignStrideDraft({
    drafts,
    input: input.input,
    metrics: input.metrics,
    weekPlan: input.weekPlan,
    runDays: effectiveRunDays,
    longRunDay,
  });
  assignOptionalSupportDraft({
    drafts,
    input: input.input,
    weekPlan: input.weekPlan,
  });

  return drafts;
}

function getLongRunDraftDay(input: {
  runDays: PlannedDay[];
  raceDay?: PlannedDay;
  preferredLongRunDay: TrainingDay;
}): PlannedDay {
  if (input.raceDay) {
    return input.raceDay;
  }

  return (
    input.runDays.find((runDay) => runDay.dayLabel === input.preferredLongRunDay) ??
    input.runDays[input.runDays.length - 1]
  );
}

function getLongRunSubtype(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlan: WeekPlan;
  runDaysPerWeek: number;
}): PlanWorkoutSubtype {
  if (
    input.weekPlan.isCutback ||
    input.weekPlan.isTaper ||
    input.weekPlan.phase === "race_prep" ||
    input.input.athlete.injurySignal === "current_or_serious" ||
    input.input.history.recentRamp > 1.35 ||
    hasWeakLongRunDurability(input.input.history)
  ) {
    return "long_easy";
  }

  if (
    input.runDaysPerWeek >= 4 &&
    (input.weekPlan.phase === "specific" || input.weekPlan.phase === "peak") &&
    input.weekPlan.longRunKm >= input.metrics.peakLongRunKm * 0.62 &&
    input.metrics.feasibilityRating !== "not_credible" &&
    input.metrics.feasibilityRating !== "low_confidence" &&
    input.metrics.fitnessConfidence !== "low" &&
    input.metrics.volumeCategory !== "low_base" &&
    input.input.athlete.runningExperienceLevel !== "beginner" &&
    input.weekPlan.weekNumber % 3 === 0
  ) {
    return "long_mp_blocks";
  }

  if (
    input.runDaysPerWeek >= 3 &&
    (input.weekPlan.phase === "build" || input.weekPlan.phase === "specific") &&
    input.metrics.fitnessConfidence !== "low" &&
    input.weekPlan.weekNumber % 4 === 2
  ) {
    return "long_steady_finish";
  }

  return "long_easy";
}

function assignQualityDrafts(input: {
  drafts: WeekWorkoutDraft[];
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlan: WeekPlan;
  runDays: PlannedDay[];
  longRunDay: PlannedDay;
}): void {
  const runCount = input.runDays.length;

  if (runCount <= 2 || input.weekPlan.isCutback || input.weekPlan.isTaper) {
    return;
  }

  const primaryQualitySubtype = getPrimaryQualitySubtype({
    input: input.input,
    metrics: input.metrics,
    weekPlan: input.weekPlan,
    raceDistance: input.input.goal.raceType,
    phase: input.weekPlan.phase,
    weekNumber: input.weekPlan.weekNumber,
    runCount,
    volumeCategory: input.metrics.volumeCategory,
    runningExperienceLevel: input.input.athlete.runningExperienceLevel,
    fitnessConfidence: input.metrics.fitnessConfidence,
  });
  const qualityDay = pickQualityDay({
    candidates: input.runDays.filter(
      (runDay) => runDay.dateText !== input.longRunDay.dateText,
    ),
    longRunDay: input.longRunDay,
    role: getRoleForSubtype(primaryQualitySubtype),
    preferredWorkoutDays: input.input.availability.preferredWorkoutDays,
    assumptions: input.input.assumptions,
  });

  if (qualityDay) {
    applyWorkoutSubtype(getDraftForDay(input.drafts, qualityDay), primaryQualitySubtype);
  } else {
    const steadyDay = input.runDays.find(
      (runDay) => runDay.dateText !== input.longRunDay.dateText,
    );

    if (steadyDay) {
      applyWorkoutSubtype(getDraftForDay(input.drafts, steadyDay), "steady_aerobic");
    }
  }

  const canAddSecondControlledStimulus =
    runCount >= 6 &&
    isAggressivePlanMode(input.input.goal.planMode) &&
    (input.weekPlan.phase === "specific" || input.weekPlan.phase === "peak") &&
    input.metrics.volumeCategory !== "low_base" &&
    input.input.athlete.runningExperienceLevel !== "beginner" &&
    (input.input.athlete.age === null || input.input.athlete.age < 50) &&
    getBodyLoadToleranceMultiplier({
      athlete: input.input.athlete,
      avgKm6w: input.input.history.avgKm6w,
      planMode: input.input.goal.planMode,
    }) >= 1 &&
    input.metrics.fitnessConfidence !== "low";

  if (!canAddSecondControlledStimulus) {
    return;
  }

  const secondQualityDay = pickSecondQualityDay({
    candidates: input.runDays.filter((runDay) => {
      const draft = getDraftForDay(input.drafts, runDay);

      return (
        runDay.dateText !== input.longRunDay.dateText &&
        draft.stress === "easy" &&
        daysBetween(runDay.date, input.longRunDay.date) >= 2
      );
    }),
    preferredWorkoutDays: input.input.availability.preferredWorkoutDays,
  });

  if (secondQualityDay) {
    applyWorkoutSubtype(getDraftForDay(input.drafts, secondQualityDay), "mp_steady");
  }
}

function getPrimaryQualitySubtype(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlan: WeekPlan;
  raceDistance: RaceDistance;
  phase: PhaseLabel;
  weekNumber: number;
  runCount: number;
  volumeCategory: VolumeCategory;
  runningExperienceLevel: AthleteProfile["runningExperienceLevel"];
  fitnessConfidence: FitnessConfidence;
}): PlanWorkoutSubtype {
  const hillExposureSupport = getHillExposureSupport(input);

  if (
    hillExposureSupport === "repeats" &&
    (input.phase === "base" || input.phase === "build") &&
    input.weekNumber % 4 === 0 &&
    input.weekNumber >= 4
  ) {
    return "hill_repeats";
  }

  if (
    input.runningExperienceLevel === "beginner" ||
    input.volumeCategory === "low_base" ||
    input.fitnessConfidence === "low" ||
    input.input.athlete.injurySignal === "current_or_serious" ||
    (input.input.athlete.age !== null && input.input.athlete.age >= 55) ||
    input.input.history.recentRamp > 1.35
  ) {
    if (input.phase === "race_prep") {
      return input.raceDistance === "half_marathon" ? "hm_pace_blocks" : "mp_steady";
    }

    if (
      !input.input.environment.flatRoutesAvailable ||
      input.input.environment.trailAccess ||
      input.input.environment.weatherCaution ||
      input.fitnessConfidence === "low"
    ) {
      return "fartlek";
    }

    return "steady_aerobic";
  }

  if (input.phase === "race_prep") {
    return input.raceDistance === "half_marathon" ? "hm_pace_blocks" : "mp_steady";
  }

  if (input.runCount === 3) {
    if (
      input.input.environment.effortTargetBias ||
      hasWeakLongRunDurability(input.input.history)
    ) {
      return "fartlek";
    }

    return input.phase === "base" ? "steady_aerobic" : "cruise_intervals";
  }

  if (input.raceDistance === "half_marathon") {
    if (input.phase === "specific" && input.weekNumber % 2 === 0) {
      return "hm_pace_blocks";
    }

    if (input.weekNumber % 3 === 0) {
      if (
        input.input.environment.effortTargetBias ||
        hasWeakLongRunDurability(input.input.history)
      ) {
        return "fartlek";
      }

      return input.input.athlete.age !== null && input.input.athlete.age >= 45
        ? "cruise_intervals"
        : "vo2_intervals";
    }

    return "cruise_intervals";
  }

  if (input.phase === "specific" || input.phase === "peak") {
    return input.weekNumber % 3 === 0 ? "mp_steady" : "broken_tempo";
  }

  if (
    input.phase === "build" &&
    input.weekNumber % 4 === 0
  ) {
    if (
      input.input.environment.effortTargetBias ||
      hasWeakLongRunDurability(input.input.history)
    ) {
      return "fartlek";
    }

    return input.metrics.volumeCategory === "advanced_hobby"
      ? "vo2_intervals"
      : "fartlek";
  }

  return input.phase === "base" ? "steady_aerobic" : "cruise_intervals";
}

function getHillExposureSupport(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlan: WeekPlan;
  runningExperienceLevel: AthleteProfile["runningExperienceLevel"];
  fitnessConfidence: FitnessConfidence;
}): "none" | "strides" | "repeats" {
  if (
    !input.input.environment.hillsAvailable ||
    !input.input.environment.raceCourseLooksHilly ||
    input.weekPlan.isCutback ||
    input.weekPlan.isTaper ||
    input.weekPlan.isRaceWeek ||
    input.input.athlete.injurySignal === "current_or_serious" ||
    input.input.history.recentRamp > 1.35 ||
    input.input.history.elevationTolerance === "unknown" ||
    input.input.history.elevationTolerance === "low"
  ) {
    return "none";
  }

  if (
    input.runningExperienceLevel === "beginner" ||
    input.fitnessConfidence === "low" ||
    input.input.history.durabilityTrend === "poor" ||
    (input.input.athlete.age !== null && input.input.athlete.age >= 55)
  ) {
    return "strides";
  }

  if (
    input.input.history.elevationTolerance === "high" ||
    (input.input.history.elevationTolerance === "moderate" &&
      input.metrics.volumeCategory !== "low_base" &&
      input.input.history.durabilityTrend !== "caution")
  ) {
    return "repeats";
  }

  return "strides";
}

function hasWeakLongRunDurability(history: RecentTrainingHistory): boolean {
  return (
    history.durabilityTrend === "poor" ||
    (history.paceFadeAvgPercent !== null && history.paceFadeAvgPercent >= 6) ||
    (history.heartRateDriftAvgPercent !== null &&
      history.heartRateDriftAvgPercent >= 6)
  );
}

function pickQualityDay(input: {
  candidates: PlannedDay[];
  longRunDay: PlannedDay;
  role: WeekWorkoutDraft["role"];
  preferredWorkoutDays: TrainingDay[];
  assumptions: string[];
}): PlannedDay | null {
  const minimumGap = input.role === "interval" ? 3 : 2;
  const sortedCandidates = [...input.candidates].sort(
    (first, second) => first.date.getTime() - second.date.getTime(),
  );
  const safeCandidates = sortedCandidates.filter((candidate) => {
    const daysUntilLongRun = daysBetween(candidate.date, input.longRunDay.date);
    const daysAfterLongRun = daysBetween(input.longRunDay.date, candidate.date);

    return daysUntilLongRun >= minimumGap || daysAfterLongRun >= 2;
  });
  const preferredSafeCandidate = safeCandidates.find((candidate) =>
    input.preferredWorkoutDays.includes(candidate.dayLabel),
  );

  if (preferredSafeCandidate) {
    addUniqueAssumption(
      input.assumptions,
      `Preferred workout day (${formatDayLabel(preferredSafeCandidate.dayLabel)}) is used for quality work when spacing rules allow it.`,
    );
    return preferredSafeCandidate;
  }

  if (
    input.preferredWorkoutDays.length > 0 &&
    sortedCandidates.some((candidate) =>
      input.preferredWorkoutDays.includes(candidate.dayLabel),
    ) &&
    safeCandidates.length > 0
  ) {
    addUniqueAssumption(
      input.assumptions,
      "Saved preferred workout days conflicted with hard-day spacing in at least one week, so the safer quality day was used.",
    );
  }

  return safeCandidates[0] ?? null;
}

function pickSecondQualityDay(input: {
  candidates: PlannedDay[];
  preferredWorkoutDays: TrainingDay[];
}): PlannedDay | null {
  if (input.candidates.length === 0) {
    return null;
  }

  return (
    [...input.candidates]
      .reverse()
      .find((candidate) => input.preferredWorkoutDays.includes(candidate.dayLabel)) ??
    input.candidates[input.candidates.length - 1]
  );
}

function applyWorkoutSubtype(
  draft: WeekWorkoutDraft,
  subtype: PlanWorkoutSubtype,
): void {
  Object.assign(draft, {
    workoutType: getWorkoutTypeForSubtype(subtype),
    subtype,
    role: getRoleForSubtype(subtype),
    stress: getStressForSubtype(subtype),
    title: getTitleForSubtype(subtype),
  } satisfies Partial<WeekWorkoutDraft>);
}

function assignMediumLongDraft(input: {
  drafts: WeekWorkoutDraft[];
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlan: WeekPlan;
  runDays: PlannedDay[];
  longRunDay: PlannedDay;
}): void {
  if (
    input.runDays.length < 5 ||
    input.weekPlan.isTaper ||
    input.weekPlan.phase === "race_prep"
  ) {
    return;
  }

  const candidates = input.runDays.filter((runDay) => {
    const draft = getDraftForDay(input.drafts, runDay);

    return runDay.dateText !== input.longRunDay.dateText && draft.stress === "easy";
  });
  const mediumLongDay =
    candidates.find((candidate) => candidate.dayLabel === "wednesday") ??
    candidates.find((candidate) => candidate.dayLabel === "thursday") ??
    candidates[Math.floor(candidates.length / 2)];

  if (!mediumLongDay) {
    return;
  }

  const mediumLongSubtype =
    input.metrics.fitnessConfidence !== "low" &&
    input.input.athlete.runningExperienceLevel !== "beginner" &&
    (input.weekPlan.phase === "build" || input.weekPlan.phase === "specific")
      ? "medium_long_steady"
      : "medium_long_easy";

  applyWorkoutSubtype(getDraftForDay(input.drafts, mediumLongDay), mediumLongSubtype);
}

function assignRecoveryDrafts(input: {
  drafts: WeekWorkoutDraft[];
  weekPlan: WeekPlan;
  runDays: PlannedDay[];
}): void {
  if (input.runDays.length < 5) {
    return;
  }

  const sortedRunDays = [...input.runDays].sort(
    (first, second) => first.date.getTime() - second.date.getTime(),
  );
  const firstRunDay = sortedRunDays[0];

  if (!firstRunDay) {
    return;
  }

  const draft = getDraftForDay(input.drafts, firstRunDay);

  if (draft.stress === "easy") {
    applyWorkoutSubtype(draft, "recovery");
  }
}

function assignStrideDraft(input: {
  drafts: WeekWorkoutDraft[];
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlan: WeekPlan;
  runDays: PlannedDay[];
  longRunDay: PlannedDay;
}): void {
  if (
    input.runDays.length < 4 ||
    input.weekPlan.isTaper ||
    input.weekPlan.phase === "race_prep"
  ) {
    return;
  }

  const strideCandidate = input.runDays.find((runDay) => {
    const draft = getDraftForDay(input.drafts, runDay);

    return (
      draft.subtype === "easy_base" &&
      runDay.dateText !== input.longRunDay.dateText &&
      daysBetween(runDay.date, input.longRunDay.date) >= 2
    );
  });

  if (!strideCandidate) {
    return;
  }

  const hillExposureSupport = getHillExposureSupport({
    input: input.input,
    metrics: input.metrics,
    weekPlan: input.weekPlan,
    runningExperienceLevel: input.input.athlete.runningExperienceLevel,
    fitnessConfidence: input.metrics.fitnessConfidence,
  });
  const strideSubtype =
    hillExposureSupport !== "none" &&
    input.weekPlan.weekNumber % 3 === 0
      ? "hill_strides"
      : "easy_strides";

  applyWorkoutSubtype(getDraftForDay(input.drafts, strideCandidate), strideSubtype);
}

function assignOptionalSupportDraft(input: {
  drafts: WeekWorkoutDraft[];
  input: NormalizedPlanInput;
  weekPlan: WeekPlan;
}): void {
  if (
    input.weekPlan.isTaper ||
    input.weekPlan.isRaceWeek ||
    input.weekPlan.weekNumber % 4 !== 0
  ) {
    return;
  }

  const restDrafts = input.drafts.filter((draft) => draft.workoutType === "rest");
  const suitableRestDrafts = restDrafts.filter((draft) =>
    isSuitableOptionalSupportDay(draft, input.drafts),
  );

  if (suitableRestDrafts.length === 0) {
    return;
  }

  const preferredRestDraft =
    input.input.availability.preferredRestDay !== null
      ? suitableRestDrafts.find(
          (draft) => draft.day.dayLabel === input.input.availability.preferredRestDay,
        )
      : null;
  const supportDraft =
    preferredRestDraft ?? suitableRestDrafts[Math.floor(suitableRestDrafts.length / 2)];

  if (input.input.availability.crossTrainingAvailable) {
    applyWorkoutSubtype(supportDraft, "cross_training_optional");
    addUniqueAssumption(
      input.input.assumptions,
      "Cross-training availability is used only for optional low-impact support on suitable rest days.",
    );
    return;
  }

  applyWorkoutSubtype(supportDraft, "strength_optional");
}

function applyGoalReadinessPass(input: {
  drafts: WeekWorkoutDraft[];
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
}): { changed: boolean } {
  if (!isGoalReadinessConstructionSupported(input)) {
    return { changed: false };
  }

  let changed = false;

  if (
    ensureThresholdReadinessDraft({
      ...input,
      raceDistance: input.input.goal.raceType,
    })
  ) {
    changed = true;
  }

  if (
    ensureRacePaceReadinessDraft({
      ...input,
      raceDistance: input.input.goal.raceType,
    })
  ) {
    changed = true;
  }

  if (ensureMediumLongReadinessDraft(input)) {
    changed = true;
  }

  if (ensureTerrainReadinessDraft(input)) {
    changed = true;
  }

  return { changed };
}

function isGoalReadinessConstructionSupported(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
}): boolean {
  return (
    isGoalPaceFeasibilitySupported(input.metrics.feasibilityRating) &&
    input.metrics.fitnessConfidence !== "low" &&
    input.metrics.volumeCategory !== "low_base" &&
    input.input.athlete.injurySignal !== "current_or_serious" &&
    input.input.history.recentRamp <= 1.35 &&
    !hasWeakLongRunDurability(input.input.history)
  );
}

function isGoalPaceFeasibilitySupported(
  feasibilityRating: GoalFeasibilityRating,
): boolean {
  return (
    feasibilityRating === "realistic" ||
    feasibilityRating === "ambitious" ||
    feasibilityRating === "very_ambitious"
  );
}

function ensureThresholdReadinessDraft(input: {
  drafts: WeekWorkoutDraft[];
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
  raceDistance: RaceDistance;
}): boolean {
  if (input.input.availability.selectedRunningDays.length < 3) {
    return false;
  }

  const targetCount = getReadinessThresholdTargetCount({
    raceDistance: input.raceDistance,
    developmentWeekCount: getGoalReadinessDevelopmentWeeks(input.weekPlans).length,
  });
  const currentCount = countDraftsByRole(input.drafts, input.weekPlans, "threshold");

  if (currentCount >= targetCount) {
    return false;
  }

  const subtype: PlanWorkoutSubtype =
    input.raceDistance === "half_marathon" ? "cruise_intervals" : "broken_tempo";
  const candidate = findReadinessUpgradeCandidate({
    drafts: input.drafts,
    weekPlans: input.weekPlans,
    candidateRoles: ["steady", "easy"],
    targetSubtype: subtype,
    preferLatest: false,
  });

  if (!candidate) {
    return false;
  }

  applyWorkoutSubtype(candidate, subtype);
  return true;
}

function ensureRacePaceReadinessDraft(input: {
  drafts: WeekWorkoutDraft[];
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
  raceDistance: RaceDistance;
}): boolean {
  if (input.input.availability.selectedRunningDays.length < 4) {
    return false;
  }

  const developmentWeekCount = getGoalReadinessDevelopmentWeeks(input.weekPlans).length;
  const targetCount = getReadinessRacePaceTargetCount({
    raceDistance: input.raceDistance,
    developmentWeekCount,
  });
  const currentCount =
    countDraftsByRole(input.drafts, input.weekPlans, "race_pace") +
    countDraftsByRole(input.drafts, input.weekPlans, "long_race_specific");

  if (currentCount >= targetCount) {
    return false;
  }

  const racePaceSubtype: PlanWorkoutSubtype =
    input.raceDistance === "half_marathon" ? "hm_pace_blocks" : "mp_steady";
  const racePaceCandidate = findReadinessUpgradeCandidate({
    drafts: input.drafts,
    weekPlans: input.weekPlans,
    candidateRoles: ["steady", "threshold", "easy"],
    targetSubtype: racePaceSubtype,
    preferLatest: true,
  });

  if (racePaceCandidate) {
    applyWorkoutSubtype(racePaceCandidate, racePaceSubtype);
    return true;
  }

  if (input.raceDistance !== "marathon") {
    return false;
  }

  const longRunCandidate = findRaceSpecificLongRunCandidate({
    drafts: input.drafts,
    weekPlans: input.weekPlans,
    metrics: input.metrics,
  });

  if (!longRunCandidate) {
    return false;
  }

  applyWorkoutSubtype(longRunCandidate, "long_mp_blocks");
  return true;
}

function ensureMediumLongReadinessDraft(input: {
  drafts: WeekWorkoutDraft[];
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
}): boolean {
  if (input.input.availability.selectedRunningDays.length < 5) {
    return false;
  }

  if (countDraftsByRole(input.drafts, input.weekPlans, "medium_long") > 0) {
    return false;
  }

  const subtype: PlanWorkoutSubtype =
    input.metrics.fitnessConfidence === "high" ? "medium_long_steady" : "medium_long_easy";
  const candidate = findReadinessUpgradeCandidate({
    drafts: input.drafts,
    weekPlans: input.weekPlans,
    candidateRoles: ["easy"],
    targetSubtype: subtype,
    preferLatest: false,
  });

  if (!candidate) {
    return false;
  }

  applyWorkoutSubtype(candidate, subtype);
  return true;
}

function ensureTerrainReadinessDraft(input: {
  drafts: WeekWorkoutDraft[];
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
}): boolean {
  if (
    !input.input.environment.raceCourseLooksHilly ||
    !input.input.environment.hillsAvailable ||
    countDraftsBySubtype(input.drafts, input.weekPlans, [
      "hill_strides",
      "hill_repeats",
    ]) > 0
  ) {
    return false;
  }

  const hillExposureSupport = getHillExposureSupport({
    input: input.input,
    metrics: input.metrics,
    weekPlan: getLastGoalReadinessDevelopmentWeek(input.weekPlans),
    runningExperienceLevel: input.input.athlete.runningExperienceLevel,
    fitnessConfidence: input.metrics.fitnessConfidence,
  });

  if (hillExposureSupport === "none") {
    return false;
  }

  const candidate = findReadinessUpgradeCandidate({
    drafts: input.drafts,
    weekPlans: input.weekPlans,
    candidateRoles: ["easy"],
    targetSubtype: "hill_strides",
    preferLatest: false,
  });

  if (!candidate) {
    return false;
  }

  applyWorkoutSubtype(candidate, "hill_strides");
  return true;
}

function findReadinessUpgradeCandidate(input: {
  drafts: WeekWorkoutDraft[];
  weekPlans: WeekPlan[];
  candidateRoles: WeekWorkoutDraft["role"][];
  targetSubtype: PlanWorkoutSubtype;
  preferLatest: boolean;
}): WeekWorkoutDraft | null {
  const targetStress = getStressForSubtype(input.targetSubtype);
  const targetRole = getRoleForSubtype(input.targetSubtype);
  const developmentWeekNumbers = new Set(
    getGoalReadinessDevelopmentWeeks(input.weekPlans).map((weekPlan) => weekPlan.weekNumber),
  );
  const candidates = input.drafts
    .filter((draft) => {
      if (!developmentWeekNumbers.has(draft.day.weekNumber)) {
        return false;
      }

      if (!input.candidateRoles.includes(draft.role)) {
        return false;
      }

      if (draft.role === "race_day" || draft.subtype === input.targetSubtype) {
        return false;
      }

      if (!runWorkoutTypes.has(draft.workoutType)) {
        return false;
      }

      if (targetStress === "hard" && hasAdjacentHardDraft(draft, input.drafts)) {
        return false;
      }

      if (
        targetStress === "hard" &&
        (targetRole === "threshold" || targetRole === "race_pace") &&
        isTooCloseToLongRun(draft, input.drafts)
      ) {
        return false;
      }

      return true;
    })
    .sort((first, second) =>
      input.preferLatest
        ? second.day.date.getTime() - first.day.date.getTime()
        : first.day.date.getTime() - second.day.date.getTime(),
    );

  return candidates[0] ?? null;
}

function findRaceSpecificLongRunCandidate(input: {
  drafts: WeekWorkoutDraft[];
  weekPlans: WeekPlan[];
  metrics: DerivedMetrics;
}): WeekWorkoutDraft | null {
  const developmentWeekNumbers = new Set(
    getGoalReadinessDevelopmentWeeks(input.weekPlans).map((weekPlan) => weekPlan.weekNumber),
  );

  return (
    input.drafts
      .filter((draft) => {
        const weekPlan = input.weekPlans[draft.day.weekNumber - 1];

        return (
          weekPlan !== undefined &&
          developmentWeekNumbers.has(draft.day.weekNumber) &&
          draft.role !== "race_day" &&
          (draft.subtype === "long_easy" || draft.subtype === "long_steady_finish") &&
          weekPlan.longRunKm >= input.metrics.peakLongRunKm * 0.62 &&
          !hasAdjacentHardDraft(draft, input.drafts)
        );
      })
      .sort((first, second) => second.day.date.getTime() - first.day.date.getTime())[0] ??
    null
  );
}

function countDraftsByRole(
  drafts: WeekWorkoutDraft[],
  weekPlans: WeekPlan[],
  role: WeekWorkoutDraft["role"],
): number {
  const developmentWeekNumbers = new Set(
    getGoalReadinessDevelopmentWeeks(weekPlans).map((weekPlan) => weekPlan.weekNumber),
  );

  return drafts.filter(
    (draft) =>
      developmentWeekNumbers.has(draft.day.weekNumber) &&
      draft.role === role &&
      draft.role !== "race_day",
  ).length;
}

function countDraftsBySubtype(
  drafts: WeekWorkoutDraft[],
  weekPlans: WeekPlan[],
  subtypes: PlanWorkoutSubtype[],
): number {
  const developmentWeekNumbers = new Set(
    getGoalReadinessDevelopmentWeeks(weekPlans).map((weekPlan) => weekPlan.weekNumber),
  );

  return drafts.filter(
    (draft) =>
      developmentWeekNumbers.has(draft.day.weekNumber) &&
      subtypes.includes(draft.subtype),
  ).length;
}

function getGoalReadinessDevelopmentWeeks(weekPlans: WeekPlan[]): WeekPlan[] {
  const specificPeakWeeks = weekPlans.filter(
    (weekPlan) =>
      !weekPlan.isRaceWeek &&
      !weekPlan.isTaper &&
      (weekPlan.phase === "specific" || weekPlan.phase === "peak"),
  );

  if (specificPeakWeeks.length > 0) {
    return specificPeakWeeks;
  }

  return weekPlans.filter(
    (weekPlan) =>
      !weekPlan.isRaceWeek &&
      !weekPlan.isTaper &&
      (weekPlan.phase === "race_prep" || weekPlan.phase === "build"),
  );
}

function getLastGoalReadinessDevelopmentWeek(weekPlans: WeekPlan[]): WeekPlan {
  const developmentWeeks = getGoalReadinessDevelopmentWeeks(weekPlans);
  const fallbackWeek = weekPlans[0];

  if (!fallbackWeek) {
    throw new Error("Cannot build goal-readiness metadata without any plan weeks.");
  }

  return developmentWeeks[developmentWeeks.length - 1] ?? fallbackWeek;
}

function getReadinessThresholdTargetCount(input: {
  raceDistance: RaceDistance;
  developmentWeekCount: number;
}): number {
  if (input.raceDistance === "half_marathon") {
    return input.developmentWeekCount >= 6 ? 3 : 2;
  }

  return input.developmentWeekCount >= 6 ? 2 : 1;
}

function getReadinessRacePaceTargetCount(input: {
  raceDistance: RaceDistance;
  developmentWeekCount: number;
}): number {
  if (input.raceDistance === "half_marathon") {
    return input.developmentWeekCount >= 4 ? 2 : 1;
  }

  return input.developmentWeekCount >= 6 ? 2 : 1;
}

function hasAdjacentHardDraft(
  candidateDraft: WeekWorkoutDraft,
  drafts: WeekWorkoutDraft[],
): boolean {
  return drafts.some(
    (draft) =>
      draft !== candidateDraft &&
      draft.stress === "hard" &&
      Math.abs(daysBetween(draft.day.date, candidateDraft.day.date)) <= 1,
  );
}

function isTooCloseToLongRun(
  candidateDraft: WeekWorkoutDraft,
  drafts: WeekWorkoutDraft[],
): boolean {
  const sameWeekLongRun = drafts.find(
    (draft) =>
      draft.day.weekNumber === candidateDraft.day.weekNumber &&
      (draft.role === "long_easy" ||
        draft.role === "long_steady" ||
        draft.role === "long_race_specific" ||
        draft.role === "race_day"),
  );

  if (!sameWeekLongRun) {
    return false;
  }

  const daysUntilLongRun = daysBetween(candidateDraft.day.date, sameWeekLongRun.day.date);

  return daysUntilLongRun > 0 && daysUntilLongRun <= 2;
}

function isSuitableOptionalSupportDay(
  candidateDraft: WeekWorkoutDraft,
  weekDrafts: WeekWorkoutDraft[],
): boolean {
  return !weekDrafts.some((draft) => {
    if (
      draft.stress !== "hard" &&
      draft.role !== "long_easy" &&
      draft.role !== "long_steady" &&
      draft.role !== "long_race_specific" &&
      draft.role !== "race_day"
    ) {
      return false;
    }

    return Math.abs(daysBetween(candidateDraft.day.date, draft.day.date)) <= 1;
  });
}

function softenUnsafeHardWorkoutSpacing(drafts: WeekWorkoutDraft[]): void {
  const sortedDrafts = [...drafts].sort(
    (first, second) => first.day.date.getTime() - second.day.date.getTime(),
  );

  for (let index = 1; index < sortedDrafts.length; index += 1) {
    const previousDraft = sortedDrafts[index - 1];
    const currentDraft = sortedDrafts[index];

    if (
      previousDraft.stress === "hard" &&
      currentDraft.stress === "hard" &&
      daysBetween(previousDraft.day.date, currentDraft.day.date) === 1 &&
      currentDraft.role !== "race_day"
    ) {
      softenDraftToEasy(currentDraft);
    }
  }

  for (const draft of sortedDrafts) {
    if (draft.role !== "interval") {
      continue;
    }

    const sameWeekLongRun = sortedDrafts.find(
      (candidate) =>
        candidate.day.weekNumber === draft.day.weekNumber &&
        (candidate.role === "long_easy" ||
          candidate.role === "long_steady" ||
          candidate.role === "long_race_specific" ||
          candidate.role === "race_day"),
    );

    if (
      sameWeekLongRun &&
      daysBetween(draft.day.date, sameWeekLongRun.day.date) > 0 &&
      daysBetween(draft.day.date, sameWeekLongRun.day.date) <= 2
    ) {
      softenDraftToSteady(draft);
    }
  }
}

function softenDraftToEasy(draft: WeekWorkoutDraft): void {
  applyWorkoutSubtype(draft, "easy_base");
}

function softenDraftToSteady(draft: WeekWorkoutDraft): void {
  applyWorkoutSubtype(draft, "steady_aerobic");
}

function enforceIntensityDistributionAndLoadRisk(input: {
  drafts: WeekWorkoutDraft[];
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
}): void {
  const capResult = enforceWeeklyIntensityCaps(input);
  const grayZoneResult = enforceWeeklyGrayZoneBalance(input);
  const stressJumpResult = enforceStressJumpRules(input);

  if (capResult.changed) {
    addUniqueWarning(
      input.input.warnings,
      "Weekly intensity caps softened one or more quality workouts so threshold, VO2, and repetition work stay within the plan's volume.",
    );
  }

  if (grayZoneResult.changed) {
    addUniqueWarning(
      input.input.warnings,
      "Moderate and race-specific running was limited in one or more weeks to avoid hidden gray-zone overload.",
    );
  }

  if (stressJumpResult.changed) {
    addUniqueWarning(
      input.input.warnings,
      "Weeks with simultaneous volume, long-run, intensity, or hill-load increases were softened to reduce load-stacking risk.",
    );
  }

  if (
    (capResult.changed || grayZoneResult.changed || stressJumpResult.changed) &&
    input.input.availability.selectedRunningDays.length <= 3
  ) {
    addUniqueWarning(
      input.input.warnings,
      "Low weekly run frequency limits how much quality work can be safely distributed, so some sessions stay easier than the goal mode might otherwise allow.",
    );
  }

  if (
    (capResult.changed || grayZoneResult.changed || stressJumpResult.changed) &&
    input.metrics.volumeCategory === "low_base"
  ) {
    addUniqueWarning(
      input.input.warnings,
      "Low recent running volume limits safe intensity distribution, so the plan protects easy aerobic work first.",
    );
  }
}

function enforceWeeklyIntensityCaps(input: {
  drafts: WeekWorkoutDraft[];
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
}): { changed: boolean } {
  let changed = false;

  for (let iteration = 0; iteration < 3; iteration += 1) {
    const audit = buildCurrentIntensityAudit(input);
    let changedThisIteration = false;

    for (const weeklySummary of audit.weeklySummaries) {
      const weekPlan = input.weekPlans[weeklySummary.weekNumber - 1];

      if (!weekPlan || weekPlan.isRaceWeek) {
        continue;
      }

      for (const flag of weeklySummary.loadRiskFlags) {
        const bucket =
          flag === "threshold_cap_exceeded"
            ? "threshold"
            : flag === "vo2_cap_exceeded"
              ? "vo2"
              : "repetition";

        if (
          softenWeekForIntensityBucket({
            drafts: input.drafts,
            weekNumber: weeklySummary.weekNumber,
            bucket,
          })
        ) {
          changed = true;
          changedThisIteration = true;
        }
      }
    }

    if (!changedThisIteration) {
      break;
    }
  }

  return { changed };
}

function enforceWeeklyGrayZoneBalance(input: {
  drafts: WeekWorkoutDraft[];
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
}): { changed: boolean } {
  let changed = false;
  const targets = getIntensityTargets(input.input.goal.planMode);

  for (let iteration = 0; iteration < 3; iteration += 1) {
    const audit = buildCurrentIntensityAudit(input);
    let changedThisIteration = false;

    for (const weeklySummary of audit.weeklySummaries) {
      const weekPlan = input.weekPlans[weeklySummary.weekNumber - 1];

      if (!weekPlan || weekPlan.isRaceWeek || weeklySummary.totalRunKm <= 0) {
        continue;
      }

      const moderateAndHardShare =
        weeklySummary.moderateShare + weeklySummary.hardShare;

      if (moderateAndHardShare <= targets.moderateHardMaxShare + 0.04) {
        continue;
      }

      if (
        softenWeekForGrayZone({
          drafts: input.drafts,
          weekNumber: weeklySummary.weekNumber,
        })
      ) {
        changed = true;
        changedThisIteration = true;
      }
    }

    if (!changedThisIteration) {
      break;
    }
  }

  return { changed };
}

function enforceStressJumpRules(input: {
  drafts: WeekWorkoutDraft[];
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
}): { changed: boolean } {
  let changed = false;

  for (let iteration = 0; iteration < 10; iteration += 1) {
    const audit = buildCurrentIntensityAudit(input);
    let changedThisIteration = false;

    for (let index = 1; index < input.weekPlans.length; index += 1) {
      const previousWeek = input.weekPlans[index - 1];
      const currentWeek = input.weekPlans[index];
      const previousSummary = audit.weeklySummaries[index - 1];
      const currentSummary = audit.weeklySummaries[index];

      if (
        !previousSummary ||
        !currentSummary ||
        currentWeek.isRaceWeek ||
        currentWeek.isCutback ||
        currentWeek.isTaper
      ) {
        continue;
      }

      const volumeJump =
        currentWeek.volumeKm > previousWeek.volumeKm + Math.max(2, previousWeek.volumeKm * 0.06);
      const longRunJump =
        currentWeek.longRunKm > previousWeek.longRunKm + Math.max(1, previousWeek.longRunKm * 0.08);
      const intensityJump =
        currentSummary.hardKm + currentSummary.moderateKm >
        previousSummary.hardKm + previousSummary.moderateKm + 1;
      const hillJump =
        currentSummary.hillLoadKm > previousSummary.hillLoadKm + 0.8;
      const jumpCount = [volumeJump, longRunJump, intensityJump, hillJump].filter(
        Boolean,
      ).length;

      if (
        longRunJump &&
        hasLongRunIntensity(input.drafts, currentWeek.weekNumber) &&
        !canCarryLongRunIntensityIncrease(input)
      ) {
        if (
          softenLongRunIntensity({
            drafts: input.drafts,
            weekNumber: currentWeek.weekNumber,
          })
        ) {
          changed = true;
          changedThisIteration = true;
          continue;
        }
      }

      if (jumpCount < 3) {
        continue;
      }

      if (
        softenWeekForLoadStack({
          drafts: input.drafts,
          weekNumber: currentWeek.weekNumber,
        })
      ) {
        changed = true;
        changedThisIteration = true;
      }
    }

    if (!changedThisIteration) {
      break;
    }
  }

  return { changed };
}

function buildCurrentIntensityAudit(input: {
  drafts: WeekWorkoutDraft[];
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
}): PlanIntensityAudit {
  const resolvedDrafts = resolveWorkoutDrafts({
    drafts: input.drafts,
    input: input.input,
    metrics: input.metrics,
    weekPlans: input.weekPlans,
  });

  return buildIntensityAudit({
    resolvedDrafts,
    weekPlans: input.weekPlans,
  });
}

function buildIntensityAudit(input: {
  resolvedDrafts: ResolvedWorkoutDraft[];
  weekPlans: WeekPlan[];
}): PlanIntensityAudit {
  const weeklySummaries = input.weekPlans.map((weekPlan) =>
    summarizeWeeklyIntensity({
      weekNumber: weekPlan.weekNumber,
      volumeKm: weekPlan.volumeKm,
      workouts: input.resolvedDrafts
        .filter((resolvedDraft) => resolvedDraft.draft.day.weekNumber === weekPlan.weekNumber)
        .map((resolvedDraft) => ({
          subtype: resolvedDraft.prescription.subtype,
          role: resolvedDraft.prescription.role,
          stress: resolvedDraft.prescription.stress,
          distanceKm: resolvedDraft.prescription.distanceKm,
          durationMin: resolvedDraft.prescription.durationMin,
          targetPaceMaxSecPerKm:
            resolvedDraft.prescription.targetPaceMaxSecPerKm,
          terrain: resolvedDraft.prescription.terrain,
          variables: resolvedDraft.prescription.variables,
        })),
    }),
  );

  return {
    weeklySummaries,
    planSummary: summarizePlanIntensity(weeklySummaries),
  };
}

function softenWeekForIntensityBucket(input: {
  drafts: WeekWorkoutDraft[];
  weekNumber: number;
  bucket: "threshold" | "vo2" | "repetition";
}): boolean {
  const weekDrafts = getWeekDrafts(input.drafts, input.weekNumber);
  const candidates = weekDrafts.filter((draft) => {
    if (draft.role === "race_day") {
      return false;
    }

    if (input.bucket === "threshold") {
      return draft.role === "threshold";
    }

    if (input.bucket === "vo2") {
      return draft.subtype === "vo2_intervals" || draft.subtype === "hill_repeats";
    }

    return (
      draft.subtype === "easy_strides" ||
      draft.subtype === "hill_strides" ||
      draft.subtype === "fartlek"
    );
  });
  const candidate = getLatestDraft(candidates);

  if (!candidate) {
    return false;
  }

  if (input.bucket === "threshold") {
    softenDraftToSteady(candidate);
    return true;
  }

  if (input.bucket === "vo2") {
    applyWorkoutSubtype(candidate, "fartlek");
    return true;
  }

  softenDraftToEasy(candidate);
  return true;
}

function softenWeekForGrayZone(input: {
  drafts: WeekWorkoutDraft[];
  weekNumber: number;
}): boolean {
  const weekDrafts = getWeekDrafts(input.drafts, input.weekNumber);
  const candidate =
    getLatestDraft(
      weekDrafts.filter((draft) =>
        draft.subtype === "long_mp_blocks" ||
        draft.subtype === "mp_steady" ||
        draft.subtype === "hm_pace_blocks" ||
        draft.subtype === "long_steady_finish" ||
        draft.subtype === "medium_long_steady" ||
        draft.subtype === "steady_aerobic" ||
        draft.subtype === "fartlek",
      ),
    ) ?? null;

  if (!candidate) {
    return false;
  }

  softenGrayZoneDraft(candidate);
  return true;
}

function softenWeekForLoadStack(input: {
  drafts: WeekWorkoutDraft[];
  weekNumber: number;
}): boolean {
  const weekDrafts = getWeekDrafts(input.drafts, input.weekNumber);
  const candidate =
    getLatestDraft(
      weekDrafts.filter((draft) =>
        draft.subtype === "hill_repeats" ||
        draft.subtype === "vo2_intervals" ||
        draft.subtype === "long_mp_blocks" ||
        draft.subtype === "long_steady_finish" ||
        draft.subtype === "mp_steady" ||
        draft.subtype === "hm_pace_blocks" ||
        draft.subtype === "medium_long_steady" ||
        draft.subtype === "steady_aerobic" ||
        draft.subtype === "fartlek" ||
        draft.subtype === "hill_strides" ||
        draft.subtype === "easy_strides" ||
        draft.role === "threshold",
      ),
    ) ?? null;

  if (!candidate) {
    return false;
  }

  if (candidate.role === "threshold") {
    softenDraftToSteady(candidate);
    return true;
  }

  softenGrayZoneDraft(candidate);
  return true;
}

function softenLongRunIntensity(input: {
  drafts: WeekWorkoutDraft[];
  weekNumber: number;
}): boolean {
  const longRunDraft = getWeekDrafts(input.drafts, input.weekNumber).find(
    (draft) =>
      draft.subtype === "long_mp_blocks" ||
      draft.subtype === "long_steady_finish",
  );

  if (!longRunDraft) {
    return false;
  }

  applyWorkoutSubtype(longRunDraft, "long_easy");
  return true;
}

function softenGrayZoneDraft(draft: WeekWorkoutDraft): void {
  if (draft.subtype === "long_mp_blocks" || draft.subtype === "long_steady_finish") {
    applyWorkoutSubtype(draft, "long_easy");
    return;
  }

  if (draft.subtype === "medium_long_steady") {
    applyWorkoutSubtype(draft, "medium_long_easy");
    return;
  }

  if (draft.subtype === "hill_repeats" || draft.subtype === "vo2_intervals") {
    applyWorkoutSubtype(draft, "fartlek");
    return;
  }

  softenDraftToEasy(draft);
}

function hasLongRunIntensity(
  drafts: WeekWorkoutDraft[],
  weekNumber: number,
): boolean {
  return getWeekDrafts(drafts, weekNumber).some(
    (draft) =>
      draft.subtype === "long_mp_blocks" ||
      draft.subtype === "long_steady_finish",
  );
}

function canCarryLongRunIntensityIncrease(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
}): boolean {
  return (
    input.input.athlete.runningExperienceLevel === "advanced" &&
    input.metrics.fitnessConfidence === "high" &&
    input.metrics.volumeCategory !== "low_base" &&
    input.input.history.longestRunToWeeklyVolumeRatio >= 0.28
  );
}

function getIntensityTargets(planMode: PlanMode): {
  moderateHardMaxShare: number;
  hardMaxShare: number;
} {
  const targets: Record<
    PlanMode,
    { moderateHardMaxShare: number; hardMaxShare: number }
  > = {
    relaxed: { moderateHardMaxShare: 0.15, hardMaxShare: 0.05 },
    moderate: { moderateHardMaxShare: 0.2, hardMaxShare: 0.08 },
    aggressive: { moderateHardMaxShare: 0.25, hardMaxShare: 0.1 },
    very_aggressive: { moderateHardMaxShare: 0.28, hardMaxShare: 0.1 },
  };

  return targets[planMode];
}

function getWeekDrafts(
  drafts: WeekWorkoutDraft[],
  weekNumber: number,
): WeekWorkoutDraft[] {
  return drafts.filter((draft) => draft.day.weekNumber === weekNumber);
}

function getLatestDraft(drafts: WeekWorkoutDraft[]): WeekWorkoutDraft | null {
  if (drafts.length === 0) {
    return null;
  }

  return [...drafts].sort(
    (first, second) => second.day.date.getTime() - first.day.date.getTime(),
  )[0];
}

function buildPrescriptionFromDraft(input: {
  draft: WeekWorkoutDraft;
  weekDrafts: WeekWorkoutDraft[];
  weekPlan: WeekPlan;
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
}): WorkoutPrescription {
  const rawDistanceKm = getDraftDistanceKm(input);
  const terrain = getWorkoutTerrain({
    draft: input.draft,
    weekNumber: input.weekPlan.weekNumber,
    environment: input.input.environment,
    history: input.input.history,
  });
  const resolvedPrescription = resolveWorkoutPrescription({
    subtype: input.draft.subtype,
    phase: input.weekPlan.phase,
    raceDistance: input.input.goal.raceType,
    weekNumber: input.weekPlan.weekNumber,
    weeklyVolumeKm: input.weekPlan.volumeKm,
    runDaysPerWeek: input.input.availability.selectedRunningDays.length,
    longRunKm: input.weekPlan.longRunKm,
    peakLongRunKm: input.metrics.peakLongRunKm,
    targetDistanceKm: rawDistanceKm,
    maxSessionDurationMin: getSessionDurationCapMin(
      input.draft.day.dayLabel,
      input.input.availability,
    ),
    dayLabel: input.draft.day.dayLabel,
    terrain,
    flatRoutesAvailable: input.input.environment.flatRoutesAvailable,
    trailAccess: input.input.environment.trailAccess,
    raceCourseLooksHilly: input.input.environment.raceCourseLooksHilly,
    effortTargetBias: input.input.environment.effortTargetBias,
    weatherCaution: input.input.environment.weatherCaution,
    fitnessConfidence: input.metrics.fitnessConfidence,
    feasibilityRating: input.metrics.feasibilityRating,
    paces: {
      easySecPerKm: input.metrics.easySecPerKm,
      thresholdSecPerKm: input.metrics.thresholdSecPerKm,
      currentRacePaceSecPerKm: input.metrics.currentRacePaceSecPerKm,
      bridgeRacePaceSecPerKm: input.metrics.bridgeRacePaceSecPerKm,
      goalRacePaceSecPerKm: input.metrics.goalRacePaceSecPerKm,
    },
    advancedTargets: input.input.athlete.advancedTargets,
  });

  if (resolvedPrescription.durationWasCapped) {
    addUniqueWarning(
      input.input.warnings,
      "Some generated workouts were shortened to respect saved maximum weekday or weekend session duration.",
    );
  }

  return {
    ...input.draft.day,
    subtype: input.draft.subtype,
    role: input.draft.role,
    stress: input.draft.stress,
    workoutType: resolvedPrescription.workoutType,
    title: resolvedPrescription.title,
    description: resolvedPrescription.description,
    distanceKm: resolvedPrescription.distanceKm,
    durationMin: resolvedPrescription.durationMin,
    targetPaceMinSecPerKm: resolvedPrescription.targetPaceMinSecPerKm,
    targetPaceMaxSecPerKm: resolvedPrescription.targetPaceMaxSecPerKm,
    targetHrZone: resolvedPrescription.targetHrZone,
    terrain,
    purpose: resolvedPrescription.purpose,
    instructions: resolvedPrescription.instructions,
    structuredWorkout: resolvedPrescription.structuredWorkout,
    variables: resolvedPrescription.variables,
  };
}

function getDraftDistanceKm(input: {
  draft: WeekWorkoutDraft;
  weekDrafts: WeekWorkoutDraft[];
  weekPlan: WeekPlan;
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
}): number | null {
  if (
    input.draft.workoutType === "rest" ||
    input.draft.workoutType === "strength_optional" ||
    input.draft.workoutType === "cross_training"
  ) {
    return null;
  }

  if (input.draft.role === "race_day") {
    return distanceKmByRace[input.input.goal.raceType];
  }

  if (input.draft.role === "calibration") {
    return input.input.goal.raceType === "marathon" ? 5 : 4;
  }

  if (
    input.draft.role === "long_easy" ||
    input.draft.role === "long_steady" ||
    input.draft.role === "long_race_specific"
  ) {
    return input.weekPlan.longRunKm;
  }

  const longRunDistance = input.weekDrafts
    .filter(
      (draft) =>
        draft.role === "long_easy" ||
        draft.role === "long_steady" ||
        draft.role === "long_race_specific" ||
        draft.role === "race_day",
    )
    .reduce((total, draft) => {
      if (draft.role === "race_day") {
        return total + distanceKmByRace[input.input.goal.raceType];
      }

      return total + input.weekPlan.longRunKm;
    }, 0);
  const calibrationDistance = input.weekDrafts.some(
    (draft) => draft.role === "calibration",
  )
    ? input.input.goal.raceType === "marathon"
      ? 5
      : 4
    : 0;
  const distributableDrafts = input.weekDrafts.filter(
    (draft) =>
      runWorkoutTypes.has(draft.workoutType) &&
      draft.role !== "calibration" &&
      draft.role !== "long_easy" &&
      draft.role !== "long_steady" &&
      draft.role !== "long_race_specific" &&
      draft.role !== "race_day",
  );
  const remainingVolumeKm = Math.max(
    0,
    input.weekPlan.volumeKm - longRunDistance - calibrationDistance,
  );
  const totalWeight = distributableDrafts.reduce(
    (total, draft) => total + getDistanceWeight(draft.role),
    0,
  );
  const rawDistance =
    totalWeight > 0
      ? remainingVolumeKm * (getDistanceWeight(input.draft.role) / totalWeight)
      : 0;

  return roundDistance(
    clamp(
      rawDistance,
      getMinimumDistanceKm(input.draft.role, input.input.goal.raceType),
      getMaximumDistanceKm(input.draft.role, input.weekPlan.longRunKm),
    ),
  );
}

function getDistanceWeight(role: WeekWorkoutDraft["role"]): number {
  const weights: Record<WeekWorkoutDraft["role"], number> = {
    calibration: 1,
    easy: 1,
    recovery: 0.7,
    medium_long: 1.45,
    steady: 1.15,
    threshold: 1.15,
    interval: 1.05,
    race_pace: 1.2,
    long_easy: 0,
    long_steady: 0,
    long_race_specific: 0,
    race_day: 0,
    rest: 0,
    strength: 0,
    cross_training: 0,
  };

  return weights[role];
}

function getMinimumDistanceKm(
  role: WeekWorkoutDraft["role"],
  raceDistance: RaceDistance,
): number {
  if (role === "recovery") {
    return 3;
  }

  if (role === "medium_long") {
    return raceDistance === "marathon" ? 8 : 6;
  }

  if (role === "threshold" || role === "interval" || role === "race_pace") {
    return 5;
  }

  return 4;
}

function getMaximumDistanceKm(
  role: WeekWorkoutDraft["role"],
  longRunKm: number,
): number {
  if (role === "recovery") {
    return 7;
  }

  if (role === "medium_long") {
    return Math.max(9, longRunKm * 0.7);
  }

  if (role === "threshold") {
    return 13;
  }

  if (role === "interval") {
    return 10;
  }

  if (role === "race_pace") {
    return 15;
  }

  if (role === "steady") {
    return 12;
  }

  return 11;
}

function getWorkoutTerrain(input: {
  draft: WeekWorkoutDraft;
  weekNumber: number;
  environment: EnvironmentProfile;
  history: RecentTrainingHistory;
}): TerrainAvailable | null {
  if (
    input.draft.workoutType === "rest" ||
    input.draft.workoutType === "strength_optional" ||
    input.draft.workoutType === "cross_training"
  ) {
    return null;
  }

  if (input.draft.subtype === "hill_repeats" || input.draft.subtype === "hill_strides") {
    return input.environment.hillsAvailable
      ? "hills"
      : pickFirstAvailable(input.environment.terrainAvailable, [
          "flat",
          "treadmill",
          "track",
        ]);
  }

  if (input.draft.role === "interval") {
    return pickFirstAvailable(input.environment.terrainAvailable, [
      "track",
      "treadmill",
      "flat",
      "hills",
    ]);
  }

  if (input.draft.subtype === "fartlek") {
    return pickFirstAvailable(input.environment.terrainAvailable, [
      "trails",
      "hills",
      "flat",
      "treadmill",
      "track",
    ]);
  }

  if (input.draft.role === "threshold" || input.draft.role === "race_pace") {
    if (input.environment.raceCourseLooksFlat) {
      return pickFirstAvailable(input.environment.terrainAvailable, [
        "track",
        "flat",
        "treadmill",
        "hills",
        "trails",
      ]);
    }

    return pickFirstAvailable(input.environment.terrainAvailable, [
      "flat",
      "treadmill",
      "track",
      "hills",
      "trails",
    ]);
  }

  if (
    input.draft.role === "long_easy" ||
    input.draft.role === "long_steady" ||
    input.draft.role === "long_race_specific"
  ) {
    if (
      (input.environment.raceCourseLooksHilly || input.weekNumber % 4 === 0) &&
      canUseHillTerrainForLongRun(input)
    ) {
      return "hills";
    }

    return pickFirstAvailable(input.environment.terrainAvailable, [
      "trails",
      "flat",
      "hills",
      "treadmill",
    ]);
  }

  if (input.draft.role === "calibration") {
    return pickFirstAvailable(input.environment.terrainAvailable, [
      "track",
      "flat",
      "treadmill",
    ]);
  }

  return pickFirstAvailable(input.environment.terrainAvailable, [
    "flat",
    "treadmill",
    "trails",
    "hills",
  ]);
}

function canUseHillTerrainForLongRun(input: {
  weekNumber: number;
  environment: EnvironmentProfile;
  history: RecentTrainingHistory;
}): boolean {
  if (
    !input.environment.hillsAvailable ||
    input.history.elevationTolerance === "unknown" ||
    input.history.elevationTolerance === "low" ||
    input.history.durabilityTrend === "poor" ||
    input.history.recentRamp > 1.35
  ) {
    return false;
  }

  if (input.environment.raceCourseLooksHilly) {
    return true;
  }

  return input.weekNumber % 4 === 0 && input.history.durabilityTrend !== "caution";
}

function buildGeneratedWorkout(input: {
  prescription: WorkoutPrescription;
  profileId: string;
  raceGoalId: string;
}): GeneratedPlannedWorkout {
  const workout = {
    profile_id: input.profileId,
    race_goal_id: input.raceGoalId,
    workout_date: input.prescription.dateText,
    week_number: input.prescription.weekNumber,
    day_label: input.prescription.dayLabel,
    workout_type: input.prescription.workoutType,
    title: input.prescription.title,
    description: input.prescription.description,
    distance_km: input.prescription.distanceKm,
    duration_min: input.prescription.durationMin,
    target_pace_min_sec_per_km: input.prescription.targetPaceMinSecPerKm,
    target_pace_max_sec_per_km: input.prescription.targetPaceMaxSecPerKm,
    target_hr_zone: input.prescription.targetHrZone,
    terrain: input.prescription.terrain,
    purpose: input.prescription.purpose,
    instructions: input.prescription.instructions,
    status: "planned",
  } satisfies Omit<GeneratedPlannedWorkout, "structured_workout">;

  return {
    ...workout,
    structured_workout:
      input.prescription.structuredWorkout ?? buildStructuredWorkout(workout),
  };
}

function addPlanSummaryWarnings(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
  intensityAudit: PlanIntensityAudit;
}): void {
  const minimumMeaningfulWeeks = input.input.goal.raceType === "marathon" ? 12 : 8;

  if (input.weekPlans.length < minimumMeaningfulWeeks) {
    input.input.warnings.push(
      `Race day is only ${input.weekPlans.length} week${input.weekPlans.length === 1 ? "" : "s"} away, so this is a race-prep plan rather than a full development build.`,
    );
  }

  if (input.input.history.longestRunKm6w < input.metrics.peakLongRunKm * 0.55) {
    input.input.warnings.push(
      "Longest recent run is well below the planned peak long run, so long-run progression is capped and cutback weeks matter.",
    );
  }

  const targets = getIntensityTargets(input.input.goal.planMode);

  if (input.intensityAudit.planSummary.hardShare > targets.hardMaxShare + 0.02) {
    addUniqueWarning(
      input.input.warnings,
      "Whole-plan hard-work share is near the top of the safe range, so quality sessions should stay controlled and easy days should remain easy.",
    );
  }

  if (
    input.intensityAudit.planSummary.moderateShare +
      input.intensityAudit.planSummary.hardShare >
    targets.moderateHardMaxShare + 0.04
  ) {
    addUniqueWarning(
      input.input.warnings,
      "Whole-plan moderate and hard running is close to the upper safe range for this goal mode.",
    );
  }
}

function buildGoalReadinessSummary(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
  resolvedDrafts: ResolvedWorkoutDraft[];
  planRevisedForReadiness: boolean;
}): PlanGenerationGoalReadinessSummary {
  const counts = getGoalReadinessCounts({
    input: input.input,
    weekPlans: input.weekPlans,
    resolvedDrafts: input.resolvedDrafts,
  });
  const peakSummary = buildPeakSummary(input.weekPlans);
  const taperSummary = buildTaperSummary(input.weekPlans);
  const goalPaceStrategy = getGoalPaceStrategy({
    input: input.input,
    metrics: input.metrics,
    counts,
  });
  const scoreWithoutOverall = {
    volume_readiness: rateVolumeReadiness(input),
    long_run_readiness: rateLongRunReadiness(input),
    threshold_readiness: rateThresholdReadiness({
      input: input.input,
      metrics: input.metrics,
      weekPlans: input.weekPlans,
      counts,
    }),
    race_pace_readiness: rateRacePaceReadiness({
      input: input.input,
      metrics: input.metrics,
      weekPlans: input.weekPlans,
      counts,
    }),
    frequency_readiness: rateFrequencyReadiness(input),
    terrain_readiness: rateTerrainReadiness({
      input: input.input,
      counts,
    }),
    taper_readiness: rateTaperReadiness({
      input: input.input,
      weekPlans: input.weekPlans,
      taperSummary,
    }),
  };
  const goal_readiness_score = {
    ...scoreWithoutOverall,
    overall_goal_readiness: rateOverallGoalReadiness({
      input: input.input,
      metrics: input.metrics,
      componentRatings: Object.values(scoreWithoutOverall),
    }),
  };
  const keyConstraints = getGoalReadinessConstraints({
    input: input.input,
    metrics: input.metrics,
    score: goal_readiness_score,
    goalPaceStrategy,
  });

  if (
    input.input.goal.targetFinishTimeSec !== null &&
    goal_readiness_score.overall_goal_readiness === "constrained" &&
    keyConstraints.length > 0
  ) {
    addUniqueWarning(
      input.input.warnings,
      `Goal readiness is constrained by ${keyConstraints
        .slice(0, 2)
        .join(" and ")}. The plan keeps safety caps instead of forcing unsupported workouts.`,
    );
  }

  return {
    goal_readiness_score,
    peak_phase_summary: {
      peak_week_number: peakSummary?.week_number ?? null,
      peak_volume_km: peakSummary?.volume_km ?? null,
      peak_long_run_km: peakSummary?.long_run_km ?? null,
      threshold_workout_count: counts.thresholdWorkoutCount,
      race_pace_workout_count: counts.racePaceWorkoutCount,
      race_specific_long_run_count: counts.raceSpecificLongRunCount,
      medium_long_workout_count: counts.mediumLongWorkoutCount,
      terrain_specific_workout_count: counts.terrainSpecificWorkoutCount,
      taper_week_count: counts.taperWeekCount,
    },
    key_constraints: keyConstraints,
    plan_revised_for_readiness: input.planRevisedForReadiness,
    goal_pace_strategy: goalPaceStrategy,
  };
}

function getGoalReadinessCounts(input: {
  input: NormalizedPlanInput;
  weekPlans: WeekPlan[];
  resolvedDrafts: ResolvedWorkoutDraft[];
}): GoalReadinessCounts {
  const developmentWeekNumbers = new Set(
    getGoalReadinessDevelopmentWeeks(input.weekPlans).map((weekPlan) => weekPlan.weekNumber),
  );
  let thresholdWorkoutCount = 0;
  let racePaceWorkoutCount = 0;
  let raceSpecificLongRunCount = 0;
  let mediumLongWorkoutCount = 0;
  let terrainSpecificWorkoutCount = 0;

  for (const resolvedDraft of input.resolvedDrafts) {
    if (!developmentWeekNumbers.has(resolvedDraft.draft.day.weekNumber)) {
      continue;
    }

    if (resolvedDraft.draft.role === "threshold") {
      thresholdWorkoutCount += 1;
    }

    if (resolvedDraft.draft.role === "race_pace") {
      racePaceWorkoutCount += 1;
    }

    if (resolvedDraft.draft.role === "long_race_specific") {
      raceSpecificLongRunCount += 1;
    }

    if (resolvedDraft.draft.role === "medium_long") {
      mediumLongWorkoutCount += 1;
    }

    if (
      input.input.environment.raceCourseLooksHilly &&
      (resolvedDraft.draft.subtype === "hill_strides" ||
        resolvedDraft.draft.subtype === "hill_repeats" ||
        resolvedDraft.prescription.terrain === "hills")
    ) {
      terrainSpecificWorkoutCount += 1;
    }
  }

  return {
    thresholdWorkoutCount,
    racePaceWorkoutCount,
    raceSpecificLongRunCount,
    mediumLongWorkoutCount,
    terrainSpecificWorkoutCount,
    taperWeekCount: input.weekPlans.filter((weekPlan) => weekPlan.isTaper).length,
  };
}

function rateVolumeReadiness(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
}): PlanGenerationGoalReadinessRating {
  const peakSummary = buildPeakSummary(input.weekPlans);
  const targetVolumeKm = getGoalReadinessPeakVolumeTarget(input);
  const ratio =
    targetVolumeKm > 0 && peakSummary !== null
      ? peakSummary.volume_km / targetVolumeKm
      : 0;

  return rateGoalReadinessRatio({
    ratio,
    constrained: ratio < 0.8 && hasReadinessCapacityConstraint(input),
  });
}

function rateLongRunReadiness(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
}): PlanGenerationGoalReadinessRating {
  const peakSummary = buildPeakSummary(input.weekPlans);
  const targetLongRunKm = getGoalReadinessLongRunTarget(input);
  const ratio =
    targetLongRunKm > 0 && peakSummary !== null
      ? peakSummary.long_run_km / targetLongRunKm
      : 0;

  return rateGoalReadinessRatio({
    ratio,
    constrained: ratio < 0.8 && hasReadinessCapacityConstraint(input),
  });
}

function rateThresholdReadiness(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
  counts: GoalReadinessCounts;
}): PlanGenerationGoalReadinessRating {
  const targetCount = getReadinessThresholdTargetCount({
    raceDistance: input.input.goal.raceType,
    developmentWeekCount: getGoalReadinessDevelopmentWeeks(input.weekPlans).length,
  });

  if (input.counts.thresholdWorkoutCount >= targetCount) {
    return "high";
  }

  if (input.counts.thresholdWorkoutCount >= 1) {
    return "medium";
  }

  return canSafelyCarryGoalReadinessQuality(input) ? "low" : "constrained";
}

function rateRacePaceReadiness(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
  counts: GoalReadinessCounts;
}): PlanGenerationGoalReadinessRating {
  if (
    input.input.goal.targetFinishTimeSec === null ||
    input.input.goal.goalFlexibility === "finish_only"
  ) {
    return "medium";
  }

  if (!isGoalPaceFeasibilitySupported(input.metrics.feasibilityRating)) {
    return "constrained";
  }

  const targetCount = getReadinessRacePaceTargetCount({
    raceDistance: input.input.goal.raceType,
    developmentWeekCount: getGoalReadinessDevelopmentWeeks(input.weekPlans).length,
  });
  const raceSpecificCount =
    input.counts.racePaceWorkoutCount + input.counts.raceSpecificLongRunCount;

  if (raceSpecificCount >= targetCount) {
    return "high";
  }

  if (raceSpecificCount >= 1) {
    return "medium";
  }

  return canSafelyCarryGoalReadinessQuality(input) &&
    input.input.availability.selectedRunningDays.length >= 4
    ? "low"
    : "constrained";
}

function rateFrequencyReadiness(input: {
  input: NormalizedPlanInput;
}): PlanGenerationGoalReadinessRating {
  const runDays = input.input.availability.selectedRunningDays.length;
  const isTargetGoal =
    input.input.goal.targetFinishTimeSec !== null &&
    input.input.goal.goalFlexibility !== "finish_only";

  if (input.input.goal.raceType === "marathon") {
    if (runDays >= 5) {
      return "high";
    }

    if (runDays >= 4) {
      return "medium";
    }

    return isTargetGoal ? "constrained" : "low";
  }

  if (runDays >= 4) {
    return "high";
  }

  if (runDays >= 3) {
    return "medium";
  }

  return isTargetGoal ? "constrained" : "low";
}

function rateTerrainReadiness(input: {
  input: NormalizedPlanInput;
  counts: GoalReadinessCounts;
}): PlanGenerationGoalReadinessRating {
  if (!input.input.environment.raceCourseLooksHilly) {
    return "high";
  }

  if (!input.input.environment.hillsAvailable) {
    return "constrained";
  }

  if (input.counts.terrainSpecificWorkoutCount > 0) {
    return input.input.history.elevationTolerance === "low" ||
      input.input.history.elevationTolerance === "unknown"
      ? "medium"
      : "high";
  }

  return input.input.history.elevationTolerance === "low" ||
    input.input.history.elevationTolerance === "unknown"
    ? "constrained"
    : "low";
}

function rateTaperReadiness(input: {
  input: NormalizedPlanInput;
  weekPlans: WeekPlan[];
  taperSummary: PlanGenerationTaperSummary;
}): PlanGenerationGoalReadinessRating {
  const expectedTaperWeeks = input.input.goal.raceType === "marathon" ? 2 : 1;

  if (
    input.taperSummary.taper_weeks >= expectedTaperWeeks &&
    input.taperSummary.peak_to_race_week_reduction_percent >= 30
  ) {
    return "high";
  }

  if (
    input.taperSummary.taper_weeks >= 1 &&
    input.taperSummary.peak_to_race_week_reduction_percent >= 20
  ) {
    return "medium";
  }

  return input.weekPlans.length < (input.input.goal.raceType === "marathon" ? 8 : 6)
    ? "constrained"
    : "low";
}

function rateOverallGoalReadiness(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  componentRatings: PlanGenerationGoalReadinessRating[];
}): PlanGenerationGoalReadinessRating {
  if (
    input.input.goal.targetFinishTimeSec !== null &&
    input.input.goal.goalFlexibility !== "finish_only" &&
    !isGoalPaceFeasibilitySupported(input.metrics.feasibilityRating)
  ) {
    return "constrained";
  }

  if (input.componentRatings.includes("constrained")) {
    return "constrained";
  }

  const lowCount = input.componentRatings.filter((rating) => rating === "low").length;
  const mediumCount = input.componentRatings.filter((rating) => rating === "medium").length;

  if (lowCount >= 2) {
    return "low";
  }

  if (lowCount === 1 || mediumCount >= 3) {
    return "medium";
  }

  return "high";
}

function rateGoalReadinessRatio(input: {
  ratio: number;
  constrained: boolean;
}): PlanGenerationGoalReadinessRating {
  if (input.ratio >= 0.95) {
    return "high";
  }

  if (input.ratio >= 0.8) {
    return "medium";
  }

  return input.constrained ? "constrained" : "low";
}

function getGoalReadinessPeakVolumeTarget(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
}): number {
  const baselineTarget =
    input.input.history.avgKm6w *
    (input.input.goal.planMode === "relaxed"
      ? 1.08
      : isAggressivePlanMode(input.input.goal.planMode)
        ? 1.25
        : 1.16);
  const timeBasedFloor = getGoalReadinessTimeBasedVolumeFloor(input.input.goal);
  const availabilityCeiling =
    input.input.goal.raceType === "marathon"
      ? input.input.availability.selectedRunningDays.length * 14
      : input.input.availability.selectedRunningDays.length * 11;

  return roundDistance(
    clamp(
      Math.max(baselineTarget, timeBasedFloor),
      input.input.goal.raceType === "marathon" ? 30 : 20,
      Math.max(timeBasedFloor, availabilityCeiling),
    ),
  );
}

function getGoalReadinessTimeBasedVolumeFloor(goal: GoalProfile): number {
  if (goal.raceType === "half_marathon") {
    if (goal.targetFinishTimeSec !== null && goal.targetFinishTimeSec <= 5400) {
      return 42;
    }

    if (goal.targetFinishTimeSec !== null && goal.targetFinishTimeSec <= 7200) {
      return 34;
    }

    return 26;
  }

  if (goal.targetFinishTimeSec !== null && goal.targetFinishTimeSec <= 12600) {
    return 58;
  }

  if (goal.targetFinishTimeSec !== null && goal.targetFinishTimeSec <= 14400) {
    return 48;
  }

  if (goal.targetFinishTimeSec !== null && goal.targetFinishTimeSec <= 16200) {
    return 42;
  }

  return 36;
}

function getGoalReadinessLongRunTarget(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
}): number {
  const raceDistanceKm = distanceKmByRace[input.input.goal.raceType];
  const raceRatioTarget = input.input.goal.raceType === "marathon" ? 0.68 : 0.72;
  const loadShareTarget = input.metrics.peakLoadKm * 0.42;
  const cap = input.input.goal.raceType === "marathon" ? 32 : 18;
  const floor = input.input.goal.raceType === "marathon" ? 23 : 13;

  return roundDistance(
    clamp(
      Math.max(raceDistanceKm * raceRatioTarget, loadShareTarget, floor),
      floor,
      cap,
    ),
  );
}

function hasReadinessCapacityConstraint(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
}): boolean {
  return (
    input.metrics.volumeCategory === "low_base" ||
    input.input.availability.selectedRunningDays.length <= 3 ||
    input.input.athlete.injurySignal === "current_or_serious" ||
    input.metrics.fitnessConfidence === "low" ||
    hasWeakLongRunDurability(input.input.history) ||
    input.input.availability.maximumWeekdaySessionDurationMin !== null ||
    input.input.availability.maximumWeekendSessionDurationMin !== null
  );
}

function canSafelyCarryGoalReadinessQuality(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
}): boolean {
  return (
    isGoalReadinessConstructionSupported(input) &&
    input.input.availability.selectedRunningDays.length >= 3
  );
}

function getGoalPaceStrategy(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  counts: GoalReadinessCounts;
}): PlanGenerationGoalPaceStrategy {
  if (
    input.input.goal.targetFinishTimeSec === null ||
    input.input.goal.goalFlexibility === "finish_only"
  ) {
    return "finish_only";
  }

  if (!isGoalPaceFeasibilitySupported(input.metrics.feasibilityRating)) {
    return "bridge_pace_until_supported";
  }

  if (input.counts.racePaceWorkoutCount + input.counts.raceSpecificLongRunCount > 0) {
    return "goal_pace_in_specific_peak";
  }

  return input.metrics.goalRacePaceSecPerKm === null
    ? "current_fitness_pace_only"
    : "bridge_pace_until_supported";
}

function getGoalReadinessConstraints(input: {
  input: NormalizedPlanInput;
  metrics: DerivedMetrics;
  score: PlanGenerationGoalReadinessSummary["goal_readiness_score"];
  goalPaceStrategy: PlanGenerationGoalPaceStrategy;
}): string[] {
  const constraints: string[] = [];
  const addConstraint = (condition: boolean, text: string) => {
    if (condition && !constraints.includes(text)) {
      constraints.push(text);
    }
  };

  addConstraint(
    input.score.volume_readiness === "constrained" ||
      input.score.volume_readiness === "low",
    "peak volume is limited by current base, availability, or duration caps",
  );
  addConstraint(
    input.score.long_run_readiness === "constrained" ||
      input.score.long_run_readiness === "low",
    "long-run durability cannot safely reach the ideal target yet",
  );
  addConstraint(
    input.score.threshold_readiness === "constrained",
    "threshold exposure is limited by confidence, injury, ramp, or spacing rules",
  );
  addConstraint(
    input.score.race_pace_readiness === "constrained",
    input.goalPaceStrategy === "bridge_pace_until_supported"
      ? "goal pace is not supported yet, so bridge/current-fitness pace is used"
      : "race-pace exposure is limited by safety or weekly layout",
  );
  addConstraint(
    input.score.frequency_readiness === "constrained",
    "available run frequency is too low for full target-specific readiness",
  );
  addConstraint(
    input.score.terrain_readiness === "constrained",
    "race terrain specificity is limited by terrain access or recent elevation tolerance",
  );
  addConstraint(
    input.score.taper_readiness === "constrained",
    "available weeks are too short for a full taper progression",
  );
  addConstraint(
    input.input.athlete.injurySignal === "current_or_serious",
    "current or serious recent injury signal keeps readiness conservative",
  );
  addConstraint(
    input.metrics.volumeCategory === "low_base",
    "low recent running base prevents forced target-specific training",
  );

  return constraints;
}

function buildPlanGenerationMetadata(input: {
  metrics: DerivedMetrics;
  weekPlans: WeekPlan[];
  intensityAudit: PlanIntensityAudit;
  goalReadinessSummary: PlanGenerationGoalReadinessSummary;
  assumptions: string[];
  warnings: string[];
}): Pick<
  GeneratedTrainingPlan["trainingPlan"],
  | "generator_version"
  | "feasibility_rating"
  | "fitness_confidence"
  | "generation_assumptions"
  | "generation_warnings"
  | "phase_summaries"
  | "weekly_summaries"
  | "peak_summary"
  | "taper_summary"
  | "fitness_anchor_summary"
  | "aerobic_efficiency_summary"
  | "goal_readiness_summary"
> {
  return {
    generator_version: "rule_based_v1",
    feasibility_rating: input.metrics.feasibilityRating,
    fitness_confidence: input.metrics.fitnessConfidence,
    generation_assumptions: [...input.assumptions],
    generation_warnings: [...input.warnings],
    phase_summaries: buildPhaseSummaries(input.weekPlans),
    weekly_summaries: input.weekPlans.map((weekPlan) => ({
      ...buildWeeklyGenerationSummary({
        weekPlan,
        intensitySummary:
          input.intensityAudit.weeklySummaries[weekPlan.weekNumber - 1] ?? null,
      }),
    })),
    peak_summary: buildPeakSummary(input.weekPlans),
    taper_summary: buildTaperSummary(input.weekPlans),
    fitness_anchor_summary: input.metrics.fitnessAnchorSummary,
    aerobic_efficiency_summary: input.metrics.aerobicEfficiencySummary,
    goal_readiness_summary: input.goalReadinessSummary,
  };
}

function buildWeeklyGenerationSummary(input: {
  weekPlan: WeekPlan;
  intensitySummary: WeeklyIntensitySummary | null;
}): GeneratedTrainingPlan["trainingPlan"]["weekly_summaries"][number] {
  const baseSummary = {
    week_number: input.weekPlan.weekNumber,
    phase: input.weekPlan.phase,
    volume_km: input.weekPlan.volumeKm,
    long_run_km: input.weekPlan.longRunKm,
    is_cutback: input.weekPlan.isCutback,
    is_taper: input.weekPlan.isTaper,
    is_race_week: input.weekPlan.isRaceWeek,
  };

  if (!input.intensitySummary) {
    return baseSummary;
  }

  return {
    ...baseSummary,
    intensity_total_run_km: input.intensitySummary.totalRunKm,
    intensity_easy_km: input.intensitySummary.easyKm,
    intensity_moderate_km: input.intensitySummary.moderateKm,
    intensity_threshold_km: input.intensitySummary.thresholdKm,
    intensity_vo2_km: input.intensitySummary.vo2Km,
    intensity_repetition_km: input.intensitySummary.repetitionKm,
    intensity_hard_km: input.intensitySummary.hardKm,
    hill_load_km: input.intensitySummary.hillLoadKm,
    intensity_easy_share: input.intensitySummary.easyShare,
    intensity_moderate_share: input.intensitySummary.moderateShare,
    intensity_hard_share: input.intensitySummary.hardShare,
    threshold_cap_km: input.intensitySummary.thresholdCapKm,
    vo2_cap_km: input.intensitySummary.vo2CapKm,
    repetition_cap_km: input.intensitySummary.repetitionCapKm,
    load_risk_flags: input.intensitySummary.loadRiskFlags,
  };
}

function buildPhaseSummaries(weekPlans: WeekPlan[]): PlanGenerationPhaseSummary[] {
  const summaries: PlanGenerationPhaseSummary[] = [];

  for (const weekPlan of weekPlans) {
    const currentSummary = summaries[summaries.length - 1];

    if (currentSummary?.phase === weekPlan.phase) {
      currentSummary.end_week = weekPlan.weekNumber;
      currentSummary.week_count += 1;
      currentSummary.end_volume_km = weekPlan.volumeKm;
      currentSummary.peak_volume_km = Math.max(
        currentSummary.peak_volume_km,
        weekPlan.volumeKm,
      );
      currentSummary.peak_long_run_km = Math.max(
        currentSummary.peak_long_run_km,
        weekPlan.longRunKm,
      );

      if (weekPlan.isCutback) {
        currentSummary.cutback_week_numbers.push(weekPlan.weekNumber);
      }

      continue;
    }

    summaries.push({
      phase: weekPlan.phase,
      start_week: weekPlan.weekNumber,
      end_week: weekPlan.weekNumber,
      week_count: 1,
      start_volume_km: weekPlan.volumeKm,
      end_volume_km: weekPlan.volumeKm,
      peak_volume_km: weekPlan.volumeKm,
      peak_long_run_km: weekPlan.longRunKm,
      cutback_week_numbers: weekPlan.isCutback ? [weekPlan.weekNumber] : [],
    });
  }

  return summaries;
}

function buildPeakSummary(
  weekPlans: WeekPlan[],
): PlanGenerationPeakSummary | null {
  if (weekPlans.length === 0) {
    return null;
  }

  const peakWeek = weekPlans.reduce((bestWeek, weekPlan) =>
    weekPlan.volumeKm > bestWeek.volumeKm ? weekPlan : bestWeek,
  );

  return {
    week_number: peakWeek.weekNumber,
    phase: peakWeek.phase,
    volume_km: peakWeek.volumeKm,
    long_run_km: peakWeek.longRunKm,
  };
}

function buildTaperSummary(weekPlans: WeekPlan[]): PlanGenerationTaperSummary {
  const taperWeeks = weekPlans.filter((weekPlan) => weekPlan.isTaper);
  const raceWeek = weekPlans[weekPlans.length - 1] ?? null;
  const peakWeek = buildPeakSummary(weekPlans);
  const raceWeekVolumeKm = raceWeek?.volumeKm ?? 0;
  const peakVolumeKm = peakWeek?.volume_km ?? raceWeekVolumeKm;
  const reductionPercent =
    peakVolumeKm > 0
      ? Math.max(0, Math.round((1 - raceWeekVolumeKm / peakVolumeKm) * 100))
      : 0;

  return {
    taper_weeks: taperWeeks.length,
    start_week: taperWeeks[0]?.weekNumber ?? null,
    end_week: taperWeeks[taperWeeks.length - 1]?.weekNumber ?? null,
    race_week_volume_km: raceWeekVolumeKm,
    peak_to_race_week_reduction_percent: reductionPercent,
  };
}

function getAvailableTrainingDays(
  runnerProfile: RunnerProfile,
  runningDaysPerWeek: RunningDaysPerWeek,
  assumptions: string[],
  warnings: string[],
): TrainingDay[] {
  if (runnerProfile.available_training_days.length === 0) {
    const fallbackDays = fallbackTrainingDaysByCount[runningDaysPerWeek];

    assumptions.push(
      `No available training days were saved, so the plan assumes ${runningDaysPerWeek} evenly spaced running days.`,
    );
    warnings.push(
      `Available training days are missing, so the plan uses ${fallbackDays.map(formatDayLabel).join(", ")} as a fallback.`,
    );

    return fallbackDays;
  }

  if (runnerProfile.available_training_days.length < runningDaysPerWeek) {
    warnings.push(
      `Profile has ${runnerProfile.available_training_days.length} available training day${runnerProfile.available_training_days.length === 1 ? "" : "s"}, but ${runningDaysPerWeek} running days per week were requested. The plan uses the saved available days instead of compressing extra stress.`,
    );
  }

  return sortTrainingDays(runnerProfile.available_training_days);
}

function selectRunningDaysForPlan(input: {
  availableTrainingDays: TrainingDay[];
  runningDaysPerWeek: RunningDaysPerWeek;
  preferredLongRunDay: TrainingDay | null;
  preferredRestDay: TrainingDay | null;
  assumptions: string[];
}): TrainingDay[] {
  if (input.availableTrainingDays.length <= input.runningDaysPerWeek) {
    if (
      input.preferredRestDay &&
      input.availableTrainingDays.includes(input.preferredRestDay)
    ) {
      addUniqueAssumption(
        input.assumptions,
        `Preferred rest day (${formatDayLabel(input.preferredRestDay)}) is also needed as a running day because available training days are limited.`,
      );
    }

    return sortTrainingDays(input.availableTrainingDays);
  }

  const anchorDay = getAnchorRunDay(
    input.availableTrainingDays,
    input.preferredLongRunDay,
  );
  const combinations = getTrainingDayCombinations(
    input.availableTrainingDays,
    input.runningDaysPerWeek,
  );
  const validCombinations = anchorDay
    ? combinations.filter((combination) => combination.includes(anchorDay))
    : combinations;

  const selectedCombination = validCombinations.reduce((bestCombination, combination) => {
    if (
      scoreRunningDayCombination(combination, input.preferredRestDay) <
      scoreRunningDayCombination(bestCombination, input.preferredRestDay)
    ) {
      return combination;
    }

    return bestCombination;
  }, validCombinations[0]);

  if (
    input.preferredRestDay &&
    input.availableTrainingDays.includes(input.preferredRestDay)
  ) {
    if (selectedCombination.includes(input.preferredRestDay)) {
      addUniqueAssumption(
        input.assumptions,
        `Preferred rest day (${formatDayLabel(input.preferredRestDay)}) could not be kept free without weakening the running-day spread or long-run anchor.`,
      );
    } else {
      addUniqueAssumption(
        input.assumptions,
        `Preferred rest day (${formatDayLabel(input.preferredRestDay)}) is kept free of planned running when feasible.`,
      );
    }
  }

  return selectedCombination;
}

function getAnchorRunDay(
  availableTrainingDays: TrainingDay[],
  preferredLongRunDay: TrainingDay | null,
): TrainingDay | null {
  if (
    preferredLongRunDay &&
    availableTrainingDays.includes(preferredLongRunDay)
  ) {
    return preferredLongRunDay;
  }

  if (availableTrainingDays.includes("sunday")) {
    return "sunday";
  }

  if (availableTrainingDays.includes("saturday")) {
    return "saturday";
  }

  return null;
}

function getTrainingDayCombinations(
  availableTrainingDays: TrainingDay[],
  runningDaysPerWeek: RunningDaysPerWeek,
): TrainingDay[][] {
  const sortedDays = sortTrainingDays(availableTrainingDays);
  const combinations: TrainingDay[][] = [];

  function buildCombination(startIndex: number, combination: TrainingDay[]) {
    if (combination.length === runningDaysPerWeek) {
      combinations.push(combination);
      return;
    }

    for (let index = startIndex; index < sortedDays.length; index += 1) {
      buildCombination(index + 1, [...combination, sortedDays[index]]);
    }
  }

  buildCombination(0, []);

  return combinations;
}

function scoreRunningDaySpread(trainingDays: TrainingDay[]): number {
  const dayIndexes = trainingDays
    .map((trainingDay) => dayOrder.indexOf(trainingDay))
    .sort((firstIndex, secondIndex) => firstIndex - secondIndex);
  const gaps = dayIndexes.map((dayIndex, index) => {
    const nextDayIndex = dayIndexes[(index + 1) % dayIndexes.length];
    return nextDayIndex > dayIndex
      ? nextDayIndex - dayIndex
      : nextDayIndex + 7 - dayIndex;
  });

  return Math.max(...gaps) - Math.min(...gaps);
}

function scoreRunningDayCombination(
  trainingDays: TrainingDay[],
  preferredRestDay: TrainingDay | null,
): number {
  const restDayPenalty =
    preferredRestDay && trainingDays.includes(preferredRestDay) ? 4 : 0;

  return scoreRunningDaySpread(trainingDays) + restDayPenalty;
}

function getTerrainAvailable(
  runnerProfile: RunnerProfile,
  assumptions: string[],
): TerrainAvailable[] {
  if (runnerProfile.terrain_available.length > 0) {
    return runnerProfile.terrain_available;
  }

  const terrainFromNewFields = getTerrainFromNewProfileFields(runnerProfile);

  if (terrainFromNewFields.length > 0) {
    return terrainFromNewFields;
  }

  if (runnerProfile.terrain_available.length === 0) {
    assumptions.push(
      "No terrain options were saved, so the plan assumes flat routes and treadmill access.",
    );
    return defaultTerrain;
  }

  return runnerProfile.terrain_available;
}

function getTerrainFromNewProfileFields(
  runnerProfile: RunnerProfile,
): TerrainAvailable[] {
  const terrain = new Set<TerrainAvailable>();

  if (
    runnerProfile.typical_surface === "road" ||
    runnerProfile.typical_surface === "mixed"
  ) {
    terrain.add("flat");
  }

  if (runnerProfile.typical_surface === "trail") {
    terrain.add("trails");
  }

  if (runnerProfile.typical_surface === "track") {
    terrain.add("track");
  }

  if (runnerProfile.typical_surface === "treadmill") {
    terrain.add("treadmill");
  }

  if (
    runnerProfile.typical_elevation_profile === "rolling" ||
    runnerProfile.typical_elevation_profile === "hilly" ||
    runnerProfile.typical_elevation_profile === "mountainous" ||
    runnerProfile.typical_elevation_profile === "mixed"
  ) {
    terrain.add("hills");
  }

  return Array.from(terrain);
}

function getLongRunDay(
  runnerProfile: RunnerProfile,
  availableTrainingDays: TrainingDay[],
  assumptions: string[],
): TrainingDay {
  if (
    runnerProfile.preferred_long_run_day &&
    availableTrainingDays.includes(runnerProfile.preferred_long_run_day)
  ) {
    return runnerProfile.preferred_long_run_day;
  }

  if (runnerProfile.preferred_long_run_day) {
    assumptions.push(
      `Preferred long run day (${formatDayLabel(
        runnerProfile.preferred_long_run_day,
      )}) is not in selected running days, so the plan uses another available day.`,
    );
  } else {
    assumptions.push(
      "No preferred long run day was saved, so the plan uses the best available weekend-like day.",
    );
  }

  if (availableTrainingDays.includes("sunday")) {
    return "sunday";
  }

  if (availableTrainingDays.includes("saturday")) {
    return "saturday";
  }

  return availableTrainingDays[availableTrainingDays.length - 1];
}

function getDraftForDay(
  drafts: WeekWorkoutDraft[],
  day: PlannedDay,
): WeekWorkoutDraft {
  const draft = drafts.find((candidate) => candidate.day.dateText === day.dateText);

  if (!draft) {
    throw new Error(`Missing workout draft for ${day.dateText}.`);
  }

  return draft;
}

function validateGeneratorDates(input: {
  startDateText: string;
  raceDateText: string;
}): void {
  const todayDateText = getLocalDateText();

  if (!isValidDateText(input.startDateText)) {
    throw new Error("Choose a valid plan start date.");
  }

  if (!isValidDateText(input.raceDateText)) {
    throw new Error("Race date is missing or invalid. Update the active Race Goal before generating a plan.");
  }

  if (input.startDateText < todayDateText) {
    throw new Error("Plan start date cannot be in the past.");
  }

  if (input.raceDateText < todayDateText) {
    throw new Error("Race date is in the past. Update the active Race Goal before generating a plan.");
  }

  if (input.raceDateText < input.startDateText) {
    throw new Error("Race date must be on or after the plan start date.");
  }
}

function hasHillSignal(value: string | null): boolean {
  if (!value) {
    return false;
  }

  const normalizedValue = value.toLowerCase();

  return (
    normalizedValue.includes("hill") ||
    normalizedValue.includes("hilly") ||
    normalizedValue.includes("rolling") ||
    normalizedValue.includes("elevation") ||
    normalizedValue.includes("climb")
  );
}

function hasFlatSignal(value: string | null): boolean {
  if (!value) {
    return false;
  }

  const normalizedValue = value.toLowerCase();

  return (
    normalizedValue.includes("flat") ||
    normalizedValue.includes("fast") ||
    normalizedValue.includes("pancake") ||
    normalizedValue.includes("track")
  );
}

function hasWeatherCautionSignal(value: string | null): boolean {
  if (!value) {
    return false;
  }

  const normalizedValue = value.toLowerCase();

  return (
    normalizedValue.includes("heat") ||
    normalizedValue.includes("hot") ||
    normalizedValue.includes("humid") ||
    normalizedValue.includes("humidity") ||
    normalizedValue.includes("wind") ||
    normalizedValue.includes("windy") ||
    normalizedValue.includes("gust") ||
    normalizedValue.includes("cold") ||
    normalizedValue.includes("ice") ||
    normalizedValue.includes("snow") ||
    normalizedValue.includes("rain") ||
    normalizedValue.includes("storm") ||
    normalizedValue.includes("sun") ||
    normalizedValue.includes("exposed")
  );
}

function isValidDateText(dateText: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText)) {
    return false;
  }

  return formatDateOnly(parseDateOnly(dateText)) === dateText;
}

export function buildDefaultTrainingPlanName(raceGoal: RaceGoal): string {
  const distanceLabel =
    raceGoal.distance === "marathon" ? "Marathon" : "Half Marathon";
  return `${raceGoal.race_name} ${distanceLabel} Plan`;
}

function sortTrainingDays(trainingDays: TrainingDay[]): TrainingDay[] {
  return [...trainingDays].sort(
    (firstDay, secondDay) =>
      dayOrder.indexOf(firstDay) - dayOrder.indexOf(secondDay),
  );
}

function parseDateOnly(dateText: string): Date {
  const [year, month, day] = dateText.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function formatDateOnly(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function addDays(date: Date, daysToAdd: number): Date {
  const nextDate = new Date(date);
  nextDate.setDate(nextDate.getDate() + daysToAdd);
  return nextDate;
}

function daysBetween(startDate: Date, endDate: Date): number {
  const millisecondsPerDay = 1000 * 60 * 60 * 24;
  return Math.round(
    (endDate.getTime() - startDate.getTime()) / millisecondsPerDay,
  );
}

function getTrainingDay(date: Date): TrainingDay {
  const jsDay = date.getDay();
  const dayByJsDay: Record<number, TrainingDay> = {
    0: "sunday",
    1: "monday",
    2: "tuesday",
    3: "wednesday",
    4: "thursday",
    5: "friday",
    6: "saturday",
  };

  return dayByJsDay[jsDay];
}

function pickFirstAvailable(
  terrainAvailable: TerrainAvailable[],
  preferredTerrain: TerrainAvailable[],
): TerrainAvailable | null {
  return (
    preferredTerrain.find((terrain) => terrainAvailable.includes(terrain)) ??
    terrainAvailable[0] ??
    null
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function roundDistance(distanceKm: number): number {
  return Math.round(distanceKm * 10) / 10;
}

function roundToHundredth(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundToNearestMinute(seconds: number): number {
  return Math.max(60, Math.round(seconds / 60) * 60);
}

function addUniqueWarning(warnings: string[], warning: string): void {
  if (!warnings.includes(warning)) {
    warnings.push(warning);
  }
}

function addUniqueAssumption(assumptions: string[], assumption: string): void {
  if (!assumptions.includes(assumption)) {
    assumptions.push(assumption);
  }
}

function formatDayLabel(trainingDay: TrainingDay): string {
  return `${trainingDay.charAt(0).toUpperCase()}${trainingDay.slice(1)}`;
}

function formatPaceLabel(secondsPerKm: number): string {
  const minutes = Math.floor(secondsPerKm / 60);
  const seconds = String(secondsPerKm % 60).padStart(2, "0");

  return `${minutes}:${seconds}`;
}

function formatFinishTime(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }

  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
