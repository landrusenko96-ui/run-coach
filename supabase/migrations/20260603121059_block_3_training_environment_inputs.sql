begin;

alter table public.profiles
  add column if not exists flat_route_available boolean not null default true,
  add column if not exists hills_available boolean not null default false,
  add column if not exists track_available boolean not null default false,
  add column if not exists treadmill_available boolean not null default false,
  add column if not exists typical_training_surface text not null default 'road';

alter table public.profiles
  drop constraint if exists profiles_typical_training_surface_valid;

alter table public.profiles
  add constraint profiles_typical_training_surface_valid
    check (
      typical_training_surface in (
        'road',
        'trail',
        'treadmill',
        'mixed',
        'unknown'
      )
    );

comment on column public.profiles.flat_route_available is
  'Block 3 training environment input. Whether flat routes are available.';
comment on column public.profiles.hills_available is
  'Block 3 training environment input. Whether hills are available.';
comment on column public.profiles.track_available is
  'Block 3 training environment input. Whether a track is available.';
comment on column public.profiles.treadmill_available is
  'Block 3 training environment input. Whether a treadmill is available.';
comment on column public.profiles.typical_training_surface is
  'Block 3 training environment input. road, trail, treadmill, mixed, or unknown.';

comment on table public.profiles is
  'Hidden user-owned profile anchor with Block 2 schedule and Block 3 environment inputs. Other runner setup inputs are still intentionally reset.';

commit;
