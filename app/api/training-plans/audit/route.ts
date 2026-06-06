import { NextResponse } from "next/server";
import {
  getSupabaseServiceRoleConfigMessage,
  isSupabaseServiceRoleConfigError,
} from "@/lib/integrationConfig";
import {
  buildPlanGenerationAudit,
  buildPlanGenerationAuditResponseMessage,
} from "@/lib/training/planGenerationAudit";
import { AuthRequiredError, requireServerUser } from "@/lib/supabase/auth";
import { createServiceRoleClient } from "@/lib/supabase/serviceRole";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { PlanGenerationAuditApiResponse } from "@/types";

export const dynamic = "force-dynamic";

function jsonResponse(
  response: PlanGenerationAuditApiResponse,
  status: number,
): NextResponse<PlanGenerationAuditApiResponse> {
  return NextResponse.json(response, { status });
}

function buildUnauthenticatedResponse(
  message: string,
): PlanGenerationAuditApiResponse {
  return {
    ok: false,
    authenticated: false,
    message,
    audit: null,
  };
}

function parseAuditRequestBody(body: unknown): {
  refreshStrava: boolean;
  includeRawDebug: boolean;
} {
  if (!body || typeof body !== "object") {
    return {
      refreshStrava: false,
      includeRawDebug: false,
    };
  }

  return {
    refreshStrava: (body as { refreshStrava?: unknown }).refreshStrava === true,
    includeRawDebug:
      (body as { includeRawDebug?: unknown }).includeRawDebug === true,
  };
}

async function buildAuditResponse(input: {
  refreshStrava: boolean;
  includeRawDebug: boolean;
}) {
  const supabase = await createSupabaseServerClient();
  let user: Awaited<ReturnType<typeof requireServerUser>>;

  try {
    user = await requireServerUser(supabase);
  } catch (error) {
    if (!(error instanceof AuthRequiredError)) {
      return jsonResponse(
        buildUnauthenticatedResponse("Could not check your sign-in session."),
        500,
      );
    }

    return jsonResponse(
      buildUnauthenticatedResponse("Sign in required to review plan inputs."),
      401,
    );
  }

  let privateSupabase: ReturnType<typeof createServiceRoleClient> | null = null;
  let refreshUnavailableMessage: string | null = null;

  if (input.refreshStrava) {
    try {
      privateSupabase = createServiceRoleClient();
    } catch (error) {
      refreshUnavailableMessage = isSupabaseServiceRoleConfigError(error)
        ? getSupabaseServiceRoleConfigMessage(error)
        : "Could not prepare secure Strava refresh access.";
    }
  }

  try {
    const audit = await buildPlanGenerationAudit(user.id, {
      supabase,
      privateSupabase,
      refreshStrava: input.refreshStrava,
      includeRawDebug: input.includeRawDebug,
      refreshUnavailableMessage,
    });

    return jsonResponse(
      {
        ok: true,
        authenticated: true,
        message: buildPlanGenerationAuditResponseMessage(audit),
        audit,
      },
      200,
    );
  } catch (error) {
    return jsonResponse(
      {
        ok: false,
        authenticated: true,
        message:
          error instanceof Error
            ? `Could not build plan input audit: ${error.message}`
            : "Could not build plan input audit.",
        audit: null,
      },
      500,
    );
  }
}

export async function GET() {
  return buildAuditResponse({
    refreshStrava: false,
    includeRawDebug: false,
  });
}

export async function POST(request: Request) {
  let body: unknown = null;

  try {
    body = await request.json();
  } catch {
    body = null;
  }

  return buildAuditResponse(parseAuditRequestBody(body));
}
