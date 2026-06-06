-- Reset user-entered setup inputs while keeping FK anchor tables.
--
-- This migration is intentionally destructive and local-only until manually
-- reviewed/applied. It removes profile, race-goal, and plan-generation setup
-- fields so those inputs can be rebuilt from scratch later.

begin;

update public.profiles
set
  username = coalesce(nullif(trim(username), ''), 'runner-' || left(id::text, 8)),
  display_name = coalesce(nullif(trim(display_name), ''), 'Runner');

alter table public.profiles
  drop column if exists birth_year,
  drop column if exists sex,
  drop column if exists height_cm,
  drop column if exists weight_kg,
  drop column if exists current_weekly_mileage_km,
  drop column if exists longest_recent_run_km,
  drop column if exists easy_pace_sec_per_km,
  drop column if exists threshold_pace_sec_per_km,
  drop column if exists max_heart_rate,
  drop column if exists resting_heart_rate,
  drop column if exists lactate_threshold_heart_rate,
  drop column if exists aerobic_threshold_heart_rate,
  drop column if exists user_hr_zones,
  drop column if exists aerobic_threshold_pace_sec_per_km,
  drop column if exists threshold_power_watts,
  drop column if exists critical_power_watts,
  drop column if exists easy_power_min_watts,
  drop column if exists easy_power_max_watts,
  drop column if exists user_power_zones,
  drop column if exists vo2max,
  drop column if exists vo2max_source,
  drop column if exists zones_source_priority,
  drop column if exists physiology_updated_at,
  drop column if exists available_training_days,
  drop column if exists running_days_per_week,
  drop column if exists preferred_long_run_day,
  drop column if exists terrain_available,
  drop column if exists training_aggressiveness,
  drop column if exists maximum_weekday_session_duration_min,
  drop column if exists maximum_weekend_session_duration_min,
  drop column if exists running_experience_level,
  drop column if exists current_pain_or_injury,
  drop column if exists serious_recent_injury,
  drop column if exists preferred_rest_day,
  drop column if exists preferred_workout_days,
  drop column if exists cross_training_available,
  drop column if exists double_run_willingness,
  drop column if exists typical_surface,
  drop column if exists typical_elevation_profile,
  drop column if exists manual_six_week_history,
  drop column if exists manual_six_week_history_updated_at,
  drop column if exists injury_notes,
  drop column if exists injury_risk_notes,
  drop column if exists previous_half_marathon_history,
  drop column if exists previous_marathon_history;

alter table public.race_goals
  drop column if exists race_name,
  drop column if exists race_date,
  drop column if exists distance,
  drop column if exists target_finish_time_sec,
  drop column if exists target_priority,
  drop column if exists race_priority,
  drop column if exists goal_flexibility,
  drop column if exists race_course_profile,
  drop column if exists course_elevation_notes,
  drop column if exists expected_weather_notes;

comment on table public.profiles is
  'Hidden user-owned profile anchor. Runner setup inputs were reset and will be rebuilt later.';

comment on table public.race_goals is
  'Compatibility anchor for existing plan foreign keys. Race setup inputs were reset and will be rebuilt later.';

commit;
