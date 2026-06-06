"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  fetchOrCreateHiddenProfile,
  saveTrainingSchedule,
} from "@/lib/db/profiles";
import {
  buildTrainingScheduleInput,
  desiredRunsPerWeekOptions,
  emptyTrainingScheduleForm,
  profileToTrainingScheduleFormState,
  toggleTrainingDay,
  trainingDayOptions,
  type TrainingScheduleFormState,
} from "@/lib/training/scheduleInputs";
import type { Profile, TrainingDay } from "@/types";

type FormStatus = "loading" | "ready" | "saving" | "saved" | "error";

const inputClass =
  "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-500";

const labelClass = "text-sm font-medium text-slate-800";

function dayLabel(day: TrainingDay): string {
  return trainingDayOptions.find((option) => option.value === day)?.label ?? day;
}

export function TrainingScheduleForm() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [form, setForm] = useState<TrainingScheduleFormState>(
    emptyTrainingScheduleForm,
  );
  const [status, setStatus] = useState<FormStatus>("loading");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function loadTrainingSchedule() {
      try {
        const loadedProfile = await fetchOrCreateHiddenProfile();

        if (!isMounted) {
          return;
        }

        setProfile(loadedProfile);
        setForm(profileToTrainingScheduleFormState(loadedProfile));
        setStatus("ready");
        setMessage("Loaded your training schedule.");
      } catch (error) {
        if (!isMounted) {
          return;
        }

        setStatus("error");
        setMessage(
          error instanceof Error
            ? error.message
            : "Could not load your training schedule.",
        );
      }
    }

    loadTrainingSchedule();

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
      const scheduleInput = buildTrainingScheduleInput(form);
      const savedProfile = await saveTrainingSchedule(profile.id, scheduleInput);

      setProfile(savedProfile);
      setForm(profileToTrainingScheduleFormState(savedProfile));
      setStatus("saved");
      setMessage("Training schedule saved.");
    } catch (error) {
      setStatus("error");
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not save your training schedule.",
      );
    }
  }

  function handleAvailableDayToggle(day: TrainingDay) {
    const nextAvailableDays = toggleTrainingDay({
      selectedDays: form.available_running_days,
      day,
    });
    const preferredLongRunDay = nextAvailableDays.includes(
      form.preferred_long_run_day as TrainingDay,
    )
      ? form.preferred_long_run_day
      : "";
    const desiredRunsPerWeek =
      Number(form.desired_runs_per_week) > nextAvailableDays.length
        ? ""
        : form.desired_runs_per_week;

    setForm({
      ...form,
      available_running_days: nextAvailableDays,
      desired_runs_per_week: desiredRunsPerWeek,
      preferred_long_run_day: preferredLongRunDay,
    });
  }

  if (status === "loading") {
    return (
      <section className="rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Loading training schedule...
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
          Training Schedule
        </h2>

        <div className="mt-4">
          <p className={labelClass}>Available running days</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {trainingDayOptions.map((option) => (
              <label
                key={option.value}
                className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm text-slate-700"
              >
                <input
                  type="checkbox"
                  checked={form.available_running_days.includes(option.value)}
                  onChange={() => handleAvailableDayToggle(option.value)}
                />
                {option.label}
              </label>
            ))}
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className={labelClass}>
            Desired runs per week
            <select
              className={inputClass}
              value={form.desired_runs_per_week}
              onChange={(event) =>
                setForm({
                  ...form,
                  desired_runs_per_week: event.target.value,
                })
              }
              required
            >
              <option value="">Choose runs per week</option>
              {desiredRunsPerWeekOptions.map((option) => (
                <option
                  key={option}
                  value={option}
                  disabled={option > form.available_running_days.length}
                >
                  {option}
                </option>
              ))}
            </select>
          </label>

          <label className={labelClass}>
            Preferred long-run day
            <select
              className={inputClass}
              value={form.preferred_long_run_day}
              onChange={(event) =>
                setForm({
                  ...form,
                  preferred_long_run_day:
                    event.target.value as TrainingScheduleFormState["preferred_long_run_day"],
                })
              }
              required
            >
              <option value="">Choose long-run day</option>
              {form.available_running_days.map((day) => (
                <option key={day} value={day}>
                  {dayLabel(day)}
                </option>
              ))}
            </select>
          </label>

          <label className={labelClass}>
            Max weekday session duration
            <input
              className={inputClass}
              type="number"
              inputMode="numeric"
              min="20"
              max="180"
              value={form.max_weekday_session_duration_minutes}
              onChange={(event) =>
                setForm({
                  ...form,
                  max_weekday_session_duration_minutes: event.target.value,
                })
              }
              placeholder="60"
              required
            />
          </label>

          <label className={labelClass}>
            Max weekend session duration
            <input
              className={inputClass}
              type="number"
              inputMode="numeric"
              min="30"
              max="300"
              value={form.max_weekend_session_duration_minutes}
              onChange={(event) =>
                setForm({
                  ...form,
                  max_weekend_session_duration_minutes: event.target.value,
                })
              }
              placeholder="120"
              required
            />
          </label>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              checked={form.strength_training_available}
              onChange={(event) =>
                setForm({
                  ...form,
                  strength_training_available: event.target.checked,
                })
              }
            />
            Strength training available
          </label>

          <label className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              checked={form.cross_training_available}
              onChange={(event) =>
                setForm({
                  ...form,
                  cross_training_available: event.target.checked,
                })
              }
            />
            Cross-training available
          </label>
        </div>
      </section>

      <div className="flex flex-col gap-3 rounded-md border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-600">
          Saving updates only your schedule and availability fields.
        </p>
        <button
          type="submit"
          disabled={isSaving || !profile}
          className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {isSaving ? "Saving..." : "Save training schedule"}
        </button>
      </div>
    </form>
  );
}
