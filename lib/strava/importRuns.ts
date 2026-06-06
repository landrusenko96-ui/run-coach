import type { SaveStravaActivityInput } from "@/lib/db/stravaActivities";
import type { SaveLoggedWorkoutInput } from "@/lib/db/workouts";
import type {
  LoggedWorkout,
  LoggedWorkoutType,
  PlannedWorkout,
  Profile,
  RaceGoal,
  TrainingPlan,
  WorkoutType,
} from "@/types";
import type {
  StravaImportActivityResult,
  StravaImportedWorkoutSummary,
  StravaImportResponse,
  StravaSingleActivityImportResponse,
} from "@/types/strava";
import type { StravaSummaryActivity } from "./client.ts";

const supportedRunSportTypes = new Set(["Run", "TrailRun", "VirtualRun"]);

const runWorkoutTypes = new Set<WorkoutType>([
  "easy",
  "long_run",
  "tempo",
  "interval",
  "marathon_pace",
  "recovery",
  "calibration",
]);

type StravaActivityImportDependencies = {
  isDuplicate: (stravaActivityId: string) => Promise<boolean>;
  saveLoggedWorkout: (input: SaveLoggedWorkoutInput) => Promise<LoggedWorkout>;
  saveStravaActivity: (input: SaveStravaActivityInput) => Promise<void>;
};

export type ImportStravaActivitiesInput = {
  userId: string;
  profile: Profile;
  activities: StravaSummaryActivity[];
  dependencies: StravaActivityImportDependencies;
};

export type ImportSingleStravaActivityInput = Omit<
  ImportStravaActivitiesInput,
  "activities"
> & {
  activity: StravaSummaryActivity;
};

export function buildEmptyStravaImportSummary(): StravaImportResponse {
  return {
    ok: true,
    message: "No Strava activities were imported.",
    imported: 0,
    skippedDuplicates: 0,
    skippedAlreadyLogged: 0,
    skippedBeforePlanStart: 0,
    skippedAfterPlanEnd: 0,
    skippedNonRuns: 0,
    skippedInvalid: 0,
    linkedToPlanned: 0,
    importedUnlinked: 0,
    scored: 0,
    adjusted: 0,
    importedWorkouts: [],
    activityResults: [],
    errors: [],
  };
}

export function isSupportedStravaRun(activity: StravaSummaryActivity): boolean {
  return supportedRunSportTypes.has(activity.sportType);
}

export function isValidStravaRunActivity(
  activity: StravaSummaryActivity,
): boolean {
  return Boolean(
    activity.distanceM &&
      activity.distanceM > 0 &&
      activity.movingTimeSec &&
      activity.movingTimeSec > 0,
  );
}

export function getStravaActivityDate(activity: StravaSummaryActivity): string {
  const localDateText = activity.startDateLocal?.slice(0, 10);

  if (localDateText && /^\d{4}-\d{2}-\d{2}$/.test(localDateText)) {
    return localDateText;
  }

  return activity.startDate.slice(0, 10);
}

function isRunRelatedWorkout(workout: PlannedWorkout): boolean {
  return runWorkoutTypes.has(workout.workout_type);
}

export function findExactDatePlannedWorkoutMatch(input: {
  activity: StravaSummaryActivity;
  plannedWorkouts: PlannedWorkout[];
  loggedPlannedWorkoutIds: Set<string>;
}): PlannedWorkout | null {
  const activityDate = getStravaActivityDate(input.activity);

  return (
    input.plannedWorkouts.find(
      (workout) =>
        workout.workout_date === activityDate &&
        workout.status === "planned" &&
        isRunRelatedWorkout(workout) &&
        !input.loggedPlannedWorkoutIds.has(workout.id),
    ) ?? null
  );
}

function getLoggedWorkoutType(activity: StravaSummaryActivity): LoggedWorkoutType {
  return activity.sportType === "VirtualRun" ? "treadmill_run" : "run";
}

function roundNullableNumber(value: number | null, decimals = 2): number | null {
  if (value === null) {
    return null;
  }

  const multiplier = 10 ** decimals;

  return Math.round(value * multiplier) / multiplier;
}

function getDistanceKm(activity: StravaSummaryActivity): number {
  const distanceM = activity.distanceM ?? 0;
  const roundedKm = roundNullableNumber(distanceM / 1000, 2) ?? 0;

  return roundedKm > 0 ? roundedKm : 0.01;
}

function getDisplayDistanceKm(activity: StravaSummaryActivity): number | null {
  if (!activity.distanceM || activity.distanceM <= 0) {
    return null;
  }

  return roundNullableNumber(activity.distanceM / 1000, 2);
}

function getDisplayPaceSecPerKm(
  activity: StravaSummaryActivity,
): number | null {
  const distanceKm = getDisplayDistanceKm(activity);

  if (
    !distanceKm ||
    distanceKm <= 0 ||
    !activity.movingTimeSec ||
    activity.movingTimeSec <= 0
  ) {
    return null;
  }

  return Math.round(activity.movingTimeSec / distanceKm);
}

function getReasonableHeartRate(value: number | null): number | null {
  if (value === null || value < 40 || value > 250) {
    return null;
  }

  return Math.round(value);
}

function getLoggedWorkoutHeartRates(activity: StravaSummaryActivity): {
  avgHeartRate: number | null;
  maxHeartRate: number | null;
} {
  const avgHeartRate = getReasonableHeartRate(activity.averageHeartRate);
  let maxHeartRate = getReasonableHeartRate(activity.maxHeartRate);

  if (avgHeartRate !== null && maxHeartRate !== null && avgHeartRate > maxHeartRate) {
    maxHeartRate = null;
  }

  return { avgHeartRate, maxHeartRate };
}

function getAuditHeartRate(value: number | null): number | null {
  if (value === null || value < 40 || value > 250) {
    return null;
  }

  return roundNullableNumber(value, 2);
}

function getAuditHeartRates(activity: StravaSummaryActivity): {
  averageHeartRate: number | null;
  maxHeartRate: number | null;
} {
  const averageHeartRate = getAuditHeartRate(activity.averageHeartRate);
  let maxHeartRate = getAuditHeartRate(activity.maxHeartRate);

  if (
    averageHeartRate !== null &&
    maxHeartRate !== null &&
    averageHeartRate > maxHeartRate
  ) {
    maxHeartRate = null;
  }

  return { averageHeartRate, maxHeartRate };
}

export function buildStravaLoggedWorkoutInput(input: {
  activity: StravaSummaryActivity;
  profile: Profile;
  raceGoal?: RaceGoal | null;
  plan?: TrainingPlan | null;
  plannedWorkout?: PlannedWorkout | null;
}): SaveLoggedWorkoutInput {
  const distanceKm = getDistanceKm(input.activity);
  const durationSec = Math.round(input.activity.movingTimeSec ?? 0);
  const heartRates = getLoggedWorkoutHeartRates(input.activity);

  return {
    profile_id: input.profile.id,
    race_goal_id: input.raceGoal?.id ?? null,
    training_plan_id: input.plan?.id ?? null,
    planned_workout_id: input.plannedWorkout?.id ?? null,
    workout_date: getStravaActivityDate(input.activity),
    workout_type: getLoggedWorkoutType(input.activity),
    source: "strava",
    source_activity_id: input.activity.id,
    distance_km: distanceKm,
    duration_sec: durationSec,
    avg_pace_sec_per_km: Math.round(durationSec / distanceKm),
    avg_heart_rate: heartRates.avgHeartRate,
    max_heart_rate: heartRates.maxHeartRate,
    cadence: null,
    elevation_gain_m: roundNullableNumber(input.activity.totalElevationGainM, 2),
    rpe: null,
    notes: `Imported from Strava: ${input.activity.name}`,
  };
}

export function buildStravaActivityAuditInput(input: {
  userId: string;
  activity: StravaSummaryActivity;
  loggedWorkout: LoggedWorkout;
  plannedWorkout: PlannedWorkout | null;
}): SaveStravaActivityInput {
  const heartRates = getAuditHeartRates(input.activity);

  return {
    user_id: input.userId,
    strava_activity_id: input.activity.id,
    logged_workout_id: input.loggedWorkout.id,
    planned_workout_id: input.plannedWorkout?.id ?? null,
    activity_name: input.activity.name,
    sport_type: input.activity.sportType,
    start_date: input.activity.startDate,
    distance_m: roundNullableNumber(input.activity.distanceM ?? 0, 2) ?? 0,
    moving_time_sec: Math.round(input.activity.movingTimeSec ?? 0),
    elapsed_time_sec: Math.round(
      input.activity.elapsedTimeSec ?? input.activity.movingTimeSec ?? 0,
    ),
    total_elevation_gain_m: roundNullableNumber(
      input.activity.totalElevationGainM,
      2,
    ),
    average_heart_rate: heartRates.averageHeartRate,
    max_heart_rate: heartRates.maxHeartRate,
    raw_summary_json: input.activity.rawSummary,
  };
}

function buildImportedWorkoutSummary(input: {
  activity: StravaSummaryActivity;
  loggedWorkoutInput: SaveLoggedWorkoutInput;
  plannedWorkout: PlannedWorkout | null;
}): StravaImportedWorkoutSummary {
  return {
    name: input.activity.name,
    date: input.loggedWorkoutInput.workout_date,
    distanceKm: input.loggedWorkoutInput.distance_km ?? 0,
    avgPaceSecPerKm: input.loggedWorkoutInput.avg_pace_sec_per_km,
    matchStatus: input.plannedWorkout ? "matched" : "unlinked",
  };
}

function buildActivityResult(input: {
  activity: StravaSummaryActivity;
  status: StravaImportActivityResult["status"];
  statusMessage: string;
  loggedWorkoutId?: string | null;
  matchedPlannedWorkoutId?: string | null;
}): StravaImportActivityResult {
  const averagePace = getDisplayPaceSecPerKm(input.activity);
  const reason = input.status.startsWith("skipped_")
    ? input.statusMessage.replace(/^Skipped:\s*/, "")
    : null;

  return {
    stravaActivityId: input.activity.id,
    name: input.activity.name,
    date: getStravaActivityDate(input.activity),
    distanceKm: getDisplayDistanceKm(input.activity),
    avgPaceSecPerKm: averagePace,
    averagePace,
    status: input.status,
    statusMessage: input.statusMessage,
    reason,
    loggedWorkoutId: input.loggedWorkoutId ?? null,
    matchedPlannedWorkoutId: input.matchedPlannedWorkoutId ?? null,
  };
}

function addActivityResult(
  summary: StravaImportResponse,
  input: {
    activity: StravaSummaryActivity;
    status: StravaImportActivityResult["status"];
    statusMessage: string;
    loggedWorkoutId?: string | null;
    matchedPlannedWorkoutId?: string | null;
  },
): StravaImportActivityResult {
  const result = buildActivityResult(input);

  summary.activityResults.push(result);

  return result;
}

function finishImportSummary(summary: StravaImportResponse): StravaImportResponse {
  return {
    ...summary,
    ok: true,
    message:
      summary.imported === 0
        ? "No new Strava runs were imported."
        : `Imported ${summary.imported} Strava run${
            summary.imported === 1 ? "" : "s"
          }.`,
  };
}

export async function importStravaActivities(
  input: ImportStravaActivitiesInput,
): Promise<StravaImportResponse> {
  const summary = buildEmptyStravaImportSummary();

  for (const activity of input.activities) {
    let recordedActivityResult = false;

    try {
      if (!isSupportedStravaRun(activity)) {
        summary.skippedNonRuns += 1;
        addActivityResult(summary, {
          activity,
          status: "skipped_non_run",
          statusMessage: "Skipped: not a supported run type",
        });
        continue;
      }

      if (!isValidStravaRunActivity(activity)) {
        summary.skippedInvalid += 1;
        addActivityResult(summary, {
          activity,
          status: "skipped_invalid",
          statusMessage: "Skipped: missing or zero distance or moving time",
        });
        continue;
      }

      if (await input.dependencies.isDuplicate(activity.id)) {
        summary.skippedDuplicates += 1;
        addActivityResult(summary, {
          activity,
          status: "skipped_duplicate",
          statusMessage: "Skipped: this Strava activity was already imported",
        });
        continue;
      }

      const loggedWorkoutInput = buildStravaLoggedWorkoutInput({
        activity,
        profile: input.profile,
      });
      const loggedWorkout =
        await input.dependencies.saveLoggedWorkout(loggedWorkoutInput);

      summary.imported += 1;
      summary.importedUnlinked += 1;

      summary.importedWorkouts.push(
        buildImportedWorkoutSummary({
          activity,
          loggedWorkoutInput,
          plannedWorkout: null,
        }),
      );
      addActivityResult(summary, {
        activity,
        status: "imported_unlinked",
        statusMessage: "Imported: saved as an unlinked Strava workout log",
        loggedWorkoutId: loggedWorkout.id,
        matchedPlannedWorkoutId: null,
      });
      recordedActivityResult = true;

      await input.dependencies.saveStravaActivity(
        buildStravaActivityAuditInput({
          userId: input.userId,
          activity,
          loggedWorkout,
          plannedWorkout: null,
        }),
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Unknown import error.";

      summary.errors.push(
        `${activity.id}: ${message}`,
      );

      if (!recordedActivityResult) {
        addActivityResult(summary, {
          activity,
          status: "skipped_error",
          statusMessage: `Skipped: ${message}`,
        });
      }
    }
  }

  return finishImportSummary(summary);
}

export async function importSingleStravaActivity(
  input: ImportSingleStravaActivityInput,
): Promise<StravaSingleActivityImportResponse> {
  const summary = await importStravaActivities({
    ...input,
    activities: [input.activity],
  });
  const activityResult = summary.activityResults[0];

  if (!activityResult) {
    throw new Error("Single Strava activity import did not return a result.");
  }

  return {
    summary,
    activityResult,
  };
}

export const importStravaActivitiesForActivePlan = importStravaActivities;
export const importSingleStravaActivityForActivePlan = importSingleStravaActivity;
