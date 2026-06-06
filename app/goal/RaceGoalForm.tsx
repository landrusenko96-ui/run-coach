"use client";

import { useEffect, useState, type FormEvent } from "react";
import { fetchOrCreateHiddenProfile } from "@/lib/db/profiles";
import {
  fetchActiveRaceGoal,
  saveRaceGoal,
} from "@/lib/db/raceGoals";
import {
  buildRaceGoalInput,
  emptyRaceGoalForm,
  goalModeOptions,
  raceCourseProfileOptions,
  raceDistanceOptions,
  raceGoalToFormState,
  raceSurfaceOptions,
  type RaceGoalFormState,
} from "@/lib/training/raceGoalInputs";
import type { Profile, RaceGoal } from "@/types";

type FormStatus = "loading" | "ready" | "saving" | "saved" | "error";

const inputClass =
  "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-500";

const labelClass = "text-sm font-medium text-slate-800";

function formatRaceDateStatus(raceDate: string): string {
  if (!raceDate) {
    return "Race date not set.";
  }

  const today = new Date();
  const todayStart = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const raceDateStart = new Date(`${raceDate}T00:00:00`);
  const daysRemaining = Math.ceil(
    (raceDateStart.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24),
  );

  if (!Number.isFinite(daysRemaining)) {
    return "Race date not set.";
  }

  if (daysRemaining < 0) {
    return "Race date is in the past.";
  }

  if (daysRemaining === 0) {
    return "Race day is today.";
  }

  const weeks = Math.floor(daysRemaining / 7);
  const days = daysRemaining % 7;

  if (weeks === 0) {
    return `${daysRemaining} day${daysRemaining === 1 ? "" : "s"} away.`;
  }

  if (days === 0) {
    return `${weeks} week${weeks === 1 ? "" : "s"} away.`;
  }

  return `${weeks} week${weeks === 1 ? "" : "s"} and ${days} day${
    days === 1 ? "" : "s"
  } away.`;
}

export function RaceGoalForm() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [raceGoal, setRaceGoal] = useState<RaceGoal | null>(null);
  const [form, setForm] = useState<RaceGoalFormState>(emptyRaceGoalForm);
  const [status, setStatus] = useState<FormStatus>("loading");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function loadRaceGoal() {
      try {
        const loadedProfile = await fetchOrCreateHiddenProfile();

        if (!isMounted) {
          return;
        }

        setProfile(loadedProfile);

        const loadedRaceGoal = await fetchActiveRaceGoal(loadedProfile.id);

        if (!isMounted) {
          return;
        }

        if (loadedRaceGoal) {
          setRaceGoal(loadedRaceGoal);
          setForm(raceGoalToFormState(loadedRaceGoal));
          setMessage("Loaded your active race goal.");
        } else {
          setMessage("No active race goal saved yet.");
        }

        setStatus("ready");
      } catch (error) {
        if (!isMounted) {
          return;
        }

        setStatus("error");
        setMessage(
          error instanceof Error
            ? error.message
            : "Could not load your race goal.",
        );
      }
    }

    loadRaceGoal();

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
      const raceGoalInput = buildRaceGoalInput(form, profile.id);
      const savedRaceGoal = await saveRaceGoal(raceGoalInput, raceGoal?.id);

      setRaceGoal(savedRaceGoal);
      setForm(raceGoalToFormState(savedRaceGoal));
      setStatus("saved");
      setMessage("Race goal saved.");
    } catch (error) {
      setStatus("error");
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not save your race goal.",
      );
    }
  }

  if (status === "loading") {
    return (
      <section className="rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Loading race goal...
      </section>
    );
  }

  const isSaving = status === "saving";
  const isTargetTimeMode = form.goal_mode === "target_time";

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
        <h2 className="text-base font-medium text-slate-950">Race Goal</h2>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className={labelClass}>
            Race distance
            <select
              className={inputClass}
              value={form.distance}
              onChange={(event) =>
                setForm({
                  ...form,
                  distance: event.target.value as RaceGoalFormState["distance"],
                })
              }
              required
            >
              {raceDistanceOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className={labelClass}>
            Race date
            <input
              className={inputClass}
              type="date"
              value={form.race_date}
              onChange={(event) =>
                setForm({ ...form, race_date: event.target.value })
              }
              required
            />
          </label>

          <label className={labelClass}>
            Goal mode
            <select
              className={inputClass}
              value={form.goal_mode}
              onChange={(event) =>
                setForm({
                  ...form,
                  goal_mode: event.target.value as RaceGoalFormState["goal_mode"],
                })
              }
              required
            >
              {goalModeOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          {isTargetTimeMode ? (
            <label className={labelClass}>
              Target time
              <input
                className={inputClass}
                value={form.target_time}
                onChange={(event) =>
                  setForm({ ...form, target_time: event.target.value })
                }
                placeholder="3:45:00"
                required
              />
            </label>
          ) : null}

          <label className={labelClass}>
            Course profile
            <select
              className={inputClass}
              value={form.race_course_profile}
              onChange={(event) =>
                setForm({
                  ...form,
                  race_course_profile: event.target
                    .value as RaceGoalFormState["race_course_profile"],
                })
              }
            >
              {raceCourseProfileOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className={labelClass}>
            Race surface
            <select
              className={inputClass}
              value={form.race_surface}
              onChange={(event) =>
                setForm({
                  ...form,
                  race_surface: event.target.value as RaceGoalFormState["race_surface"],
                })
              }
            >
              {raceSurfaceOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          {formatRaceDateStatus(form.race_date)}
        </div>
      </section>

      <div className="flex flex-col gap-3 rounded-md border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-600">
          {raceGoal
            ? "Saving will update your active race goal."
            : "Saving will create your active race goal."}
        </p>
        <button
          type="submit"
          disabled={isSaving || !profile}
          className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {isSaving ? "Saving..." : "Save race goal"}
        </button>
      </div>
    </form>
  );
}
