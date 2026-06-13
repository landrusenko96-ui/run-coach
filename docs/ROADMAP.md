# Run.B*tch.app Roadmap

**Project source document**  
**Working app concept:** personal marathon preparation app that dynamically adjusts the training plan based on user performance.  
**Primary user:** beginner builder using Codex, GitHub, Vercel, ChatGPT Plus, Perplexity Pro, and free-tier services.  
**Primary goal:** build a useful personal side project, not an enterprise product.

---

## 1. Strategic Direction

The correct strategy is not to build the full Run.B*tch.app vision immediately. The first build should be a narrow but functional adaptive training system:

1. user profile;
2. race goal;
3. rule-based training plan generation;
4. structured planned workouts;
5. workout logging;
6. workout scoring;
7. plan adjustment;
8. dashboard;
9. Intervals.icu planned-workout publishing;
10. Strava import.

The app should prove the core loop before adding social features, avatars,
routes, Spotify, global marathon databases, or public direct Garmin API
integration. The MVP should publish planned workouts through Intervals.icu so
they can sync onward to Garmin Connect and the Garmin Forerunner 265. The
private Direct Garmin bridge is now available as a secondary export path when
Intervals.icu does not preserve workout targets well enough.

**Core product loop:**

```text
User profile -> Race goal -> Plan generation -> Intervals.icu workout publishing -> Workout completion -> Workout evaluation -> Plan adjustment -> Updated next workouts
```

Everything else is secondary until this loop works reliably.

### Current implementation snapshot - June 2026

The private MVP has auth, saved plans, workout logging/scoring, dashboard,
exports, Strava connection/import/webhooks, and the private Garmin bridge. The
plan-input model was reset and rebuilt in Milestone 14. Active plan generation
is intentionally disabled while the real v2 generator is designed.

Currently built:

- Supabase email OTP auth with user-owned RLS policies from Milestone 9.5.
- Trusted first-time users can create accounts through OTP login.
- Revised race-goal, schedule, training-environment, optional physiology, and
  historical race-result inputs.
- Plan Input Audit for readiness, blockers, warnings, missing data, and a
  future-generator preview.
- Retired v1 generator preserved as legacy reference tests and a v2 skeleton
  kept in the repo, but active plan creation is disabled.
- Manual workout logging, workout scoring, adaptive plan adjustment, dashboard
  readiness/status, and plan deletion remain available for existing plans.
- Intervals.icu planned-workout export as the primary supported public-style
  export path and fallback.
- Private hosted Direct Garmin bridge as a secondary path for workouts that
  need reliable Garmin pace targets.
- Manual Strava import of the last 56 days as unlinked logged workouts.
- Profile-page Strava History refresh for raw 56-day Run/TrailRun history,
  training-load snapshots, and performance snapshots.
- Strava webhook intake, storage, automatic inline processing, and manual
  pending-event processing fallback.
- Production deployment documentation and smoke-test checklists for Vercel,
  Supabase, Strava, Intervals.icu, and private Garmin.
- Hosted Direct Garmin production infrastructure on an Oracle Cloud Ubuntu VPS
  behind Cloudflare Tunnel and Cloudflare Access at
  `https://garmin-bridge.runbitchapp.com`.

Current non-goals:

- Do not deploy the Garmin bridge to Vercel or as a public unauthenticated service.
- Do not add official/public Garmin API integration until explicitly decided.
- Do not turn the private single-session Garmin bridge into multi-user Garmin
  account support until per-user session isolation is designed.
- Do not add gear tracking, nutrition, race directory, payments, admin
  dashboard, background workers, or AI coach chat in the production-readiness
  milestone.

---

## 2. Feasibility Assessment

### 2.1 Clearly feasible for the first build

| Feature | Feasible now? | Notes |
|---|---:|---|
| User login with username/password | Yes | Use Supabase Auth or custom auth. Supabase is recommended. |
| User profile/questionnaire | Yes | Revised structured schedule, environment, physiology, historical-result, and Strava history sections are built. |
| Marathon/half-marathon goal setup | Yes | Revised manual race-goal form is built with no open-ended notes. |
| Plan generation | Paused | Active generation is disabled while the real v2 algorithm is rebuilt from the revised inputs. |
| Calibration workout | Legacy support only | The old calibration workout type still exists for scoring/export compatibility, but new initial plans no longer force a calibration run first. |
| Workout calendar/list | Yes | Store generated workouts in database. |
| Intervals.icu planned-workout publishing | Yes | Use Intervals.icu as the first device-sync bridge to Garmin Connect and the Forerunner 265. |
| Manual workout logging | Yes | Build before Strava. |
| Strava import | Yes | Use Strava OAuth and API. Start with manual refresh. |
| Avoid duplicate imports | Yes | Store Strava activity ID and reject duplicates. |
| Post-workout feedback | Yes | Start rule-based, then AI-assisted. |
| Dynamic plan adjustment | Yes | Must be based on explicit adjustment rules. |
| Progress dashboard | Yes | Workouts completed, missed, compliance, projected time. |
| Shoe mileage tracking | Yes | Easy after activity import exists. |

### 2.2 Possible but not first-version friendly

| Feature | Feasible? | Why postpone |
|---|---:|---|
| Official/public Direct Garmin workout push | Maybe, but hard | Garmin Training API access may require developer program approval. Use Intervals.icu first. The private bridge remains personal, single-session, and unofficial. |
| Garmin direct activity import | Maybe, but hard | Strava is the simpler bridge from Garmin Connect. |
| Global marathon database with prices | Partly | Dates are findable; prices, participants, and course metadata are inconsistent. |
| Route generation | Hard | Requires maps, routing, and elevation data. Usually API-dependent. |
| Weather-based race pacing | Medium | Requires weather API and forecast logic. |
| Spotify integration | Medium | OAuth complexity with low core value. |
| AI coach chat | Medium | Useful later, but depends on stable internal data. |
| 3D avatar | Hard | Separate product inside the product. Postpone. |
| Real gear images | Medium/hard | Product-image sourcing and rights are messy. Manual upload is safer. |
| Gear price-drop alerts | Hard | Web scraping retailers is fragile and may violate terms. |

---

## 3. Recommended Technical Stack

| Layer | Recommendation | Reason |
|---|---|---|
| App framework | Next.js | Works well with Vercel and full-stack web apps. |
| Language | TypeScript | Safer than plain JavaScript for a beginner using AI coding. |
| Hosting | Vercel Hobby | Free and simple for a personal web app. |
| Database | Supabase Postgres | Free tier, real SQL database, easy auth/storage/API. |
| Auth | Supabase Auth | Do not build password security manually at first. |
| Styling | Tailwind CSS + shadcn/ui | Minimal, easy to change later. |
| Charts | Recharts | Simple dashboard charts. |
| Repository | GitHub | Version control and Vercel deployment. |
| Planned-workout publishing | Intervals.icu API | First bridge from generated workouts to Garmin Connect and the Forerunner 265. |
| Activity API | Strava | Best bridge from Garmin to the app. |
| Background jobs | Avoid initially | Use manual refresh buttons first. |

### 3.1 Avoid early

Do not start with React Native, mobile app stores, Docker, AWS, custom servers, Kubernetes, Firebase Functions, Garmin API, paid map APIs, or complex background workers.

---

## 4. First MVP Definition

The first MVP is a private web app that can:

1. create a user profile;
2. enter a marathon or half-marathon goal;
3. generate a 12-20 week training plan;
4. generate structured workout documents for planned runs;
5. push planned run workouts to Intervals.icu so Intervals.icu can sync them to Garmin Connect and the Forerunner 265;
6. log workouts manually;
7. score workouts;
8. adjust future workouts;
9. show progress and a projected finish-time range.

### 4.1 Excluded from MVP

Do not include yet:

- avatar;
- Spotify;
- race marketplace;
- route generation;
- official/public direct Garmin API integration;
- gear rewards;
- social sharing;
- price tracking;
- full AI coach chat;
- global race database.

---

## 5. Project Setup Roadmap

### Phase 1 - Project foundation

**Goal:** create an empty but deployable web app.

**Tools:** GitHub, Vercel, Next.js, TypeScript, Tailwind, shadcn/ui.

**Codex prompt:**

```text
Create a new Next.js app called run-coach using TypeScript, App Router, Tailwind CSS, and shadcn/ui.
Set up a clean minimal layout with pages for Dashboard, Profile, Goal, Plan, Workouts, and Settings.
Do not add complex styling.
Use a simple modular folder structure and include a README explaining how to run the app locally.
```

**Checkpoint:**

- app runs locally;
- GitHub repo exists;
- Vercel deployment works;
- simple page edits appear online.

---

### Phase 2 - Database and architecture

**Goal:** add persistent data and keep the training engine separate from UI.

**Recommended tables:**

```text
users
profiles
race_goals
training_plans
planned_workouts
logged_workouts
workout_evaluations
plan_adjustments
intervals_connections
intervals_workout_syncs
strava_connections
strava_activities
gear_items
gear_usage
```

**Recommended folder structure:**

```text
/app
/components
/lib
  /training
    planGenerator.ts
    workoutScoring.ts
    planAdjustment.ts
    racePrediction.ts
  /intervals
    client.ts
    workoutDocuments.ts
    publishWorkouts.ts
  /strava
    client.ts
    importActivities.ts
  /db
    types.ts
```

**Codex prompt:**

```text
Add Supabase to the project.
Create SQL migrations for profiles, race_goals, training_plans, planned_workouts, logged_workouts, workout_evaluations, and plan_adjustments.
Use TypeScript types for all database entities.
Keep training logic separate from UI in /lib/training.
Add a simple seed script with one demo user profile and one marathon goal.
```

**Checkpoint:**

- tables exist in Supabase;
- app can read/write profile data;
- training logic is not hardcoded inside React components.

---

### Phase 3 - User profile

**Goal:** collect the minimum useful runner data without overbuilding.

**High-value fields:**

```text
username
age or date of birth
sex
height
weight
current weekly mileage
longest recent run
recent race result
easy pace
threshold pace
max heart rate, if known
resting heart rate, if known
available training days
preferred long run day
injury status
terrain availability
training aggressiveness
```

**Optional later:**

```text
VO2 max
bloodwork
hormonal issues
sleep
stress
nutrition preferences
shoe rotation
```

**Codex prompt:**

```text
Build the Profile page.
Create a small multi-section form for structured runner inputs only.
Avoid open-ended notes unless a later decision gives the field a deterministic
plan-generation use.
Store profile data in Supabase.
Include schedule, training environment, optional physiology, historical race
results, Strava History, and Plan Input Audit sections.
```

**Checkpoint:**

- profile saves;
- profile reloads correctly;
- incomplete profile still works.

---

### Phase 4 - Race goal setup

**Goal:** allow one active goal.

**Fields:**

```text
race date
distance: marathon or half-marathon
goal mode: finish or target time
target finish time only when goal mode is target time
course profile: flat, rolling, hilly, unknown
race surface: road, trail, mixed, unknown
```

**Codex prompt:**

```text
Build the Race Goal page.
Allow the user to create one active race goal.
Support marathon and half marathon only.
Fields: race date, distance, goal mode, optional target finish time, course
profile, race surface.
Do not collect race name, target priority, course notes, or weather notes in
the revised input model.
Show weeks remaining until race.
Store in Supabase.
```

**Checkpoint:**

- one active race goal can be created and edited;
- app calculates weeks until race;
- app handles unrealistic goals gently.

---

## 6. Training Engine Roadmap

### Phase 5 - Plan generator v1

**Important decision:** do not use AI as the core plan generator at first. Use deterministic rules so the app is debuggable.

**Inputs:**

```text
race distance
race date
target time
current weekly mileage
recent long run
available days
training aggressiveness
terrain availability
recent race result or estimated fitness
```

**Outputs:**

```text
week number
workout date
workout type
distance
intensity
pace target
heart rate target optional
terrain suggestion
purpose
structured workout document for device sync
```

**Workout types v1:**

```text
easy
long_run
tempo
interval
marathon_pace
recovery
rest
strength_optional
calibration
cross_training
```

**Plan rules:**

- new initial plans no longer force a calibration workout first;
- long run once per week;
- one quality workout per week at first;
- later two quality workouts only if profile supports it;
- recovery weeks every 3-4 weeks;
- taper in final 2-3 weeks;
- weekly mileage should not jump too aggressively;
- unavailable terrain should not be prescribed;
- missed workouts should not be stacked later.

**Codex prompt:**

```text
Implement /lib/training/planGenerator.ts.
Create a deterministic marathon/half-marathon plan generator.
Inputs: runner profile and race goal.
Outputs: planned_workouts for each week until race.
Rules:
- New initial plans should start with a normal scheduled workout, not a forced calibration run.
- Include easy runs, long runs, tempo, intervals, marathon pace, recovery, rest, and optional strength.
- Respect available training days and terrain availability.
- Include recovery weeks every 4th week.
- Include taper in final 2-3 weeks.
- Avoid increasing weekly running volume too aggressively.
- Store generated workouts in Supabase.
- Store a structured workout document for each planned run, not only freeform instructions.
- Use document steps that can map to Intervals.icu and Garmin: warmup, work steps, recoveries, cooldown, repeats, duration or distance targets, pace ranges, and optional HR zones.
Add unit tests for plan generation and workout document generation.
```

**Checkpoint:**

- plan generates without crashing;
- workouts appear on a calendar/list;
- every workout has purpose and target;
- planned run workouts have structured documents ready for Intervals.icu publishing;
- plan looks reasonable when inspected manually.

**Current status:**

The original v1 generator was retired after becoming too complex and too
conservative. Active plan generation is disabled while the real v2 generator is
rebuilt from the revised structured inputs. The v2 skeleton and legacy v1
reference tests remain in the repo. See `docs/PLAN_GENERATOR_LOGIC.md` for the
current generator contract and `docs/PLAN_INPUTS_REFERENCE.md` for the input
model.

---

### Phase 6 - Calibration workout

**Status: legacy/postponed**

Calibration was part of the original roadmap, but new initial plans no longer
force the first workout to be a calibration run. Active plan generation is
currently disabled; future v2 calibration work should be explicitly designed
against the revised input model rather than restored from v1.

The `calibration` workout type and export/scoring support remain in the code so
older data and tests stay compatible. A future calibration feature can be
reintroduced only if it has a clearer role in the adaptive adjustment loop.

**Original calibration workout idea:**

```text
10 min easy warmup
20 min steady hard effort
10 min cooldown
```

This can estimate threshold pace from the 20-minute segment. A 5 km time trial is possible later but is more stressful.

**Codex prompt:**

```text
Add calibration workout logic.
The first generated workout should be a calibration run:
10 min easy warmup, 20 min steady hard effort, 10 min cooldown.
After the workout is logged, estimate threshold pace and update training paces.
If heart rate is available, store average HR for calibration segment.
Show explanation of how calibration affects the plan.
```

**Checkpoint:**

- legacy calibration rows can still be scored/exported safely;
- new generated initial plans do not force calibration first;
- future calibration work should be designed as part of the adjustment loop,
  not as a required first workout.

---

### Phase 7 - Manual workout logging

**Fields:**

```text
date
distance
duration
average pace
average heart rate optional
max heart rate optional
cadence optional
elevation gain optional
RPE: 1-10
notes
linked planned workout
```

**Codex prompt:**

```text
Build manual workout logging.
Allow user to log a run and link it to a planned workout.
Calculate pace from distance and duration.
Store logged_workouts.
Show planned vs actual comparison for distance, duration, and pace.
Only support run and treadmill run types for now.
```

**Checkpoint:**

- workout can be logged manually;
- workout links to planned workout;
- dashboard shows completed workouts.

---

### Phase 8 - Workout scoring

**Scoring categories:**

| Score | Meaning |
|---|---|
| Completion | Did the user do the prescribed workout? |
| Pace accuracy | Did the user hit the target pace range? |
| Effort control | Was HR/RPE appropriate? |
| Distance accuracy | Was intended distance completed? |
| Consistency | Was this aligned with recent training? |
| Training value | Did this move the plan forward? |
| Risk flag | Did this look too hard, too fast, or risky? |

**Example output:**

```text
Overall: 82/100
Pace accuracy: 76
Distance completion: 95
Effort control: 70
Training value: 88
Risk: medium
```

**Codex prompt:**

```text
Implement /lib/training/workoutScoring.ts.
Given a planned workout and logged workout, calculate:
overall_score, pace_accuracy, distance_completion, effort_control, training_value, risk_level.
Use transparent rule-based formulas.
Handle missing HR and cadence gracefully.
Store result in workout_evaluations.
Show scoring breakdown in the workout detail page.
Add tests.
```

**Checkpoint:**

- every logged workout gets a score;
- missing HR does not break scoring;
- score is explainable.

---

### Phase 9 - Plan adjustment logic

**Trigger conditions:**

```text
missed workout
workout completed much harder than expected
workout completed much easier than expected
pace improving over several workouts
heart rate unusually high
long run missed
injury/pain flag
fatigue trend
```

**Adjustment types:**

```text
shift workout date
reduce next workout intensity
replace workout with recovery run
increase paces slightly
decrease paces slightly
reduce weekly mileage
add rest day
keep plan unchanged
```

**Hard rule:** never compensate for missed training by doubling intensity.

**Codex prompt:**

```text
Implement /lib/training/planAdjustment.ts.
After each logged workout, evaluate whether the future plan should change.
Adjustment rules:
- If workout was missed, do not stack it on the next day.
- If effort was too high, reduce next quality workout or convert to easy run.
- If 3 recent workouts were easier than expected, slightly update training paces.
- If long run was missed, adjust future long run progression conservatively.
- If risk is high, add recovery recommendation.
- Save every adjustment to plan_adjustments with reason and before/after values.
Do not rewrite completed workouts.
Add tests for common scenarios.
```

**Checkpoint:**

- app adjusts future workouts only;
- every adjustment has a visible reason;
- adjustment history can be inspected.

---

### Phase 10 - Progress dashboard

**Dashboard v1:**

```text
Race countdown
Current projected finish time range
Plan completion %
Workouts completed
Workouts missed
Weekly mileage trend
Long run progression
Recent workout scores
Current training paces
Next 7 days
```

**Projected finish time:** show a range, not false precision.

Example:

```text
Current marathon estimate: 3:48-3:58
Confidence: medium
```

**Codex prompt:**

```text
Build Dashboard page.
Show race countdown, completion rate, missed workouts, weekly mileage, long run progression, recent workout scores, current training paces, next 7 days, and projected finish time range.
Implement /lib/training/racePrediction.ts.
Prediction should return a range and confidence level, not a single false-precision number.
```

**Checkpoint:**

- dashboard answers “Where am I right now?”;
- projected time updates after workouts;
- missed workouts affect projection.

---

## 7. Integrations Roadmap

### Phase 11 - Intervals.icu planned-workout publishing

Use Intervals.icu as the MVP bridge from generated planned workouts to Garmin Connect and the Garmin Forerunner 265. Do not use the direct Garmin API for MVP.

**Required flow:**

1. User stores Intervals.icu athlete/API credentials in server-only environment variables for the private MVP.
2. User enables Intervals.icu planned-workout upload to Garmin Connect in Intervals.icu settings.
3. App generates structured workout documents for future planned run workouts.
4. App converts each planned run into an Intervals.icu calendar workout payload.
5. App uses a stable `external_id` based on the local planned workout ID.
6. App upserts future workouts to `POST /api/v1/athlete/0/events/bulk?upsert=true`.
7. Intervals.icu syncs eligible planned workouts to Garmin Connect.
8. Garmin Connect syncs the workout to the Forerunner 265.
9. App records sync status and any Intervals.icu event IDs for later troubleshooting.

**Compatibility rules:**

- publish only Run workouts in the MVP;
- skip rest days or publish them as Intervals.icu notes, not Garmin workouts;
- avoid RPE-only targets as the primary Garmin target;
- use pace or HR target ranges instead of exact single-value targets;
- keep Garmin workout step count conservative by using repeat blocks instead of many individual steps;
- never rewrite completed workouts during sync updates.

**Codex prompt:**

```text
Add Intervals.icu planned-workout publishing.
Create /lib/intervals/client.ts, /lib/intervals/workoutDocuments.ts, and /lib/intervals/publishWorkouts.ts.
Create intervals_connections and intervals_workout_syncs tables if needed.
Use server-only environment variables for the private MVP Intervals.icu athlete/API credentials.
Generate structured workout documents for generated run workouts, including easy, long run, tempo, interval, marathon-pace, recovery, and legacy calibration rows.
Build Intervals.icu calendar event payloads with category WORKOUT, type Run, name, start_date_local, stable external_id, and structured description or supported workout file payload.
Upsert future planned run workouts to Intervals.icu.
Record sync status, Intervals.icu event ID, last synced time, and errors.
Do not call Garmin APIs directly.
Do not publish rest days as Garmin workouts.
Add unit tests for workout document generation and payload generation.
```

**Checkpoint:**

- one generated run workout appears in Intervals.icu;
- the same workout syncs to Garmin Connect;
- the workout reaches the Forerunner 265 training calendar or workout list;
- sync can be repeated without creating duplicates;
- sync errors are visible enough to troubleshoot.

**Future expansion:**

If the app grows beyond personal use, replace the personal API-key setup with Intervals.icu OAuth using `CALENDAR:WRITE`. Other watch brands should be added behind the same structured workout document layer.

**References for later implementation:**

- Intervals.icu Open API: https://www.intervals.icu/features/open-api/
- Uploading planned workouts to Intervals.icu: https://forum.intervals.icu/t/uploading-planned-workouts-to-intervals-icu/63624
- Intervals.icu OAuth support: https://forum.intervals.icu/t/intervals-icu-oauth-support/2759
- Intervals.icu planned workouts to Garmin Connect: https://forum.intervals.icu/t/upload-planned-workouts-to-garmin-connect/1521
- Garmin Forerunner 265 workouts manual: https://www8.garmin.com/manuals/webhelp/GUID-F41EAFB3-6CC9-42DE-9C6C-9E358DBB0671/EN-GB/GUID-54A017B7-95D1-4C96-A39F-AEA91B7ACE29.html

---

### Phase 12 - Strava integration

Start with manual refresh, not webhooks.

**Required flow:**

1. User clicks “Connect Strava.”
2. OAuth authorization happens.
3. App stores access token and refresh token securely.
4. User clicks “Import latest activity.”
5. App fetches recent Strava activities.
6. App filters only runs.
7. App ignores duplicates using Strava activity ID.
8. App maps activity to planned workout by date/proximity.
9. App creates logged workout.
10. App scores workout.
11. App adjusts plan if needed.

**Codex prompt:**

```text
Add Strava OAuth integration.
Create strava_connections table for access token, refresh token, expiry, athlete id.
Create strava_activities table storing Strava activity ID and imported metadata.
Build Settings > Connect Strava.
Build Workouts > Import latest Strava run button.
On import:
- fetch recent activities
- filter only Run, TrailRun if desired, Treadmill/VirtualRun if available
- skip duplicates by Strava activity ID
- map to nearest planned workout by date
- create logged_workout
- run workoutScoring
- run planAdjustment
Do not import cycling, swimming, strength, walking, or other activities.
```

**Checkpoint:**

- Strava connects;
- one real run imports;
- duplicate import is prevented;
- imported run affects dashboard.

---

### Phase 13 - Strava webhooks

Only add after manual refresh works.

Current app status: Strava webhook intake, event storage, inline processing,
and manual pending-event processing fallback are built. Manual Strava import
remains available as the fallback.

**Codex prompt:**

```text
Add Strava webhook endpoint.
Implement subscription verification and event handling.
When a new activity event arrives, fetch the activity using stored Strava credentials, import only if it is a run, skip duplicates, score it, and adjust plan.
Keep the manual refresh button as a fallback.
```

**Checkpoint:**

- new Strava activity can arrive without pressing refresh;
- manual refresh still works;
- webhook errors are logged.

---

### Phase 14 - Garmin workout export helper

Keep this as a fallback if Intervals.icu to Garmin sync is unavailable or a
workout type does not transfer correctly. Official direct Garmin workout
publishing may still be difficult because Garmin Training API access may require
developer approval. The separate private Garmin bridge in Milestone 6C and
Milestone 11B is a personal-use workaround, not an official public Garmin
integration.

**Practical workaround:**

1. show workout clearly in the app;
2. format workout steps for easy Garmin Connect recreation;
3. optionally generate text export;
4. keep official direct Garmin API integration for much later.

**Codex prompt:**

```text
Add Garmin workout export helper.
For each planned workout, show structured workout steps:
warmup, intervals, recoveries, cooldown.
Format them in a way that is easy to manually recreate in Garmin Connect.
Do not attempt official direct Garmin API integration yet.
```

---

### Milestone 6C — Direct Garmin Bridge, Private Secondary Path

**Purpose:**

Test whether the app can publish structured workouts directly to Garmin Connect using a private Python bridge and unofficial Garmin Connect APIs, with pace targets preserved on Garmin watch.

**Status:**

Private secondary export path. Intervals.icu remains the primary supported
public-style export path and fallback. New-login authentication moved forward
with `python-garminconnect==0.3.3` after the Garth path failed for new login.

Manual validation on 2026-05-13 confirmed one simple pace-targeted running workout uploaded through the local bridge appeared on the Forerunner with pace targets visible on the watch.

Hosted production deployment is complete as of 2026-05-26. The production
bridge runs on an Oracle Cloud Ubuntu VPS, binds only to `127.0.0.1:8765`, is
exposed through Cloudflare Tunnel at `https://garmin-bridge.runbitchapp.com`,
is protected by Cloudflare Access Service Auth, and still requires
`X-Garmin-Bridge-Key`. This was infrastructure-only work; the app code path,
UI, plan generation, and product behavior did not change.

The app now has a private Direct Garmin workflow for personal use:

- Settings page troubleshooting status for the bridge.
- Single-workout preview and publish UI.
- Plan-page bulk preview and sequential publish for the next 7 or 14 days.
- Bulk maintenance for stale-update and selected delete workflows.
- Plan deletion choices for app-only deletion or explicit future Garmin cleanup.
- Server-side bridge client that keeps `GARMIN_BRIDGE_API_KEY` out of the browser.
- Hosted private bridge calls through Cloudflare Access Service Auth.
- Export history in `workout_exports`.
- Duplicate, stale, partial, update, and local deleted-status guardrails.

**Architecture:**

```text
Local: Next.js app → local Python FastAPI bridge bound to 127.0.0.1 → Garmin Connect internal API via python-garminconnect → Garmin watch

Hosted private: Vercel Next.js server route → Cloudflare Access HTTPS hostname at https://garmin-bridge.runbitchapp.com → Cloudflare Tunnel → Python FastAPI bridge bound to 127.0.0.1 on Oracle Cloud VPS → Garmin Connect internal API via python-garminconnect → Garmin watch
```

**Success criteria:**

- Local Python service authenticates with Garmin using saved token.
- App can send one structured planned workout to the local bridge.
- Local bridge creates a Garmin structured workout.
- Local bridge schedules it to Garmin calendar.
- Workout appears in Garmin Connect and on Forerunner.
- Pace targets appear correctly on watch.
- App stores Garmin export status and Garmin workout ID if available.
- Failure states are explicit; no silent success.

**Current supported workflow:**

- Start the local bridge on `127.0.0.1`, or use the private hosted bridge behind Cloudflare Tunnel and Cloudflare Access.
- Authenticate Garmin once through the bridge terminal.
- Configure the Next.js app with server-only `GARMIN_BRIDGE_URL` and `GARMIN_BRIDGE_API_KEY`. Hosted production also needs server-only Cloudflare Access service-token env vars.
- Use Settings to check bridge configuration, reachability, auth status, client version, and safe errors.
- Preview a planned run before publishing to confirm step count and pace target count.
- Publish a single planned workout directly to Garmin.
- Bulk publish eligible active-plan workouts for the next 7 or 14 days sequentially.
- Update stale Garmin exports manually so the old Garmin workout is removed or unscheduled before the current app version is published.
- Delete selected future Garmin exports manually.
- During plan deletion, choose app-only deletion or explicit best-effort cleanup of future Garmin exports.
- Store every real publish attempt in `workout_exports`.

**Supported workout shapes:**

- Run workouts only.
- Time-based and distance-based executable steps.
- Pace targets in `sec_per_km`.
- One-level repeat blocks for interval workouts.
- Warmup, work, recovery, cooldown, and rest step types.

Unsupported cases fail before Garmin is called when possible.

**Validated checkpoint:**

- Test workout: Run Coach Garmin Pace Test May 13.
- Garmin workout ID: 1566821421.
- Garmin schedule ID: 1648396171.
- Watch verification: pace target appeared on Forerunner; it was not shown as `No Target`.

Hosted production validation also passed after deployment:

- production Garmin status and publish work from the Vercel app;
- Garmin pace targets appear correctly;
- Intervals.icu export remains available as fallback;
- manual logging, workout scoring, adaptive adjustment, dashboard/readiness,
  workout deletion, Strava manual import, Strava webhooks, and manual webhook
  fallback smoke tests passed.

**Constraints:**

- Personal use only.
- Unofficial Garmin API; can break without notice.
- The bridge must stay private: local development binds to `127.0.0.1`; hosted production uses a VPS bridge bound to `127.0.0.1` behind Cloudflare Tunnel and Cloudflare Access.
- Do not deploy the Python bridge to Vercel or expose a public unauthenticated bridge.
- Do not store Garmin password in Supabase or Next.js.
- Do not store Garmin tokens, cookies, session files, request headers, response headers, Cloudflare Access credentials, or full Garmin responses in Supabase or Next.js.
- Keep Intervals.icu fallback.
- Manual Garmin deletion and stale-export update are available.
- Known limitation: automatic Garmin deletion/update is not built. Garmin cleanup happens only after a direct user action or an explicit plan-deletion cleanup choice.
- Already synced workouts are skipped by default to avoid Garmin clutter.
- Failed Direct Garmin exports can be retried only when no Garmin workout ID was created.
- Stale and partial Direct Garmin exports are not republished into duplicate Garmin workouts; use update or delete maintenance instead.
- If the app changes a future planned workout after Direct Garmin export, the export should be marked stale: `Changed after Garmin export — update if needed`.

### Milestone 11B — Hosted Private Garmin Bridge Production Deployment

**Status:** Complete.

Milestone 11B moved the already-built Direct Garmin server path from local-only
testing to private hosted infrastructure:

- Oracle Cloud Ubuntu VPS runs the bridge as `runcoach-garmin-bridge`.
- The service user is `garmin-bridge`; SSH/admin user is `ubuntu`.
- The bridge binds only to `127.0.0.1:8765`.
- UFW is active with only OpenSSH allowed inbound; port `8765` is not publicly
  open.
- Cloudflare Tunnel runs as `cloudflared` and exposes
  `https://garmin-bridge.runbitchapp.com`.
- Cloudflare Access Service Auth protects the hostname.
- The bridge still requires `X-Garmin-Bridge-Key`.
- Vercel stores the bridge URL, bridge key, Cloudflare Access client ID, and
  Cloudflare Access client secret as server-only environment variables.
- Browser code never calls the bridge directly.
- Garmin session files live only on the VPS at
  `/var/lib/run-coach-garmin/.garminconnect`.

This milestone did not change app UI, plan generation, database schema, or
GitHub-hosted app functionality. It was production infrastructure deployment
and documentation work.

**Next Garmin-related work:**

- operational hardening, monitoring, and key/token rotation practice;
- future per-user Garmin session isolation if the app moves beyond private use.

The next Garmin step is not plan generation work and is not public Garmin OAuth
until a separate architecture is explicitly designed.

---

## 8. Post-MVP Feature Roadmap

### Phase 15 - Gear tracking

**Fields:**

```text
shoe name
brand
model
color
size
purchase date
purchase price
starting mileage
retired yes/no
image upload optional
```

**Codex prompt:**

```text
Build gear tracking.
Create gear_items and gear_usage.
Allow user to add shoes with brand, model, color, size, purchase price, starting mileage, and optional image upload.
Allow each logged run to be assigned to shoes.
Calculate total mileage per shoe.
Show warnings at 300 km, 500 km, 700 km, and custom threshold.
```

---

### Phase 16 - AI-generated workout feedback

**Correct architecture:**

```text
Rule-based scoring -> structured metrics -> AI writes human-readable feedback
```

AI should explain the evaluation. AI should not be the only evaluator.

**Codex prompt:**

```text
Add AI-generated workout feedback.
Input should be structured workout evaluation data, not raw vague text only.
AI should generate:
- what went well
- what did not go well
- what this means for the plan
- what to focus on next workout
Keep tone direct, slightly irreverent, but not unsafe or abusive.
Fallback to rule-based template if AI call fails.
```

Cost note: ChatGPT Plus does not automatically make OpenAI API calls free. To avoid extra costs, begin by generating a structured “coach brief” that can be manually pasted into ChatGPT.

---

### Phase 17 - Trainer chat

Build only after the app has enough internal data.

**Chat scope:**

```text
current plan
past workouts
next workout
nutrition basics
route ideas
race preparation
recovery suggestions
gear usage
```

First version can be a “Coach Brief” page instead of a real chat.

**Coach Brief should include:**

```text
User profile
Race goal
Current plan status
Recent workouts
Specific question
```

---

### Phase 18 - Race directory

Start curated, not global.

**Fields:**

```text
race name
city
country
date
distance
website
elevation notes
typical participants
registration price optional
source URL
last checked date
```

**Codex prompt:**

```text
Add race directory.
Create races table with race name, city, country, date, distance, website, elevation notes, participant estimate, registration price, source URL, last checked date.
Allow user to select from race directory or enter custom race manually.
Seed with a small curated list.
```

---

### Phase 19 - Nutrition and fueling

Start rule-based.

**Inputs:**

```text
workout duration
intensity
temperature optional
user weight optional
time of day
```

**Outputs:**

```text
pre-run meal suggestion
during-run carbs/gels
hydration note
post-run protein/carbs timing
```

**Codex prompt:**

```text
Add fueling suggestions per workout.
Use workout duration and intensity.
For short easy runs, suggest minimal fueling.
For long runs over 90 minutes, suggest carbs during run.
Show pre-run, during-run, and post-run suggestions.
Keep advice general and non-medical.
```

---

### Phase 20 - Social sharing

Start simple.

**First version:**

```text
Generate share card as image
Workout summary
Workout score
One short feedback line
No Strava map yet
```

**Codex prompt:**

```text
Add share card generator.
Create a simple visual card for a completed workout with distance, duration, pace, workout score, and one feedback sentence.
Allow download as PNG.
Do not include Strava map yet.
```

---

### Phase 21 - Runner score

Do not start by comparing every user directly to the marathon world record. It can be fun, but it is easy to make misleading.

Better v1:

```text
Runner Score = weighted score across endurance, speed, consistency, durability, execution, and progression.
```

**Subscores:**

```text
endurance
speed
consistency
execution
progression
durability
```

**Codex prompt:**

```text
Implement runner score.
Use logged workout history and profile data.
Subscores:
- endurance
- speed
- consistency
- execution
- progression
- durability
Each score should be 0-100 with transparent formula.
Do not let the user manually edit scores.
Show score history over time.
```

---

### Phase 22 - Avatar and rewards

Treat this as a separate product layer. Do not build it until the training app works.

Simple version first:

```text
2D avatar
clothing slots: shoes, top, shorts, hat, glasses
rarity classes
random drops after completed workouts
challenge-based unlocks
```

**Codex prompt:**

```text
Add simple 2D avatar reward system.
Create cosmetic_items and user_cosmetics.
Slots: shoes, top, shorts, hat, glasses.
Add rarity: common, uncommon, rare, epic, legendary.
After a completed workout, award a random cosmetic based on weighted probability.
Add challenge-based guaranteed unlocks.
Use placeholder items only.
```

---

## 9. What to Ask Codex vs ChatGPT vs Perplexity

### Ask Codex when code needs to change

Examples:

```text
Implement this table.
Build this page.
Fix this bug.
Refactor this file.
Add tests.
Connect this API.
Explain this error.
```

Codex should work inside the repo.

### Ask ChatGPT when product, architecture, or logic thinking is needed

Examples:

```text
Design the plan adjustment rules.
Review this database schema.
Is this feature too complex for MVP?
Create a Codex prompt for the next milestone.
Debug this architecture decision.
Help me simplify this feature.
```

### Ask Perplexity when current external research is needed

Examples:

```text
Current Garmin API access rules.
Current Strava API restrictions.
Marathon training methodology research.
Race calendar sources.
Nutrition guidelines.
Weather API free tiers.
```

Use Perplexity for research, not as the main software architect.

---

## 10. First 10 Concrete Actions

1. Create the Next.js project.
2. Deploy the empty app on Vercel.
3. Create a Supabase free project.
4. Connect Supabase to the app.
5. Build the profile form.
6. Build the race goal page.
7. Build the deterministic plan generator.
8. Build manual workout logging.
9. Build workout scoring.
10. Build plan adjustment.

Only after these 10 actions should Intervals.icu planned-workout publishing be added. Strava should come after that.

---

## 11. Milestones and Success Criteria

### Milestone 1 - Skeleton app

```text
App deployed
Navigation works
Supabase connected
Basic pages exist
```

### Milestone 2 - Profile + race goal

```text
User profile saved
Race goal saved
Weeks until race calculated
```

### Milestone 3 - Plan generation

```text
Plan generated
First workout is a normal scheduled workout, not a forced calibration run
Plan respects available days
Plan has taper
Plan has recovery weeks
```

### Milestone 4 - Logging + scoring

```text
Manual workout logged
Workout linked to planned workout
Score generated
Dashboard updated
```

### Milestone 5 - Adaptive plan

```text
Missed workout handled
Too-hard workout reduces next stress
Strong trend updates paces
Adjustment history visible
```

### Milestone 6 - Intervals.icu workout publishing

```text
Structured workout document generated
Workout pushed to Intervals.icu
Duplicate prevented by stable external_id
Workout appears in Garmin Connect
Workout reaches Forerunner 265
```

### Milestone 6C - Direct Garmin Local Bridge, Experimental

```text
Local Python bridge authenticates with Garmin using a saved token
App sends one structured planned workout to the bridge
Bridge creates and schedules a Garmin structured workout
Workout appears in Garmin Connect and on Forerunner
Pace targets appear correctly on watch
Garmin export status and Garmin workout ID are stored if available
Failures are explicit, with no silent success
Settings page can troubleshoot bridge configuration, reachability, auth, and client version
Single-workout preview and publish use Next.js server routes, not direct browser-to-bridge calls
Bulk publishing supports next 7 or 14 days with preview, sequential publish, and retry guardrails
workout_exports records Direct Garmin attempts and supports synced, failed, partial, stale, and deleted states
Manual Garmin delete and stale-update are available
No silent automatic Garmin deletion or update
Intervals.icu remains the primary supported export path
```

### Milestone 7 - Strava import

```text
Strava connected
Latest run imported
Duplicate prevented
Run scored
Plan adjusted
```

### Milestone 8 - Useful personal app

```text
You can use it for a real training week
Dashboard tells you what to do next
Plan changes make sense
You trust the output enough to follow it
```

### Milestone 9.5 - Auth + RLS hardening

```text
Supabase email OTP login protects app pages
User-owned tables use user_id ownership
RLS policies protect private rows
Server-only service-role access is limited to documented trusted routes
Browser clients never receive service-role keys or provider tokens
```

### Milestone 10 - Production deployment readiness

```text
Vercel/Supabase production env vars are documented
Missing optional integration env vars return clear safe messages
Direct Garmin stays unavailable in hosted production unless the private hosted bridge is configured
Strava OAuth callback and webhook setup are documented for production
Intervals.icu export keeps server-only credentials
Local and production smoke-test checklists exist
No database migrations are required for this milestone
```

### Milestone 10.1 - New users auth OTP

```text
Trusted first-time users can create accounts through Supabase OTP login
RLS still protects user-owned rows
Signup policy remains a Supabase dashboard/usage-context decision
No database migration is required
```

---

## 12. Recommended v1 App Structure

```text
Dashboard
- next workout
- race countdown
- projected finish range
- recent score
- plan progress

Profile
- runner data
- availability
- terrain
- preferences

Goal
- marathon/half marathon target
- race date
- target time

Plan
- weekly plan
- workout details
- regenerate plan button, protected by warning

Workouts
- manual log
- imported runs later
- workout history
- evaluations

Settings
- Intervals.icu connection/status
- Strava connection
- data export
- sign out
```

Later sections:

```text
Gear
Coach
Nutrition
Race Directory
Gamification
Avatar
```

---

## 13. Training Data Model Examples

### Planned workout

```ts
type PlannedWorkout = {
  id: string;
  date: string;
  type: "easy" | "long_run" | "tempo" | "interval" | "marathon_pace" | "recovery" | "rest" | "strength_optional" | "cross_training" | "calibration";
  distanceKm?: number;
  durationMin?: number;
  targetPaceMinPerKm?: {
    min: number;
    max: number;
  };
  targetHrZone?: string;
  terrain?: "flat" | "hilly" | "uphill" | "downhill" | "track" | "treadmill" | "trail";
  purpose: string;
  instructions: string[];
  workoutDocument?: StructuredWorkoutDocument;
};

type StructuredWorkoutDocument = {
  sport: "run";
  targetType: "pace" | "heart_rate" | "open";
  steps: Array<{
    kind: "warmup" | "work" | "recovery" | "cooldown" | "repeat";
    durationMin?: number;
    distanceKm?: number;
    targetPaceSecPerKm?: { min: number; max: number };
    targetHrZone?: string;
    repeatCount?: number;
  }>;
};
```

### Logged workout

```ts
type LoggedWorkout = {
  date: string;
  distanceKm: number;
  durationSec: number;
  avgPaceSecPerKm: number;
  avgHr?: number;
  maxHr?: number;
  cadence?: number;
  elevationGainM?: number;
  rpe?: number;
  source: "manual" | "strava";
  sourceActivityId?: string;
  plannedWorkoutId?: string;
};
```

### Workout evaluation

```ts
type WorkoutEvaluation = {
  overallScore: number;
  paceAccuracy: number;
  distanceCompletion: number;
  effortControl: number;
  trainingValue: number;
  riskLevel: "low" | "medium" | "high";
  summary: string;
};
```

### Plan adjustment

```ts
type PlanAdjustment = {
  reason: string;
  adjustmentType:
    | "none"
    | "reduce_intensity"
    | "shift_workout"
    | "update_paces"
    | "add_recovery"
    | "reduce_volume";
  affectedWorkoutIds: string[];
  explanation: string;
};
```

---

## 14. Key Risks and How to Manage Them

| Risk | Mitigation |
|---|---|
| App becomes too broad | Follow the milestone order and postpone non-core features. |
| AI generates plausible but unsafe plans | Use deterministic plan logic first. Use AI only to explain. |
| Beginner gets blocked by integrations | Build manual logging before Intervals.icu, Strava, or Garmin. |
| Intervals.icu to Garmin sync fails | Keep the Garmin workout export helper as a fallback. |
| Garmin integration becomes impossible | Avoid direct Garmin API work; use Intervals.icu and manual export helper as workarounds. |
| Training logic becomes untestable | Keep logic in /lib/training and add tests. |
| UI becomes a distraction | Keep design blank/minimal until the engine works. |
| Medical/health data creates privacy risk | Keep sensitive fields optional and postpone deep health tracking. |
| Race database becomes a data-maintenance burden | Start curated and manual. |
| Route/price scraping becomes fragile | Postpone; avoid scraping as a core dependency. |

---

## 15. Immediate Next Prompt for Codex

Use this as the first implementation prompt:

```text
Create a new Next.js TypeScript app called run-coach with App Router, Tailwind, shadcn/ui, and a minimal navigation layout: Dashboard, Profile, Goal, Plan, Workouts, Settings. Keep styling extremely minimal and make the structure easy to extend. Add a README with local setup instructions.
```

---

## 16. Final Recommendation

The original staged recommendation was:

```text
A private web app that generates a marathon plan, lets the user log workouts manually, scores them, adjusts the next 1-2 weeks, and shows projected marathon finish-time range.
```

Then add:

```text
Intervals.icu planned-workout publishing to Garmin Connect and Forerunner 265.
```

Then add:

```text
Strava import and webhooks.
```

Then add:

```text
Gear tracking.
```

Then add:

```text
AI-generated feedback.
```

The app has now reached the core loop plus Intervals.icu, private Direct
Garmin, manual Strava import, Strava webhooks, Auth/RLS, production readiness,
and private hosted Garmin bridge support. The next safe step is to use the app
in real local and production training flows, fix reliability issues, and only
then consider gear tracking or AI feedback.
