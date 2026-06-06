begin;

alter table public.race_goals
  add column if not exists distance text,
  add column if not exists race_date date,
  add column if not exists goal_mode text not null default 'finish',
  add column if not exists target_finish_time_sec integer,
  add column if not exists race_course_profile text not null default 'unknown',
  add column if not exists race_surface text not null default 'road';

alter table public.race_goals
  drop constraint if exists race_goals_distance_valid,
  drop constraint if exists race_goals_goal_mode_valid,
  drop constraint if exists race_goals_target_finish_time_positive,
  drop constraint if exists race_goals_target_time_required_for_target_mode,
  drop constraint if exists race_goals_race_course_profile_valid,
  drop constraint if exists race_goals_race_surface_valid;

alter table public.race_goals
  add constraint race_goals_distance_valid
    check (
      distance is null
      or distance in ('half_marathon', 'marathon')
    ),
  add constraint race_goals_goal_mode_valid
    check (goal_mode in ('finish', 'target_time')),
  add constraint race_goals_target_finish_time_positive
    check (
      target_finish_time_sec is null
      or target_finish_time_sec > 0
    ),
  add constraint race_goals_target_time_required_for_target_mode
    check (
      goal_mode = 'finish'
      or target_finish_time_sec is not null
    ),
  add constraint race_goals_race_course_profile_valid
    check (race_course_profile in ('flat', 'rolling', 'hilly', 'unknown')),
  add constraint race_goals_race_surface_valid
    check (race_surface in ('road', 'trail', 'mixed', 'unknown'));

comment on column public.race_goals.distance is
  'Block 1 race goal input. Stores half_marathon or marathon.';
comment on column public.race_goals.race_date is
  'Block 1 race goal input. Date used later to determine plan length.';
comment on column public.race_goals.goal_mode is
  'Block 1 race goal input. finish or target_time.';
comment on column public.race_goals.target_finish_time_sec is
  'Block 1 race goal input. Positive target duration in seconds when goal_mode is target_time.';
comment on column public.race_goals.race_course_profile is
  'Block 1 race goal input. flat, rolling, hilly, or unknown.';
comment on column public.race_goals.race_surface is
  'Block 1 race goal input. road, trail, mixed, or unknown.';

comment on table public.race_goals is
  'Race goal anchor with Block 1 structured race-goal inputs. Other setup inputs are still intentionally reset.';

commit;
