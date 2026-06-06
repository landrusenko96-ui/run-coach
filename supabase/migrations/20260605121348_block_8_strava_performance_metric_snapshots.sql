begin;

create table if not exists public.strava_performance_metric_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  reference_date timestamptz not null,
  lookback_days integer not null default 56,
  window_start date not null,
  window_end date not null,
  included_activity_count integer not null default 0,
  data_quality text not null default 'none',
  confidence text not null default 'none',
  performance_anchor_candidates_json jsonb not null default '[]'::jsonb,
  best_efforts_json jsonb not null default '{}'::jsonb,
  pace_estimates_json jsonb not null default '{}'::jsonb,
  durability_indicators_json jsonb not null default '{}'::jsonb,
  effort_classification_summary_json jsonb not null default '{}'::jsonb,
  warnings_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint strava_performance_metric_snapshots_lookback_days_positive
    check (lookback_days > 0),
  constraint strava_performance_metric_snapshots_window_valid
    check (window_start <= window_end),
  constraint strava_performance_metric_snapshots_count_non_negative
    check (included_activity_count >= 0),
  constraint strava_performance_metric_snapshots_data_quality_valid
    check (data_quality in ('none', 'low', 'medium', 'high')),
  constraint strava_performance_metric_snapshots_confidence_valid
    check (confidence in ('none', 'low', 'medium', 'high')),
  constraint strava_performance_metric_snapshots_candidates_json_array
    check (jsonb_typeof(performance_anchor_candidates_json) = 'array'),
  constraint strava_performance_metric_snapshots_best_efforts_json_object
    check (jsonb_typeof(best_efforts_json) = 'object'),
  constraint strava_performance_metric_snapshots_pace_json_object
    check (jsonb_typeof(pace_estimates_json) = 'object'),
  constraint strava_performance_metric_snapshots_durability_json_object
    check (jsonb_typeof(durability_indicators_json) = 'object'),
  constraint strava_performance_metric_snapshots_effort_json_object
    check (jsonb_typeof(effort_classification_summary_json) = 'object'),
  constraint strava_performance_metric_snapshots_warnings_json_array
    check (jsonb_typeof(warnings_json) = 'array')
);

create unique index if not exists strava_performance_metric_snapshots_reference_key
  on public.strava_performance_metric_snapshots(
    user_id,
    profile_id,
    reference_date,
    lookback_days
  );

create index if not exists strava_performance_metric_snapshots_user_profile_reference_idx
  on public.strava_performance_metric_snapshots(
    user_id,
    profile_id,
    reference_date desc
  );

drop trigger if exists strava_performance_metric_snapshots_set_updated_at
  on public.strava_performance_metric_snapshots;
create trigger strava_performance_metric_snapshots_set_updated_at
  before update on public.strava_performance_metric_snapshots
  for each row
  execute function public.set_updated_at();

alter table public.strava_performance_metric_snapshots enable row level security;

revoke all on table public.strava_performance_metric_snapshots from anon;
grant select, insert, update, delete
  on table public.strava_performance_metric_snapshots
  to authenticated;

drop policy if exists "Users can view their own Strava performance snapshots."
  on public.strava_performance_metric_snapshots;
create policy "Users can view their own Strava performance snapshots."
  on public.strava_performance_metric_snapshots
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own Strava performance snapshots."
  on public.strava_performance_metric_snapshots;
create policy "Users can create their own Strava performance snapshots."
  on public.strava_performance_metric_snapshots
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.profiles
      where profiles.id = strava_performance_metric_snapshots.profile_id
        and profiles.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can update their own Strava performance snapshots."
  on public.strava_performance_metric_snapshots;
create policy "Users can update their own Strava performance snapshots."
  on public.strava_performance_metric_snapshots
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.profiles
      where profiles.id = strava_performance_metric_snapshots.profile_id
        and profiles.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can delete their own Strava performance snapshots."
  on public.strava_performance_metric_snapshots;
create policy "Users can delete their own Strava performance snapshots."
  on public.strava_performance_metric_snapshots
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

comment on table public.strava_performance_metric_snapshots is
  'Block 8 deterministic Strava-derived performance and capability metrics.';
comment on column public.strava_performance_metric_snapshots.reference_date is
  'Date/time used to anchor the 56-day rolling performance calculation window.';
comment on column public.strava_performance_metric_snapshots.performance_anchor_candidates_json is
  'Best-effort and hard-effort candidates considered for current capability estimates.';
comment on column public.strava_performance_metric_snapshots.best_efforts_json is
  'Best recent 5K, 10K, HM-like, and long-run effort summaries.';
comment on column public.strava_performance_metric_snapshots.pace_estimates_json is
  'Easy pace, threshold pace, and current race estimates from recent Strava evidence.';
comment on column public.strava_performance_metric_snapshots.durability_indicators_json is
  'Stream/load-derived pace fade, HR drift, and long-run durability indicators.';
comment on column public.strava_performance_metric_snapshots.effort_classification_summary_json is
  'Counts and data availability summaries for recent Strava effort classification.';
comment on column public.strava_performance_metric_snapshots.confidence is
  'Overall performance estimate confidence: none, low, medium, or high.';
comment on column public.strava_performance_metric_snapshots.warnings_json is
  'Human-readable calculation warnings for audit and UI display.';

commit;
