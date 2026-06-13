# Plan Generator Logic Reference

Milestone status: active plan generation is paused while the real v2 coaching
algorithm is rebuilt.

This document describes the current generator contracts, what remains active,
what is intentionally disabled, and where the retired v1 logic lives.

For the complete revised input model, see
[`docs/PLAN_INPUTS_REFERENCE.md`](PLAN_INPUTS_REFERENCE.md).

For the reusable workout subtype catalogue and prescription methodology, see
[`docs/WORKOUT_LIBRARY_REFERENCE.md`](WORKOUT_LIBRARY_REFERENCE.md).

## Current Active Status

- `/lib/training/planGenerator.ts` is a public facade.
- `/app/api/training-plans/generate/route.ts` is still present but disabled.
- The disabled route authenticates the user and returns the existing response
  shape with a clear "inputs are being rebuilt" message.
- The route does not create training plans.
- The route does not create planned workouts.
- The route does not call the old v1 generator.
- The route does not consume app workout logs, Strava imports, race goals, or
  profile fields for generation.
- Existing saved plans can still be displayed, logged against, adjusted,
  deleted, and exported where those features already work.

The real v2 coaching algorithm has not been implemented yet.

## Public Generator Facade

File:

```text
lib/training/planGenerator.ts
```

Exports:

```ts
generateTrainingPlan
evaluatePlanGoalAdjustment
buildDefaultTrainingPlanName
```

Current behavior:

- `generateTrainingPlan(profile, raceGoal, options)` delegates to the v2
  skeleton, not to the retired v1 rule engine.
- `evaluatePlanGoalAdjustment(...)` preserves the public contract but returns
  `null` after basic validation because real v2 goal classification is not
  implemented.
- `buildDefaultTrainingPlanName(...)` remains available for compatibility.

## v2 Skeleton

Directory:

```text
lib/training/generatorV2/
```

Purpose:

- Keep the app's plan/workout output contracts compile-safe.
- Provide a tiny deterministic placeholder while the real v2 algorithm is
  designed.
- Avoid using retired v1 readiness, penalty, feasibility, taper, terrain,
  bridge-pace, or aggressiveness logic as active generation behavior.

Skeleton modules:

```text
index.ts
normalizeInputs.ts
estimateCapability.ts
estimateLoadTolerance.ts
classifyGoal.ts
buildWeeklyVolumes.ts
buildLongRuns.ts
assignWorkoutTypes.ts
prescribeWorkoutDetails.ts
safetyPass.ts
explainPlan.ts
types.ts
```

Skeleton behavior:

- Generates one planned workout row per calendar day from plan start through
  race day.
- Uses only DB-safe workout types:
  - `easy`
  - `long_run`
  - `rest`
- Respects running-day, available-day, and long-run-day fields when available.
- Uses simple deterministic day selection.
- Creates structured workout version `1` for run rows when easy pace is
  available and export-safe.
- Omits structured workouts for rest rows.
- Represents race day as a DB-safe `long_run` row with race-day title/purpose.
- Sets training plan metadata:
  - `generator_version = "rule_based_v2_skeleton"`
  - `generated_by = "rule_based_v2_skeleton"`
  - simple assumptions
  - a warning that v2 coaching logic is intentionally unfinished
- Leaves old v1 estimate/readiness metadata as null or shape-compatible
  summaries where needed.

The skeleton is intentionally boring and temporary. It is not the desired
coaching algorithm.

## Retired v1 Generator

File:

```text
lib/training/legacy/planGenerator.legacy.ts
```

Status:

- Preserved for reference and regression tests.
- Not called by the active plan-generation route.
- Not considered the source of truth for future plan generation.

Why it was retired:

- It became too complex.
- It became too conservative.
- It mixed too many safety/readiness/penalty concepts into one large module.
- It relied on old profile/race-goal fields that have now been removed or
  replaced by the Milestone 14 input model.

Legacy behavior that should not be copied blindly:

- Open-ended profile or race notes.
- Manual six-week history fallback fields.
- Aggressiveness fields from the old profile model.
- Old course/weather note interpretation.
- v1 feasibility penalties and target suppression.
- v1 readiness metadata as an active decision source.

Legacy behavior that may still be useful as reference:

- Existing training plan and planned workout output shape.
- Structured workout export safety patterns.
- DB-safe workout type mapping.
- Deterministic test style.
- Some helper logic in `workoutLibrary`, `loadRisk`, `physiology`, and
  structured workout builders. The workout-library catalogue is documented in
  `docs/WORKOUT_LIBRARY_REFERENCE.md`.

## Revised Input Baseline

Milestone 14 rebuilt inputs in blocks:

1. Race goal inputs.
2. Training schedule and availability inputs.
3. Training environment inputs.
4. Optional physiology inputs.
5. Historical race result inputs.
6. Strava raw activity capture.
7. Strava-derived training load metrics.
8. Strava-derived performance metrics.
9. Plan Input Audit.

Current required manual inputs for future-generator readiness:

- Race distance.
- Race date.
- Goal mode.
- Target time only when goal mode is `target_time`.
- At least 3 available running days.
- Desired runs per week.
- Preferred long-run day.
- Weekday max session duration.
- Weekend max session duration.

Current optional but useful inputs:

- Race course profile.
- Race surface.
- Training environment.
- Strength/cross-training availability.
- Threshold pace.
- HR zones.
- Max HR.
- Resting HR.
- Lactate threshold HR.
- VO2max.
- Historical race results.
- Strava raw history.
- Strava training-load snapshot.
- Strava performance snapshot.

Detailed field names, validation rules, formulas, and future use are documented
in `docs/PLAN_INPUTS_REFERENCE.md`.

## Strava Paths

There are now two different Strava paths.

### Manual Logged-Workout Import

Endpoint:

```text
POST /api/strava/import
```

Current behavior:

- Imports the last 56 days.
- Saves valid runs as unlinked `logged_workouts`.
- Sets `race_goal_id`, `training_plan_id`, and `planned_workout_id` to `null`.
- Deduplicates by saved Strava activity identity.
- Does not score workouts.
- Does not evaluate workouts.
- Does not match workouts to planned workouts.
- Does not trigger plan adjustment.
- Does not use app-logged workouts for import decisions.

### Raw Strava History

Endpoints:

```text
POST /api/strava/history/refresh
GET /api/strava/history/status
```

Current behavior:

- Refreshes a fixed 56-day window.
- Includes `Run` and `TrailRun`.
- Excludes `VirtualRun` for raw plan-history capture.
- Fetches summary pages, activity details, and supported streams.
- Persists normalized scalar fields plus raw summary/detail/stream JSON.
- Calculates and saves training-load and performance snapshots after refresh.
- Does not create logged workouts.
- Does not generate plans.

## Plan Input Audit

Endpoint:

```text
GET /api/training-plans/audit
POST /api/training-plans/audit
```

Purpose:

- Combine Blocks 1-8 into one reviewable object.
- Report required-input blockers.
- Report non-blocking warnings and missing data.
- Provide a future-generator input preview.
- Optionally refresh Strava before building the audit.

Readiness statuses:

- `blocked`: required manual inputs are missing or invalid.
- `ready_with_warnings`: required manual inputs are complete, but warnings
  reduce confidence or specificity.
- `ready`: required manual inputs are complete and no warnings exist.

The audit does not create plans, workouts, exports, or generator decisions.

## Active Route Contract

The disabled generation route keeps compatibility with existing callers.

Response shape still includes:

- `success`
- `message`
- `needsConfirmation`
- `needsGoalAdjustmentConfirmation`
- `needsStravaConnection`
- `needsManualHistory`
- `goalAdjustmentSuggestion`
- `plan`
- `workouts`
- `assumptions`
- `warnings`
- `historySummary`

Expected current generation response:

- `success = false`
- `plan = null`
- `workouts = []`
- message explains that plan inputs are being rebuilt

## Database Migration Status

Milestone 14 added or revised migrations for:

- v2 skeleton generator version constraint.
- removal/reset of old open-ended setup fields.
- race-goal inputs.
- schedule inputs.
- training environment inputs.
- optional physiology inputs.
- historical race results.
- removal of race-result notes.
- Strava raw activity capture.
- Strava training-load snapshots.
- Strava performance snapshots.

Plan Input Audit itself has no table. It is derived on demand.

## Current Tests

Important test areas:

- v2 skeleton output contract.
- retired v1 reference tests.
- disabled generation route.
- race-goal validation.
- schedule validation.
- environment validation.
- physiology validation.
- historical race result validation.
- Strava raw-history refresh.
- Strava training-load metrics.
- Strava performance metrics.
- Strava snapshot persistence.
- Plan Input Audit.
- structured workout helpers.
- Garmin/Intervals/export compatibility where not affected by disabled
  generation.

Recommended checks after generator/input changes:

```bash
npm run typecheck
npm run lint
npm test
git diff --check
```

## Future v2 Generator Direction

The next generator should:

- Consume the revised structured input model intentionally.
- Use the Plan Input Audit preview as a practical starting point.
- Stay deterministic and rule-based.
- Keep logic readable and modular.
- Preserve existing `training_plans`, `planned_workouts`, structured workout,
  Garmin, Intervals.icu, manual logging, deletion, and adjustment contracts.
- Avoid reintroducing open-ended notes unless they have a clear deterministic
  plan impact.
- Avoid treating fastest Strava segments as max efforts without objective
  support.
- Use Strava load/performance snapshots as evidence, not as unquestioned truth.
- Explain assumptions, warnings, and decisions clearly.

The real v2 algorithm should be implemented in small blocks rather than by
reviving or lightly editing the retired v1 generator.
