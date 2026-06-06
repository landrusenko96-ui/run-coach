import {
  getAuthenticatedUserId,
  getDbClient,
  type UserScopedDbOptions,
} from "./supabaseClient.ts";
import type { RaceResult } from "../../types/training.ts";

export type SaveRaceResultInput = Omit<
  RaceResult,
  "id" | "user_id" | "created_at" | "updated_at"
>;

export async function fetchRaceResults(
  profileId: string,
  options?: UserScopedDbOptions,
): Promise<RaceResult[]> {
  const supabase = getDbClient(options);
  const userId = await getAuthenticatedUserId(options);

  const { data, error } = await supabase
    .from("race_results")
    .select("*")
    .eq("user_id", userId)
    .eq("profile_id", profileId)
    .order("race_date", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as RaceResult[];
}

export async function saveRaceResult(
  raceResult: SaveRaceResultInput,
  existingRaceResultId?: string,
  options?: UserScopedDbOptions,
): Promise<RaceResult> {
  const supabase = getDbClient(options);
  const userId = await getAuthenticatedUserId(options);
  const raceResultWithUser = {
    ...raceResult,
    user_id: userId,
  };

  const query = existingRaceResultId
    ? supabase
        .from("race_results")
        .update(raceResultWithUser)
        .eq("id", existingRaceResultId)
        .eq("user_id", userId)
    : supabase.from("race_results").insert(raceResultWithUser);

  const { data, error } = await query.select("*").single();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    throw new Error("Supabase did not return the saved race result.");
  }

  return data as RaceResult;
}

export async function deleteRaceResult(
  raceResultId: string,
  options?: UserScopedDbOptions,
): Promise<void> {
  const supabase = getDbClient(options);
  const userId = await getAuthenticatedUserId(options);

  const { data, error } = await supabase
    .from("race_results")
    .delete()
    .eq("id", raceResultId)
    .eq("user_id", userId)
    .select("id")
    .single();

  if (error) {
    throw new Error(error.message);
  }

  if (!data) {
    throw new Error("Could not delete the race result.");
  }
}
