"use client";

import { useEffect, useState, type FormEvent } from "react";
import { fetchOrCreateHiddenProfile } from "@/lib/db/profiles";
import {
  deleteRaceResult,
  fetchRaceResults,
  saveRaceResult,
} from "@/lib/db/raceResults";
import {
  buildRaceResultInput,
  emptyRaceResultForm,
  raceResultDistanceOptions,
  raceResultToFormState,
  type RaceResultFormState,
} from "@/lib/training/raceResultInputs";
import type { Profile, RaceResult } from "@/types";

type FormStatus = "loading" | "ready" | "saving" | "saved" | "error";

const inputClass =
  "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-500";

const labelClass = "text-sm font-medium text-slate-800";

export function HistoricalRaceResultsForm() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [raceResults, setRaceResults] = useState<RaceResult[]>([]);
  const [form, setForm] = useState<RaceResultFormState>(emptyRaceResultForm);
  const [status, setStatus] = useState<FormStatus>("loading");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function loadRaceResults() {
      try {
        const loadedProfile = await fetchOrCreateHiddenProfile();
        const loadedRaceResults = await fetchRaceResults(loadedProfile.id);

        if (!isMounted) {
          return;
        }

        setProfile(loadedProfile);
        setRaceResults(loadedRaceResults);
        setStatus("ready");
        setMessage("Loaded your historical race results.");
      } catch (error) {
        if (!isMounted) {
          return;
        }

        setStatus("error");
        setMessage(
          error instanceof Error
            ? error.message
            : "Could not load your historical race results.",
        );
      }
    }

    loadRaceResults();

    return () => {
      isMounted = false;
    };
  }, []);

  async function reloadRaceResults(profileId: string) {
    const loadedRaceResults = await fetchRaceResults(profileId);

    setRaceResults(loadedRaceResults);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!profile) {
      setStatus("error");
      setMessage("Could not prepare your hidden profile anchor.");
      return;
    }

    setStatus("saving");
    setMessage(null);

    try {
      const raceResultInput = buildRaceResultInput(form, profile.id);
      await saveRaceResult(raceResultInput, form.id ?? undefined);
      await reloadRaceResults(profile.id);

      setForm(emptyRaceResultForm);
      setStatus("saved");
      setMessage(
        form.id ? "Historical race result updated." : "Historical race result saved.",
      );
    } catch (error) {
      setStatus("error");
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not save your historical race result.",
      );
    }
  }

  async function handleDelete(raceResult: RaceResult) {
    if (!profile) {
      setStatus("error");
      setMessage("Could not prepare your hidden profile anchor.");
      return;
    }

    if (raceResult.source !== "manual") {
      setStatus("error");
      setMessage("Only manual race results can be deleted here.");
      return;
    }

    if (!window.confirm("Delete this historical race result?")) {
      return;
    }

    setStatus("saving");
    setMessage(null);

    try {
      await deleteRaceResult(raceResult.id);
      await reloadRaceResults(profile.id);

      if (form.id === raceResult.id) {
        setForm(emptyRaceResultForm);
      }

      setStatus("saved");
      setMessage("Historical race result deleted.");
    } catch (error) {
      setStatus("error");
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not delete your historical race result.",
      );
    }
  }

  function startEditing(raceResult: RaceResult) {
    if (raceResult.source !== "manual") {
      setStatus("error");
      setMessage("Only manual race results can be edited here.");
      return;
    }

    setForm(raceResultToFormState(raceResult));
    setStatus("ready");
    setMessage("Editing historical race result.");
  }

  if (status === "loading") {
    return (
      <section className="rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Loading historical race results...
      </section>
    );
  }

  const isSaving = status === "saving";

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {message ? (
        <div
          className={`rounded-md border px-4 py-3 text-sm ${
            status === "error"
              ? "border-red-200 bg-red-50 text-red-800"
              : "border-slate-200 bg-white text-slate-700"
          }`}
        >
          {message}
        </div>
      ) : null}

      <section className="rounded-md border border-slate-200 bg-white p-6">
        <h2 className="text-base font-medium text-slate-950">
          Historical Race Results
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          Add previous race results if you know them. These are optional and are
          not used by the placeholder generator yet.
        </p>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className={labelClass}>
            Distance
            <select
              className={inputClass}
              value={form.distance}
              onChange={(event) =>
                setForm({
                  ...form,
                  distance: event.target.value as RaceResultFormState["distance"],
                })
              }
              required
            >
              <option value="">Choose distance</option>
              {raceResultDistanceOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className={labelClass}>
            Finish time
            <input
              className={inputClass}
              type="text"
              value={form.finish_time}
              onChange={(event) =>
                setForm({
                  ...form,
                  finish_time: event.target.value,
                })
              }
              placeholder="01:55:00"
              required
            />
          </label>

          <label className={labelClass}>
            Race date
            <input
              className={inputClass}
              type="date"
              value={form.race_date}
              onChange={(event) =>
                setForm({
                  ...form,
                  race_date: event.target.value,
                })
              }
              required
            />
          </label>

        </div>
      </section>

      <div className="flex flex-col gap-3 rounded-md border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-600">
          Saving updates only your historical race results.
        </p>
        <div className="flex gap-2">
          {form.id ? (
            <button
              type="button"
              onClick={() => setForm(emptyRaceResultForm)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-800"
            >
              Cancel edit
            </button>
          ) : null}
          <button
            type="submit"
            disabled={isSaving || !profile}
            className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-400"
          >
            {isSaving
              ? "Saving..."
              : form.id
                ? "Update race result"
                : "Add race result"}
          </button>
        </div>
      </div>

      <section className="rounded-md border border-slate-200 bg-white p-6">
        <h3 className="text-sm font-medium text-slate-950">
          Previous race results
        </h3>

        {raceResults.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">
            No historical race results saved.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {raceResults.map((raceResult) => (
              <div
                key={raceResult.id}
                className="flex flex-col gap-3 rounded-md border border-slate-200 p-4 md:flex-row md:items-center md:justify-between"
              >
                <div>
                  <p className="text-sm font-medium text-slate-950">
                    {formatDistanceLabel(raceResult.distance)} in{" "}
                    {formatDuration(raceResult.finish_time_seconds)}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    {raceResult.race_date}
                  </p>
                  <p className="mt-1 text-xs uppercase tracking-wide text-slate-500">
                    {raceResult.source}
                  </p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => startEditing(raceResult)}
                    disabled={isSaving || raceResult.source !== "manual"}
                    className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-800 disabled:cursor-not-allowed disabled:text-slate-400"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(raceResult)}
                    disabled={isSaving || raceResult.source !== "manual"}
                    className="rounded-md border border-red-200 px-3 py-2 text-sm font-medium text-red-700 disabled:cursor-not-allowed disabled:text-slate-400"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </form>
  );
}

function formatDistanceLabel(distance: RaceResult["distance"]): string {
  return (
    raceResultDistanceOptions.find((option) => option.value === distance)
      ?.label ?? distance
  );
}

function formatDuration(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const remainingSeconds = totalSeconds % 3600;
  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = remainingSeconds % 60;

  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(
    2,
    "0",
  )}:${String(seconds).padStart(2, "0")}`;
}
