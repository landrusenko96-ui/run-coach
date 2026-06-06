begin;

alter table public.race_results
  drop column if exists notes;

comment on table public.race_results is
  'Block 5 historical race result inputs. User-owned manual and future Strava-detected race results.';

commit;
