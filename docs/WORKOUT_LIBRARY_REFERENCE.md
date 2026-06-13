# Workout Library Reference

Milestone status: the workout library exists and is tested, but active plan
generation is currently disabled while the real v2 generator is rebuilt.

This document describes the reusable workout catalogue in
`lib/training/workoutLibrary.ts`. It is intended to help future v2 generator
work choose workouts deliberately without reintroducing the old v1 generator.

## Source Files

- `lib/training/workoutLibrary.ts`: workout subtype catalogue, DB-safe mapping,
  prescription resolver, pace ranges, structured workout builder, and text.
- `lib/training/loadRisk.ts`: intensity bucket summaries and cap checks by
  workout subtype.
- `lib/training/structuredWorkout.ts`: lower-level structured workout helpers
  used elsewhere in the app.
- `lib/training/physiology.ts`: optional HR/power target derivation used by the
  workout library through `advancedTargets`.
- `tests/workoutLibrary.test.mjs`: direct workout-library tests.
- `tests/loadRisk.test.mjs`: intensity-bucket and load-risk tests.

## Current Role

The workout library is not the active plan generator. It is a reusable
prescription layer.

The future v2 generator should decide:

- which workout subtype to use;
- which week/phase the workout belongs to;
- target distance or duration context;
- paces and optional HR/power targets;
- terrain and environmental context;
- whether a workout is appropriate for the runner's readiness.

The workout library then resolves that decision into:

- DB-safe `workout_type`;
- title;
- description;
- purpose;
- instructions;
- distance and duration;
- pace target range;
- optional HR target text;
- structured workout version 1;
- variables used to build the prescription.

## Important Contract

The library uses internal subtypes, but the database still stores only DB-safe
workout types.

This is intentional:

- internal subtypes can be rich and specific;
- `planned_workouts.workout_type` remains compatible with existing schema,
  Garmin, Intervals.icu, manual logging, scoring, and adjustment behavior;
- subtype meaning is encoded in title, purpose, instructions, metadata, and
  structured workout steps.

## Inputs Expected By The Library

The resolver accepts a `WorkoutLibraryContext`.

| Context field | Meaning |
| --- | --- |
| `subtype` | Internal workout subtype to prescribe |
| `phase` | Training phase: `base`, `build`, `specific`, `peak`, `taper`, `race_prep` |
| `raceDistance` | `marathon` or `half_marathon` |
| `weekNumber` | Week number in the plan |
| `weeklyVolumeKm` | Planned weekly volume |
| `runDaysPerWeek` | Planned run frequency |
| `longRunKm` | Current week's long-run target |
| `peakLongRunKm` | Peak long-run target |
| `targetDistanceKm` | Optional explicit workout distance |
| `maxSessionDurationMin` | Optional duration cap |
| `dayLabel` | Weekday |
| `terrain` | Optional terrain label |
| `flatRoutesAvailable` | Whether exact pace targets are practical |
| `trailAccess` | Whether trails may make pace less reliable |
| `raceCourseLooksHilly` | Course-specific context |
| `effortTargetBias` | Whether effort should override exact pace |
| `weatherCaution` | Whether weather should bias effort targets |
| `fitnessConfidence` | `low`, `medium`, or `high` |
| `feasibilityRating` | Goal feasibility classification |
| `paces.easySecPerKm` | Easy pace |
| `paces.thresholdSecPerKm` | Threshold pace |
| `paces.currentRacePaceSecPerKm` | Current estimated race pace |
| `paces.bridgeRacePaceSecPerKm` | Intermediate race-pace bridge |
| `paces.goalRacePaceSecPerKm` | Goal race pace, if target-time goal exists |
| `advancedTargets` | Optional HR/power targets by intensity kind |

## Output

The resolver returns a `ResolvedWorkoutPrescription`.

| Output field | Meaning |
| --- | --- |
| `workoutType` | DB-safe workout type |
| `title` | User-facing workout title |
| `description` | Short workout description |
| `distanceKm` | Planned run distance, or null for non-run rows |
| `durationMin` | Planned duration, or null for rest |
| `targetPaceMinSecPerKm` | Faster end of pace range |
| `targetPaceMaxSecPerKm` | Slower end of pace range |
| `targetHrZone` | Optional HR zone text |
| `purpose` | Why the workout exists |
| `instructions` | Practical execution notes |
| `structuredWorkout` | Structured workout v1 for run rows, null for non-run rows |
| `durationWasCapped` | True if max duration reduced the session |
| `variables` | Warmup, cooldown, work duration, repeat count, recovery, caps |

## Workout Subtype Catalogue

| Subtype | Title | DB-safe type | Role | Stress | Intensity bucket | Typical use |
| --- | --- | --- | --- | --- | --- | --- |
| `rest` | Rest day | `rest` | `rest` | `none` | easy | Recovery day with no run structured workout |
| `strength_optional` | Optional strength | `strength_optional` | `strength` | `none` | easy | Light support work only |
| `cross_training_optional` | Optional cross-training | `cross_training` | `cross_training` | `none` | easy | Easy low-impact aerobic support |
| `calibration` | Calibration run | `calibration` | `calibration` | `moderate` | easy | Legacy controlled check run |
| `easy_base` | Easy run | `easy` | `easy` | `easy` | easy | Normal aerobic volume |
| `easy_strides` | Easy run with strides | `easy` | `easy` | `easy` | repetition | Easy run plus short relaxed strides |
| `recovery` | Recovery run | `recovery` | `recovery` | `easy` | easy | Very easy short run |
| `steady_aerobic` | Steady aerobic run | `easy` | `steady` | `moderate` | moderate | Controlled upper-aerobic running |
| `medium_long_easy` | Medium-long easy run | `easy` | `medium_long` | `easy` | easy | Midweek durability support |
| `medium_long_steady` | Medium-long steady run | `easy` | `medium_long` | `moderate` | moderate | Medium-long run with steady finish |
| `long_easy` | Easy long run | `long_run` | `long_easy` | `moderate` | easy | Weekly endurance long run |
| `long_steady_finish` | Long run with steady finish | `long_run` | `long_steady` | `moderate` | moderate | Long run with controlled finish |
| `long_mp_blocks` | Long run with race-pace blocks | `long_run` | `long_race_specific` | `hard` | moderate | Race-specific long-run blocks |
| `cruise_intervals` | Cruise interval tempo | `tempo` | `threshold` | `hard` | threshold | Repeatable threshold intervals |
| `continuous_tempo` | Continuous tempo | `tempo` | `threshold` | `hard` | threshold | Sustained threshold stamina |
| `broken_tempo` | Broken tempo | `tempo` | `threshold` | `hard` | threshold | Longer tempo split into blocks |
| `mp_steady` | Marathon-pace steady run | `marathon_pace` | `race_pace` | `hard` | moderate | Marathon race-rhythm work |
| `hm_pace_blocks` | Half-marathon pace workout | `marathon_pace` | `race_pace` | `hard` | moderate | Half-marathon race-rhythm blocks |
| `vo2_intervals` | VO2max interval session | `interval` | `interval` | `hard` | vo2 | Capped fast interval volume |
| `fartlek` | Controlled fartlek | `easy` | `steady` | `moderate` | repetition | Flexible pickups when exact pacing is less ideal |
| `hill_strides` | Easy run with hill strides | `easy` | `easy` | `easy` | repetition | Low-cost hill economy |
| `hill_repeats` | Hill repeat session | `interval` | `interval` | `hard` | vo2 | Controlled hill strength |
| `race_day` | Race day | `long_run` | `race_day` | `hard` | moderate | Race-day row using DB-safe type |

Note: `race_day` maps to `long_run` because the database does not have a
separate race workout type.

## Intensity Caps

The library calculates weekly caps from weekly volume:

| Cap | Formula |
| --- | --- |
| Threshold cap | `weeklyVolumeKm * 0.10`, rounded to 0.1 km |
| VO2 cap | `weeklyVolumeKm * 0.08`, rounded to 0.1 km |
| Repetition cap | `weeklyVolumeKm * 0.05`, rounded to 0.1 km |

These caps are used by workout variables and by `loadRisk.ts`.

Cap risk flags:

| Flag | Trigger |
| --- | --- |
| `threshold_cap_exceeded` | Threshold km exceeds cap by more than 0.15 km |
| `vo2_cap_exceeded` | VO2 km exceeds cap by more than 0.15 km |
| `repetition_cap_exceeded` | Repetition km exceeds cap by more than 0.15 km |

## Distance Methodology

If `targetDistanceKm` is present and positive, it wins.

Otherwise:

- Average run distance = `weeklyVolumeKm / runDaysPerWeek`.
- Most non-long-run subtypes multiply average run distance.
- Result is clamped between `3 km` and `longRunKm * 0.75`.
- Result is rounded to 0.1 km.

Subtype distance multipliers:

| Subtype | Multiplier |
| --- | ---: |
| `calibration` | 0.65 |
| `recovery` | 0.55 |
| `easy_base` | 0.90 |
| `easy_strides` | 0.90 |
| `hill_strides` | 0.90 |
| `steady_aerobic` | 1.00 |
| `fartlek` | 0.95 |
| `cruise_intervals` | 1.00 |
| `continuous_tempo` | 1.05 |
| `broken_tempo` | 1.05 |
| `vo2_intervals` | 0.95 |
| `hill_repeats` | 0.95 |
| `mp_steady` | 1.10 |
| `hm_pace_blocks` | 1.05 |
| `medium_long_easy` | 1.45 |
| `medium_long_steady` | 1.45 |

Long-run subtypes use `longRunKm` directly:

- `long_easy`
- `long_steady_finish`
- `long_mp_blocks`

Race day distance:

- Marathon: `42.2 km`.
- Half marathon: `21.1 km`.

## Duration Methodology

Duration is derived from distance and the slower end of the pace range:

```text
durationMin = round(distanceKm * paceRange.maxSecPerKm / 60)
```

Minimum duration is 10 minutes.

If `maxSessionDurationMin` exists and the derived duration exceeds it:

- `durationMin` is capped to `maxSessionDurationMin`.
- `distanceKm` is reduced to `maxSessionDurationMin * 60 / paceRange.maxSecPerKm`.
- Reduced distance is rounded to 0.1 km.
- Reduced distance has a minimum of 1.5 km.
- `durationWasCapped` becomes true.

## Pace Range Methodology

All paces are seconds per kilometer.

Pace names:

- `easy`: saved or estimated easy pace.
- `threshold`: saved or estimated threshold pace.
- `current race pace`: current capability race pace.
- `bridge race pace`: intermediate pace when goal pace is not yet trusted.
- `goal race pace`: requested target-time pace.

Race-specific pace selection:

1. If no goal pace exists, use current race pace.
2. If feasibility is `not_credible` or `low_confidence`, use bridge race pace.
3. If phase is `specific`, `peak`, or `taper`, use goal race pace.
4. Otherwise use bridge race pace.

Pace ranges:

| Subtype | Faster end | Slower end |
| --- | --- | --- |
| `calibration` | easy + 5 sec/km | easy + 45 sec/km |
| `recovery` | easy + 40 | easy + 90 |
| `easy_base` | easy | easy + 45 |
| `easy_strides` | easy | easy + 45 |
| `hill_strides` | easy | easy + 50 |
| `steady_aerobic` | easy + 5 | easy + 35 |
| `medium_long_easy` | easy + 10 | easy + 55 |
| `medium_long_steady` | easy + 5 | easy + 40 |
| `long_easy` | easy + 15 | easy + 65 |
| `long_steady_finish` | easy + 10 | easy + 55 |
| `long_mp_blocks` | race-specific - 8, minimum 180 | race-specific + 15 |
| `cruise_intervals` | threshold + 2 | threshold + 22 |
| `continuous_tempo` | threshold + 5 | threshold + 25 |
| `broken_tempo` | threshold | threshold + 22 |
| `mp_steady` | race-specific - 10, minimum 180 | race-specific + 12 |
| `hm_pace_blocks` | race-specific - 8, minimum 180 | race-specific + 12 |
| `vo2_intervals` | threshold - 25, minimum 180 | threshold - 5, minimum 180 |
| `fartlek` | threshold - 15, minimum 180 | easy + 35 |
| `hill_repeats` | threshold - 10, minimum 180 | threshold + 30 |
| `race_day` | race-specific - 8, minimum 180 | race-specific + 12 |

Fallback for any unmapped subtype:

- Faster end = easy.
- Slower end = easy + 45 sec/km.

## Workout Variables

The resolver calculates variables after distance and duration are known.

| Variable | Meaning |
| --- | --- |
| `sessionDurationMin` | Final workout duration |
| `warmupMin` | Warmup duration |
| `cooldownMin` | Cooldown duration |
| `workDurationMin` | Focused work duration |
| `recoveryMin` | Recovery between repeats |
| `repeatCount` | Repeat count |
| `thresholdCapKm` | Weekly threshold cap |
| `vo2CapKm` | Weekly VO2 cap |
| `repetitionCapKm` | Weekly repetition cap |

Warmup:

- `calibration`: `duration * 0.22`, clamped `8..15 min`.
- sustained/repeat/race-block workouts: `duration * 0.16`, clamped `10..22 min`.
- simple easy/long/recovery workouts: `0`.

Cooldown:

- `calibration`: `duration * 0.18`, clamped `6..12 min`.
- sustained/repeat/race-block workouts: `duration * 0.14`, clamped `8..18 min`.
- simple easy/long/recovery workouts: `0`.

Available work time:

```text
availableWorkMin = max(5, durationMin - warmupMin - cooldownMin)
```

Phase multiplier:

| Phase | Multiplier |
| --- | ---: |
| `specific` or `peak` | 1.00 |
| `build` | 0.85 |
| all other phases | 0.70 |

Focused work duration:

| Subtype | Formula before final clamp |
| --- | --- |
| `calibration` | available work time |
| `steady_aerobic` | session duration * 0.45 |
| `medium_long_steady` | session duration * 0.32 |
| `long_steady_finish` | session duration * 0.22 |
| `long_mp_blocks` | session duration * 0.24 * phase multiplier |
| `cruise_intervals` | cap-derived work duration * 0.60 * phase multiplier |
| `continuous_tempo` | cap-derived work duration * 0.75 * phase multiplier |
| `broken_tempo` | cap-derived work duration * 0.75 * phase multiplier |
| `mp_steady` | session duration * 0.28 * phase multiplier |
| `hm_pace_blocks` | session duration * 0.32 * phase multiplier |
| `vo2_intervals` | cap-derived work duration * 0.65 * phase multiplier |
| `fartlek` | session duration * 0.22 * phase multiplier |
| `easy_strides` | session duration * 0.08 |
| `hill_strides` | session duration * 0.08 |
| `hill_repeats` | cap-derived work duration * 0.45 * phase multiplier |

Final work duration clamp:

- `easy_strides` and `hill_strides`: `2 min..availableWorkMin`.
- All other subtypes: `6 min..availableWorkMin`.

Repeat count:

| Subtype | Rule |
| --- | --- |
| `easy_strides` | `workDurationMin / 0.35`, clamped `4..8` |
| `hill_strides` | `workDurationMin / 0.35`, clamped `4..8` |
| `cruise_intervals` | `workDurationMin / 6`, clamped `3..6` |
| `broken_tempo` | `workDurationMin / 10`, clamped `2..4` |
| `vo2_intervals` | `workDurationMin / 3`, clamped `3..6` |
| `fartlek` | `workDurationMin / 2`, clamped `5..10` |
| `hill_repeats` | `workDurationMin / 1.25`, clamped `4..8` |
| `long_mp_blocks` | `3` in peak phase, otherwise `2` |
| `hm_pace_blocks` | `workDurationMin / 8`, clamped `3..5` |
| all others | `1` |

Recovery duration:

| Subtype | Rule |
| --- | --- |
| strides | average rep duration * 3, clamped `1..2 min` |
| `vo2_intervals` | average rep duration * 0.90, clamped `2..5 min` |
| `fartlek` | average rep duration * 1.40, clamped `1..4 min` |
| `hill_repeats` | average rep duration * 1.50, clamped `1..3 min` |
| `long_mp_blocks` | average rep duration * 0.30, clamped `3..8 min` |
| other repeats | average rep duration * 0.25, clamped `1..5 min` |

## Structured Workout Patterns

Run rows get `StructuredWorkout.version = 1`.

Non-run rows do not get structured run workouts:

- `rest`
- `strength_optional`
- `cross_training_optional`

Structured workout safety:

- Sport is always `Run`.
- Export-safe is true.
- Export warnings are empty.
- Pace targets are primary.
- Pace target min/max are normalized.
- Distance duration is at least 100 meters.
- Time duration is at least 20 seconds.
- Tests ensure generated workout documents do not have nested repeats.
- Tests ensure leaf steps do not use open durations.

Step patterns:

| Pattern | Subtypes | Steps |
| --- | --- | --- |
| Simple run | `easy_base`, `recovery`, `steady_aerobic`, `medium_long_easy`, `long_easy` | One distance-based work step |
| Calibration | `calibration` | Warmup, steady calibration work, cooldown |
| Steady finish | `medium_long_steady`, `long_steady_finish` | Easy aerobic block, steady finish block |
| Race-pace blocks | `long_mp_blocks` | Warmup, repeated race-pace blocks with easy floats, cooldown |
| Sustained workout | `continuous_tempo`, `mp_steady`, `hm_pace_blocks` | Warmup, focused work block, cooldown |
| Repeat workout | `easy_strides`, `cruise_intervals`, `broken_tempo`, `vo2_intervals`, `fartlek`, `hill_strides`, `hill_repeats` | Warmup, repeat block, cooldown |
| Race day | `race_day` | Falls back to simple run pattern |

Repeat work-step names:

| Subtype | Work step | Recovery step |
| --- | --- | --- |
| `easy_strides` | Relaxed stride | Full easy recovery |
| `cruise_intervals` | Cruise interval | Easy jog recovery |
| `broken_tempo` | Tempo block | Short easy recovery |
| `vo2_intervals` | Fast interval | Recovery jog |
| `fartlek` | Controlled pickup | Easy running |
| `hill_strides` | Uphill stride | Walk or jog back |
| `hill_repeats` | Uphill repeat | Jog or walk downhill |
| `long_mp_blocks` | Race-pace block | Easy float |

Sustained work-step names:

| Subtype | Work step |
| --- | --- |
| `continuous_tempo` | Continuous threshold tempo |
| `mp_steady` | Race-pace steady segment |
| `hm_pace_blocks` | Half-marathon pace segment |

## Default HR Zones

If advanced HR targets are not supplied, the library uses simple text labels.

| Subtype | Default HR text |
| --- | --- |
| `cross_training_optional` | Zone 1 to Zone 2 |
| `calibration` | Zone 2 to low Zone 3 |
| `easy_base` | Zone 2 |
| `easy_strides` | Zone 2 with relaxed fast strides |
| `recovery` | Zone 1 to Zone 2 |
| `steady_aerobic` | Upper Zone 2 to Zone 3 |
| `medium_long_easy` | Zone 2 |
| `medium_long_steady` | Zone 2 to Zone 3 |
| `long_easy` | Zone 2 |
| `long_steady_finish` | Zone 2 to Zone 3 |
| `long_mp_blocks` | Zone 2 to Zone 3 |
| `cruise_intervals` | Zone 3 to Zone 4 |
| `continuous_tempo` | Zone 3 to Zone 4 |
| `broken_tempo` | Zone 3 to Zone 4 |
| `mp_steady` | Zone 3 |
| `hm_pace_blocks` | Zone 3 to Zone 4 |
| `vo2_intervals` | Zone 4 |
| `fartlek` | Zone 2 to Zone 4 |
| `hill_strides` | Zone 2 with short fast efforts |
| `hill_repeats` | Zone 3 to Zone 4 |
| `race_day` | Race effort |

Rest and optional strength have no HR target.

## Advanced HR And Power Target Selection

If `advancedTargets` includes HR or power text for the workout's target kind,
the library adds that guidance to instructions and `targetHrZone`.

Target kind by role:

| Role | Target kind |
| --- | --- |
| `recovery` | `recovery` |
| `threshold` | `threshold` |
| `steady` | `steady` |
| `long_steady` | `steady` |
| `interval` | `interval` |
| `race_pace` | `race_pace` |
| `long_race_specific` | `race_pace` |
| `race_day` | `race_pace` |
| `medium_long` in specific/peak | `steady` |
| `medium_long` in other phases | `easy` |
| all other roles | `easy` |

Important export rule:

- HR/power guidance is supplemental text.
- Pace remains the primary structured workout target for Garmin/Intervals
  compatibility.

## Instruction Notes

The library appends practical notes based on context:

| Context | Instruction effect |
| --- | --- |
| Repeat or race-block subtype | Explains warmup, repeats, recoveries, cooldown |
| Sustained subtype | Explains warmup, focused block, cooldown |
| Steady finish subtype | Explains easy running first, steady finish only if stable |
| Low-confidence or not-credible goal | Warns not to use dream pace as default target |
| No flat routes, trail access, or effort bias | Says effort/breathing should guide if terrain makes exact pace unrealistic |
| Weather caution | Says to adjust effort rather than forcing the faster pace range |
| Advanced HR/power targets | Adds optional physiology target text |
| Session duration at least 105 min | Adds fueling practice note |
| Terrain present | Adds suggested terrain label |

## Load-Risk Intensity Buckets

`loadRisk.ts` groups subtypes for weekly intensity summaries.

| Bucket | Subtypes |
| --- | --- |
| `threshold` | `cruise_intervals`, `continuous_tempo`, `broken_tempo` |
| `vo2` | `vo2_intervals`, `hill_repeats` |
| `repetition` | `easy_strides`, `hill_strides`, `fartlek` |
| `moderate` | `steady_aerobic`, `medium_long_steady`, `long_steady_finish`, `long_mp_blocks`, `mp_steady`, `hm_pace_blocks`, `race_day` |
| `easy` | All remaining subtypes |

Intensity contribution:

- Easy bucket contributes 0 hard/moderate/threshold/VO2/repetition km.
- Other buckets contribute the smaller of:
  - total workout distance;
  - work duration converted to km using target pace;
  - or proportional work share if target pace is unavailable.

Hill load:

- `hill_repeats` and `hill_strides`: hill load equals intensity contribution.
- Hilly long runs: hill load equals 30% of workout distance.
- Hilly moderate/hard workouts: hill load is the larger of intensity
  contribution or 25% of workout distance.
- Hilly easy workouts: hill load equals 15% of workout distance.

## Non-Run Prescriptions

| Subtype | Duration | Structured workout | Purpose |
| --- | ---:| --- | --- |
| `rest` | null | null | Recovery and absorption |
| `strength_optional` | 25 min | null | Light durability support |
| `cross_training_optional` | 35 min | null | Low-impact aerobic support |

These rows are optional/supportive. They should not be treated as extra hidden
training stress by a future generator unless that generator explicitly accounts
for them.

## Practical Use In Future v2

The future v2 generator should use this library after it has already made the
training decision.

Recommended decision flow:

1. Build the plan calendar and weekly targets.
2. Decide whether the day is rest, easy, long run, steady, threshold, race
   pace, hill, interval, strength, or cross-training.
3. Pick one internal subtype from this library.
4. Pass clear context:
   - phase;
   - weekly volume;
   - run days per week;
   - target distance;
   - duration cap;
   - paces;
   - terrain;
   - feasibility;
   - advanced HR/power targets.
5. Resolve the prescription.
6. Run weekly intensity/load-risk checks.
7. Persist only DB-safe workout type plus generated text, targets, metadata,
   and structured workout v1.

## Current Limitations

- Active plan generation is disabled, so the library is not currently choosing
  workouts for users.
- Some subtypes were designed during the retired v1 generator work and should
  be reused only when they still fit the revised v2 design.
- `calibration` remains legacy-compatible, not a current mandatory first run.
- Pace formulas are deterministic heuristics, not final coaching science.
- HR and power targets are supplemental and textual; structured exports remain
  pace-primary.
- The library does not decide whether a workout is safe for a specific runner.
  The future v2 generator must make that decision before calling it.

## Test Coverage

Current tests verify:

- Subtypes map to DB-safe workout types, roles, and stress labels.
- Weekly intensity caps are calculated from weekly volume.
- Warmup, cooldown, recovery, work duration, and repeat values scale with
  context.
- Max session duration caps reduce duration and distance.
- Structured workouts are export-safe.
- Structured workouts avoid nested repeats.
- Leaf steps have concrete time or distance durations.
- Pace targets are present in run structured workouts.
- Advanced HR/power guidance does not replace pace-based structured targets.

Recommended checks after workout-library changes:

```bash
npm run typecheck
npm run lint
npm test
git diff --check
```
