import type { PlanWorkoutSubtype } from "../workoutLibrary.ts";
import type {
  CalendarWeekV2,
  GoalFeasibilityV2,
  PhaseSummaryV2,
  PlanContextV2,
  PlanExplanationV2,
  ScheduledWorkoutSlotV2,
  ScheduledWorkoutWithSubtypeV2,
  SubtypeConfidenceV2,
  SubtypeWeekV2,
  WeeklySkeletonV2,
  WeeklyTargetV2,
  WeeklyWorkoutCategoryV2,
  WeeklyWorkoutSlotPriorityV2,
  WeeklyWorkoutSlotV2,
  WorkoutSubtypeSelectionInputV2,
  WorkoutSubtypeSelectionResultV2,
} from "../../../types/planGeneratorV2.ts";

type WeekContextV2 = {
  calendarWeek: CalendarWeekV2;
  weeklyTarget: WeeklyTargetV2 | null;
  weeklySkeleton: WeeklySkeletonV2 | null;
};

type SelectionStateV2 = {
  context: PlanContextV2;
  feasibility: GoalFeasibilityV2;
  phaseSummary: PhaseSummaryV2 | null;
  explanations: PlanExplanationV2[];
  warnings: string[];
  longMpBlocksCount: number;
  eligibleMarathonSpecificLongRunCount: number;
  lastLongMpBlocksWeek: number | null;
  lastVo2Week: number | null;
  consecutiveContinuousTempoWeeks: number;
  consecutiveRacePaceQualityWeeks: number;
};

type WeeklySelectionTrackerV2 = {
  selectedContinuousTempo: boolean;
  selectedRacePaceQuality: boolean;
};

type SubtypeSelectionV2 = {
  selectedSubtype: PlanWorkoutSubtype;
  subtypeReasonCodes: string[];
  subtypeConfidence: SubtypeConfidenceV2;
  explanationCode: string;
  explanationSeverity?: "info" | "warning";
  warningCode?: string;
};

const priorityRank: Record<WeeklyWorkoutSlotPriorityV2, number> = {
  required: 0,
  recommended: 1,
  optional: 2,
};

const categoryRank: Record<WeeklyWorkoutCategoryV2, number> = {
  race_day: 0,
  long_run: 1,
  vo2: 2,
  threshold: 3,
  race_pace: 4,
  hill: 5,
  steady: 6,
  medium_long: 7,
  recovery: 8,
  easy: 9,
  strides: 10,
  rest: 11,
};

export function selectWorkoutSubtypesV2(
  input: WorkoutSubtypeSelectionInputV2,
): WorkoutSubtypeSelectionResultV2 {
  const explanations: PlanExplanationV2[] = [];
  const warnings: string[] = [];
  const calendarWeeks = cloneAndSortCalendarWeeks(input.calendarWeeks);

  if (input.context.status === "blocked") {
    addWarning(
      warnings,
      "subtype_selection_blocked_context: Workout subtypes were not selected because plan context is blocked.",
    );
    addExplanation(explanations, {
      code: "subtype_selection_blocked_context",
      severity: "warning",
      message: "Workout subtypes were not selected because plan context is blocked.",
    });

    return {
      subtypeWeeks: [],
      explanations,
      warnings,
    };
  }

  if (calendarWeeks.length === 0) {
    addWarning(
      warnings,
      "subtype_selection_no_calendar_weeks: Workout subtypes were not selected because no calendar weeks were provided.",
    );
    addExplanation(explanations, {
      code: "subtype_selection_no_calendar_weeks",
      severity: "warning",
      message:
        "Workout subtypes were not selected because no calendar weeks were provided.",
    });

    return {
      subtypeWeeks: [],
      explanations,
      warnings,
    };
  }

  const weeklyTargetsByWeek = new Map(
    input.weeklyTargets.map((week) => [week.weekNumber, cloneTarget(week)]),
  );
  const weeklySkeletonsByWeek = new Map(
    input.weeklySkeletons.map((week) => [week.weekNumber, cloneSkeleton(week)]),
  );
  const state: SelectionStateV2 = {
    context: input.context,
    feasibility: input.feasibility,
    phaseSummary: input.phaseSummary ?? null,
    explanations,
    warnings,
    longMpBlocksCount: 0,
    eligibleMarathonSpecificLongRunCount: 0,
    lastLongMpBlocksWeek: null,
    lastVo2Week: null,
    consecutiveContinuousTempoWeeks: 0,
    consecutiveRacePaceQualityWeeks: 0,
  };

  const subtypeWeeks = calendarWeeks.map((calendarWeek) =>
    selectWeekSubtypes({
      state,
      calendarWeek,
      weeklyTarget: weeklyTargetsByWeek.get(calendarWeek.weekNumber) ?? null,
      weeklySkeleton: weeklySkeletonsByWeek.get(calendarWeek.weekNumber) ?? null,
    }),
  );

  return {
    subtypeWeeks,
    explanations,
    warnings,
  };
}

function selectWeekSubtypes(input: {
  state: SelectionStateV2;
  calendarWeek: CalendarWeekV2;
  weeklyTarget: WeeklyTargetV2 | null;
  weeklySkeleton: WeeklySkeletonV2 | null;
}): SubtypeWeekV2 {
  const weekContext: WeekContextV2 = {
    calendarWeek: input.calendarWeek,
    weeklyTarget: input.weeklyTarget,
    weeklySkeleton: input.weeklySkeleton,
  };
  const weekWarnings = [...input.calendarWeek.warnings];
  const tracker: WeeklySelectionTrackerV2 = {
    selectedContinuousTempo: false,
    selectedRacePaceQuality: false,
  };
  const scheduledWorkouts = sortScheduledSlots(
    input.calendarWeek.scheduledSlots,
  ).map((slot) =>
    selectSlotSubtype({
      state: input.state,
      weekContext,
      slot,
      weekWarnings,
      tracker,
    }),
  );

  input.state.consecutiveContinuousTempoWeeks =
    tracker.selectedContinuousTempo
      ? input.state.consecutiveContinuousTempoWeeks + 1
      : 0;
  input.state.consecutiveRacePaceQualityWeeks =
    tracker.selectedRacePaceQuality
      ? input.state.consecutiveRacePaceQualityWeeks + 1
      : 0;

  return {
    weekNumber: input.calendarWeek.weekNumber,
    phase: input.calendarWeek.phase,
    weekStartDate: input.calendarWeek.weekStartDate,
    weekEndDate: input.calendarWeek.weekEndDate,
    targetWeeklyKm: input.calendarWeek.targetWeeklyKm,
    targetLongRunKm: input.calendarWeek.targetLongRunKm,
    isCutbackWeek: input.calendarWeek.isCutbackWeek,
    isTaperWeek: input.calendarWeek.isTaperWeek,
    isRaceWeek: input.calendarWeek.isRaceWeek,
    scheduledWorkouts,
    unscheduledSlots: input.calendarWeek.unscheduledSlots.map(cloneSlot),
    warnings: weekWarnings,
    reasons: appendUniqueMany(input.calendarWeek.reasons, [
      "workout_subtypes_selected",
    ]),
  };
}

function selectSlotSubtype(input: {
  state: SelectionStateV2;
  weekContext: WeekContextV2;
  slot: ScheduledWorkoutSlotV2;
  weekWarnings: string[];
  tracker: WeeklySelectionTrackerV2;
}): ScheduledWorkoutWithSubtypeV2 {
  const baseSelection = selectBaseSubtype(input);
  const selection = applyRepetitionControls({
    ...input,
    selection: baseSelection,
  });

  if (selection.warningCode) {
    addWeekWarning({
      state: input.state,
      weekWarnings: input.weekWarnings,
      code: selection.warningCode,
      message: `Subtype ${selection.selectedSubtype} was selected for slot ${input.slot.slotKey}.`,
      slotKey: input.slot.slotKey,
      weekNumber: input.weekContext.calendarWeek.weekNumber,
    });
  }

  addExplanation(input.state.explanations, {
    code: selection.explanationCode,
    severity: selection.explanationSeverity ?? "info",
    message: getExplanationMessage(selection),
    relatedWeekNumbers: [input.weekContext.calendarWeek.weekNumber],
    relatedSlotKeys: [input.slot.slotKey],
    variables: {
      category: input.slot.category,
      selectedSubtype: selection.selectedSubtype,
      phase: input.weekContext.calendarWeek.phase,
      confidence: selection.subtypeConfidence,
    },
  });

  updateTracker(input, selection.selectedSubtype);

  return {
    ...cloneScheduledSlot(input.slot),
    selectedSubtype: selection.selectedSubtype,
    subtypeReasonCodes: [...selection.subtypeReasonCodes],
    subtypeConfidence: selection.subtypeConfidence,
  };
}

function selectBaseSubtype(input: {
  state: SelectionStateV2;
  weekContext: WeekContextV2;
  slot: ScheduledWorkoutSlotV2;
}): SubtypeSelectionV2 {
  switch (input.slot.category) {
    case "easy":
      return directSelection("easy_base", "subtype_easy_base_selected");
    case "recovery":
      return directSelection("recovery", "subtype_recovery_selected");
    case "strides":
      return selectStridesSubtype(input);
    case "steady":
      return directSelection(
        "steady_aerobic",
        "subtype_steady_aerobic_selected",
      );
    case "medium_long":
      return selectMediumLongSubtype(input);
    case "long_run":
      return selectLongRunSubtype(input);
    case "threshold":
      return selectThresholdSubtype(input);
    case "race_pace":
      return selectRacePaceSubtype(input);
    case "vo2":
      return selectVo2Subtype(input);
    case "hill":
      return selectHillSubtype(input);
    case "race_day":
      return directSelection("race_day", "subtype_race_day_selected");
    case "rest":
      return directSelection("rest", "subtype_rest_selected");
    default:
      return {
        selectedSubtype: "easy_base",
        subtypeReasonCodes: ["subtype_default_easy_base"],
        subtypeConfidence: "low",
        explanationCode: "subtype_default_easy_base",
        explanationSeverity: "warning",
      };
  }
}

function selectStridesSubtype(input: {
  state: SelectionStateV2;
  weekContext: WeekContextV2;
  slot: ScheduledWorkoutSlotV2;
}): SubtypeSelectionV2 {
  const week = input.weekContext.calendarWeek;

  if (
    hasHillSupport(input.state.context) &&
    isRaceCourseHillyOrRolling(input.state.context) &&
    (week.phase === "base" || week.phase === "build") &&
    week.weekNumber % 3 === 0
  ) {
    return directSelection(
      "hill_strides",
      "subtype_hill_strides_selected",
      "medium",
    );
  }

  return directSelection("easy_strides", "subtype_easy_strides_selected");
}

function selectMediumLongSubtype(input: {
  weekContext: WeekContextV2;
  slot: ScheduledWorkoutSlotV2;
}): SubtypeSelectionV2 {
  const week = input.weekContext.calendarWeek;

  if (
    (week.phase === "specific" || week.phase === "peak") &&
    input.slot.intensityBucket === "moderate" &&
    !week.isTaperWeek
  ) {
    return directSelection(
      "medium_long_steady",
      "subtype_medium_long_steady_selected",
    );
  }

  return directSelection(
    "medium_long_easy",
    "subtype_medium_long_easy_selected",
  );
}

function selectLongRunSubtype(input: {
  state: SelectionStateV2;
  weekContext: WeekContextV2;
  slot: ScheduledWorkoutSlotV2;
}): SubtypeSelectionV2 {
  const state = input.state;
  const week = input.weekContext.calendarWeek;
  const longRunShare = getLongRunShare(week);

  if (week.isCutbackWeek) {
    return directSelection("long_easy", "subtype_long_easy_cutback");
  }

  if (week.isTaperWeek || week.phase === "taper") {
    return directSelection("long_easy", "subtype_long_easy_taper");
  }

  if (week.phase === "base") {
    return directSelection("long_easy", "subtype_long_easy_base_phase");
  }

  if (week.phase === "build") {
    if (
      canUseLongSteadyFinishInBuild({
        context: state.context,
        week,
        longRunShare,
      })
    ) {
      return directSelection(
        "long_steady_finish",
        "subtype_long_steady_finish_selected",
      );
    }

    return directSelection("long_easy", "subtype_long_easy_build_phase");
  }

  if (week.phase === "specific" || week.phase === "peak") {
    if (canConsiderLongMpBlocks(state, week)) {
      state.eligibleMarathonSpecificLongRunCount += 1;

      if (shouldUseLongMpBlocks(state, week)) {
        state.longMpBlocksCount += 1;
        state.lastLongMpBlocksWeek = week.weekNumber;

        return directSelection(
          "long_mp_blocks",
          "subtype_long_mp_blocks_selected",
        );
      }

      return {
        selectedSubtype: "long_steady_finish",
        subtypeReasonCodes: ["subtype_long_mp_blocks_suppressed_cautious"],
        subtypeConfidence: "medium",
        explanationCode: "subtype_long_mp_blocks_suppressed_cautious",
      };
    }

    if (state.context.raceDistance === "half_marathon" && !isCautious(state)) {
      return directSelection(
        "long_steady_finish",
        "subtype_long_steady_finish_selected",
      );
    }

    return {
      selectedSubtype: "long_steady_finish",
      subtypeReasonCodes: ["subtype_long_mp_blocks_suppressed_cautious"],
      subtypeConfidence: "medium",
      explanationCode: "subtype_long_mp_blocks_suppressed_cautious",
    };
  }

  return directSelection("long_easy", "subtype_long_easy_base_phase");
}

function selectThresholdSubtype(input: {
  state: SelectionStateV2;
  weekContext: WeekContextV2;
  slot: ScheduledWorkoutSlotV2;
}): SubtypeSelectionV2 {
  const state = input.state;
  const week = input.weekContext.calendarWeek;

  if (week.isTaperWeek || week.phase === "taper") {
    return {
      selectedSubtype: "easy_strides",
      subtypeReasonCodes: ["subtype_taper_downgraded_to_light_rhythm"],
      subtypeConfidence: "low",
      explanationCode: "subtype_taper_downgraded_to_light_rhythm",
      explanationSeverity: "warning",
      warningCode: "subtype_taper_downgraded_to_light_rhythm",
    };
  }

  if (week.isCutbackWeek || isLowConfidence(state)) {
    return {
      selectedSubtype: "cruise_intervals",
      subtypeReasonCodes: ["subtype_cruise_intervals_cautious_threshold"],
      subtypeConfidence: "medium",
      explanationCode: "subtype_cruise_intervals_cautious_threshold",
    };
  }

  if (week.phase === "build") {
    return directSelection(
      "cruise_intervals",
      "subtype_cruise_intervals_build_threshold",
    );
  }

  if (week.phase === "specific" || week.phase === "peak") {
    if (
      state.context.raceDistance === "half_marathon" &&
      hasMediumOrHighConfidence(state)
    ) {
      return directSelection(
        "continuous_tempo",
        "subtype_continuous_tempo_hm_specific",
      );
    }

    if (state.context.raceDistance === "marathon") {
      return directSelection(
        "broken_tempo",
        "subtype_broken_tempo_marathon_specific",
      );
    }
  }

  return directSelection(
    "cruise_intervals",
    "subtype_cruise_intervals_build_threshold",
  );
}

function selectRacePaceSubtype(input: {
  state: SelectionStateV2;
  weekContext: WeekContextV2;
  slot: ScheduledWorkoutSlotV2;
}): SubtypeSelectionV2 {
  const state = input.state;
  const week = input.weekContext.calendarWeek;

  if (state.feasibility.rating === "finish" || state.context.goalMode === "finish") {
    return {
      selectedSubtype: "steady_aerobic",
      subtypeReasonCodes: ["finish_goal_race_pace_replaced_with_steady"],
      subtypeConfidence: "medium",
      explanationCode: "finish_goal_race_pace_replaced_with_steady",
    };
  }

  if (state.feasibility.rating === "not_credible") {
    return {
      selectedSubtype: "steady_aerobic",
      subtypeReasonCodes: ["subtype_race_pace_suppressed_not_credible"],
      subtypeConfidence: "medium",
      explanationCode: "subtype_race_pace_suppressed_not_credible",
      explanationSeverity: "warning",
      warningCode: "subtype_race_pace_suppressed_not_credible",
    };
  }

  if (
    hasExplicitFlatLimitation(state.context) &&
    (state.feasibility.rating === "unknown" ||
      state.feasibility.rating === "aggressive")
  ) {
    return {
      selectedSubtype: "steady_aerobic",
      subtypeReasonCodes: ["terrain_limits_precise_pacing"],
      subtypeConfidence: "medium",
      explanationCode: "terrain_limits_precise_pacing",
    };
  }

  if (
    state.feasibility.rating === "unknown" ||
    state.feasibility.rating === "aggressive"
  ) {
    if (week.phase === "peak" && hasHighConfidence(state)) {
      return directRacePaceSelection(state);
    }

    return {
      selectedSubtype:
        state.context.raceDistance === "half_marathon"
          ? "cruise_intervals"
          : "steady_aerobic",
      subtypeReasonCodes: ["subtype_race_pace_suppressed_cautious"],
      subtypeConfidence: "medium",
      explanationCode: "subtype_race_pace_suppressed_cautious",
    };
  }

  if (
    state.context.goalMode === "target_time" &&
    (state.feasibility.rating === "credible" ||
      state.feasibility.rating === "stretch")
  ) {
    return directRacePaceSelection(state);
  }

  return {
    selectedSubtype: "steady_aerobic",
    subtypeReasonCodes: ["subtype_race_pace_suppressed_cautious"],
    subtypeConfidence: "medium",
    explanationCode: "subtype_race_pace_suppressed_cautious",
  };
}

function selectVo2Subtype(input: {
  state: SelectionStateV2;
  weekContext: WeekContextV2;
  slot: ScheduledWorkoutSlotV2;
}): SubtypeSelectionV2 {
  const state = input.state;
  const week = input.weekContext.calendarWeek;

  if (canUseVo2Intervals(input)) {
    return directSelection("vo2_intervals", "subtype_vo2_selected");
  }

  if (state.context.raceDistance === "marathon" || isCautious(state)) {
    return {
      selectedSubtype: "steady_aerobic",
      subtypeReasonCodes: ["subtype_vo2_downgraded_guardrail"],
      subtypeConfidence: "low",
      explanationCode: "subtype_vo2_downgraded_guardrail",
      explanationSeverity: "warning",
      warningCode: "subtype_vo2_downgraded_guardrail",
    };
  }

  return {
    selectedSubtype:
      week.phase === "build" || week.phase === "specific"
        ? "cruise_intervals"
        : "fartlek",
    subtypeReasonCodes: ["subtype_vo2_downgraded_guardrail"],
    subtypeConfidence: "medium",
    explanationCode: "subtype_vo2_downgraded_guardrail",
    explanationSeverity: "warning",
    warningCode: "subtype_vo2_downgraded_guardrail",
  };
}

function selectHillSubtype(input: {
  state: SelectionStateV2;
  weekContext: WeekContextV2;
  slot: ScheduledWorkoutSlotV2;
}): SubtypeSelectionV2 {
  const week = input.weekContext.calendarWeek;

  if (
    hasHillSupport(input.state.context) &&
    !week.isCutbackWeek &&
    !week.isTaperWeek &&
    !week.isRaceWeek
  ) {
    return directSelection("hill_repeats", "subtype_hill_repeats_selected");
  }

  return {
    selectedSubtype: input.slot.intensityBucket === "repetition" ? "easy_strides" : "fartlek",
    subtypeReasonCodes: ["subtype_hill_downgraded_no_hills"],
    subtypeConfidence: "low",
    explanationCode: "subtype_hill_downgraded_no_hills",
    explanationSeverity: "warning",
    warningCode: "subtype_hill_downgraded_no_hills",
  };
}

function applyRepetitionControls(input: {
  state: SelectionStateV2;
  weekContext: WeekContextV2;
  slot: ScheduledWorkoutSlotV2;
  selection: SubtypeSelectionV2;
}): SubtypeSelectionV2 {
  const weekNumber = input.weekContext.calendarWeek.weekNumber;

  if (
    input.selection.selectedSubtype === "long_mp_blocks" &&
    input.state.lastLongMpBlocksWeek === weekNumber - 1
  ) {
    return rotateSubtype(input.selection, "long_steady_finish", "medium");
  }

  if (
    input.selection.selectedSubtype === "vo2_intervals" &&
    input.state.lastVo2Week === weekNumber - 1
  ) {
    return rotateSubtype(input.selection, "fartlek", "medium");
  }

  if (
    input.selection.selectedSubtype === "continuous_tempo" &&
    input.state.consecutiveContinuousTempoWeeks >= 2
  ) {
    return rotateSubtype(input.selection, "broken_tempo", "medium");
  }

  if (
    isRacePaceQualitySubtype(input.selection.selectedSubtype) &&
    input.slot.category === "race_pace" &&
    input.state.consecutiveRacePaceQualityWeeks >= 2
  ) {
    return rotateSubtype(
      input.selection,
      input.state.context.raceDistance === "half_marathon"
        ? "cruise_intervals"
        : "steady_aerobic",
      "medium",
    );
  }

  return input.selection;
}

function updateTracker(
  input: {
    state: SelectionStateV2;
    slot: ScheduledWorkoutSlotV2;
    tracker: WeeklySelectionTrackerV2;
    weekContext: WeekContextV2;
  },
  subtype: PlanWorkoutSubtype,
) {
  if (subtype === "vo2_intervals") {
    input.state.lastVo2Week = input.weekContext.calendarWeek.weekNumber;
  }

  if (subtype === "continuous_tempo") {
    input.tracker.selectedContinuousTempo = true;
  }

  if (isRacePaceQualitySubtype(subtype) && input.slot.category === "race_pace") {
    input.tracker.selectedRacePaceQuality = true;
  }
}

function directRacePaceSelection(state: SelectionStateV2): SubtypeSelectionV2 {
  if (state.context.raceDistance === "half_marathon") {
    return directSelection(
      "hm_pace_blocks",
      "subtype_race_pace_hm_blocks_selected",
    );
  }

  return directSelection(
    "mp_steady",
    "subtype_race_pace_mp_steady_selected",
  );
}

function directSelection(
  selectedSubtype: PlanWorkoutSubtype,
  explanationCode: string,
  subtypeConfidence: SubtypeConfidenceV2 = "high",
): SubtypeSelectionV2 {
  return {
    selectedSubtype,
    subtypeReasonCodes: [explanationCode],
    subtypeConfidence,
    explanationCode,
  };
}

function rotateSubtype(
  selection: SubtypeSelectionV2,
  selectedSubtype: PlanWorkoutSubtype,
  subtypeConfidence: SubtypeConfidenceV2,
): SubtypeSelectionV2 {
  return {
    selectedSubtype,
    subtypeReasonCodes: [
      ...selection.subtypeReasonCodes,
      "subtype_rotated_to_avoid_repetition",
    ],
    subtypeConfidence,
    explanationCode: "subtype_rotated_to_avoid_repetition",
  };
}

function canUseLongSteadyFinishInBuild(input: {
  context: PlanContextV2;
  week: CalendarWeekV2;
  longRunShare: number;
}): boolean {
  const minimumWeeklyKm =
    input.context.raceDistance === "half_marathon" ? 30 : 38;

  return (
    input.week.targetWeeklyKm >= minimumWeeklyKm &&
    input.context.durabilityRating !== "low" &&
    input.longRunShare <= 0.42
  );
}

function canConsiderLongMpBlocks(
  state: SelectionStateV2,
  week: CalendarWeekV2,
): boolean {
  return (
    state.context.raceDistance === "marathon" &&
    state.context.goalMode === "target_time" &&
    (state.feasibility.rating === "credible" ||
      state.feasibility.rating === "stretch") &&
    (week.phase === "specific" || week.phase === "peak") &&
    !week.isCutbackWeek &&
    !week.isTaperWeek &&
    !week.isRaceWeek
  );
}

function shouldUseLongMpBlocks(
  state: SelectionStateV2,
  week: CalendarWeekV2,
): boolean {
  const maxLongMpBlocks = getMaxLongMpBlocks(state);

  return (
    state.eligibleMarathonSpecificLongRunCount % 2 === 0 &&
    state.longMpBlocksCount < maxLongMpBlocks &&
    state.lastLongMpBlocksWeek !== week.weekNumber - 1
  );
}

function getMaxLongMpBlocks(state: SelectionStateV2): number {
  const totalWeeks =
    state.phaseSummary?.totalWeeks ?? state.context.generatedWeeks ?? 0;

  return totalWeeks < 12 ? 1 : 2;
}

function canUseVo2Intervals(input: {
  state: SelectionStateV2;
  weekContext: WeekContextV2;
  slot: ScheduledWorkoutSlotV2;
}): boolean {
  const state = input.state;
  const week = input.weekContext.calendarWeek;
  const skeleton = input.weekContext.weeklySkeleton;

  return (
    state.context.raceDistance === "half_marathon" &&
    (week.phase === "build" ||
      week.phase === "specific" ||
      week.phase === "peak") &&
    !week.isTaperWeek &&
    !week.isRaceWeek &&
    !week.isCutbackWeek &&
    (skeleton?.runCount ?? week.scheduledSlots.length) >= 5 &&
    week.targetWeeklyKm >= 35 &&
    (state.feasibility.rating === "credible" ||
      state.feasibility.rating === "stretch") &&
    hasMediumOrHighConfidence(state) &&
    state.context.durabilityRating !== "low" &&
    !(skeleton?.intensitySummary.loadRiskFlags.some(isExcessiveIntensityFlag) ?? false)
  );
}

function isCautious(state: SelectionStateV2): boolean {
  return (
    state.feasibility.rating === "finish" ||
    state.feasibility.rating === "unknown" ||
    state.feasibility.rating === "aggressive" ||
    state.feasibility.rating === "not_credible" ||
    state.context.riskLevel === "cautious" ||
    isLowConfidence(state) ||
    state.context.durabilityRating === "low"
  );
}

function isLowConfidence(state: SelectionStateV2): boolean {
  return (
    state.context.performanceConfidence === "low" ||
    state.context.performanceConfidence === "none" ||
    state.feasibility.confidence === "low" ||
    state.feasibility.confidence === "none"
  );
}

function hasMediumOrHighConfidence(state: SelectionStateV2): boolean {
  return (
    state.context.performanceConfidence === "medium" ||
    state.context.performanceConfidence === "high"
  );
}

function hasHighConfidence(state: SelectionStateV2): boolean {
  return state.context.performanceConfidence === "high";
}

function hasHillSupport(context: PlanContextV2): boolean {
  return context.hillsAvailable === true || context.hasHillSpecificitySupport === true;
}

function hasExplicitFlatLimitation(context: PlanContextV2): boolean {
  return context.hasFlatSpecificitySupport === false;
}

function isRaceCourseHillyOrRolling(context: PlanContextV2): boolean {
  return (
    context.raceCourseProfile === "hilly" ||
    context.raceCourseProfile === "rolling"
  );
}

function getLongRunShare(week: CalendarWeekV2): number {
  return week.targetWeeklyKm > 0 ? week.targetLongRunKm / week.targetWeeklyKm : 0;
}

function isExcessiveIntensityFlag(flag: string): boolean {
  return (
    flag === "threshold_cap_exceeded" ||
    flag === "vo2_cap_exceeded" ||
    flag === "repetition_cap_exceeded" ||
    flag === "non_easy_cap_exceeded"
  );
}

function isRacePaceQualitySubtype(subtype: PlanWorkoutSubtype): boolean {
  return subtype === "mp_steady" || subtype === "hm_pace_blocks";
}

function getExplanationMessage(selection: SubtypeSelectionV2): string {
  if (selection.explanationCode === "subtype_rotated_to_avoid_repetition") {
    return "Subtype was rotated to avoid repeating the same higher-stress stimulus too often.";
  }

  return `Selected workout subtype ${selection.selectedSubtype}.`;
}

function sortScheduledSlots(
  slots: ScheduledWorkoutSlotV2[],
): ScheduledWorkoutSlotV2[] {
  return slots.map(cloneScheduledSlot).sort((left, right) => {
    if (left.date !== right.date) {
      return left.date.localeCompare(right.date);
    }

    if (priorityRank[left.priority] !== priorityRank[right.priority]) {
      return priorityRank[left.priority] - priorityRank[right.priority];
    }

    if (categoryRank[left.category] !== categoryRank[right.category]) {
      return categoryRank[left.category] - categoryRank[right.category];
    }

    return left.slotKey.localeCompare(right.slotKey);
  });
}

function cloneAndSortCalendarWeeks(weeks: CalendarWeekV2[]): CalendarWeekV2[] {
  return weeks.map(cloneCalendarWeek).sort((left, right) => left.weekNumber - right.weekNumber);
}

function cloneCalendarWeek(week: CalendarWeekV2): CalendarWeekV2 {
  return {
    ...week,
    scheduledSlots: week.scheduledSlots.map(cloneScheduledSlot),
    unscheduledSlots: week.unscheduledSlots.map(cloneSlot),
    warnings: [...week.warnings],
    reasons: [...week.reasons],
  };
}

function cloneTarget(week: WeeklyTargetV2): WeeklyTargetV2 {
  return {
    ...week,
    notes: [...week.notes],
    reasons: [...week.reasons],
  };
}

function cloneSkeleton(week: WeeklySkeletonV2): WeeklySkeletonV2 {
  return {
    ...week,
    workoutSlots: week.workoutSlots.map(cloneSlot),
    intensitySummary: {
      ...week.intensitySummary,
      loadRiskFlags: [...week.intensitySummary.loadRiskFlags],
    },
    warnings: [...week.warnings],
    reasons: [...week.reasons],
  };
}

function cloneScheduledSlot(
  slot: ScheduledWorkoutSlotV2,
): ScheduledWorkoutSlotV2 {
  return {
    ...slot,
    mayBecomeWorkoutSubtypeLater: [...slot.mayBecomeWorkoutSubtypeLater],
    reasonCodes: [...slot.reasonCodes],
    placementReasonCodes: [...slot.placementReasonCodes],
  };
}

function cloneSlot(slot: WeeklyWorkoutSlotV2): WeeklyWorkoutSlotV2 {
  return {
    ...slot,
    mayBecomeWorkoutSubtypeLater: [...slot.mayBecomeWorkoutSubtypeLater],
    reasonCodes: [...slot.reasonCodes],
  };
}

function addWeekWarning(input: {
  state: SelectionStateV2;
  weekWarnings: string[];
  code: string;
  message: string;
  slotKey: string;
  weekNumber: number;
}) {
  const warning = `${input.code}: ${input.message}`;

  addWarning(input.weekWarnings, warning);
  addWarning(input.state.warnings, warning);
  addExplanation(input.state.explanations, {
    code: input.code,
    severity: "warning",
    message: input.message,
    relatedWeekNumbers: [input.weekNumber],
    relatedSlotKeys: [input.slotKey],
  });
}

function addWarning(warnings: string[], warning: string) {
  if (!warnings.includes(warning)) {
    warnings.push(warning);
  }
}

function addExplanation(
  explanations: PlanExplanationV2[],
  explanation: PlanExplanationV2,
) {
  explanations.push({
    ...explanation,
    relatedWeekNumbers: explanation.relatedWeekNumbers
      ? [...explanation.relatedWeekNumbers]
      : undefined,
    relatedSlotKeys: explanation.relatedSlotKeys
      ? [...explanation.relatedSlotKeys]
      : undefined,
    variables: explanation.variables ? { ...explanation.variables } : undefined,
  });
}

function appendUniqueMany(base: string[], additions: string[]): string[] {
  const next = [...base];

  for (const addition of additions) {
    if (!next.includes(addition)) {
      next.push(addition);
    }
  }

  return next;
}
