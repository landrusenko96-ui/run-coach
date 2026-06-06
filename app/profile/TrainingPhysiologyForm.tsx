"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  fetchOrCreateHiddenProfile,
  saveTrainingPhysiology,
} from "@/lib/db/profiles";
import {
  buildTrainingPhysiologyInput,
  emptyTrainingPhysiologyForm,
  profileToTrainingPhysiologyFormState,
  type HeartRateZoneNumber,
  type TrainingPhysiologyFormState,
} from "@/lib/training/physiologyInputs";
import type { Profile } from "@/types";

type FormStatus = "loading" | "ready" | "saving" | "saved" | "error";

const inputClass =
  "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-500";

const labelClass = "text-sm font-medium text-slate-800";

export function TrainingPhysiologyForm() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [form, setForm] = useState<TrainingPhysiologyFormState>(
    emptyTrainingPhysiologyForm,
  );
  const [status, setStatus] = useState<FormStatus>("loading");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    async function loadTrainingPhysiology() {
      try {
        const loadedProfile = await fetchOrCreateHiddenProfile();

        if (!isMounted) {
          return;
        }

        setProfile(loadedProfile);
        setForm(profileToTrainingPhysiologyFormState(loadedProfile));
        setStatus("ready");
        setMessage("Loaded your optional physiology inputs.");
      } catch (error) {
        if (!isMounted) {
          return;
        }

        setStatus("error");
        setMessage(
          error instanceof Error
            ? error.message
            : "Could not load your optional physiology inputs.",
        );
      }
    }

    loadTrainingPhysiology();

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
      const physiologyInput = buildTrainingPhysiologyInput(form);
      const savedProfile = await saveTrainingPhysiology(
        profile.id,
        physiologyInput,
      );

      setProfile(savedProfile);
      setForm(profileToTrainingPhysiologyFormState(savedProfile));
      setStatus("saved");
      setMessage("Optional physiology inputs saved.");
    } catch (error) {
      setStatus("error");
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not save your optional physiology inputs.",
      );
    }
  }

  function updateField(
    field: keyof Omit<TrainingPhysiologyFormState, "hr_zones">,
    value: string,
  ) {
    setForm({
      ...form,
      [field]: value,
    });
  }

  function updateHeartRateZone(
    zone: HeartRateZoneNumber,
    field: "min" | "max",
    value: string,
  ) {
    setForm({
      ...form,
      hr_zones: form.hr_zones.map((heartRateZone) =>
        heartRateZone.zone === zone
          ? {
              ...heartRateZone,
              [field]: value,
            }
          : heartRateZone,
      ),
    });
  }

  if (status === "loading") {
    return (
      <section className="rounded-md border border-slate-200 bg-white p-6 text-sm text-slate-600">
        Loading optional physiology inputs...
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
          Optional Physiology
        </h2>
        <p className="mt-2 text-sm text-slate-600">
          These fields are optional. Leave them blank, or copy known values from
          Garmin or another testing source.
        </p>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className={labelClass}>
            Threshold pace
            <input
              className={inputClass}
              type="text"
              value={form.threshold_pace}
              onChange={(event) =>
                updateField("threshold_pace", event.target.value)
              }
              placeholder="5:30/km"
            />
          </label>

          <label className={labelClass}>
            VO2max
            <input
              className={inputClass}
              type="number"
              inputMode="decimal"
              min="20"
              max="90"
              step="0.1"
              value={form.vo2max}
              onChange={(event) => updateField("vo2max", event.target.value)}
              placeholder="48.5"
            />
          </label>

          <label className={labelClass}>
            Max HR
            <input
              className={inputClass}
              type="number"
              inputMode="numeric"
              min="100"
              max="240"
              value={form.max_heart_rate}
              onChange={(event) =>
                updateField("max_heart_rate", event.target.value)
              }
              placeholder="190"
            />
          </label>

          <label className={labelClass}>
            Resting HR
            <input
              className={inputClass}
              type="number"
              inputMode="numeric"
              min="30"
              max="100"
              value={form.resting_heart_rate}
              onChange={(event) =>
                updateField("resting_heart_rate", event.target.value)
              }
              placeholder="50"
            />
          </label>

          <label className={labelClass}>
            Lactate threshold HR
            <input
              className={inputClass}
              type="number"
              inputMode="numeric"
              min="100"
              max="230"
              value={form.lactate_threshold_heart_rate}
              onChange={(event) =>
                updateField(
                  "lactate_threshold_heart_rate",
                  event.target.value,
                )
              }
              placeholder="170"
            />
          </label>
        </div>

        <details className="mt-5 rounded-md border border-slate-200 p-4">
          <summary className="cursor-pointer text-sm font-medium text-slate-800">
            HR zones
          </summary>
          <div className="mt-4 space-y-3">
            {form.hr_zones.map((zone) => (
              <div
                key={zone.zone}
                className="grid gap-3 rounded-md border border-slate-100 p-3 md:grid-cols-[96px_1fr_1fr]"
              >
                <div className="text-sm font-medium text-slate-800">
                  Zone {zone.zone}
                </div>
                <label className={labelClass}>
                  Min BPM
                  <input
                    className={inputClass}
                    type="number"
                    inputMode="numeric"
                    min="30"
                    max="240"
                    value={zone.min}
                    onChange={(event) =>
                      updateHeartRateZone(
                        zone.zone,
                        "min",
                        event.target.value,
                      )
                    }
                    placeholder="120"
                  />
                </label>
                <label className={labelClass}>
                  Max BPM
                  <input
                    className={inputClass}
                    type="number"
                    inputMode="numeric"
                    min="30"
                    max="240"
                    value={zone.max}
                    onChange={(event) =>
                      updateHeartRateZone(
                        zone.zone,
                        "max",
                        event.target.value,
                      )
                    }
                    placeholder="140"
                  />
                </label>
              </div>
            ))}
          </div>
        </details>
      </section>

      <div className="flex flex-col gap-3 rounded-md border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-600">
          Saving updates only your optional physiology fields.
        </p>
        <button
          type="submit"
          disabled={isSaving || !profile}
          className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed disabled:bg-slate-400"
        >
          {isSaving ? "Saving..." : "Save optional physiology"}
        </button>
      </div>
    </form>
  );
}
