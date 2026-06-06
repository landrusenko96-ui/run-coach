import type {
  PlanGenerationPhaseSummary,
  PlanGenerationPeakSummary,
  PlanGenerationWeeklySummary,
} from "@/types/training";
import {
  V2_GENERATOR_VERSION,
  type V2GeneratedTrainingPlanMetadata,
  type V2PlanExplanationInput,
  type V2WeeklyVolume,
} from "./types.ts";

export function explainPlan(
  input: V2PlanExplanationInput,
): V2GeneratedTrainingPlanMetadata {
  const assumptions = [
    ...input.normalizedInput.assumptions,
    "Goal feasibility and fitness confidence are intentionally left unset in the v2 skeleton.",
  ];
  const warnings = [...input.normalizedInput.warnings];

  if (input.goalClassification.label === "v2_skeleton_unclassified") {
    assumptions.push(
      "Goal classification is not active yet; this plan is not a final coaching recommendation.",
    );
  }

  return {
    profile_id: input.normalizedInput.runnerProfile.id,
    race_goal_id: input.normalizedInput.raceGoal.id,
    name: buildDefaultTrainingPlanName(input.normalizedInput.raceGoal),
    status: "paused",
    start_date: input.normalizedInput.startDateText,
    end_date: input.normalizedInput.raceDateText,
    total_weeks: input.normalizedInput.totalWeeks,
    assumptions,
    warnings,
    generated_by: V2_GENERATOR_VERSION,
    generator_version: V2_GENERATOR_VERSION,
    feasibility_rating: input.goalClassification.feasibilityRating,
    fitness_confidence: input.goalClassification.fitnessConfidence,
    generation_assumptions: assumptions,
    generation_warnings: warnings,
    phase_summaries: buildPhaseSummaries(input.weeklyVolumes),
    weekly_summaries: input.weeklyVolumes.map(buildWeeklySummary),
    peak_summary: buildPeakSummary(input.weeklyVolumes),
    taper_summary: null,
    fitness_anchor_summary: null,
    aerobic_efficiency_summary: null,
    goal_readiness_summary: null,
  };
}

export function buildDefaultTrainingPlanName(input: {
  distance: "marathon" | "half_marathon";
  race_date?: string;
}): string {
  const distanceLabel = input.distance === "marathon" ? "Marathon" : "Half Marathon";

  return input.race_date
    ? `${distanceLabel} Plan for ${input.race_date}`
    : `${distanceLabel} Plan`;
}

function buildWeeklySummary(
  week: V2WeeklyVolume,
): PlanGenerationWeeklySummary {
  return {
    week_number: week.weekNumber,
    phase: week.phase,
    volume_km: week.volumeKm,
    long_run_km: week.longRunKm,
    is_cutback: false,
    is_taper: false,
    is_race_week: week.isRaceWeek,
  };
}

function buildPhaseSummaries(
  weeklyVolumes: V2WeeklyVolume[],
): PlanGenerationPhaseSummary[] {
  const summaries: PlanGenerationPhaseSummary[] = [];

  for (const week of weeklyVolumes) {
    const current = summaries.at(-1);

    if (!current || current.phase !== week.phase) {
      summaries.push({
        phase: week.phase,
        start_week: week.weekNumber,
        end_week: week.weekNumber,
        week_count: 1,
        start_volume_km: week.volumeKm,
        end_volume_km: week.volumeKm,
        peak_volume_km: week.volumeKm,
        peak_long_run_km: week.longRunKm,
        cutback_week_numbers: [],
      });
      continue;
    }

    current.end_week = week.weekNumber;
    current.week_count += 1;
    current.end_volume_km = week.volumeKm;
    current.peak_volume_km = Math.max(current.peak_volume_km, week.volumeKm);
    current.peak_long_run_km = Math.max(current.peak_long_run_km, week.longRunKm);
  }

  return summaries;
}

function buildPeakSummary(
  weeklyVolumes: V2WeeklyVolume[],
): PlanGenerationPeakSummary | null {
  if (weeklyVolumes.length === 0) {
    return null;
  }

  const peakWeek = weeklyVolumes.reduce((bestWeek, week) =>
    week.volumeKm > bestWeek.volumeKm ? week : bestWeek,
  );

  return {
    week_number: peakWeek.weekNumber,
    phase: peakWeek.phase,
    volume_km: peakWeek.volumeKm,
    long_run_km: peakWeek.longRunKm,
  };
}
