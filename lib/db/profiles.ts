import {
  getAuthenticatedUserId,
  getDbClient,
  type UserScopedDbOptions,
} from "./supabaseClient.ts";
import type { Profile } from "../../types/training.ts";

export type SaveProfileInput = Pick<Profile, "username" | "display_name">;

export type SaveTrainingScheduleInput = Pick<
  Profile,
  | "available_running_days"
  | "desired_runs_per_week"
  | "preferred_long_run_day"
  | "max_weekday_session_duration_minutes"
  | "max_weekend_session_duration_minutes"
  | "strength_training_available"
  | "cross_training_available"
>;

export type SaveTrainingEnvironmentInput = Pick<
  Profile,
  | "flat_route_available"
  | "hills_available"
  | "track_available"
  | "treadmill_available"
  | "typical_training_surface"
>;

export type SaveTrainingPhysiologyInput = Pick<
  Profile,
  | "max_heart_rate"
  | "resting_heart_rate"
  | "lactate_threshold_heart_rate"
  | "threshold_pace_sec_per_km"
  | "vo2max"
  | "hr_zone_1_min"
  | "hr_zone_1_max"
  | "hr_zone_2_min"
  | "hr_zone_2_max"
  | "hr_zone_3_min"
  | "hr_zone_3_max"
  | "hr_zone_4_min"
  | "hr_zone_4_max"
  | "hr_zone_5_min"
  | "hr_zone_5_max"
>;

function buildHiddenProfileInput(userId: string): SaveProfileInput {
  const stableSuffix = userId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 12);

  return {
    username: `runner-${stableSuffix || "hidden"}`,
    display_name: "Runner",
  };
}

export async function fetchFirstProfile(
  options?: UserScopedDbOptions,
): Promise<Profile | null> {
  const supabase = getDbClient(options);
  const userId = await getAuthenticatedUserId(options);

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(error.message);
  }

  return data as Profile | null;
}

export async function fetchOrCreateHiddenProfile(
  options?: UserScopedDbOptions,
): Promise<Profile> {
  const existingProfile = await fetchFirstProfile(options);

  if (existingProfile) {
    return existingProfile;
  }

  const supabase = getDbClient(options);
  const userId = await getAuthenticatedUserId(options);

  const { data, error } = await supabase
    .from("profiles")
    .insert({
      ...buildHiddenProfileInput(userId),
      user_id: userId,
    })
    .select("*")
    .single();

  if (!error && data) {
    return data as Profile;
  }

  const fallbackProfile = await fetchFirstProfile(options);

  if (fallbackProfile) {
    return fallbackProfile;
  }

  throw new Error(
    error?.message ?? "Supabase did not return the hidden profile.",
  );
}

export async function saveProfile(
  profile: SaveProfileInput,
  existingProfileId?: string,
  options?: UserScopedDbOptions,
): Promise<Profile> {
  const supabase = getDbClient(options);
  const userId = await getAuthenticatedUserId(options);
  const profileWithUser = {
    ...profile,
    user_id: userId,
  };

  const query = existingProfileId
    ? supabase
        .from("profiles")
        .update(profileWithUser)
        .eq("id", existingProfileId)
        .eq("user_id", userId)
    : supabase.from("profiles").insert(profileWithUser);

  const { data, error } = await query.select("*").single();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    throw new Error("Supabase did not return the saved profile.");
  }

  return data as Profile;
}

export async function saveTrainingSchedule(
  profileId: string,
  schedule: SaveTrainingScheduleInput,
  options?: UserScopedDbOptions,
): Promise<Profile> {
  const supabase = getDbClient(options);
  const userId = await getAuthenticatedUserId(options);

  const { data, error } = await supabase
    .from("profiles")
    .update(schedule)
    .eq("id", profileId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    throw new Error("Supabase did not return the saved training schedule.");
  }

  return data as Profile;
}

export async function saveTrainingEnvironment(
  profileId: string,
  environment: SaveTrainingEnvironmentInput,
  options?: UserScopedDbOptions,
): Promise<Profile> {
  const supabase = getDbClient(options);
  const userId = await getAuthenticatedUserId(options);

  const { data, error } = await supabase
    .from("profiles")
    .update(environment)
    .eq("id", profileId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    throw new Error("Supabase did not return the saved training environment.");
  }

  return data as Profile;
}

export async function saveTrainingPhysiology(
  profileId: string,
  physiology: SaveTrainingPhysiologyInput,
  options?: UserScopedDbOptions,
): Promise<Profile> {
  const supabase = getDbClient(options);
  const userId = await getAuthenticatedUserId(options);

  const { data, error } = await supabase
    .from("profiles")
    .update(physiology)
    .eq("id", profileId)
    .eq("user_id", userId)
    .select("*")
    .single();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    throw new Error("Supabase did not return the saved training physiology.");
  }

  return data as Profile;
}
