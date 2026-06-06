-- Remove open-ended profile text fields that no longer influence active plan
-- generation. Structured injury booleans and quantifiable/profile-select inputs
-- remain.

alter table public.profiles
  drop column if exists injury_notes,
  drop column if exists injury_risk_notes,
  drop column if exists previous_half_marathon_history,
  drop column if exists previous_marathon_history;
