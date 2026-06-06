import { NextResponse } from "next/server";
import {
  getSupabaseServiceRoleConfigMessage,
  isSupabaseServiceRoleConfigError,
} from "@/lib/integrationConfig";
import { fetchOrCreateHiddenProfile } from "@/lib/db/profiles";
import {
  saveStravaPerformanceSnapshot,
  snapshotToStravaPerformanceMetrics,
} from "@/lib/db/stravaPerformanceSnapshots";
import {
  saveStravaTrainingLoadSnapshot,
  snapshotToStravaTrainingLoadMetrics,
} from "@/lib/db/stravaTrainingLoadSnapshots";
import { refreshStravaActivityHistoryForUser } from "@/lib/strava/activityHistory";
import {
  buildStravaPerformanceSnapshotInput,
  calculateStravaPerformanceMetrics,
} from "@/lib/strava/performanceMetrics";
import {
  buildStravaTrainingLoadSnapshotInput,
  calculateStravaTrainingLoadMetrics,
} from "@/lib/strava/trainingLoadMetrics";
import { AuthRequiredError, requireServerUser } from "@/lib/supabase/auth";
import { createServiceRoleClient } from "@/lib/supabase/serviceRole";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { StravaActivityHistoryRefreshResponse } from "@/types/strava";

export const dynamic = "force-dynamic";

function buildRefreshResponse(input: {
  ok: boolean;
  authenticated: boolean;
  connected: boolean;
  message: string;
  warnings?: string[];
}): StravaActivityHistoryRefreshResponse {
  return {
    ok: input.ok,
    authenticated: input.authenticated,
    connected: input.connected,
    message: input.message,
    lookback_days: 56,
    fetched_summary_count: 0,
    running_activity_count: 0,
    imported_new_count: 0,
    updated_existing_count: 0,
    skipped_non_run_count: 0,
    skipped_duplicate_count: 0,
    detail_fetched_count: 0,
    detail_failed_count: 0,
    streams_fetched_count: 0,
    streams_failed_count: 0,
    last_refreshed_at: null,
    warnings: input.warnings ?? [],
    training_load_metrics: null,
    performance_metrics: null,
  };
}

function jsonResponse(
  response: StravaActivityHistoryRefreshResponse,
  status: number,
): NextResponse<StravaActivityHistoryRefreshResponse> {
  return NextResponse.json(response, { status });
}

export async function POST() {
  const supabase = await createSupabaseServerClient();
  const referenceDate = new Date();
  let user: Awaited<ReturnType<typeof requireServerUser>>;

  try {
    user = await requireServerUser(supabase);
  } catch (error) {
    if (!(error instanceof AuthRequiredError)) {
      return jsonResponse(
        buildRefreshResponse({
          ok: false,
          authenticated: false,
          connected: false,
          message: "Could not check your sign-in session.",
        }),
        500,
      );
    }

    return jsonResponse(
      buildRefreshResponse({
        ok: false,
        authenticated: false,
        connected: false,
        message: "Sign in required to refresh Strava history.",
      }),
      401,
    );
  }

  let serviceRoleSupabase: ReturnType<typeof createServiceRoleClient>;

  try {
    serviceRoleSupabase = createServiceRoleClient();
  } catch (error) {
    return jsonResponse(
      buildRefreshResponse({
        ok: false,
        authenticated: true,
        connected: false,
        message: isSupabaseServiceRoleConfigError(error)
          ? getSupabaseServiceRoleConfigMessage(error)
          : "Could not prepare secure Strava history access.",
      }),
      isSupabaseServiceRoleConfigError(error) ? 503 : 500,
    );
  }

  const summary = await refreshStravaActivityHistoryForUser({
    userId: user.id,
    supabase,
    privateSupabase: serviceRoleSupabase,
    referenceDate,
  });

  if (!summary.connected) {
    return jsonResponse(summary, 200);
  }

  try {
    const profile = await fetchOrCreateHiddenProfile({
      supabase,
      userId: user.id,
    });
    const metrics = await calculateStravaTrainingLoadMetrics(user.id, {
      supabase,
      referenceDate,
    });
    const snapshot = await saveStravaTrainingLoadSnapshot(
      supabase,
      buildStravaTrainingLoadSnapshotInput({
        userId: user.id,
        profileId: profile.id,
        referenceDate,
        metrics,
      }),
    );

    summary.training_load_metrics =
      snapshotToStravaTrainingLoadMetrics(snapshot);

    const performanceMetrics = await calculateStravaPerformanceMetrics(user.id, {
      supabase,
      referenceDate,
      profile,
      trainingLoadMetrics: summary.training_load_metrics,
    });
    const performanceSnapshot = await saveStravaPerformanceSnapshot(
      supabase,
      buildStravaPerformanceSnapshotInput({
        userId: user.id,
        profileId: profile.id,
        referenceDate,
        metrics: performanceMetrics,
      }),
    );

    summary.performance_metrics =
      snapshotToStravaPerformanceMetrics(performanceSnapshot);
  } catch (error) {
    summary.warnings.push(
      error instanceof Error
        ? `Could not save Strava training/performance metrics: ${error.message}`
        : "Could not save Strava training/performance metrics.",
    );
  }

  return jsonResponse(summary, 200);
}
