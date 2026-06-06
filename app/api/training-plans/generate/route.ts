import { NextResponse } from "next/server";
import { AuthRequiredError, requireServerUser } from "@/lib/supabase/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { GenerateTrainingPlanApiResponse } from "@/types/training";

export const dynamic = "force-dynamic";

function buildDisabledResponse(
  message: string,
): GenerateTrainingPlanApiResponse {
  return {
    success: false,
    message,
    needsConfirmation: false,
    needsGoalAdjustmentConfirmation: false,
    needsStravaConnection: false,
    needsManualHistory: false,
    goalAdjustmentSuggestion: null,
    plan: null,
    workouts: [],
    assumptions: [],
    warnings: [],
    historySummary: null,
  };
}

export async function POST() {
  const supabase = await createSupabaseServerClient();

  try {
    await requireServerUser(supabase);
  } catch (error) {
    if (!(error instanceof AuthRequiredError)) {
      return NextResponse.json(
        buildDisabledResponse("Could not check your sign-in session."),
        { status: 500 },
      );
    }

    return NextResponse.json(
      buildDisabledResponse("Sign in required to generate a training plan."),
      { status: 401 },
    );
  }

  return NextResponse.json(
    buildDisabledResponse(
      "Plan generation is temporarily disabled while setup inputs are being rebuilt.",
    ),
    { status: 503 },
  );
}
