import type {
  CalendarPlacementInputV2,
  CalendarPlacementResultV2,
  CalendarWeekV2,
  GoalFeasibilityV2,
  PlanContextV2,
  PlanExplanationV2,
  ScheduledWorkoutSlotV2,
  WeeklySkeletonV2,
  WeeklyTargetPhaseV2,
  WeeklyTargetV2,
  WeeklyWorkoutCategoryV2,
  WeeklyWorkoutSlotPriorityV2,
  WeeklyWorkoutSlotV2,
} from "../../../types/planGeneratorV2.ts";
import type { TrainingDay } from "../../../types/training.ts";

type WeekDateV2 = {
  date: string;
  weekday: TrainingDay;
  dayIndex: number;
  isAvailable: boolean;
};

type WeekFieldsV2 = {
  weekNumber: number;
  phase: WeeklyTargetPhaseV2;
  targetWeeklyKm: number;
  targetLongRunKm: number;
  isCutbackWeek: boolean;
  isTaperWeek: boolean;
  isRaceWeek: boolean;
  reasons: string[];
};

type PlacementStateV2 = {
  context: PlanContextV2;
  feasibility: GoalFeasibilityV2;
  week: WeekFieldsV2;
  weekStartDate: string;
  weekEndDate: string;
  weekDates: WeekDateV2[];
  scheduledSlots: ScheduledWorkoutSlotV2[];
  unscheduledSlots: WeeklyWorkoutSlotV2[];
  occupiedDates: Set<string>;
  hardDates: string[];
  qualityDates: string[];
  longRunDate: string | null;
  raceDate: string | null;
  weekWarnings: string[];
  resultWarnings: string[];
  explanations: PlanExplanationV2[];
  emittedWeekExplanationCodes: Set<string>;
};

type CandidateScoreV2 = {
  date: WeekDateV2;
  score: number;
  spacingCompromised: boolean;
  reasonCode: string;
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

const weekdayByUtcDay: Record<number, TrainingDay> = {
  0: "sunday",
  1: "monday",
  2: "tuesday",
  3: "wednesday",
  4: "thursday",
  5: "friday",
  6: "saturday",
};

const priorityRank: Record<WeeklyWorkoutSlotPriorityV2, number> = {
  required: 0,
  recommended: 1,
  optional: 2,
};

const finalCategoryRank: Record<WeeklyWorkoutCategoryV2, number> = {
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

const placementCategoryRank: Record<WeeklyWorkoutCategoryV2, number> = {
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

export function placeWeeklySkeletonOnCalendarV2(
  input: CalendarPlacementInputV2,
): CalendarPlacementResultV2 {
  const explanations: PlanExplanationV2[] = [];
  const warnings: string[] = [];
  const weeklySkeletons = cloneAndSortSkeletons(input.weeklySkeletons);
  const weeklyTargets = cloneAndSortTargets(input.weeklyTargets);

  if (input.context.status === "blocked") {
    addWarning(
      warnings,
      "calendar_placement_blocked_context: Calendar placement was not built because plan context is blocked.",
    );
    addExplanation(explanations, {
      code: "calendar_placement_blocked_context",
      severity: "warning",
      message: "Calendar placement was not built because plan context is blocked.",
    });

    return {
      calendarWeeks: [],
      explanations,
      warnings,
    };
  }

  if (weeklySkeletons.length === 0) {
    addWarning(
      warnings,
      "calendar_placement_no_weekly_skeletons: Calendar placement was not built because no weekly skeletons were provided.",
    );
    addExplanation(explanations, {
      code: "calendar_placement_no_weekly_skeletons",
      severity: "warning",
      message:
        "Calendar placement was not built because no weekly skeletons were provided.",
    });

    return {
      calendarWeeks: [],
      explanations,
      warnings,
    };
  }

  const targetsByWeekNumber = new Map(
    weeklyTargets.map((target) => [target.weekNumber, target]),
  );
  const calendarWeeks = weeklySkeletons.map((skeleton) =>
    placeWeekSkeleton({
      context: input.context,
      feasibility: input.feasibility,
      skeleton,
      target: targetsByWeekNumber.get(skeleton.weekNumber) ?? null,
      explanations,
      resultWarnings: warnings,
    }),
  );

  return {
    calendarWeeks,
    explanations,
    warnings,
  };
}

function placeWeekSkeleton(input: {
  context: PlanContextV2;
  feasibility: GoalFeasibilityV2;
  skeleton: WeeklySkeletonV2;
  target: WeeklyTargetV2 | null;
  explanations: PlanExplanationV2[];
  resultWarnings: string[];
}): CalendarWeekV2 {
  const week = getWeekFields(input.skeleton, input.target);
  const weekStartDate = addDaysToDateText(
    input.context.referenceDate,
    (week.weekNumber - 1) * 7,
  );
  const weekEndDate = addDaysToDateText(weekStartDate, 6);
  const weekDates = buildWeekDates({
    weekStartDate,
    availableRunningDays: input.context.availableRunningDays,
  });
  const state: PlacementStateV2 = {
    context: input.context,
    feasibility: input.feasibility,
    week,
    weekStartDate,
    weekEndDate,
    weekDates,
    scheduledSlots: [],
    unscheduledSlots: [],
    occupiedDates: new Set(),
    hardDates: [],
    qualityDates: [],
    longRunDate: null,
    raceDate: week.isRaceWeek ? input.context.raceDate : null,
    weekWarnings: [],
    resultWarnings: input.resultWarnings,
    explanations: input.explanations,
    emittedWeekExplanationCodes: new Set(),
  };

  addExplanation(input.explanations, {
    code: "calendar_week_dates_assigned",
    severity: "info",
    message: "Calendar week date boundaries were assigned.",
    relatedWeekNumbers: [week.weekNumber],
    variables: {
      weekStartDate,
      weekEndDate,
    },
  });

  if (input.target === null) {
    addWeekWarning(
      state,
      "calendar_week_missing_weekly_target",
      `Week ${week.weekNumber} was placed from skeleton fields because no matching weekly target was provided.`,
    );
  }

  if (week.isTaperWeek || week.phase === "taper") {
    addOncePerWeekExplanation(state, {
      code: "taper_week_spacing_conservative",
      severity: "info",
      message: "Taper week slots were placed with conservative spacing.",
      relatedWeekNumbers: [week.weekNumber],
    });
  }

  warnIfCapacityIsInsufficient(state, input.skeleton.workoutSlots);

  for (const slot of sortSlotsForPlacement(input.skeleton.workoutSlots)) {
    placeSlot(state, slot);
  }

  return {
    weekNumber: week.weekNumber,
    phase: week.phase,
    weekStartDate,
    weekEndDate,
    targetWeeklyKm: week.targetWeeklyKm,
    targetLongRunKm: week.targetLongRunKm,
    isCutbackWeek: week.isCutbackWeek,
    isTaperWeek: week.isTaperWeek,
    isRaceWeek: week.isRaceWeek,
    scheduledSlots: sortScheduledSlots(state.scheduledSlots),
    unscheduledSlots: state.unscheduledSlots.map(cloneSlot),
    warnings: [...state.weekWarnings],
    reasons: appendUniqueMany(week.reasons, [
      ...input.skeleton.reasons,
      "calendar_week_dates_assigned",
    ]),
  };
}

function placeSlot(state: PlacementStateV2, slot: WeeklyWorkoutSlotV2) {
  if (slot.category === "race_day") {
    placeRaceDay(state, slot);
    return;
  }

  if (slot.category === "long_run") {
    placeLongRun(state, slot);
    return;
  }

  if (isPrimaryQualitySlot(slot)) {
    placePrimaryQuality(state, slot);
    return;
  }

  if (isMediumLongSupportSlot(slot)) {
    placeMediumLongSupport(state, slot);
    return;
  }

  if (slot.category === "recovery") {
    placeRecovery(state, slot);
    return;
  }

  if (slot.category === "easy") {
    placeEasy(state, slot);
    return;
  }

  if (slot.category === "strides") {
    placeStrides(state, slot);
    return;
  }

  unscheduleSlot(state, slot, "workout_slot_unscheduled");
}

function placeRaceDay(state: PlacementStateV2, slot: WeeklyWorkoutSlotV2) {
  const raceDate = state.context.raceDate;

  if (!raceDate) {
    unscheduleSlot(state, slot, "workout_slot_unscheduled");
    return;
  }

  if (raceDate < state.weekStartDate || raceDate > state.weekEndDate) {
    addWeekWarning(
      state,
      "race_date_outside_generated_week_boundary",
      `Race date ${raceDate} is outside generated week ${state.week.weekNumber}.`,
      slot.slotKey,
    );
    addExplanation(state.explanations, {
      code: "race_date_outside_generated_week_boundary",
      severity: "warning",
      message: "Race date is outside the generated week boundary.",
      relatedWeekNumbers: [state.week.weekNumber],
      relatedSlotKeys: [slot.slotKey],
      variables: {
        raceDate,
        weekStartDate: state.weekStartDate,
        weekEndDate: state.weekEndDate,
      },
    });
  }

  scheduleSlot(state, slot, {
    date: raceDate,
    weekday: getWeekday(raceDate),
    placementReasonCodes: ["race_day_placed_on_race_date"],
  });
  addExplanation(state.explanations, {
    code: "race_day_placed_on_race_date",
    severity: "info",
    message: "Race-day slot was placed on the actual race date.",
    relatedWeekNumbers: [state.week.weekNumber],
    relatedSlotKeys: [slot.slotKey],
    variables: {
      raceDate,
    },
  });
}

function placeLongRun(state: PlacementStateV2, slot: WeeklyWorkoutSlotV2) {
  const preferredDate =
    state.context.preferredLongRunDay !== null
      ? findOpenAvailableDateByWeekday(state, state.context.preferredLongRunDay)
      : null;

  if (preferredDate) {
    scheduleSlot(state, slot, {
      date: preferredDate.date,
      weekday: preferredDate.weekday,
      placementReasonCodes: ["long_run_placed_preferred_day"],
    });
    addExplanation(state.explanations, {
      code: "long_run_placed_preferred_day",
      severity: "info",
      message: "Long run was placed on the preferred long-run day.",
      relatedWeekNumbers: [state.week.weekNumber],
      relatedSlotKeys: [slot.slotKey],
      variables: {
        weekday: preferredDate.weekday,
      },
    });
    return;
  }

  const fallbackDate = chooseLongRunFallbackDate(state);

  if (!fallbackDate) {
    unscheduleSlot(state, slot, "insufficient_available_days_for_week");
    return;
  }

  scheduleSlot(state, slot, {
    date: fallbackDate.date,
    weekday: fallbackDate.weekday,
    placementReasonCodes: ["long_run_placed_fallback_day"],
  });
  addExplanation(state.explanations, {
    code: "long_run_placed_fallback_day",
    severity: "info",
    message: "Long run used a fallback available day.",
    relatedWeekNumbers: [state.week.weekNumber],
    relatedSlotKeys: [slot.slotKey],
    variables: {
      weekday: fallbackDate.weekday,
    },
  });
}

function placePrimaryQuality(
  state: PlacementStateV2,
  slot: WeeklyWorkoutSlotV2,
) {
  const candidates = getOpenAvailableDatesForSlot(state, slot);

  if (candidates.length === 0) {
    unscheduleSlot(state, slot, "workout_slot_unscheduled");
    return;
  }

  const scoredCandidates = candidates.map((date) =>
    scorePrimaryQualityDate(state, slot, date),
  );
  const selected = chooseBestCandidate(scoredCandidates);
  const reasonCode = selected.spacingCompromised
    ? "quality_placed_least_bad_spacing"
    : "quality_placed_with_spacing";

  scheduleSlot(state, slot, {
    date: selected.date.date,
    weekday: selected.date.weekday,
    placementReasonCodes: [reasonCode],
  });
  addExplanation(state.explanations, {
    code: reasonCode,
    severity: selected.spacingCompromised ? "warning" : "info",
    message: selected.spacingCompromised
      ? "Quality workout used the least-bad available spacing."
      : "Quality workout was placed with safe spacing.",
    relatedWeekNumbers: [state.week.weekNumber],
    relatedSlotKeys: [slot.slotKey],
    variables: {
      weekday: selected.date.weekday,
    },
  });

  if (selected.spacingCompromised) {
    warnSpacingCompromised(state, slot.slotKey);
  }
}

function placeMediumLongSupport(
  state: PlacementStateV2,
  slot: WeeklyWorkoutSlotV2,
) {
  const candidates = getOpenAvailableDatesForSlot(state, slot);

  if (candidates.length === 0) {
    unscheduleSlot(state, slot, "workout_slot_unscheduled");
    return;
  }

  const selected = chooseBestCandidate(
    candidates.map((date) => scoreMediumLongDate(state, slot, date)),
  );
  const reasonCode =
    slot.category === "medium_long"
      ? "medium_long_placed_midweek"
      : "steady_support_placed_midweek";

  scheduleSlot(state, slot, {
    date: selected.date.date,
    weekday: selected.date.weekday,
    placementReasonCodes: [reasonCode],
  });
  addExplanation(state.explanations, {
    code: reasonCode,
    severity: selected.spacingCompromised ? "warning" : "info",
    message:
      slot.category === "medium_long"
        ? "Medium-long support was placed on the best available midweek day."
        : "Steady support was placed on the best available support day.",
    relatedWeekNumbers: [state.week.weekNumber],
    relatedSlotKeys: [slot.slotKey],
    variables: {
      weekday: selected.date.weekday,
    },
  });

  if (selected.spacingCompromised) {
    warnSpacingCompromised(state, slot.slotKey);
  }
}

function placeRecovery(state: PlacementStateV2, slot: WeeklyWorkoutSlotV2) {
  const candidates = getOpenAvailableDatesForSlot(state, slot);

  if (candidates.length === 0) {
    unscheduleSlot(state, slot, "workout_slot_unscheduled");
    return;
  }

  const selected = chooseBestCandidate(
    candidates.map((date) => scoreRecoveryDate(state, date)),
  );

  scheduleSlot(state, slot, {
    date: selected.date.date,
    weekday: selected.date.weekday,
    placementReasonCodes: [selected.reasonCode],
  });
  addExplanation(state.explanations, {
    code: selected.reasonCode,
    severity: "info",
    message: "Recovery run was placed on the best available recovery day.",
    relatedWeekNumbers: [state.week.weekNumber],
    relatedSlotKeys: [slot.slotKey],
    variables: {
      weekday: selected.date.weekday,
    },
  });
}

function placeEasy(state: PlacementStateV2, slot: WeeklyWorkoutSlotV2) {
  const candidates = getOpenAvailableDatesForSlot(state, slot);

  if (candidates.length === 0) {
    unscheduleSlot(state, slot, "workout_slot_unscheduled");
    return;
  }

  const selected = chooseBestCandidate(
    candidates.map((date) => ({
      date,
      score: date.dayIndex,
      spacingCompromised: false,
      reasonCode: "easy_run_filled_remaining_day",
    })),
  );

  scheduleSlot(state, slot, {
    date: selected.date.date,
    weekday: selected.date.weekday,
    placementReasonCodes: ["easy_run_filled_remaining_day"],
  });
  addExplanation(state.explanations, {
    code: "easy_run_filled_remaining_day",
    severity: "info",
    message: "Easy run filled a remaining available day.",
    relatedWeekNumbers: [state.week.weekNumber],
    relatedSlotKeys: [slot.slotKey],
    variables: {
      weekday: selected.date.weekday,
    },
  });
}

function placeStrides(state: PlacementStateV2, slot: WeeklyWorkoutSlotV2) {
  const candidates = getOpenAvailableDatesForSlot(state, slot);

  if (candidates.length === 0) {
    unscheduleSlot(state, slot, "workout_slot_unscheduled");
    return;
  }

  const selected = chooseBestCandidate(
    candidates.map((date) => scoreStridesDate(state, date)),
  );

  scheduleSlot(state, slot, {
    date: selected.date.date,
    weekday: selected.date.weekday,
    placementReasonCodes: ["strides_placed_easy_style"],
  });
  addExplanation(state.explanations, {
    code: "strides_placed_easy_style",
    severity: "info",
    message: "Strides were placed as a standalone easy-style run slot.",
    relatedWeekNumbers: [state.week.weekNumber],
    relatedSlotKeys: [slot.slotKey],
    variables: {
      weekday: selected.date.weekday,
    },
  });
}

function scheduleSlot(
  state: PlacementStateV2,
  slot: WeeklyWorkoutSlotV2,
  placement: {
    date: string;
    weekday: TrainingDay;
    placementReasonCodes: string[];
  },
) {
  const estimatedDurationMin = estimateDurationMinutes({
    context: state.context,
    feasibility: state.feasibility,
    slot,
  });
  const exceedsDurationCap = isDurationCapExceeded({
    context: state.context,
    slot,
    weekday: placement.weekday,
    estimatedDurationMin,
  });

  if (exceedsDurationCap) {
    addWeekWarning(
      state,
      "scheduled_slot_exceeds_duration_cap",
      `Slot ${slot.slotKey} in week ${state.week.weekNumber} exceeds the saved duration cap.`,
      slot.slotKey,
    );
    addExplanation(state.explanations, {
      code: "scheduled_slot_exceeds_duration_cap",
      severity: "warning",
      message: "Scheduled slot estimated duration exceeds the saved duration cap.",
      relatedWeekNumbers: [state.week.weekNumber],
      relatedSlotKeys: [slot.slotKey],
      variables: {
        estimatedDurationMin,
        weekday: placement.weekday,
      },
    });
  }

  const scheduledSlot: ScheduledWorkoutSlotV2 = {
    ...cloneSlot(slot),
    date: placement.date,
    weekday: placement.weekday,
    placementReasonCodes: [...placement.placementReasonCodes],
    estimatedDurationMin,
    exceedsDurationCap,
  };

  state.scheduledSlots.push(scheduledSlot);
  state.occupiedDates.add(placement.date);

  if (slot.category === "long_run") {
    state.longRunDate = placement.date;
  }

  if (isHardOrModerateHard(slot)) {
    state.hardDates.push(placement.date);
  }

  if (isPrimaryQualitySlot(slot)) {
    state.qualityDates.push(placement.date);
  }

  if (
    state.week.isRaceWeek &&
    slot.category !== "race_day" &&
    state.raceDate !== null &&
    placement.date < state.raceDate
  ) {
    addOncePerWeekExplanation(state, {
      code: "race_week_slots_placed_before_race",
      severity: "info",
      message: "Race-week support runs were placed before race day where possible.",
      relatedWeekNumbers: [state.week.weekNumber],
    });
  }
}

function unscheduleSlot(
  state: PlacementStateV2,
  slot: WeeklyWorkoutSlotV2,
  warningCode: string,
) {
  state.unscheduledSlots.push(cloneSlot(slot));
  addWeekWarning(
    state,
    warningCode,
    `Slot ${slot.slotKey} could not be scheduled in week ${state.week.weekNumber}.`,
    slot.slotKey,
  );
  addExplanation(state.explanations, {
    code: "workout_slot_unscheduled",
    severity: "warning",
    message: "Workout slot could not be scheduled on an available date.",
    relatedWeekNumbers: [state.week.weekNumber],
    relatedSlotKeys: [slot.slotKey],
    variables: {
      category: slot.category,
      priority: slot.priority,
    },
  });
}

function getOpenAvailableDatesForSlot(
  state: PlacementStateV2,
  slot: WeeklyWorkoutSlotV2,
): WeekDateV2[] {
  const openDates = state.weekDates.filter(
    (date) => date.isAvailable && !state.occupiedDates.has(date.date),
  );

  if (!state.week.isRaceWeek || state.raceDate === null) {
    return openDates;
  }

  const raceDate = state.raceDate;
  const beforeRace = openDates.filter((date) => date.date < raceDate);

  if (slot.category === "recovery") {
    return beforeRace.length > 0
      ? beforeRace
      : openDates.filter((date) => date.date > raceDate);
  }

  if (
    slot.category === "easy" ||
    slot.category === "strides" ||
    isHardOrModerateHard(slot)
  ) {
    return beforeRace;
  }

  return beforeRace;
}

function scorePrimaryQualityDate(
  state: PlacementStateV2,
  slot: WeeklyWorkoutSlotV2,
  date: WeekDateV2,
): CandidateScoreV2 {
  const spacing = getHardSpacingPenalty(state, slot, date.date);
  const preferredWeekdays = getPrimaryQualityPreferredWeekdays(state.longRunDate);
  const preferredIndex = preferredWeekdays.indexOf(date.weekday);
  const preferenceScore =
    preferredIndex >= 0 ? preferredIndex * 2 : 20 + dayOrder.indexOf(date.weekday);

  return {
    date,
    score: spacing.penalty + preferenceScore,
    spacingCompromised: spacing.compromised,
    reasonCode: spacing.compromised
      ? "quality_placed_least_bad_spacing"
      : "quality_placed_with_spacing",
  };
}

function scoreMediumLongDate(
  state: PlacementStateV2,
  slot: WeeklyWorkoutSlotV2,
  date: WeekDateV2,
): CandidateScoreV2 {
  const spacing = getHardSpacingPenalty(state, slot, date.date);
  const midweekRank = ["tuesday", "wednesday", "thursday"].indexOf(date.weekday);
  const midweekScore =
    midweekRank >= 0 ? midweekRank * 2 : 20 + dayOrder.indexOf(date.weekday);
  const supportSpacingScore =
    getNearestScheduledDateGap(state, date.date) <= 1 ? 8 : 0;

  return {
    date,
    score: spacing.penalty + supportSpacingScore + midweekScore,
    spacingCompromised: spacing.compromised,
    reasonCode:
      slot.category === "medium_long"
        ? "medium_long_placed_midweek"
        : "steady_support_placed_midweek",
  };
}

function scoreRecoveryDate(
  state: PlacementStateV2,
  date: WeekDateV2,
): CandidateScoreV2 {
  if (
    state.longRunDate !== null &&
    date.date === addDaysToDateText(state.longRunDate, 1)
  ) {
    return {
      date,
      score: 0,
      spacingCompromised: false,
      reasonCode: "recovery_placed_after_long_run",
    };
  }

  if (
    state.qualityDates.some(
      (qualityDate) => date.date === addDaysToDateText(qualityDate, 1),
    )
  ) {
    return {
      date,
      score: 5,
      spacingCompromised: false,
      reasonCode: "recovery_placed_after_quality",
    };
  }

  return {
    date,
    score: 20 + getNearestScheduledDateGap(state, date.date),
    spacingCompromised: false,
    reasonCode: "recovery_placed_remaining_day",
  };
}

function scoreStridesDate(
  state: PlacementStateV2,
  date: WeekDateV2,
): CandidateScoreV2 {
  const beforeLongRunPenalty =
    state.longRunDate !== null &&
    date.date === addDaysToDateText(state.longRunDate, -1)
      ? 20
      : 0;

  return {
    date,
    score: beforeLongRunPenalty + date.dayIndex,
    spacingCompromised: false,
    reasonCode: "strides_placed_easy_style",
  };
}

function getHardSpacingPenalty(
  state: PlacementStateV2,
  slot: WeeklyWorkoutSlotV2,
  date: string,
): { penalty: number; compromised: boolean } {
  if (!isHardOrModerateHard(slot)) {
    return {
      penalty: 0,
      compromised: false,
    };
  }

  let penalty = 0;
  let compromised = false;

  if (state.longRunDate !== null) {
    const gapFromLongRun = Math.abs(daysBetweenDateTexts(date, state.longRunDate));

    if (gapFromLongRun === 1) {
      penalty += 100;
      compromised = true;
    } else if (gapFromLongRun < 2) {
      penalty += 30;
      compromised = true;
    }
  }

  for (const hardDate of state.hardDates) {
    if (Math.abs(daysBetweenDateTexts(date, hardDate)) === 1) {
      penalty += 100;
      compromised = true;
    }
  }

  return {
    penalty,
    compromised,
  };
}

function chooseBestCandidate(candidates: CandidateScoreV2[]): CandidateScoreV2 {
  return [...candidates].sort((left, right) => {
    if (left.score !== right.score) {
      return left.score - right.score;
    }

    if (left.date.date !== right.date.date) {
      return left.date.date.localeCompare(right.date.date);
    }

    return left.reasonCode.localeCompare(right.reasonCode);
  })[0];
}

function chooseLongRunFallbackDate(state: PlacementStateV2): WeekDateV2 | null {
  const openAvailableDates = state.weekDates.filter(
    (date) => date.isAvailable && !state.occupiedDates.has(date.date),
  );
  const weekendDates = openAvailableDates.filter((date) =>
    isWeekend(date.weekday),
  );

  if (weekendDates.length > 0) {
    const preferredDayIndex =
      state.context.preferredLongRunDay !== null
        ? dayOrder.indexOf(state.context.preferredLongRunDay)
        : dayOrder.indexOf("sunday");

    return [...weekendDates].sort((left, right) => {
      const leftGap = Math.abs(dayOrder.indexOf(left.weekday) - preferredDayIndex);
      const rightGap = Math.abs(dayOrder.indexOf(right.weekday) - preferredDayIndex);

      if (leftGap !== rightGap) {
        return leftGap - rightGap;
      }

      return right.dayIndex - left.dayIndex;
    })[0];
  }

  return [...openAvailableDates].sort((left, right) => right.dayIndex - left.dayIndex)[0] ?? null;
}

function findOpenAvailableDateByWeekday(
  state: PlacementStateV2,
  weekday: TrainingDay,
): WeekDateV2 | null {
  return (
    state.weekDates.find(
      (date) =>
        date.weekday === weekday &&
        date.isAvailable &&
        !state.occupiedDates.has(date.date),
    ) ?? null
  );
}

function warnIfCapacityIsInsufficient(
  state: PlacementStateV2,
  slots: WeeklyWorkoutSlotV2[],
) {
  const hasRaceDay = slots.some((slot) => slot.category === "race_day");
  const availableDateCount = state.weekDates.filter(
    (date) => date.isAvailable,
  ).length;
  const raceDateAddsCapacity =
    hasRaceDay &&
    state.raceDate !== null &&
    !state.weekDates.some(
      (date) => date.date === state.raceDate && date.isAvailable,
    );
  const effectiveCapacity =
    availableDateCount + (raceDateAddsCapacity ? 1 : 0);

  if (slots.length <= effectiveCapacity) {
    return;
  }

  addWeekWarning(
    state,
    "insufficient_available_days_for_week",
    `Week ${state.week.weekNumber} has more workout slots than available dates.`,
  );
  addExplanation(state.explanations, {
    code: "insufficient_available_days_for_week",
    severity: "warning",
    message:
      "Weekly skeleton has more workout slots than available running dates.",
    relatedWeekNumbers: [state.week.weekNumber],
    variables: {
      slotCount: slots.length,
      effectiveCapacity,
    },
  });
}

function warnSpacingCompromised(state: PlacementStateV2, slotKey: string) {
  addWeekWarning(
    state,
    "hard_workout_spacing_compromised",
    `Hard workout spacing was compromised for slot ${slotKey} in week ${state.week.weekNumber}.`,
    slotKey,
  );
  addExplanation(state.explanations, {
    code: "hard_workout_spacing_compromised",
    severity: "warning",
    message: "Hard workout spacing was compromised because no clean date was available.",
    relatedWeekNumbers: [state.week.weekNumber],
    relatedSlotKeys: [slotKey],
  });
}

function estimateDurationMinutes(input: {
  context: PlanContextV2;
  feasibility: GoalFeasibilityV2;
  slot: WeeklyWorkoutSlotV2;
}): number | null {
  if (input.slot.targetDistanceKm === null || input.slot.targetDistanceKm <= 0) {
    return null;
  }

  const paceSecPerKm = getPaceSecPerKmForSlot(input);

  return Math.round((input.slot.targetDistanceKm * paceSecPerKm) / 60);
}

function getPaceSecPerKmForSlot(input: {
  context: PlanContextV2;
  feasibility: GoalFeasibilityV2;
  slot: WeeklyWorkoutSlotV2;
}): number {
  const easyPace = getEasyPaceSecPerKm(input.context);

  if (
    input.slot.category === "threshold" ||
    input.slot.category === "vo2" ||
    input.slot.category === "hill"
  ) {
    return input.context.thresholdPaceSecPerKm ?? easyPace;
  }

  if (input.slot.category === "race_pace" || input.slot.category === "race_day") {
    return (
      input.feasibility.targetRacePaceSecPerKm ??
      input.context.currentEstimatedRacePaceSecPerKm ??
      easyPace
    );
  }

  return easyPace;
}

function getEasyPaceSecPerKm(context: PlanContextV2): number {
  if (context.easyPaceSecPerKm !== null) {
    return context.easyPaceSecPerKm;
  }

  return context.raceDistance === "half_marathon" ? 390 : 405;
}

function isDurationCapExceeded(input: {
  context: PlanContextV2;
  slot: WeeklyWorkoutSlotV2;
  weekday: TrainingDay;
  estimatedDurationMin: number | null;
}): boolean {
  if (
    input.slot.category === "race_day" ||
    input.estimatedDurationMin === null
  ) {
    return false;
  }

  const durationCap = isWeekend(input.weekday)
    ? input.context.maxWeekendSessionDurationMinutes
    : input.context.maxWeekdaySessionDurationMinutes;

  return durationCap !== null && input.estimatedDurationMin > durationCap;
}

function sortSlotsForPlacement(
  slots: WeeklyWorkoutSlotV2[],
): WeeklyWorkoutSlotV2[] {
  return slots.map(cloneSlot).sort((left, right) => {
    const leftRank = getPlacementRank(left);
    const rightRank = getPlacementRank(right);

    if (leftRank !== rightRank) {
      return leftRank - rightRank;
    }

    if (placementCategoryRank[left.category] !== placementCategoryRank[right.category]) {
      return placementCategoryRank[left.category] - placementCategoryRank[right.category];
    }

    return left.slotKey.localeCompare(right.slotKey);
  });
}

function getPlacementRank(slot: WeeklyWorkoutSlotV2): number {
  if (slot.category === "race_day") {
    return 0;
  }

  if (slot.category === "long_run") {
    return 1;
  }

  if (isPrimaryQualitySlot(slot)) {
    return 2;
  }

  if (isMediumLongSupportSlot(slot)) {
    return 3;
  }

  if (slot.category === "recovery") {
    return 4;
  }

  if (slot.category === "easy") {
    return 5;
  }

  if (slot.category === "strides") {
    return 6;
  }

  return 7;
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

    if (finalCategoryRank[left.category] !== finalCategoryRank[right.category]) {
      return finalCategoryRank[left.category] - finalCategoryRank[right.category];
    }

    return left.slotKey.localeCompare(right.slotKey);
  });
}

function isPrimaryQualitySlot(slot: WeeklyWorkoutSlotV2): boolean {
  return (
    slot.category === "vo2" ||
    slot.category === "threshold" ||
    slot.category === "race_pace" ||
    slot.category === "hill" ||
    (slot.category === "steady" && !isMediumLongSupportSlot(slot))
  );
}

function isMediumLongSupportSlot(slot: WeeklyWorkoutSlotV2): boolean {
  return (
    slot.category === "medium_long" ||
    slot.reasonCodes.includes("weekly_skeleton_medium_long_added")
  );
}

function isHardOrModerateHard(slot: WeeklyWorkoutSlotV2): boolean {
  return (
    slot.category === "threshold" ||
    slot.category === "race_pace" ||
    slot.category === "vo2" ||
    slot.category === "hill" ||
    (slot.category === "steady" && slot.intensityBucket === "moderate") ||
    (slot.category === "medium_long" && slot.intensityBucket === "moderate")
  );
}

function getPrimaryQualityPreferredWeekdays(
  longRunDate: string | null,
): TrainingDay[] {
  if (longRunDate === null) {
    return ["tuesday", "wednesday"];
  }

  const longRunWeekday = getWeekday(longRunDate);

  if (longRunWeekday === "saturday") {
    return ["tuesday", "wednesday", "monday"];
  }

  if (longRunWeekday === "sunday") {
    return ["tuesday", "wednesday"];
  }

  if (longRunWeekday === "friday") {
    return ["monday", "tuesday", "wednesday"];
  }

  return ["tuesday", "wednesday"];
}

function getNearestScheduledDateGap(
  state: PlacementStateV2,
  date: string,
): number {
  if (state.scheduledSlots.length === 0) {
    return 7;
  }

  return Math.min(
    ...state.scheduledSlots.map((slot) =>
      Math.abs(daysBetweenDateTexts(date, slot.date)),
    ),
  );
}

function getWeekFields(
  skeleton: WeeklySkeletonV2,
  target: WeeklyTargetV2 | null,
): WeekFieldsV2 {
  if (target) {
    return {
      weekNumber: target.weekNumber,
      phase: target.phase,
      targetWeeklyKm: target.targetWeeklyKm,
      targetLongRunKm: target.targetLongRunKm,
      isCutbackWeek: target.isCutbackWeek,
      isTaperWeek: target.isTaperWeek,
      isRaceWeek: target.isRaceWeek,
      reasons: [...target.reasons],
    };
  }

  return {
    weekNumber: skeleton.weekNumber,
    phase: skeleton.phase,
    targetWeeklyKm: skeleton.targetWeeklyKm,
    targetLongRunKm: skeleton.targetLongRunKm,
    isCutbackWeek: skeleton.isCutbackWeek,
    isTaperWeek: skeleton.isTaperWeek,
    isRaceWeek: skeleton.isRaceWeek,
    reasons: [...skeleton.reasons],
  };
}

function buildWeekDates(input: {
  weekStartDate: string;
  availableRunningDays: TrainingDay[];
}): WeekDateV2[] {
  return Array.from({ length: 7 }, (_, dayIndex) => {
    const date = addDaysToDateText(input.weekStartDate, dayIndex);
    const weekday = getWeekday(date);

    return {
      date,
      weekday,
      dayIndex,
      isAvailable: input.availableRunningDays.includes(weekday),
    };
  });
}

function cloneAndSortTargets(targets: WeeklyTargetV2[]): WeeklyTargetV2[] {
  return targets.map(cloneTarget).sort((left, right) => left.weekNumber - right.weekNumber);
}

function cloneAndSortSkeletons(skeletons: WeeklySkeletonV2[]): WeeklySkeletonV2[] {
  return skeletons.map(cloneSkeleton).sort((left, right) => left.weekNumber - right.weekNumber);
}

function cloneTarget(target: WeeklyTargetV2): WeeklyTargetV2 {
  return {
    ...target,
    notes: [...target.notes],
    reasons: [...target.reasons],
  };
}

function cloneSkeleton(skeleton: WeeklySkeletonV2): WeeklySkeletonV2 {
  return {
    ...skeleton,
    workoutSlots: skeleton.workoutSlots.map(cloneSlot),
    intensitySummary: {
      ...skeleton.intensitySummary,
      loadRiskFlags: [...skeleton.intensitySummary.loadRiskFlags],
    },
    warnings: [...skeleton.warnings],
    reasons: [...skeleton.reasons],
  };
}

function cloneSlot(slot: WeeklyWorkoutSlotV2): WeeklyWorkoutSlotV2 {
  return {
    ...slot,
    mayBecomeWorkoutSubtypeLater: [...slot.mayBecomeWorkoutSubtypeLater],
    reasonCodes: [...slot.reasonCodes],
  };
}

function cloneScheduledSlot(slot: ScheduledWorkoutSlotV2): ScheduledWorkoutSlotV2 {
  return {
    ...slot,
    mayBecomeWorkoutSubtypeLater: [...slot.mayBecomeWorkoutSubtypeLater],
    reasonCodes: [...slot.reasonCodes],
    placementReasonCodes: [...slot.placementReasonCodes],
  };
}

function addOncePerWeekExplanation(
  state: PlacementStateV2,
  explanation: PlanExplanationV2,
) {
  if (state.emittedWeekExplanationCodes.has(explanation.code)) {
    return;
  }

  state.emittedWeekExplanationCodes.add(explanation.code);
  addExplanation(state.explanations, explanation);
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

function addWeekWarning(
  state: PlacementStateV2,
  code: string,
  message: string,
  slotKey?: string,
) {
  const warning = `${code}: ${message}`;

  addWarning(state.weekWarnings, warning);
  addWarning(state.resultWarnings, warning);

  if (code === "insufficient_available_days_for_week" && slotKey) {
    addExplanation(state.explanations, {
      code,
      severity: "warning",
      message,
      relatedWeekNumbers: [state.week.weekNumber],
      relatedSlotKeys: [slotKey],
    });
  }
}

function addWarning(warnings: string[], warning: string) {
  if (!warnings.includes(warning)) {
    warnings.push(warning);
  }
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

function addDaysToDateText(dateText: string, days: number): string {
  const date = parseDateOnly(dateText);

  date.setUTCDate(date.getUTCDate() + days);

  return formatDateOnly(date);
}

function daysBetweenDateTexts(leftDateText: string, rightDateText: string): number {
  const left = parseDateOnly(leftDateText);
  const right = parseDateOnly(rightDateText);
  const millisecondsPerDay = 24 * 60 * 60 * 1000;

  return Math.round((left.getTime() - right.getTime()) / millisecondsPerDay);
}

function getWeekday(dateText: string): TrainingDay {
  return weekdayByUtcDay[parseDateOnly(dateText).getUTCDay()];
}

function parseDateOnly(dateText: string): Date {
  const [year, month, day] = dateText.split("-").map(Number);

  return new Date(Date.UTC(year, month - 1, day));
}

function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function isWeekend(weekday: TrainingDay): boolean {
  return weekday === "saturday" || weekday === "sunday";
}
