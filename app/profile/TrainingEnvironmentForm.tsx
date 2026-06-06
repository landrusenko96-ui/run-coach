"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  fetchOrCreateHiddenProfile,
  saveTrainingEnvironment,
} from "@/lib/db/profiles";
import {
  buildTrainingEnvironmentInput,
  emptyTrainingEnvironmentForm,
  profileToTrainingEnvironmentFormState,
  typicalTrainingSurfaceOptions,
  type TrainingEnvironmentFormState,
} from "@/lib/training/environmentInputs";
import type { Profile } from "@/types";

type FormStatus = "loading" | "ready" | "saving" | "saved" | "error";

const inputClass =
  "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-500";

const labelClass = "text-sm font-medium text-slate-800";

export function TrainingEnvironmentForm() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [form, setForm] = useState<TrainingEnvironmentFormState>(
    emptyTrainingEnvironmentForm,
  );
  const [status, setStatus] = useState<FormStatus>("loading");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function loadTrainingEnvironment() {
      try {
        const loadedProfile = await fetchOrCreateHiddenProfile();

        if (!isMounted) {
          return;
        }

        setProfile(loadedProfile);
        setForm(profileToTrainingEnvironmentFormState(loadedProfile));
        setStatus("ready");
        setMessage("Loaded your training environment.");
      } catch (error) {
        if (!isMounted) {
          return;
        }

        setStatus("error");
        setMessage(
          error instanceof Error
            ? error.message
            : "Could not load your training environment.",
        );
      }
    }

    loadTrainingEnvironment();

    return () => {
      isMounted = false;
    };
  }, []);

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
      const environmentInput = buildTrainingEnvironmentInput(form);
      const savedProfile = await saveTrainingEnvironment(
        profile.id,
        environmentInput,
      );

      setProfile(savedProfile);
      setForm(profileToTrainingEnvironmentFormState(savedProfile));
      setStatus("saved");
      setMessage("Training environment saved.");
    } catch (error) {
      setStatus("error");
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not save your training environment.",
      );
    }
  }

  if (status === "loading") {
    return (
      <section className="rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Loading training environment...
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
          Training Environment
        </h2>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              checked={form.flat_route_available}
              onChange={(event) =>
                setForm({
                  ...form,
                  flat_route_available: event.target.checked,
                })
              }
            />
            Flat route available
          </label>

          <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              checked={form.hills_available}
              onChange={(event) =>
                setForm({
                  ...form,
                  hills_available: event.target.checked,
                })
              }
            />
            Hills available
          </label>

          <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              checked={form.track_available}
              onChange={(event) =>
                setForm({
                  ...form,
                  track_available: event.target.checked,
                })
              }
            />
            Track available
          </label>

          <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              checked={form.treadmill_available}
              onChange={(event) =>
                setForm({
                  ...form,
                  treadmill_available: event.target.checked,
                })
              }
            />
            Treadmill available
          </label>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className={labelClass}>
            Typical training surface
            <select
              className={inputClass}
              value={form.typical_training_surface}
              onChange={(event) =>
                setForm({
                  ...form,
                  typical_training_surface:
                    event.target.value as TrainingEnvironmentFormState["typical_training_surface"],
                })
              }
            >
              {typicalTrainingSurfaceOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <div className="flex flex-col gap-3 rounded-md border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-600">
          Saving updates only your training environment fields.
        </p>
        <button
          type="submit"
          disabled={isSaving || !profile}
          className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {isSaving ? "Saving..." : "Save training environment"}
        </button>
      </div>
    </form>
  );
}
