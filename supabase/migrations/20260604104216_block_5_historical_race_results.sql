begin;

create table if not exists public.race_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  distance text not null,
  finish_time_seconds integer not null,
  race_date date not null,
  source text not null default 'manual',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint race_results_distance_valid
    check (distance in ('5k', '10k', 'half_marathon', 'marathon')),
  constraint race_results_finish_time_positive
    check (finish_time_seconds > 0),
  constraint race_results_source_valid
    check (source in ('manual', 'strava')),
  constraint race_results_finish_time_reasonable
    check (
      (
        distance = '5k'
        and finish_time_seconds between 720 and 5400
      )
      or (
        distance = '10k'
        and finish_time_seconds between 1500 and 10800
      )
      or (
        distance = 'half_marathon'
        and finish_time_seconds between 3000 and 18000
      )
      or (
        distance = 'marathon'
        and finish_time_seconds between 6600 and 28800
      )
    )
);

create index if not exists race_results_user_id_idx
  on public.race_results(user_id);

create index if not exists race_results_profile_id_idx
  on public.race_results(profile_id);

create index if not exists race_results_user_race_date_idx
  on public.race_results(user_id, race_date desc);

drop trigger if exists race_results_set_updated_at on public.race_results;
create trigger race_results_set_updated_at
  before update on public.race_results
  for each row
  execute function public.set_updated_at();

alter table public.race_results enable row level security;

revoke all on table public.race_results from anon;
grant select, insert, update, delete on table public.race_results to authenticated;

drop policy if exists "Users can view their own race results."
  on public.race_results;
create policy "Users can view their own race results."
  on public.race_results
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own race results."
  on public.race_results;
create policy "Users can create their own race results."
  on public.race_results
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.profiles
      where profiles.id = race_results.profile_id
        and profiles.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can update their own race results."
  on public.race_results;
create policy "Users can update their own race results."
  on public.race_results
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.profiles
      where profiles.id = race_results.profile_id
        and profiles.user_id = (select auth.uid())
    )
  );

drop policy if exists "Users can delete their own race results."
  on public.race_results;
create policy "Users can delete their own race results."
  on public.race_results
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

comment on table public.race_results is
  'Block 5 historical race result inputs. User-owned manual and future Strava-detected race results.';
comment on column public.race_results.distance is
  'Race result distance: 5k, 10k, half_marathon, or marathon.';
comment on column public.race_results.finish_time_seconds is
  'Race result finish time stored as total seconds.';
comment on column public.race_results.race_date is
  'Date when the historical race result occurred.';
comment on column public.race_results.source is
  'Race result source: manual for Block 5 UI entries, strava for future detected results.';
comment on column public.race_results.notes is
  'Optional display context. Not used for deterministic plan generation logic.';

commit;
