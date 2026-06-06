import { NextResponse } from "next/server";
import { fetchFirstProfile } from "@/lib/db/profiles";
import { fetchStravaActivityHistoryStatus } from "@/lib/db/stravaActivities";
import { fetchSafeStravaConnectionForUser } from "@/lib/db/stravaConnections";
import {
  fetchLatestStravaPerformanceSnapshot,
  snapshotToStravaPerformanceMetrics,
} from "@/lib/db/stravaPerformanceSnapshots";
import {
  fetchLatestStravaTrainingLoadSnapshot,
  snapshotToStravaTrainingLoadMetrics,
} from "@/lib/db/stravaTrainingLoadSnapshots";
import { STRAVA_ACTIVITY_HISTORY_LOOKBACK_DAYS } from "@/lib/strava/activityHistory";
import { AuthRequiredError, requireServerUser } from "@/lib/supabase/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { StravaActivityHistoryStatusResponse } from "@/types/strava";

export const dynamic = "force-dynamic";

function getWindowStartIso(referenceDate = new Date()): string {
  return new Date(
    referenceDate.getTime() -
      STRAVA_ACTIVITY_HISTORY_LOOKBACK_DAYS * 24 * 60 * 60 * 1000,
  ).toISOString();
}

function jsonResponse(
  response: StravaActivityHistoryStatusResponse,
  status: number,
): NextResponse<StravaActivityHistoryStatusResponse> {
  return NextResponse.json(response, { status });
}

function buildStatusResponse(input: {
  ok: boolean;
  authenticated: boolean;
  connected: boolean;
  message: string;
  lastRefreshedAt?: string | null;
  recentRunCount?: number;
  trainingLoadMetrics?: StravaActivityHistoryStatusResponse["training_load_metrics"];
  performanceMetrics?: StravaActivityHistoryStatusResponse["performance_metrics"];
}): StravaActivityHistoryStatusResponse {
  return {
    ok: input.ok,
    authenticated: input.authenticated,
    connected: input.connected,
    message: input.message,
    lookback_days: STRAVA_ACTIVITY_HISTORY_LOOKBACK_DAYS,
    last_refreshed_at: input.lastRefreshedAt ?? null,
    recent_run_count: input.recentRunCount ?? 0,
    training_load_metrics: input.trainingLoadMetrics ?? null,
    performance_metrics: input.performanceMetrics ?? null,
  };
}

export async function GET() {
  const supabase = await createSupabaseServerClient();
  let user: Awaited<ReturnType<typeof requireServerUser>>;

  try {
    user = await requireServerUser(supabase);
  } catch (error) {
    if (!(error instanceof AuthRequiredError)) {
      return jsonResponse(
        buildStatusResponse({
          ok: false,
          authenticated: false,
          connected: false,
          message: "Could not check your sign-in session.",
        }),
        500,
      );
    }

    return jsonResponse(
      buildStatusResponse({
        ok: true,
        authenticated: false,
        connected: false,
        message: "Sign in required to check Strava history.",
      }),
      401,
    );
  }

  try {
    const connection = await fetchSafeStravaConnectionForUser(supabase, user.id);

    if (!connection) {
      return jsonResponse(
        buildStatusResponse({
          ok: true,
          authenticated: true,
          connected: false,
          message: "Strava is not connected.",
        }),
        200,
      );
    }

    const historyStatus = await fetchStravaActivityHistoryStatus(supabase, {
      userId: user.id,
      windowStartIso: getWindowStartIso(),
    });
    const profile = await fetchFirstProfile({
      supabase,
      userId: user.id,
    });
    const latestSnapshot = await fetchLatestStravaTrainingLoadSnapshot(supabase, {
      userId: user.id,
      profileId: profile?.id ?? null,
    });
    const latestPerformanceSnapshot =
      await fetchLatestStravaPerformanceSnapshot(supabase, {
        userId: user.id,
        profileId: profile?.id ?? null,
      });

    return jsonResponse(
      buildStatusResponse({
        ok: true,
        authenticated: true,
        connected: true,
        message: "Strava history status loaded.",
        lastRefreshedAt: historyStatus.last_refreshed_at,
        recentRunCount: historyStatus.recent_run_count,
        trainingLoadMetrics: snapshotToStravaTrainingLoadMetrics(latestSnapshot),
        performanceMetrics: snapshotToStravaPerformanceMetrics(
          latestPerformanceSnapshot,
        ),
      }),
      200,
    );
  } catch {
    return jsonResponse(
      buildStatusResponse({
        ok: false,
        authenticated: true,
        connected: false,
        message: "Could not load Strava history status.",
      }),
      500,
    );
  }
}
