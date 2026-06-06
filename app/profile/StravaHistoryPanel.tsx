"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type {
  StravaActivityHistoryRefreshResponse,
  StravaActivityHistoryStatusResponse,
  StravaPerformanceBestEffort,
  StravaPerformanceLongRunPace,
  StravaPerformanceMetrics,
  StravaTrainingLoadMetrics,
} from "@/types";

type LoadState = "loading" | "ready" | "error";

async function fetchStravaHistoryStatus(): Promise<StravaActivityHistoryStatusResponse> {
  const response = await fetch("/api/strava/history/status");
  const result = (await response.json()) as StravaActivityHistoryStatusResponse;

  if (!response.ok || !result.ok) {
    throw new Error(result.message || "Could not load Strava history status.");
  }

  return result;
}

async function refreshStravaHistory(): Promise<StravaActivityHistoryRefreshResponse> {
  const response = await fetch("/api/strava/history/refresh", {
    method: "POST",
  });
  const result = (await response.json()) as StravaActivityHistoryRefreshResponse;

  if (!response.ok || !result.ok) {
    throw new Error(result.message || "Could not refresh Strava history.");
  }

  return result;
}

function formatDateTime(value: string | null): string {
  if (!value) {
    return "Never";
  }

  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return parsed.toLocaleString();
}

function statusBadgeClass(connected: boolean): string {
  return connected
    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
    : "border-amber-200 bg-amber-50 text-amber-800";
}

function formatKm(value: number | null): string {
  if (value === null) {
    return "n/a";
  }

  return `${value.toFixed(1)} km`;
}

function formatNumber(value: number | null, decimals = 1): string {
  if (value === null) {
    return "n/a";
  }

  return value.toFixed(decimals);
}

function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function formatLabel(value: string): string {
  return value.replaceAll("_", " ");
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
  if (secondsPerKm === null) {
    return "n/a";
  }

  return `${formatDuration(secondsPerKm)}/km`;
}

function formatEffort(effort: StravaPerformanceBestEffort | null): string {
  if (!effort) {
    return "n/a";
  }

  return `${formatDuration(effort.time_seconds)} (${formatPace(
    effort.pace_seconds_per_km,
  )}); detection ${effort.detection_confidence}; effort ${formatLabel(
    effort.effort_classification,
  )} / ${effort.effort_confidence}; usable as ${formatLabel(effort.usable_as)}`;
}

function formatLongRunPace(effort: StravaPerformanceLongRunPace | null): string {
  if (!effort) {
    return "n/a";
  }

  return `${formatKm(effort.distance_km)} at ${formatPace(
    effort.pace_seconds_per_km,
  )}`;
}

function formatRaceEstimateRange(input: {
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

export function StravaHistoryPanel() {
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [status, setStatus] =
    useState<StravaActivityHistoryStatusResponse | null>(null);
  const [summary, setSummary] =
    useState<StravaActivityHistoryRefreshResponse | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  async function loadStatus(showLoading: boolean) {
    if (showLoading) {
      setLoadState("loading");
    }

    try {
      const result = await fetchStravaHistoryStatus();

      setStatus(result);
      setMessage(result.message);
      setLoadState("ready");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not load Strava history status.",
      );
      setLoadState("error");
    }
  }

  useEffect(() => {
    let isMounted = true;

    fetchStravaHistoryStatus()
      .then((result) => {
        if (!isMounted) {
          return;
        }

        setStatus(result);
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
            : "Could not load Strava history status.",
        );
        setLoadState("error");
      });

    return () => {
      isMounted = false;
    };
  }, []);

  async function handleRefresh() {
    setIsRefreshing(true);
    setMessage(null);
    setSummary(null);

    try {
      const result = await refreshStravaHistory();

      setSummary(result);
      setMessage(result.message);
      await loadStatus(false);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not refresh Strava history.",
      );
      setLoadState("error");
    } finally {
      setIsRefreshing(false);
    }
  }

  const connected = status?.connected === true || summary?.connected === true;
  const lastRefreshedAt =
    summary?.last_refreshed_at ?? status?.last_refreshed_at ?? null;
  const trainingLoadMetrics =
    summary?.training_load_metrics ?? status?.training_load_metrics ?? null;
  const performanceMetrics =
    summary?.performance_metrics ?? status?.performance_metrics ?? null;

  return (
    <section className="rounded-md border border-slate-200 bg-white p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-medium text-slate-950">
            Strava History
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Capture the last 8 weeks of raw Strava run history for the rebuilt
            generator.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadStatus(true)}
          disabled={loadState === "loading" || isRefreshing}
          className="w-fit rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-800 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
        >
          {loadState === "loading" ? "Checking..." : "Refresh status"}
        </button>
      </div>

      <div
        className={`mt-4 w-fit rounded-md border px-3 py-2 text-sm font-medium ${statusBadgeClass(
          connected,
        )}`}
      >
        {connected ? "Connected" : "Not connected"}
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

      <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
          <dt className="text-xs font-medium uppercase tracking-normal text-slate-500">
            Last refresh
          </dt>
          <dd className="mt-1 font-medium text-slate-950">
            {formatDateTime(lastRefreshedAt)}
          </dd>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
          <dt className="text-xs font-medium uppercase tracking-normal text-slate-500">
            Recent runs stored
          </dt>
          <dd className="mt-1 font-medium text-slate-950">
            {status?.recent_run_count ?? 0}
          </dd>
        </div>
        <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2">
          <dt className="text-xs font-medium uppercase tracking-normal text-slate-500">
            Lookback
          </dt>
          <dd className="mt-1 font-medium text-slate-950">
            {status?.lookback_days ?? summary?.lookback_days ?? 56} days
          </dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={!connected || isRefreshing || loadState === "loading"}
          className="w-fit rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {isRefreshing
            ? "Refreshing..."
            : "Refresh last 8 weeks from Strava"}
        </button>
        {!connected ? (
          <Link
            href="/settings"
            className="text-sm font-medium text-slate-700 underline underline-offset-4"
          >
            Connect Strava in Settings
          </Link>
        ) : null}
      </div>

      <TrainingLoadAudit metrics={trainingLoadMetrics} />
      <PerformanceAudit metrics={performanceMetrics} />

      {summary ? (
        <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-4">
          <h3 className="text-sm font-medium text-slate-950">
            Latest raw-history refresh
          </h3>
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
            <SummaryItem label="Activities found" value={summary.fetched_summary_count} />
            <SummaryItem label="Runs captured" value={summary.running_activity_count} />
            <SummaryItem label="New rows" value={summary.imported_new_count} />
            <SummaryItem label="Updated rows" value={summary.updated_existing_count} />
            <SummaryItem label="Non-runs skipped" value={summary.skipped_non_run_count} />
            <SummaryItem label="Duplicate payloads" value={summary.skipped_duplicate_count} />
            <SummaryItem label="Details fetched" value={summary.detail_fetched_count} />
            <SummaryItem label="Details failed" value={summary.detail_failed_count} />
            <SummaryItem label="Streams fetched" value={summary.streams_fetched_count} />
            <SummaryItem label="Streams failed" value={summary.streams_failed_count} />
          </dl>

          {summary.warnings.length > 0 ? (
            <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3">
              <p className="text-sm font-medium text-amber-900">
                Refresh warnings
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-amber-900">
                {summary.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function PerformanceAudit(input: { metrics: StravaPerformanceMetrics | null }) {
  const metrics = input.metrics;

  if (!metrics) {
    return (
      <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-4">
        <h3 className="text-sm font-medium text-slate-950">
          Performance audit
        </h3>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          No Strava performance snapshot has been calculated yet.
        </p>
      </div>
    );
  }

  const bestEfforts = metrics.best_efforts;
  const paceEstimates = metrics.pace_estimates;
  const easyPace = paceEstimates.easy_pace_estimate;
  const threshold = paceEstimates.threshold_pace_estimate;
  const raceEstimate = paceEstimates.current_race_estimate;
  const effortSummary = metrics.effort_classification_summary;
  const durability = metrics.durability_indicators;

  return (
    <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-4">
      <h3 className="text-sm font-medium text-slate-950">
        Performance audit
      </h3>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        Recent capability signals from {metrics.window_start} through{" "}
        {metrics.window_end}.
      </p>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <SummaryItem
          label="Fastest observed 5K segment"
          value={formatEffort(bestEfforts.fastest_recent_5k_effort)}
        />
        <SummaryItem
          label="Fastest observed 10K segment"
          value={formatEffort(bestEfforts.fastest_recent_10k_effort)}
        />
        <SummaryItem
          label="Fastest observed HM-like segment"
          value={formatEffort(bestEfforts.fastest_recent_hm_like_effort)}
        />
        <SummaryItem
          label="Best long-run pace"
          value={formatLongRunPace(bestEfforts.best_long_run_pace_16k_plus)}
        />
        <SummaryItem
          label="Easy pace estimate"
          value={
            easyPace
              ? `${formatPace(
                  easyPace.easy_pace_seconds_per_km_min,
                )}-${formatPace(
                  easyPace.easy_pace_seconds_per_km_max,
                )}, ${easyPace.confidence}`
              : "n/a"
          }
        />
        <SummaryItem
          label="Threshold estimate"
          value={
            threshold.threshold_pace_seconds_per_km
              ? `${formatPace(
                  threshold.threshold_pace_seconds_per_km,
                )}, ${formatLabel(threshold.source_method)}, ${threshold.confidence}`
              : "n/a"
          }
        />
        <SummaryItem
          label="Current HM estimate"
          value={formatRaceEstimateRange({
            selectedSeconds: raceEstimate.selected_half_marathon_estimate_seconds,
            lowSeconds: raceEstimate.half_marathon_range_low_seconds,
            highSeconds: raceEstimate.half_marathon_range_high_seconds,
            confidence: raceEstimate.estimate_confidence,
            basis: raceEstimate.estimate_basis,
          })}
        />
        <SummaryItem
          label="Current marathon estimate"
          value={formatRaceEstimateRange({
            selectedSeconds: raceEstimate.selected_marathon_estimate_seconds,
            lowSeconds: raceEstimate.marathon_range_low_seconds,
            highSeconds: raceEstimate.marathon_range_high_seconds,
            confidence: raceEstimate.estimate_confidence,
            basis: raceEstimate.estimate_basis,
          })}
        />
        <SummaryItem
          label="HR data"
          value={`${effortSummary.hr_activity_count}/${metrics.included_activity_count} runs`}
        />
        <SummaryItem
          label="Stream data"
          value={`${effortSummary.stream_activity_count}/${metrics.included_activity_count} runs`}
        />
        <SummaryItem
          label="Marathon durability"
          value={durability.marathon_durability_rating}
        />
        <SummaryItem
          label="HM durability"
          value={durability.half_marathon_durability_rating}
        />
        <SummaryItem label="Confidence" value={metrics.confidence} />
      </dl>

      {metrics.warnings.length > 0 ? (
        <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3">
          <p className="text-sm font-medium text-amber-900">
            Performance warnings
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-amber-900">
            {metrics.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function TrainingLoadAudit(input: { metrics: StravaTrainingLoadMetrics | null }) {
  const metrics = input.metrics;

  if (!metrics) {
    return (
      <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-4">
        <h3 className="text-sm font-medium text-slate-950">
          Training-load audit
        </h3>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          No Strava training-load snapshot has been calculated yet.
        </p>
      </div>
    );
  }

  const aggregate = metrics.aggregate_metrics;

  return (
    <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-4">
      <h3 className="text-sm font-medium text-slate-950">
        Training-load audit
      </h3>
      <p className="mt-2 text-sm leading-6 text-slate-600">
        Last 8 weeks: {metrics.window_start} through {metrics.window_end}.
      </p>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <SummaryItem
          label="Valid runs included"
          value={aggregate.total_runs_8w}
        />
        <SummaryItem
          label="Total distance"
          value={formatKm(aggregate.total_distance_km_8w)}
        />
        <SummaryItem
          label="Average weekly km"
          value={formatKm(aggregate.average_weekly_km)}
        />
        <SummaryItem
          label="Median weekly km"
          value={formatKm(aggregate.median_weekly_km)}
        />
        <SummaryItem
          label="Max weekly km"
          value={formatKm(aggregate.max_weekly_km)}
        />
        <SummaryItem
          label="Average runs/week"
          value={formatNumber(aggregate.average_runs_per_week)}
        />
        <SummaryItem
          label="Completed weeks"
          value={`${aggregate.completed_weeks}/8`}
        />
        <SummaryItem
          label="Training consistency"
          value={formatPercent(aggregate.training_consistency)}
        />
        <SummaryItem
          label="Longest run"
          value={formatKm(aggregate.longest_run_distance_km_8w)}
        />
        <SummaryItem
          label="Average long run"
          value={formatKm(aggregate.average_long_run_distance_km)}
        />
        <SummaryItem
          label="Recent ramp"
          value={formatLabel(aggregate.recent_ramp_category)}
        />
        <SummaryItem
          label="Load trend"
          value={formatLabel(aggregate.load_trend_direction)}
        />
        <SummaryItem
          label="Data quality"
          value={aggregate.data_quality}
        />
      </dl>

      {metrics.warnings.length > 0 ? (
        <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-3">
          <p className="text-sm font-medium text-amber-900">
            Training-load warnings
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-amber-900">
            {metrics.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      ) : null}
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
