begin;

alter table public.profiles
  add column if not exists available_running_days text[] not null default '{}',
  add column if not exists desired_runs_per_week integer,
  add column if not exists preferred_long_run_day text,
  add column if not exists max_weekday_session_duration_minutes integer,
  add column if not exists max_weekend_session_duration_minutes integer,
  add column if not exists strength_training_available boolean not null default false,
  add column if not exists cross_training_available boolean not null default false;

alter table public.profiles
  drop constraint if exists profiles_available_running_days_valid,
  drop constraint if exists profiles_available_running_days_count_valid,
  drop constraint if exists profiles_desired_runs_per_week_valid,
  drop constraint if exists profiles_desired_runs_per_week_available_valid,
  drop constraint if exists profiles_preferred_long_run_day_valid,
  drop constraint if exists profiles_preferred_long_run_day_available_valid,
  drop constraint if exists profiles_max_weekday_session_duration_valid,
  drop constraint if exists profiles_max_weekend_session_duration_valid,
  drop constraint if exists profiles_weekend_duration_not_less_than_weekday;

alter table public.profiles
  add constraint profiles_available_running_days_valid
    check (
      available_running_days <@ array[
        'monday',
        'tuesday',
        'wednesday',
        'thursday',
        'friday',
        'saturday',
        'sunday'
      ]::text[]
    ),
  add constraint profiles_available_running_days_count_valid
    check (
      cardinality(available_running_days) = 0
      or cardinality(available_running_days) >= 3
    ),
  add constraint profiles_desired_runs_per_week_valid
    check (
      desired_runs_per_week is null
      or desired_runs_per_week in (3, 4, 5, 6)
    ),
  add constraint profiles_desired_runs_per_week_available_valid
    check (
      desired_runs_per_week is null
      or desired_runs_per_week <= cardinality(available_running_days)
    ),
  add constraint profiles_preferred_long_run_day_valid
    check (
      preferred_long_run_day is null
      or preferred_long_run_day in (
        'monday',
        'tuesday',
        'wednesday',
        'thursday',
        'friday',
        'saturday',
        'sunday'
      )
    ),
  add constraint profiles_preferred_long_run_day_available_valid
    check (
      preferred_long_run_day is null
      or preferred_long_run_day = any(available_running_days)
    ),
  add constraint profiles_max_weekday_session_duration_valid
    check (
      max_weekday_session_duration_minutes is null
      or max_weekday_session_duration_minutes between 20 and 180
    ),
  add constraint profiles_max_weekend_session_duration_valid
    check (
      max_weekend_session_duration_minutes is null
      or max_weekend_session_duration_minutes between 30 and 300
    ),
  add constraint profiles_weekend_duration_not_less_than_weekday
    check (
      max_weekday_session_duration_minutes is null
      or max_weekend_session_duration_minutes is null
      or max_weekend_session_duration_minutes >= max_weekday_session_duration_minutes
    );

comment on column public.profiles.available_running_days is
  'Block 2 schedule input. Weekdays where running workouts may be scheduled.';
comment on column public.profiles.desired_runs_per_week is
  'Block 2 schedule input. Desired weekly run frequency, 3 through 6.';
comment on column public.profiles.preferred_long_run_day is
  'Block 2 schedule input. Preferred weekly long-run weekday.';
comment on column public.profiles.max_weekday_session_duration_minutes is
  'Block 2 schedule input. Maximum weekday run duration in minutes.';
comment on column public.profiles.max_weekend_session_duration_minutes is
  'Block 2 schedule input. Maximum weekend run duration in minutes.';
comment on column public.profiles.strength_training_available is
  'Block 2 schedule input. Whether optional strength support is available.';
comment on column public.profiles.cross_training_available is
  'Block 2 schedule input. Whether optional cross-training support is available.';

comment on table public.profiles is
  'Hidden user-owned profile anchor with Block 2 schedule inputs. Other runner setup inputs are still intentionally reset.';

commit;
