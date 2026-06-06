begin;

alter table public.strava_activities
  add column if not exists source text not null default 'strava',
  add column if not exists activity_type text,
  add column if not exists start_date_local text,
  add column if not exists timezone text,
  add column if not exists average_pace_sec_per_km integer,
  add column if not exists has_heartrate boolean,
  add column if not exists average_watts numeric(8, 2),
  add column if not exists weighted_average_watts numeric(8, 2),
  add column if not exists max_watts numeric(8, 2),
  add column if not exists device_watts boolean,
  add column if not exists average_cadence numeric(8, 2),
  add column if not exists achievement_count integer,
  add column if not exists kudos_count integer,
  add column if not exists suffer_score numeric(8, 2),
  add column if not exists perceived_exertion numeric(8, 2),
  add column if not exists workout_type integer,
  add column if not exists gear_id text,
  add column if not exists raw_detail_json jsonb,
  add column if not exists raw_streams_json jsonb,
  add column if not exists detail_fetch_status text not null default 'not_attempted',
  add column if not exists streams_fetch_status text not null default 'not_attempted',
  add column if not exists fetched_at timestamptz,
  add column if not exists detail_fetched_at timestamptz,
  add column if not exists streams_fetched_at timestamptz;

alter table public.strava_activities
  drop constraint if exists strava_activities_source_valid,
  drop constraint if exists strava_activities_activity_type_not_blank,
  drop constraint if exists strava_activities_start_date_local_not_blank,
  drop constraint if exists strava_activities_timezone_not_blank,
  drop constraint if exists strava_activities_average_pace_positive,
  drop constraint if exists strava_activities_power_values_non_negative,
  drop constraint if exists strava_activities_average_cadence_non_negative,
  drop constraint if exists strava_activities_counts_non_negative,
  drop constraint if exists strava_activities_effort_values_non_negative,
  drop constraint if exists strava_activities_workout_type_non_negative,
  drop constraint if exists strava_activities_gear_id_not_blank,
  drop constraint if exists strava_activities_raw_detail_is_object,
  drop constraint if exists strava_activities_raw_streams_is_object,
  drop constraint if exists strava_activities_detail_fetch_status_valid,
  drop constraint if exists strava_activities_streams_fetch_status_valid;

alter table public.strava_activities
  add constraint strava_activities_source_valid
    check (source = 'strava'),
  add constraint strava_activities_activity_type_not_blank
    check (activity_type is null or length(trim(activity_type)) > 0),
  add constraint strava_activities_start_date_local_not_blank
    check (start_date_local is null or length(trim(start_date_local)) > 0),
  add constraint strava_activities_timezone_not_blank
    check (timezone is null or length(trim(timezone)) > 0),
  add constraint strava_activities_average_pace_positive
    check (
      average_pace_sec_per_km is null
      or average_pace_sec_per_km > 0
    ),
  add constraint strava_activities_power_values_non_negative
    check (
      (average_watts is null or average_watts >= 0)
      and (weighted_average_watts is null or weighted_average_watts >= 0)
      and (max_watts is null or max_watts >= 0)
    ),
  add constraint strava_activities_average_cadence_non_negative
    check (average_cadence is null or average_cadence >= 0),
  add constraint strava_activities_counts_non_negative
    check (
      (achievement_count is null or achievement_count >= 0)
      and (kudos_count is null or kudos_count >= 0)
    ),
  add constraint strava_activities_effort_values_non_negative
    check (
      (suffer_score is null or suffer_score >= 0)
      and (perceived_exertion is null or perceived_exertion >= 0)
    ),
  add constraint strava_activities_workout_type_non_negative
    check (workout_type is null or workout_type >= 0),
  add constraint strava_activities_gear_id_not_blank
    check (gear_id is null or length(trim(gear_id)) > 0),
  add constraint strava_activities_raw_detail_is_object
    check (
      raw_detail_json is null
      or jsonb_typeof(raw_detail_json) = 'object'
    ),
  add constraint strava_activities_raw_streams_is_object
    check (
      raw_streams_json is null
      or jsonb_typeof(raw_streams_json) = 'object'
    ),
  add constraint strava_activities_detail_fetch_status_valid
    check (
      detail_fetch_status in (
        'not_attempted',
        'fetched',
        'unavailable',
        'failed'
      )
    ),
  add constraint strava_activities_streams_fetch_status_valid
    check (
      streams_fetch_status in (
        'not_attempted',
        'fetched',
        'unavailable',
        'failed'
      )
    );

create index if not exists strava_activities_user_fetched_at_idx
  on public.strava_activities(user_id, fetched_at desc)
  where fetched_at is not null;

comment on table public.strava_activities is
  'Tracks Strava activities seen by import and raw-history refresh. Links to logged workouts are preserved when present.';
comment on column public.strava_activities.source is
  'Raw activity source. Block 6 only stores Strava rows here.';
comment on column public.strava_activities.activity_type is
  'Strava activity type field, when provided separately from sport_type.';
comment on column public.strava_activities.start_date_local is
  'Strava local start date text preserved from the API response.';
comment on column public.strava_activities.average_pace_sec_per_km is
  'Simple raw-history pace: moving_time_sec divided by distance in kilometers.';
comment on column public.strava_activities.raw_detail_json is
  'Full Strava detailed activity response captured for future deterministic plan logic.';
comment on column public.strava_activities.raw_streams_json is
  'Full Strava activity streams response captured for future deterministic plan logic.';
comment on column public.strava_activities.detail_fetch_status is
  'Status for the detailed activity fetch during raw-history refresh.';
comment on column public.strava_activities.streams_fetch_status is
  'Status for the activity streams fetch during raw-history refresh.';
comment on column public.strava_activities.fetched_at is
  'Timestamp when the summary row was refreshed from Strava raw history.';

commit;
