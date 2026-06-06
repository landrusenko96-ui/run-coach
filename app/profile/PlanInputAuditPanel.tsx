"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import type {
  PlanGenerationAudit,
  PlanGenerationAuditApiResponse,
  PlanGenerationAuditWarning,
} from "@/types";

type LoadState = "loading" | "ready" | "error";

async function fetchPlanInputAudit(input?: {
  refreshStrava?: boolean;
}): Promise<PlanGenerationAuditApiResponse> {
  const response = await fetch("/api/training-plans/audit", {
    method: input?.refreshStrava ? "POST" : "GET",
    headers: input?.refreshStrava
      ? {
          "Content-Type": "application/json",
        }
      : undefined,
    body: input?.refreshStrava
      ? JSON.stringify({ refreshStrava: true })
      : undefined,
  });
  const result = (await response.json()) as PlanGenerationAuditApiResponse;

  if (!response.ok || !result.ok || !result.audit) {
    throw new Error(result.message || "Could not load plan input audit.");
  }

  return result;
}

function formatDuration(seconds: number | null): string {
  if (seconds === null) {
    return "n/a";
  }

  const roundedSeconds = Math.round(seconds);
  const hours = Math.floor(roundedSeconds / 3600);
  const minutes = Math.floor((roundedSeconds % 3600) / 60);
  const remainingSeconds = roundedSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(
      remainingSeconds,
    ).padStart(2, "0")}`;
  }

  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

function formatPace(secondsPerKm: number | null): string {
  return secondsPerKm === null ? "n/a" : `${formatDuration(secondsPerKm)}/km`;
}

function formatKm(value: number | null): string {
  return value === null ? "n/a" : `${value.toFixed(1)} km`;
}

function formatLabel(value: string | null): string {
  return value ? value.replaceAll("_", " ") : "n/a";
}

function formatEstimateRange(input: {
  selectedSeconds: number | null;
  lowSeconds: number | null;
  highSeconds: number | null;
  confidence: string;
  basis: string;
}): string {
  if (!input.selectedSeconds && !input.lowSeconds && !input.highSeconds) {
    return `n/a; basis ${formatLabel(input.basis)}`;
  }

  const selectedText = input.selectedSeconds
    ? formatDuration(input.selectedSeconds)
    : "n/a";
  const rangeText =
    input.lowSeconds && input.highSeconds
      ? `${formatDuration(input.lowSeconds)}-${formatDuration(input.highSeconds)}`
      : "range n/a";

  return `${selectedText}; ${rangeText}; ${input.confidence}; basis ${formatLabel(input.basis)}`;
}

function readinessClass(status: PlanGenerationAudit["readiness_status"]): string {
  if (status === "ready") {
    return "border-emerald-200 bg-emerald-50 text-emerald-800";
  }

  if (status === "ready_with_warnings") {
    return "border-amber-200 bg-amber-50 text-amber-900";
  }

  return "border-red-200 bg-red-50 text-red-800";
}

function warningClass(warning: PlanGenerationAuditWarning): string {
  if (warning.severity === "important") {
    return "border-red-200 bg-red-50 text-red-800";
  }

  if (warning.severity === "caution") {
    return "border-amber-200 bg-amber-50 text-amber-900";
  }

  return "border-slate-200 bg-slate-50 text-slate-700";
}

export function PlanInputAuditPanel() {
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [audit, setAudit] = useState<PlanGenerationAudit | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  async function loadAudit(refreshStrava: boolean) {
    if (refreshStrava) {
      setIsRefreshing(true);
    } else {
      setLoadState("loading");
    }

    try {
      const result = await fetchPlanInputAudit({ refreshStrava });

      setAudit(result.audit);
      setMessage(result.message);
      setLoadState("ready");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load plan input audit.",
      );
      setLoadState("error");
    } finally {
      setIsRefreshing(false);
    }
  }

  useEffect(() => {
    let isMounted = true;

    fetchPlanInputAudit()
      .then((result) => {
        if (!isMounted) {
          return;
        }

        setAudit(result.audit);
        setMessage(result.message);
        setLoadState("ready");
      })
      .catch((error) => {
        if (!isMounted) {
          return;
        }

        setMessage(
          error instanceof Error
            ? error.message
            : "Could not load plan input audit.",
        );
        setLoadState("error");
      });

    return () => {
      isMounted = false;
    };
  }, []);

  return (
    <section className="rounded-md border border-slate-200 bg-white p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-medium text-slate-950">
            Plan Input Audit
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Review the saved inputs and Strava-derived metrics that the future
            v2 generator will use.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAudit(false)}
          disabled={loadState === "loading" || isRefreshing}
          className="w-fit rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-800 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
        >
          {loadState === "loading" ? "Checking..." : "Refresh audit"}
        </button>
      </div>

      {message ? (
        <div
          className={`mt-4 rounded-md border px-4 py-3 text-sm ${
            loadState === "error"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-slate-200 bg-slate-50 text-slate-700"
          }`}
        >
          {message}
        </div>
      ) : null}

      {!audit ? (
        <p className="mt-4 text-sm text-slate-600">
          Loading plan input audit...
        </p>
      ) : (
        <>
          <div
            className={`mt-4 w-fit rounded-md border px-3 py-2 text-sm font-medium ${readinessClass(
              audit.readiness_status,
            )}`}
          >
            {formatLabel(audit.readiness_status)}
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
            <button
              type="button"
              onClick={() => void loadAudit(true)}
              disabled={isRefreshing || loadState === "loading"}
              className="w-fit rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-400"
            >
              {isRefreshing
                ? "Refreshing..."
                : "Refresh Strava history and rebuild audit"}
            </button>
            <span className="text-sm text-slate-600">
              Plan generation remains disabled while the v2 generator is being
              rebuilt.
            </span>
          </div>

          <AuditOverview audit={audit} />
          <AuditIssues audit={audit} />
        </>
      )}
    </section>
  );
}

function AuditOverview(input: { audit: PlanGenerationAudit }) {
  const audit = input.audit;
  const goalTitle = audit.goal.race_distance
    ? `${formatLabel(audit.goal.race_distance)} on ${
        audit.goal.race_date ?? "unscheduled"
      }`
    : "Race goal incomplete";
  const targetText =
    audit.goal.goal_mode === "target_time"
      ? `${formatDuration(audit.goal.target_time_seconds)}, ${formatPace(
          audit.goal.target_pace_seconds_per_km,
        )}`
      : "Finish";

  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <AuditCard title="Goal summary">
        <SummaryItem label="Goal" value={goalTitle} />
        <SummaryItem label="Target" value={targetText} />
        <SummaryItem label="Weeks until race" value={audit.goal.weeks_until_race ?? "n/a"} />
        <SummaryItem
          label="Course"
          value={`${formatLabel(audit.goal.race_course_profile)} ${formatLabel(
            audit.goal.race_surface,
          )}`}
        />
      </AuditCard>

      <AuditCard title="Schedule summary">
        <SummaryItem
          label="Runs per week"
          value={audit.schedule.desired_runs_per_week ?? "n/a"}
        />
        <SummaryItem
          label="Available days"
          value={
            audit.schedule.available_running_days.length > 0
              ? audit.schedule.available_running_days.map(formatLabel).join(", ")
              : "n/a"
          }
        />
        <SummaryItem
          label="Long run"
          value={formatLabel(audit.schedule.preferred_long_run_day)}
        />
        <SummaryItem
          label="Max weekday"
          value={
            audit.schedule.max_weekday_session_duration_minutes
              ? `${audit.schedule.max_weekday_session_duration_minutes} min`
              : "n/a"
          }
        />
        <SummaryItem
          label="Max weekend"
          value={
            audit.schedule.max_weekend_session_duration_minutes
              ? `${audit.schedule.max_weekend_session_duration_minutes} min`
              : "n/a"
          }
        />
      </AuditCard>

      <AuditCard title="Strava training load">
        <SummaryItem label="Valid runs" value={audit.training_load.total_runs_8w ?? "n/a"} />
        <SummaryItem
          label="Total distance"
          value={formatKm(audit.training_load.total_distance_km_8w)}
        />
        <SummaryItem
          label="Average weekly km"
          value={formatKm(audit.training_load.average_weekly_km)}
        />
        <SummaryItem
          label="Median weekly km"
          value={formatKm(audit.training_load.median_weekly_km)}
        />
        <SummaryItem
          label="Max weekly km"
          value={formatKm(audit.training_load.max_weekly_km)}
        />
        <SummaryItem
          label="Completed weeks"
          value={
            audit.training_load.completed_weeks === null
              ? "n/a"
              : `${audit.training_load.completed_weeks}/8`
          }
        />
        <SummaryItem
          label="Longest run"
          value={formatKm(audit.training_load.longest_run_distance_km_8w)}
        />
        <SummaryItem
          label="Ramp"
          value={formatLabel(audit.training_load.recent_ramp_category)}
        />
        <SummaryItem
          label="Data quality"
          value={audit.training_load.data_quality}
        />
      </AuditCard>

      <AuditCard title="Strava performance">
        <SummaryItem
          label="Easy pace"
          value={
            audit.performance.easy_pace_estimate
              ? `${formatPace(
                  audit.performance.easy_pace_estimate
                    .easy_pace_seconds_per_km_min,
                )}-${formatPace(
                  audit.performance.easy_pace_estimate
                    .easy_pace_seconds_per_km_max,
                )}`
              : "n/a"
          }
        />
        <SummaryItem
          label="Threshold"
          value={
            audit.performance.threshold_pace_estimate
              ?.threshold_pace_seconds_per_km
              ? `${formatPace(
                  audit.performance.threshold_pace_estimate
                    .threshold_pace_seconds_per_km,
                )}, ${audit.performance.threshold_pace_estimate.confidence}`
              : "n/a"
          }
        />
        <SummaryItem
          label="Current marathon"
          value={formatEstimateRange({
            selectedSeconds: audit.performance.current_marathon_estimate,
            lowSeconds: audit.performance.marathon_range_low_seconds,
            highSeconds: audit.performance.marathon_range_high_seconds,
            confidence: audit.performance.race_estimate_confidence,
            basis: audit.performance.race_estimate_basis,
          })}
        />
        <SummaryItem
          label="Current HM"
          value={formatEstimateRange({
            selectedSeconds: audit.performance.current_half_marathon_estimate,
            lowSeconds: audit.performance.half_marathon_range_low_seconds,
            highSeconds: audit.performance.half_marathon_range_high_seconds,
            confidence: audit.performance.race_estimate_confidence,
            basis: audit.performance.race_estimate_basis,
          })}
        />
        <SummaryItem
          label="HR data"
          value={`${audit.performance.hr_activity_count}/${audit.strava_raw_history.running_activity_count} runs`}
        />
        <SummaryItem
          label="Stream data"
          value={`${audit.performance.stream_activity_count}/${audit.strava_raw_history.running_activity_count} runs`}
        />
        <SummaryItem
          label="Durability"
          value={
            audit.goal.race_distance === "half_marathon"
              ? audit.performance.half_marathon_durability_rating
              : audit.performance.marathon_durability_rating
          }
        />
      </AuditCard>

      <AuditCard title="Manual context">
        <SummaryItem
          label="Physiology"
          value={audit.physiology.physiology_data_quality}
        />
        <SummaryItem
          label="Historical results"
          value={audit.historical_results.result_count}
        />
        <SummaryItem
          label="Same-distance history"
          value={audit.historical_results.has_same_distance_history ? "yes" : "no"}
        />
        <SummaryItem
          label="Surface match"
          value={audit.environment.surface_match_quality}
        />
      </AuditCard>

      <AuditCard title="Input quality">
        <SummaryItem
          label="Manual inputs"
          value={audit.data_quality.manual_inputs_complete ? "complete" : "blocked"}
        />
        <SummaryItem
          label="Load quality"
          value={audit.data_quality.strava_load_quality}
        />
        <SummaryItem
          label="Performance"
          value={audit.data_quality.strava_performance_confidence}
        />
        <SummaryItem
          label="Overall"
          value={audit.data_quality.overall_input_quality}
        />
      </AuditCard>
    </div>
  );
}

function AuditIssues(input: { audit: PlanGenerationAudit }) {
  const audit = input.audit;

  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <AuditCard title="Blocking reasons">
        {audit.blocking_reasons.length === 0 ? (
          <p className="text-sm text-slate-600">No required-input blockers.</p>
        ) : (
          <ul className="space-y-2 text-sm leading-6 text-red-800">
            {audit.blocking_reasons.map((reason) => (
              <li key={reason.code} className="rounded-md border border-red-200 bg-red-50 px-3 py-2">
                {reason.message}
              </li>
            ))}
          </ul>
        )}
      </AuditCard>

      <AuditCard title="Warnings">
        {audit.warnings.length === 0 ? (
          <p className="text-sm text-slate-600">No audit warnings.</p>
        ) : (
          <ul className="space-y-2 text-sm leading-6">
            {audit.warnings.slice(0, 8).map((warning) => (
              <li
                key={warning.code}
                className={`rounded-md border px-3 py-2 ${warningClass(warning)}`}
              >
                {warning.message}
              </li>
            ))}
          </ul>
        )}
      </AuditCard>

      <AuditCard title="Missing data">
        {audit.missing_data.length === 0 ? (
          <p className="text-sm text-slate-600">No important missing data.</p>
        ) : (
          <ul className="space-y-2 text-sm leading-6 text-slate-700">
            {audit.missing_data.slice(0, 8).map((item) => (
              <li key={item.code} className="rounded-md border border-slate-200 bg-white px-3 py-2">
                <span className="font-medium text-slate-950">{item.label}</span>
                <span className="block text-slate-600">{item.impact}</span>
              </li>
            ))}
          </ul>
        )}
      </AuditCard>

      <AuditCard title="Generator inputs preview">
        <SummaryItem
          label="Race distance"
          value={formatLabel(audit.generator_inputs_preview.race_distance)}
        />
        <SummaryItem
          label="Runs/week"
          value={audit.generator_inputs_preview.desired_runs_per_week ?? "n/a"}
        />
        <SummaryItem
          label="Average weekly km"
          value={formatKm(audit.generator_inputs_preview.average_weekly_km)}
        />
        <SummaryItem
          label="Long-run durability"
          value={audit.generator_inputs_preview.long_run_durability_rating}
        />
      </AuditCard>
    </div>
  );
}

function AuditCard(input: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
      <h3 className="text-sm font-medium text-slate-950">{input.title}</h3>
      <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        {input.children}
      </div>
    </div>
  );
}

function SummaryItem(input: { label: string; value: number | string }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white px-3 py-2">
      <dt className="text-xs font-medium uppercase tracking-normal text-slate-500">
        {input.label}
      </dt>
      <dd className="mt-1 font-medium text-slate-950">{input.value}</dd>
    </div>
  );
}
