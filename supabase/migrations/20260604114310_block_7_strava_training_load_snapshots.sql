begin;

create table if not exists public.strava_training_load_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  reference_date timestamptz not null,
  lookback_days integer not null default 56,
  window_start date not null,
  window_end date not null,
  included_activity_count integer not null default 0,
  excluded_short_run_count integer not null default 0,
  excluded_invalid_activity_count integer not null default 0,
  suspicious_activity_count integer not null default 0,
  weekly_summaries_json jsonb not null default '[]'::jsonb,
  aggregate_metrics_json jsonb not null default '{}'::jsonb,
  data_quality text not null default 'none',
  warnings_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint strava_training_load_snapshots_lookback_days_positive
    check (lookback_days > 0),
  constraint strava_training_load_snapshots_window_valid
    check (window_start <= window_end),
  constraint strava_training_load_snapshots_counts_non_negative
    check (
      included_activity_count >= 0
      and excluded_short_run_count >= 0
      and excluded_invalid_activity_count >= 0
      and suspicious_activity_count >= 0
    ),
  constraint strava_training_load_snapshots_weekly_json_array
    check (jsonb_typeof(weekly_summaries_json) = 'array'),
  constraint strava_training_load_snapshots_aggregate_json_object
    check (jsonb_typeof(aggregate_metrics_json) = 'object'),
  constraint strava_training_load_snapshots_warnings_json_array
    check (jsonb_typeof(warnings_json) = 'array'),
  constraint strava_training_load_snapshots_data_quality_valid
    check (data_quality in ('none', 'low', 'medium', 'high'))
);

create unique index if not exists strava_training_load_snapshots_reference_key
  on public.strava_training_load_snapshots(
    user_id,
    profile_id,
    reference_date,
    lookback_days
  );

create index if not exists strava_training_load_snapshots_user_profile_reference_idx
  on public.strava_training_load_snapshots(
    user_id,
    profile_id,
    reference_date desc
  );

drop trigger if exists strava_training_load_snapshots_set_updated_at
  on public.strava_training_load_snapshots;
create trigger strava_training_load_snapshots_set_updated_at
  before update on public.strava_training_load_snapshots
  for each row
  execute function public.set_updated_at();

alter table public.strava_training_load_snapshots enable row level security;

revoke all on table public.strava_training_load_snapshots from anon;
grant select, insert, update, delete
  on table public.strava_training_load_snapshots
  to authenticated;

drop policy if exists "Users can view their own Strava training load snapshots."
  on public.strava_training_load_snapshots;
create policy "Users can view their own Strava training load snapshots."
  on public.strava_training_load_snapshots
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own Strava training load snapshots."
  on public.strava_training_load_snapshots;
create policy "Users can create their own Strava training load snapshots."
  on public.strava_training_load_snapshots
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.profiles
      where profiles.id = strava_training_load_snapshots.profile_id
        and profiles.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can update their own Strava training load snapshots."
  on public.strava_training_load_snapshots;
create policy "Users can update their own Strava training load snapshots."
  on public.strava_training_load_snapshots
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.profiles
      where profiles.id = strava_training_load_snapshots.profile_id
        and profiles.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can delete their own Strava training load snapshots."
  on public.strava_training_load_snapshots;
create policy "Users can delete their own Strava training load snapshots."
  on public.strava_training_load_snapshots
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

comment on table public.strava_training_load_snapshots is
  'Block 7 deterministic training-load metrics calculated from stored Strava raw run history.';
comment on column public.strava_training_load_snapshots.reference_date is
  'Date/time used to anchor the 56-day rolling calculation window.';
comment on column public.strava_training_load_snapshots.window_start is
  'Oldest local date included in the rolling lookback window.';
comment on column public.strava_training_load_snapshots.window_end is
  'Newest local date included in the rolling lookback window.';
comment on column public.strava_training_load_snapshots.weekly_summaries_json is
  'Eight weekly training-load summary buckets, oldest to newest.';
comment on column public.strava_training_load_snapshots.aggregate_metrics_json is
  'Aggregate 8-week deterministic Strava load metrics.';
comment on column public.strava_training_load_snapshots.data_quality is
  'Training-load data quality label: none, low, medium, or high.';
comment on column public.strava_training_load_snapshots.warnings_json is
  'Human-readable calculation warnings for audit and UI display.';

commit;
