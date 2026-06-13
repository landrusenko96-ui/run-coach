# Plan Inputs Reference

Milestone: 14 - Revised Inputs

This document describes the current plan-input model after the revised input rebuild. It covers:

- Manual inputs collected from the user.
- Data captured from Strava.
- Inputs calculated from saved manual and Strava data.
- Which values are currently mandatory or optional.
- How values are used today.
- How values are expected to support future plan generation.

Current important status: active plan generation is still disabled. The current app saves inputs, refreshes Strava history, calculates audit/metrics snapshots, and shows readiness. These values do not yet create a training plan.

## Scope

Included:

- Race goal inputs.
- Training schedule inputs.
- Training environment inputs.
- Optional physiology inputs.
- Historical race result inputs.
- Strava raw activity history.
- Strava-derived training load metrics.
- Strava-derived performance metrics.
- Plan input audit fields.

Not included as plan inputs:

- Auth/sign-in fields.
- Strava OAuth tokens.
- Intervals.icu settings.
- Garmin bridge settings.
- Manual workout logging fields.
- Plan adjustment controls.
- Export controls.

Those features may gather user-entered data, but they are not part of the rebuilt plan-generation input model.

## Current Input Status

| Area | Current status | Required for future generator readiness today? | Current use |
| --- | --- | --- | --- |
| Race goal | Active form on `/goal` | Yes, partly conditional | Saved and included in Plan Input Audit |
| Training schedule | Active form on `/profile` | Yes | Saved and included in Plan Input Audit |
| Training environment | Active form on `/profile` | No | Saved and included in Plan Input Audit |
| Optional physiology | Active form on `/profile` | No | Saved, used by Strava performance classification and audit |
| Historical race results | Active form on `/profile` | No | Saved and summarized in Plan Input Audit |
| Strava raw history | Refresh button on `/profile` | No | Stored and used for load/performance metrics |
| Strava training load metrics | Calculated from Strava raw history | No | Stored snapshot, displayed, included in audit |
| Strava performance metrics | Calculated from Strava raw history and physiology | No | Stored snapshot, displayed, included in audit |
| Plan Input Audit | Derived on demand | N/A | Shows readiness, blockers, warnings, and generator preview |

## Manual User Inputs

### Race Goal

Storage: `race_goals`

UI: `/goal`, `RaceGoalForm`

| Input | DB field | Type | Required? | Validation | Current use | Potential future plan use |
| --- | --- | --- | --- | --- | --- | --- |
| Race distance | `distance` | Selection | Yes | `half_marathon` or `marathon` | Determines audit race distance and target pace distance | Select half-marathon vs marathon plan structure, long-run progression, race-specific workouts, race distance for target pace |
| Race date | `race_date` | Date input | Yes | Valid date, not in the past, not more than 2 years ahead | Calculates `weeks_until_race`; blocks audit if missing/invalid | Determines plan length, base/build/taper allocation, urgency, and weekly progression rate |
| Goal mode | `goal_mode` | Selection | Yes | `finish` or `target_time` | Determines whether target time is required | Select completion-focused vs target-pace plan behavior |
| Target time | `target_finish_time_sec` | Duration input | Required only when `goal_mode = target_time` | `HH:MM:SS` or `MM:SS`; must be positive | Calculates target race pace in audit | Compare requested goal against current capability, set race-pace target, assess feasibility |
| Race course profile | `race_course_profile` | Selection | Optional, defaults to `unknown` | `flat`, `rolling`, `hilly`, `unknown` | Audit warning if `unknown`; environment comparison | Adjust hill work, long-run specificity, race-effort interpretation |
| Race surface | `race_surface` | Selection | Optional, defaults to `road` | `road`, `trail`, `mixed`, `unknown` | Surface match audit | Adjust terrain specificity and warnings when training surface mismatches race surface |

Target time parsing:

- `3:30:00` is parsed as 3 hours, 30 minutes, 0 seconds.
- `45:30` is parsed as 45 minutes, 30 seconds.
- Minutes and seconds must be `0..59`.
- Stored value is seconds.

Target pace calculation:

- Marathon target pace = `target_finish_time_sec / 42.195`.
- Half-marathon target pace = `target_finish_time_sec / 21.0975`.
- Finish mode has no target pace.

Weeks until race:

- Calculated as whole weeks between the audit reference date and `race_date`.
- Formula: `floor((race_date - reference_date) / 7 days)`.

### Training Schedule

Storage: `profiles`

UI: `/profile`, `TrainingScheduleForm`

| Input | DB field | Type | Required? | Validation | Current use | Potential future plan use |
| --- | --- | --- | --- | --- | --- | --- |
| Available running days | `available_running_days` | Multi-select weekdays | Yes | Valid weekdays only; at least 3 selected | Blocks audit if fewer than 3 | Choose workout days and rest days |
| Desired runs per week | `desired_runs_per_week` | Selection | Yes | `3`, `4`, `5`, or `6`; cannot exceed selected days | Blocks audit if missing/invalid | Set weekly run frequency and distribute load |
| Preferred long-run day | `preferred_long_run_day` | Weekday selection | Yes | Must be one selected available day | Blocks audit if missing/unavailable | Place long runs consistently |
| Max weekday session duration | `max_weekday_session_duration_minutes` | Whole number | Yes | `20..180` minutes | Blocks audit if missing/invalid | Cap weekday workout duration and volume |
| Max weekend session duration | `max_weekend_session_duration_minutes` | Whole number | Yes | `30..300` minutes; must be at least weekday max | Blocks audit if missing/invalid | Cap long-run duration and weekend volume |
| Strength training available | `strength_training_available` | Boolean toggle | Optional, defaults false | Boolean | Displayed in audit schedule | Potentially schedule optional strength support or avoid strength recommendations |
| Cross-training available | `cross_training_available` | Boolean toggle | Optional, defaults false | Boolean | Displayed in audit schedule | Potentially allow optional aerobic non-run days |

Schedule validity:

The schedule is valid only when:

- At least 3 running days are selected.
- Desired runs per week is selected.
- Desired runs per week is not greater than selected running days.
- Preferred long-run day is selected.
- Preferred long-run day is one of the selected running days.
- Weekday and weekend max durations are present.
- Weekend max duration is greater than or equal to weekday max duration.

### Training Environment

Storage: `profiles`

UI: `/profile`, `TrainingEnvironmentForm`

| Input | DB field | Type | Required? | Validation | Current use | Potential future plan use |
| --- | --- | --- | --- | --- | --- | --- |
| Flat route available | `flat_route_available` | Boolean toggle | Optional, defaults true | Boolean | Calculates flat specificity support | Support flat race-pace workouts or flat long-run guidance |
| Hills available | `hills_available` | Boolean toggle | Optional, defaults false | Boolean | Calculates hill specificity support | Add or avoid hill-specific work |
| Track available | `track_available` | Boolean toggle | Optional, defaults false | Boolean | Counts as flat specificity support | Place interval-style workouts where appropriate |
| Treadmill available | `treadmill_available` | Boolean toggle | Optional, defaults false | Boolean | Counts as flat specificity support | Offer treadmill-compatible alternatives |
| Typical training surface | `typical_training_surface` | Selection | Optional, defaults `road` | `road`, `trail`, `treadmill`, `mixed`, `unknown` | Compares with race surface | Adjust surface-specific warnings and workout specificity |

Environment calculations:

- Flat support is true when any of these are true:
  - `flat_route_available`
  - `track_available`
  - `treadmill_available`
- Hill support is true when `hills_available` is true.
- Surface match quality:
  - `good`: race surface and training surface match.
  - `partial`: either race or training surface is `mixed`.
  - `unknown`: either race or training surface is `unknown` or missing.
  - `mismatch`: surfaces differ and neither is `mixed` or `unknown`.

### Optional Physiology

Storage: `profiles`

UI: `/profile`, `TrainingPhysiologyForm`

All physiology inputs are optional. Saving all fields blank is valid and stores null values.

| Input | DB field | Type | Required? | Validation | Current use | Potential future plan use |
| --- | --- | --- | --- | --- | --- | --- |
| Threshold pace | `threshold_pace_sec_per_km` | Pace input | Optional | `MM:SS` or `MM:SS/km`; `2:30..10:00/km` | Used first by Strava threshold estimate when present | Set workout paces, tempo/threshold ranges, goal feasibility |
| Max HR | `max_heart_rate` | Whole number BPM | Optional | `100..240` | Used for Strava effort classification if HR zones/LTHR missing | HR target ranges, effort classification, intensity checks |
| Resting HR | `resting_heart_rate` | Whole number BPM | Optional | `30..100`; must be lower than max HR when both exist | Audit physiology quality only | Possible future HR reserve calculations |
| Lactate threshold HR | `lactate_threshold_heart_rate` | Whole number BPM | Optional | `100..230`; cannot exceed max HR when both exist | Used for Strava effort classification | HR threshold targets, hard-effort detection |
| VO2max | `vo2max` | Number | Optional | `20..90`, up to 2 decimals | Audit physiology quality only | Possible future context for capability, but not currently used |
| HR zone 1 min/max | `hr_zone_1_min`, `hr_zone_1_max` | Whole number BPM pair | Optional | Both blank or both present; `30..240`; min <= max | Used when all 5 zones are complete | HR target generation, effort classification |
| HR zone 2 min/max | `hr_zone_2_min`, `hr_zone_2_max` | Whole number BPM pair | Optional | Same as above | Used when all 5 zones are complete | HR target generation, effort classification |
| HR zone 3 min/max | `hr_zone_3_min`, `hr_zone_3_max` | Whole number BPM pair | Optional | Same as above | Used when all 5 zones are complete | HR target generation, effort classification |
| HR zone 4 min/max | `hr_zone_4_min`, `hr_zone_4_max` | Whole number BPM pair | Optional | Same as above | Used when all 5 zones are complete | HR target generation, effort classification |
| HR zone 5 min/max | `hr_zone_5_min`, `hr_zone_5_max` | Whole number BPM pair | Optional | Same as above | Used when all 5 zones are complete | HR target generation, effort classification |

HR zone ordering:

- Each entered zone must have both min and max.
- Zone min must be less than or equal to zone max.
- Later zones must not start below earlier zone max.
- Complete HR zones means all 10 zone min/max values are present.

Physiology quality in audit:

- `none`: no physiology fields.
- `partial`: max HR, resting HR, or VO2max exists, but no threshold pace, LTHR, or complete HR zones.
- `useful`: threshold pace, LTHR, or complete HR zones exists.

### Historical Race Results

Storage: `race_results`

UI: `/profile`, `HistoricalRaceResultsForm`

Notes are intentionally not collected.

| Input | DB field | Type | Required per saved result? | Validation | Current use | Potential future plan use |
| --- | --- | --- | --- | --- | --- | --- |
| Distance | `distance` | Selection | Yes | `5k`, `10k`, `half_marathon`, `marathon` | Audit best/latest race summaries | Capability anchor, recency cap, goal feasibility |
| Finish time | `finish_time_seconds` | Duration input | Yes | `HH:MM:SS` or `MM:SS`; positive; distance-specific range | Audit best result per distance | Race-performance anchor and historical cap |
| Race date | `race_date` | Date input | Yes | Valid date; cannot be in the future | Audit latest result and same-distance history | Recency weighting and capability evidence |
| Source | `source` | Hidden system value | No user input | Saved as `manual` | Audit labels | Separate manual result evidence from Strava-derived evidence |

Finish time ranges:

| Distance | Allowed finish-time range |
| --- | --- |
| 5K | 12 minutes to 90 minutes |
| 10K | 25 minutes to 3 hours |
| Half marathon | 50 minutes to 5 hours |
| Marathon | 1:50:00 to 8 hours |

Historical result calculations:

- Future-dated results are ignored and produce a warning.
- Best result per distance is the fastest finish time.
- If two results have the same finish time, the newer race date wins.
- Latest result is the valid result with the most recent race date.
- Same-distance history is based on the active race goal distance.

## Strava Data Captured

Storage: `strava_activities`

UI: `/profile`, `StravaHistoryPanel`

Endpoint: `/api/strava/history/refresh`

The Strava History refresh is separate from the older logged-workout import path. The raw-history refresh stores Strava data for analysis. It does not create logged workouts.

### Strava Refresh Rules

| Rule | Current behavior |
| --- | --- |
| Lookback window | Fixed 56 days |
| Activity types included | `Run` and `TrailRun` |
| Activity types excluded | Non-runs and `VirtualRun` in Block 6 raw history |
| Pagination | Fetches all summary pages after the cutoff |
| Details | Fetches detailed activity with `include_all_efforts=true` |
| Streams | Fetches `time`, `distance`, `heartrate`, `velocity_smooth`, `altitude`, `grade_smooth`, `cadence`, `watts`, `moving` |
| Deduplication | Uses `user_id + strava_activity_id` |
| Existing links | Does not clear existing `logged_workout_id` or `planned_workout_id` |
| Failure handling | Per-activity detail/stream failures are recorded without failing the whole refresh |

### Raw Strava Fields Saved

| Input from Strava | DB field | Mandatory? | Current use | Potential future plan use |
| --- | --- | --- | --- | --- |
| Strava activity ID | `strava_activity_id` | Required | Deduplication and linking | Stable evidence identity |
| Source | `source` | Required, always `strava` | Data provenance | Separate Strava evidence from manual/app data |
| Activity name | `activity_name` | Required when available from Strava | Weak race/workout signal | Detect race/workout clues cautiously |
| Sport type | `sport_type` | Required from summary | Run filtering | Filter running activity |
| Activity type | `activity_type` | Optional | Run filtering fallback | Filter running activity |
| UTC start date | `start_date` | Required | Window and fallback local date | Time window, recency |
| Local start date | `start_date_local` | Optional | Preferred local date for buckets | Calendar week grouping |
| Time zone | `timezone` | Optional | Stored only | Future local-time display |
| Distance meters | `distance_m` | Required | Load/performance distance | Volume, pace, long-run sizing |
| Moving time seconds | `moving_time_sec` | Required | Pace, time, load | Volume, pace, duration caps |
| Elapsed time seconds | `elapsed_time_sec` | Required or fallback | Weekly elapsed time | Pause/context analysis |
| Average pace | `average_pace_sec_per_km` | Calculated when possible | Display/status context | Pace context |
| Elevation gain | `total_elevation_gain_m` | Optional | Weekly elevation, missing count | Hill/elevation specificity |
| Average HR | `average_heart_rate` | Optional | Effort classification | Intensity classification, HR targets |
| Max HR | `max_heart_rate` | Optional | Effort classification | Intensity classification |
| HR present flag | `has_heartrate` | Optional | HR availability | Data quality |
| Average watts | `average_watts` | Optional | Stored only today | Future power context |
| Weighted average watts | `weighted_average_watts` | Optional | Stored only today | Future power context |
| Max watts | `max_watts` | Optional | Stored only today | Future power context |
| Device watts | `device_watts` | Optional | Stored only today | Future power reliability |
| Average cadence | `average_cadence` | Optional | Stored only today | Future mechanics/context |
| Achievement count | `achievement_count` | Optional | Effort classification signal | Race/hard effort clue |
| Kudos count | `kudos_count` | Optional | Stored only today | Not expected to drive deterministic plan logic |
| Suffer score | `suffer_score` | Optional | Stored only today | Future effort context if reliable |
| Perceived exertion | `perceived_exertion` | Optional | Stored only today | Future effort context if reliable |
| Workout type | `workout_type` | Optional | Race/workout signal | Distinguish race, workout, easy runs |
| Gear ID | `gear_id` | Optional | Stored only today | Future gear/surface context |
| Raw summary JSON | `raw_summary_json` | Required | Audit/debug source data | Future deterministic feature extraction |
| Raw detail JSON | `raw_detail_json` | Optional | Best-effort context | Future detailed effort evidence |
| Raw streams JSON | `raw_streams_json` | Optional | Rolling segments, pace fade, HR drift | Detailed performance/durability analysis |
| Detail fetch status | `detail_fetch_status` | Required | UI/status warning | Data quality |
| Streams fetch status | `streams_fetch_status` | Required | UI/status warning | Data quality |
| Fetched timestamp | `fetched_at` | Required | Last refresh status | Snapshot recency |
| Detail fetched timestamp | `detail_fetched_at` | Optional | Data quality | Snapshot recency |
| Streams fetched timestamp | `streams_fetched_at` | Optional | Data quality | Snapshot recency |

## Calculated Inputs And Methodologies

### Shared Strava Filtering

Training-load and performance metrics both use the same basic inclusion rules:

- 56-day lookback by default.
- Exactly the same local-date window logic:
  - `window_end_exclusive = reference local date + 1 day`.
  - `window_start = window_end_exclusive - 56 days`.
- Prefer `start_date_local` for local calendar date.
- Fall back to `start_date` when local date is missing.
- Include rows where `sport_type` or `activity_type` is `Run` or `TrailRun`.
- Deduplicate by `strava_activity_id`; if duplicates exist, the latest row wins.
- Exclude missing or zero distance/time.
- Exclude runs shorter than 1.0 km.
- Exclude suspicious pace:
  - Faster than `2:30/km`.
  - Slower than `15:00/km`.

### Training Load Metrics

Service: `calculateStravaTrainingLoadMetrics`

Storage: `strava_training_load_snapshots`

Output window:

- 8 rolling 7-day buckets.
- Buckets are oldest to newest.
- Each bucket is start-inclusive and end-exclusive.
- `week_end_date` is the prior calendar day before the exclusive end.

Weekly summary fields:

| Calculated field | Method |
| --- | --- |
| Run count | Count included runs in the week |
| Total distance | Sum included run distance in km |
| Total moving time | Sum moving time seconds |
| Total elapsed time | Sum elapsed time seconds, falling back to moving time |
| Average pace | `total_moving_time_seconds / total_distance_km` |
| Longest run | Longest distance; tie-break by longer moving time |
| Elevation gain | Sum elevation gain where present |
| Elevation missing count | Count included runs with no elevation value |
| HR data count | Count included runs with HR flag or average/max HR |
| Activity IDs | Included Strava activity IDs |

Aggregate fields:

| Calculated field | Method |
| --- | --- |
| Total runs 8w | Sum weekly run counts |
| Total distance 8w | Sum weekly km |
| Average runs/week | `total_runs / 8` |
| Weekly km array | 8 weekly distance values, oldest to newest |
| Average weekly km | Mean of all 8 weekly km values, including zero weeks |
| Median weekly km | Median of all 8 weekly km values |
| Max weekly km | Maximum weekly km |
| Min weekly km | Minimum weekly km, including zero weeks |
| Min nonzero weekly km | Minimum weekly km after removing zero weeks |
| Completed weeks | Count weeks with at least one run |
| Training consistency | `completed_weeks / 8` |
| Average weekly time | Mean of 8 weekly moving-time totals |
| Max weekly time | Maximum weekly moving-time total |
| Longest run 8w | Longest weekly long run across all weeks |
| Average long run | Mean of weekly longest-run distances for weeks with runs |
| Median long run | Median of weekly longest-run distances for weeks with runs |
| Long-run share average | Mean of `weekly_longest_run_km / weekly_total_km` for nonzero weeks |
| Long-run share max | Maximum long-run share across nonzero weeks |
| Average weekly elevation | Mean weekly elevation gain |
| Recent ramp ratio | Average km of most recent 2 weeks divided by average km of earlier 6 weeks |
| Load trend | Compare last 4 weeks average against first 4 weeks average |
| Data quality | Based on completed weeks and included activity count |

Ramp categories:

| Category | Rule |
| --- | --- |
| `unknown` | Earlier 6-week average is below 5 km, so ratio is not reliable |
| `decreasing` | Ratio <= 0.75 |
| `stable` | Ratio > 0.75 and <= 1.25 |
| `increasing` | Ratio > 1.25 and <= 1.5 |
| `high_ramp` | Ratio > 1.5 |

Load trend:

| Trend | Rule |
| --- | --- |
| `insufficient_data` | First 4w average and last 4w average are both below 5 km |
| `up` | Last 4w average >= first 4w average * 1.15 |
| `down` | Last 4w average <= first 4w average * 0.85 |
| `flat` | Neither up nor down |

Training-load data quality:

| Quality | Rule |
| --- | --- |
| `none` | 0 included activities |
| `low` | Completed weeks <= 2 or included activities < 6 |
| `high` | Completed weeks >= 6 and included activities >= 12 |
| `medium` | Anything between low and high |

### Strava Performance Metrics

Service: `calculateStravaPerformanceMetrics`

Storage: `strava_performance_metric_snapshots`

Performance metrics use the same 56-day filtering as training load, plus optional manual physiology context.

#### Fastest Observed Segments

The app detects fastest observed segments. These are not automatically treated as max race efforts.

Targets:

- 5K segment.
- 10K segment.
- HM-like segment, using half-marathon distance `21.0975 km`.

Detection methods:

| Method | Rule | Detection confidence |
| --- | --- | --- |
| Stream best effort | Uses Strava `time` and `distance` streams to find fastest rolling target-distance segment | `high` when stream length is at least 10 and activity distance is at least target + 0.2 km; otherwise `medium` |
| Activity-distance proxy | Used only when no stream effort exists; uses whole-activity pace for activities in distance bands | `medium` if achievement count exists; otherwise `low` |

Activity-distance proxy bands:

| Target | Allowed whole-activity distance |
| --- | --- |
| 5K | `4.8..6.5 km` |
| 10K | `9.5..13.0 km` |
| HM-like | `18.0..24.0 km` |

Each fastest observed segment stores:

- Time.
- Pace.
- Detection confidence.
- Effort classification.
- Effort confidence.
- Usable-as category.
- Reasons.

#### Effort Classification

Effort classification decides what a fast segment can be used for.

Possible classifications:

| Classification | Meaning |
| --- | --- |
| `race_or_time_trial` | Objective evidence supports near-max race/time-trial effort |
| `hard_workout` | Objective evidence supports hard workout or threshold-style effort |
| `controlled_fast` | Fast, but not enough evidence for near-max effort |
| `easy_or_unknown` | Easy, normal, or insufficient effort evidence |
| `suspicious` | Reserved for invalid/suspicious evidence |

Possible `usable_as` values:

| Usable as | Meaning |
| --- | --- |
| `race_estimate_anchor` | Can directly support HM/marathon estimate |
| `threshold_anchor` | Can support threshold estimate or cautious race estimate |
| `capability_floor` | Shows what the runner has demonstrated, but not max capability |
| `audit_only` | Stored/displayed, not used for estimates |
| `excluded` | Not used |

HR evidence priority:

1. Complete manual HR zones.
2. Manual lactate threshold HR.
3. Manual max HR.
4. Recent Strava HR distribution.
5. Pace/workout/achievement/name fallback.

Manual HR zone rules:

| HR evidence | Effort level |
| --- | --- |
| Average HR in Zone 1-2 | Easy, high confidence |
| Average HR in Zone 3 | Controlled, high confidence |
| Average HR in Zone 4 | Hard, high confidence |
| Average or max HR reaches Zone 5 | Very high, high confidence |

Lactate threshold HR rules:

| HR evidence | Effort level |
| --- | --- |
| Average HR >= 98% LTHR or max HR >= 103% LTHR | Very high, high confidence |
| Average HR >= 95% LTHR | Hard, high confidence |
| Average HR >= 88% LTHR | Controlled, medium confidence |
| Average HR < 88% LTHR | Easy, medium confidence |

Max HR rules:

| HR evidence | Effort level |
| --- | --- |
| Average HR >= 92% max HR or max HR >= 97% max HR | Very high, medium confidence |
| Average HR >= 90% max HR | Hard, medium confidence |
| Average HR >= 80% max HR | Controlled, medium confidence |
| Average HR < 80% max HR | Easy, medium confidence |

Recent Strava HR distribution fallback:

| HR evidence | Effort level |
| --- | --- |
| HR in top 10% of recent Strava HR readings | Hard, low confidence |
| HR in top 25% of recent Strava HR readings | Controlled, low confidence |
| Otherwise | Easy, low confidence |

Non-HR signals:

- Pace in fastest 10% or fastest 20% of recent runs.
- Activity contains a fastest observed segment candidate.
- Strava `workout_type = 1`, treated as race context.
- Strava `workout_type > 1`, treated as workout context.
- `achievement_count > 0`.
- Weak activity-name signals:
  - Race/time-trial words: `race`, `time trial`, `tt`, `all out`, `max effort`, `pr`, `pb`.
  - Workout words: `tempo`, `threshold`, `interval`, `workout`, `fartlek`, `progression`, `hard`.

Important rule:

- Name-only signals are weak and cannot create high-confidence race/time-trial evidence by themselves.
- Fast controlled segments become `capability_floor`, not race estimates, unless objective evidence supports harder use.

#### Easy Pace Estimate

Easy pace candidates:

- Activity distance must be at least 3 km.
- Excludes activities classified as `race_or_time_trial` or `hard_workout`.
- Excludes fastest 25% of recent paces unless HR supports easy effort.
- HR supports easy when:
  - Average HR is below 80% of manual max HR, or
  - Average HR is below manual Zone 3 minimum.

Minimum data:

- Requires at least 3 easy candidates.
- If fewer than 3 candidates exist, easy pace estimate is null.

Output:

- Minimum pace.
- Maximum pace.
- Median pace.
- Candidate count.
- Confidence.

Range method:

- With 5 or more candidates:
  - Min = 25th percentile.
  - Max = 75th percentile.
- With 3 or 4 candidates:
  - Min = actual minimum.
  - Max = actual maximum.

Confidence:

| Confidence | Rule |
| --- | --- |
| `high` | At least 8 easy candidates and any HR support exists |
| `medium` | At least 5 easy candidates |
| `low` | 3 or 4 easy candidates |

#### Threshold Pace Estimate

Threshold priority:

1. Manual threshold pace.
2. Strava race/time-trial anchor.
3. Strava hard-workout anchor.
4. Easy pace fallback.
5. Unavailable.

Manual threshold pace:

- Uses `profiles.threshold_pace_sec_per_km` directly.
- Range:
  - Min = manual threshold * `0.97`.
  - Max = manual threshold * `1.03`.
- Confidence:
  - `high` if complete HR zones, LTHR, or recent hard/race Strava anchor exists.
  - Otherwise `medium`.

Strava anchor rules:

- Segment must be `race_estimate_anchor` or `threshold_anchor`.
- Effort confidence must be medium or high.
- Race/time-trial anchors are preferred over hard-workout anchors.
- Hard-workout confidence is lowered one level.

Strava pace conversion:

| Anchor | Threshold pace formula | Range formula |
| --- | --- | --- |
| 5K-like | observed pace * `1.12` | observed pace * `1.08..1.15` |
| 10K-like | observed pace * `1.07` | observed pace * `1.05..1.10` |
| HM-like or longer | observed pace * `0.95` | observed pace * `0.92..0.98` |

Controlled segment rule:

- If the fastest segment is only a `capability_floor`, it does not become a direct threshold estimate.
- If no better evidence exists, the threshold source becomes `strava_controlled_effort_floor` with null threshold pace.

Easy pace fallback:

- Threshold = easy median pace * `0.86`.
- Range = easy median pace * `0.82..0.90`.
- Confidence = `low`.

#### Current HM And Marathon Estimates

These are current capability estimates, not goal estimates.

Distances:

- Half marathon = `21.0975 km`.
- Marathon = `42.195 km`.

Race estimate anchors are considered in this order:

1. Race/time-trial anchors.
2. Manual threshold pace.
3. Hard-workout or threshold anchors.

If no anchor exists:

- Selected HM estimate is null.
- Selected marathon estimate is null.
- Capability floors are still stored.
- Warning: no recent max race/time-trial or hard workout evidence supports a selected race estimate.

Observed segment conversion:

| Anchor | HM estimate | Marathon estimate |
| --- | --- | --- |
| 5K-like | pace * `1.18` * `21.0975` | pace * `1.35` * `42.195` |
| 10K-like | pace * `1.10` * `21.0975` | pace * `1.25` * `42.195` |
| HM-like | observed segment time | pace * `1.16` * `42.195` |

Threshold conversion:

| Source | HM estimate | Marathon estimate |
| --- | --- | --- |
| Manual threshold or supported threshold estimate | threshold pace * `1.07` * `21.0975` | threshold pace * `1.17` * `42.195` |

Anchor ranking:

1. `race_estimate_anchor`.
2. `manual_threshold_pace`.
3. Other threshold/hard-workout anchor.
4. Higher confidence wins within same rank.
5. Faster HM estimate is the final tie-breaker.

Training-load confidence adjustment:

- If training-load quality is `none` or `low`, selected estimate confidence is lowered one level.

Estimate ranges:

| Confidence | Range |
| --- | --- |
| `high` | +/- 7% |
| `medium` | +/- 10% |
| `low` | +/- 15% |

Capability floors:

Capability floors are stored when observed segments exist but are not strong enough to be selected estimates.

| Floor | HM floor | Marathon floor |
| --- | --- | --- |
| Observed 5K floor | observed pace * `1.18` * HM distance | observed pace * `1.35` * marathon distance |
| Observed 10K floor | observed pace * `1.10` * HM distance | observed pace * `1.25` * marathon distance |
| Observed HM floor | observed pace scaled to HM distance | observed pace * `1.16` * marathon distance |
| Observed long-run floor | long-run pace * `0.98` * HM distance | long-run pace * `1.05` * marathon distance |

#### Pace Fade

Used for durability context when stream data exists.

Eligibility:

- Activity distance at least 10 km.
- Time and distance streams exist.
- At least 4 stream points.

Method:

- Split activity by distance midpoint.
- Calculate first-half pace.
- Calculate second-half pace.
- Pace fade percent = `(second_half_pace - first_half_pace) / first_half_pace * 100`.

Higher positive values mean the runner slowed more in the second half.

#### HR Drift

Used for durability context when HR stream data exists.

Eligibility:

- Moving time at least 45 minutes.
- Time, distance, and HR streams exist.
- At least 4 stream points.

Method:

- Split activity by distance midpoint.
- Calculate average HR in first half.
- Calculate average HR in second half.
- HR drift percent = `(second_half_hr - first_half_hr) / first_half_hr * 100`.

Higher positive values mean HR rose more in the second half.

#### Durability Ratings

Durability uses training load plus pace fade and HR drift.

For marathon:

- High threshold longest run: 24 km.
- Medium threshold longest run: 16 km.

For half marathon:

- High threshold longest run: 16 km.
- Medium threshold longest run: 10 km.

Rules:

| Rating | Rule |
| --- | --- |
| `unknown` | No training-load data |
| `high` | Longest run meets high threshold, consistency >= 0.6, worst fade <= 8% if available, worst HR drift <= 8% if available |
| `medium` | Longest run meets medium threshold and consistency >= 0.25, without major caution signals |
| `low` | Longest run below threshold, or long-run share/fade/drift suggests caution |

Caution signals:

- Long-run share of weekly volume average > 0.65.
- Worst pace fade > 12%.
- Worst HR drift > 12%.

#### Overall Performance Confidence

| Confidence | Rule |
| --- | --- |
| `none` | No included activities |
| `high` | Race estimate confidence is high and training-load quality is medium or high |
| `medium` | Race estimate confidence is medium, or hard/race candidates exist, or at least 3 useful anchors exist with some load data |
| `low` | Included activities exist, but evidence is weaker |

### Plan Input Audit

Service: `buildPlanGenerationAudit`

Endpoint: `/api/training-plans/audit`

The audit combines manual inputs, historical results, Strava raw history, training load, and performance metrics.

#### Blocking Reasons

The audit is `blocked` only for missing or invalid required manual inputs:

- Missing race distance.
- Missing or invalid race date.
- Race date in the past.
- Missing goal mode.
- Target-time goal without target time.
- Fewer than 3 available running days.
- Missing desired runs per week.
- Desired runs per week greater than selected available days.
- Missing preferred long-run day.
- Preferred long-run day not in selected available days.
- Missing max weekday duration.
- Missing max weekend duration.
- Weekend max duration less than weekday max duration.

#### Readiness Status

| Status | Rule |
| --- | --- |
| `blocked` | At least one blocking reason exists |
| `ready_with_warnings` | No blockers, but warnings exist |
| `ready` | No blockers and no warnings |

#### Non-Blocking Missing Data And Warnings

These do not block readiness, but reduce confidence or specificity:

- Strava not connected.
- No recent Strava runs.
- No recent HR data.
- No recent stream data.
- No recent hard effort detected.
- No threshold pace.
- No complete HR zones.
- No historical race results.
- Unknown course profile.
- Unknown training surface.
- Low Strava load quality.
- High recent ramp.
- Low training consistency.
- Limited long-run durability.
- Short Strava runs excluded.
- Suspicious Strava activities excluded.
- Threshold based only on easy pace.
- Low performance confidence.

#### Overall Input Quality

| Quality | Rule |
| --- | --- |
| `minimal` | Manual inputs incomplete, or manual complete but little useful Strava context |
| `basic` | Manual inputs complete and Strava load is low or medium |
| `good` | Manual inputs complete, Strava load is medium/high, and performance metrics exist |
| `strong` | Manual inputs complete, Strava load is high, performance confidence is medium/high, and HR/useful physiology or historical race data exists |

#### Generator Inputs Preview

The audit exposes a future-generator preview containing:

- Race distance/date/mode/target pace.
- Schedule availability and duration caps.
- Average/median/max weekly km.
- Average runs per week.
- Training consistency.
- Recent ramp category.
- Longest recent run.
- Average long-run distance.
- Easy pace estimate.
- Threshold pace estimate.
- Current HM/marathon estimates.
- Race estimate basis and confidence.
- Long-run durability rating.
- Terrain support.
- Physiology availability.
- Same-distance historical result.

This preview is not yet consumed by an active generator.

## Practical Future Generator Use

| Input group | Most likely future use |
| --- | --- |
| Race distance | Select plan family, long-run ceiling, race-distance specificity |
| Race date | Determine weeks available, progression rate, taper timing |
| Goal mode | Finish-focused vs target-pace-focused plan behavior |
| Target time | Goal pace, feasibility check, workout pace targets |
| Course profile | Hill/rolling/flat specificity |
| Race surface | Surface specificity and mismatch warnings |
| Available days | Place workouts and rest days deterministically |
| Desired runs per week | Weekly frequency and workout distribution |
| Long-run day | Long-run placement |
| Session duration caps | Volume and long-run caps |
| Strength/cross-training availability | Optional support days or recovery substitutions |
| Training environment | Decide whether flat, hill, track, treadmill, or surface-specific workouts are practical |
| Threshold pace | Tempo/threshold targets and race capability context |
| HR zones/LTHR/max HR | Effort classification and HR targets |
| VO2max | Possible context only; not currently trusted as a direct driver |
| Historical race results | Capability anchors, recency caps, goal feasibility |
| Strava load | Current volume, consistency, ramp risk, long-run durability |
| Strava performance | Easy pace, threshold estimate, race estimate, durability evidence |
| Audit warnings | Generator guardrails and explanation text |

## Current Limitations

- Plan generation is still disabled.
- The v2 generator skeleton exists but is not the active coaching algorithm.
- Strava raw history and metrics are used for audit/display, not for plan creation yet.
- Manual workout logs are not used as plan-generation input in this milestone.
- Historical race results are summarized in the audit but are not yet used inside Strava performance-estimate formulas.
- Fastest Strava segments are not assumed to be maximum efforts unless objective evidence supports that classification.
- Current HM/marathon estimates are capability estimates, not race promises.
- HR-based logic is only as reliable as the saved manual physiology and Strava HR data.

## Main Source Files

- `app/goal/RaceGoalForm.tsx`
- `app/profile/TrainingScheduleForm.tsx`
- `app/profile/TrainingEnvironmentForm.tsx`
- `app/profile/TrainingPhysiologyForm.tsx`
- `app/profile/HistoricalRaceResultsForm.tsx`
- `app/profile/StravaHistoryPanel.tsx`
- `app/profile/PlanInputAuditPanel.tsx`
- `lib/training/raceGoalInputs.ts`
- `lib/training/scheduleInputs.ts`
- `lib/training/environmentInputs.ts`
- `lib/training/physiologyInputs.ts`
- `lib/training/raceResultInputs.ts`
- `lib/strava/activityHistory.ts`
- `lib/strava/trainingLoadMetrics.ts`
- `lib/strava/performanceMetrics.ts`
- `lib/training/planGenerationAudit.ts`
- `types/training.ts`
- `types/strava.ts`
- `types/planAudit.ts`
