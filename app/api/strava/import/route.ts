import { NextResponse } from "next/server";
import {
  fetchExistingStravaImportIds,
  saveStravaActivity,
} from "@/lib/db/stravaActivities";
import {
  fetchPrivateStravaConnectionForUser,
  updateStravaConnectionTokens,
} from "@/lib/db/stravaConnections";
import { fetchOrCreateHiddenProfile } from "@/lib/db/profiles";
import { saveLoggedWorkout } from "@/lib/db/workouts";
import {
  fetchRecentStravaActivities,
  refreshStravaAccessToken,
  shouldRefreshStravaToken,
  type StravaSummaryActivity,
} from "@/lib/strava/client";
import {
  getSupabaseServiceRoleConfigMessage,
  isSupabaseServiceRoleConfigError,
} from "@/lib/integrationConfig";
import {
  buildEmptyStravaImportSummary,
  importStravaActivities,
} from "@/lib/strava/importRuns";
import { AuthRequiredError, requireServerUser } from "@/lib/supabase/auth";
import { createServiceRoleClient } from "@/lib/supabase/serviceRole";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { StravaImportResponse } from "@/types/strava";

const STRAVA_IMPORT_WINDOW_DAYS = 56;

export const dynamic = "force-dynamic";

function jsonResponse(
  response: StravaImportResponse,
  status: number,
): NextResponse<StravaImportResponse> {
  return NextResponse.json(response, { status });
}

function buildSummaryResponse(input: {
  ok: boolean;
  message: string;
  errors?: string[];
}): StravaImportResponse {
  return {
    ...buildEmptyStravaImportSummary(),
    ok: input.ok,
    message: input.message,
    errors: input.errors ?? [],
  };
}

function getAfterEpochSeconds(days: number): number {
  return Math.floor((Date.now() - days * 24 * 60 * 60 * 1000) / 1000);
}

export async function POST() {
  const supabase = await createSupabaseServerClient();
  let user: Awaited<ReturnType<typeof requireServerUser>>;

  try {
    user = await requireServerUser(supabase);
  } catch (error) {
    if (!(error instanceof AuthRequiredError)) {
      return jsonResponse(
        buildSummaryResponse({
          ok: false,
          message: "Could not check your sign-in session.",
        }),
        500,
      );
    }

    return jsonResponse(
      buildSummaryResponse({
        ok: false,
        message: "Sign in required to import Strava runs.",
      }),
      401,
    );
  }

  const dbOptions = {
    supabase,
    userId: user.id,
  };
  let serviceRoleSupabase: ReturnType<typeof createServiceRoleClient>;

  try {
    serviceRoleSupabase = createServiceRoleClient();
  } catch (error) {
    return jsonResponse(
      buildSummaryResponse({
        ok: false,
        message: isSupabaseServiceRoleConfigError(error)
          ? getSupabaseServiceRoleConfigMessage(error)
          : "Could not prepare secure Strava import access.",
      }),
      isSupabaseServiceRoleConfigError(error) ? 503 : 500,
    );
  }

  const connection = await fetchPrivateStravaConnectionForUser(
    serviceRoleSupabase,
    user.id,
  );

  if (!connection) {
    return jsonResponse(
      buildSummaryResponse({
        ok: false,
        message: "Connect Strava before importing runs.",
      }),
      400,
    );
  }

  let accessToken = connection.accessToken;

  try {
    if (shouldRefreshStravaToken(connection.tokenExpiresAt)) {
      const refreshedToken = await refreshStravaAccessToken(
        connection.refreshToken,
      );

      await updateStravaConnectionTokens(serviceRoleSupabase, {
        userId: user.id,
        accessToken: refreshedToken.accessToken,
        refreshToken: refreshedToken.refreshToken,
        tokenExpiresAt: refreshedToken.tokenExpiresAt,
      });

      accessToken = refreshedToken.accessToken;
    }
  } catch {
    return jsonResponse(
      buildSummaryResponse({
        ok: false,
        message:
          "Could not refresh the Strava connection. Reconnect Strava and try again.",
      }),
      502,
    );
  }

  const profile = await fetchOrCreateHiddenProfile(dbOptions);
  let activities: StravaSummaryActivity[];

  try {
    activities = await fetchRecentStravaActivities({
      accessToken,
      afterEpochSeconds: getAfterEpochSeconds(STRAVA_IMPORT_WINDOW_DAYS),
    });
  } catch {
    return jsonResponse(
      buildSummaryResponse({
        ok: false,
        message: "Could not fetch recent Strava activities.",
      }),
      502,
    );
  }

  const existingActivityIds = await fetchExistingStravaImportIds(supabase, {
    userId: user.id,
    stravaActivityIds: activities.map((activity) => activity.id),
  });
  const summary = await importStravaActivities({
    userId: user.id,
    profile,
    activities,
    dependencies: {
      isDuplicate: async (stravaActivityId) =>
        existingActivityIds.has(stravaActivityId),
      saveLoggedWorkout: (input) => saveLoggedWorkout(input, dbOptions),
      saveStravaActivity: async (input) => {
        await saveStravaActivity(supabase, input);
        existingActivityIds.add(input.strava_activity_id);
      },
    },
  });

  return jsonResponse(summary, 200);
}
