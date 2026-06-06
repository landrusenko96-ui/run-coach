begin;

alter table public.profiles
  add column if not exists max_heart_rate integer,
  add column if not exists resting_heart_rate integer,
  add column if not exists lactate_threshold_heart_rate integer,
  add column if not exists threshold_pace_sec_per_km integer,
  add column if not exists vo2max numeric(5, 2),
  add column if not exists hr_zone_1_min integer,
  add column if not exists hr_zone_1_max integer,
  add column if not exists hr_zone_2_min integer,
  add column if not exists hr_zone_2_max integer,
  add column if not exists hr_zone_3_min integer,
  add column if not exists hr_zone_3_max integer,
  add column if not exists hr_zone_4_min integer,
  add column if not exists hr_zone_4_max integer,
  add column if not exists hr_zone_5_min integer,
  add column if not exists hr_zone_5_max integer;

alter table public.profiles
  drop constraint if exists profiles_max_heart_rate_reasonable,
  drop constraint if exists profiles_resting_heart_rate_reasonable,
  drop constraint if exists profiles_lactate_threshold_hr_reasonable,
  drop constraint if exists profiles_resting_hr_lower_than_max_hr,
  drop constraint if exists profiles_lactate_threshold_not_above_max_hr,
  drop constraint if exists profiles_threshold_pace_reasonable,
  drop constraint if exists profiles_vo2max_reasonable,
  drop constraint if exists profiles_hr_zone_1_valid,
  drop constraint if exists profiles_hr_zone_2_valid,
  drop constraint if exists profiles_hr_zone_3_valid,
  drop constraint if exists profiles_hr_zone_4_valid,
  drop constraint if exists profiles_hr_zone_5_valid,
  drop constraint if exists profiles_hr_zones_ordered;

alter table public.profiles
  add constraint profiles_max_heart_rate_reasonable
    check (
      max_heart_rate is null
      or max_heart_rate between 100 and 240
    ),
  add constraint profiles_resting_heart_rate_reasonable
    check (
      resting_heart_rate is null
      or resting_heart_rate between 30 and 100
    ),
  add constraint profiles_lactate_threshold_hr_reasonable
    check (
      lactate_threshold_heart_rate is null
      or lactate_threshold_heart_rate between 100 and 230
    ),
  add constraint profiles_resting_hr_lower_than_max_hr
    check (
      resting_heart_rate is null
      or max_heart_rate is null
      or resting_heart_rate < max_heart_rate
    ),
  add constraint profiles_lactate_threshold_not_above_max_hr
    check (
      lactate_threshold_heart_rate is null
      or max_heart_rate is null
      or lactate_threshold_heart_rate <= max_heart_rate
    ),
  add constraint profiles_threshold_pace_reasonable
    check (
      threshold_pace_sec_per_km is null
      or threshold_pace_sec_per_km between 150 and 600
    ),
  add constraint profiles_vo2max_reasonable
    check (
      vo2max is null
      or vo2max between 20 and 90
    ),
  add constraint profiles_hr_zone_1_valid
    check (
      (
        hr_zone_1_min is null
        and hr_zone_1_max is null
      )
      or (
        hr_zone_1_min is not null
        and hr_zone_1_max is not null
        and
        hr_zone_1_min between 30 and 240
        and hr_zone_1_max between 30 and 240
        and hr_zone_1_min <= hr_zone_1_max
      )
    ),
  add constraint profiles_hr_zone_2_valid
    check (
      (
        hr_zone_2_min is null
        and hr_zone_2_max is null
      )
      or (
        hr_zone_2_min is not null
        and hr_zone_2_max is not null
        and
        hr_zone_2_min between 30 and 240
        and hr_zone_2_max between 30 and 240
        and hr_zone_2_min <= hr_zone_2_max
      )
    ),
  add constraint profiles_hr_zone_3_valid
    check (
      (
        hr_zone_3_min is null
        and hr_zone_3_max is null
      )
      or (
        hr_zone_3_min is not null
        and hr_zone_3_max is not null
        and
        hr_zone_3_min between 30 and 240
        and hr_zone_3_max between 30 and 240
        and hr_zone_3_min <= hr_zone_3_max
      )
    ),
  add constraint profiles_hr_zone_4_valid
    check (
      (
        hr_zone_4_min is null
        and hr_zone_4_max is null
      )
      or (
        hr_zone_4_min is not null
        and hr_zone_4_max is not null
        and
        hr_zone_4_min between 30 and 240
        and hr_zone_4_max between 30 and 240
        and hr_zone_4_min <= hr_zone_4_max
      )
    ),
  add constraint profiles_hr_zone_5_valid
    check (
      (
        hr_zone_5_min is null
        and hr_zone_5_max is null
      )
      or (
        hr_zone_5_min is not null
        and hr_zone_5_max is not null
        and
        hr_zone_5_min between 30 and 240
        and hr_zone_5_max between 30 and 240
        and hr_zone_5_min <= hr_zone_5_max
      )
    ),
  add constraint profiles_hr_zones_ordered
    check (
      (
        hr_zone_1_max is null
        or hr_zone_2_min is null
        or hr_zone_1_max <= hr_zone_2_min
      )
      and (
        hr_zone_1_max is null
        or hr_zone_3_min is null
        or hr_zone_1_max <= hr_zone_3_min
      )
      and (
        hr_zone_1_max is null
        or hr_zone_4_min is null
        or hr_zone_1_max <= hr_zone_4_min
      )
      and (
        hr_zone_1_max is null
        or hr_zone_5_min is null
        or hr_zone_1_max <= hr_zone_5_min
      )
      and (
        hr_zone_2_max is null
        or hr_zone_3_min is null
        or hr_zone_2_max <= hr_zone_3_min
      )
      and (
        hr_zone_2_max is null
        or hr_zone_4_min is null
        or hr_zone_2_max <= hr_zone_4_min
      )
      and (
        hr_zone_2_max is null
        or hr_zone_5_min is null
        or hr_zone_2_max <= hr_zone_5_min
      )
      and (
        hr_zone_3_max is null
        or hr_zone_4_min is null
        or hr_zone_3_max <= hr_zone_4_min
      )
      and (
        hr_zone_3_max is null
        or hr_zone_5_min is null
        or hr_zone_3_max <= hr_zone_5_min
      )
      and (
        hr_zone_4_max is null
        or hr_zone_5_min is null
        or hr_zone_4_max <= hr_zone_5_min
      )
    );

comment on column public.profiles.max_heart_rate is
  'Block 4 optional physiology input. Manual maximum heart rate in BPM.';
comment on column public.profiles.resting_heart_rate is
  'Block 4 optional physiology input. Manual resting heart rate in BPM.';
comment on column public.profiles.lactate_threshold_heart_rate is
  'Block 4 optional physiology input. Manual lactate-threshold heart rate in BPM.';
comment on column public.profiles.threshold_pace_sec_per_km is
  'Block 4 optional physiology input. Manual threshold pace in seconds per kilometer.';
comment on column public.profiles.vo2max is
  'Block 4 optional physiology input. Manual VO2max value.';
comment on column public.profiles.hr_zone_1_min is
  'Block 4 optional physiology input. Heart-rate zone 1 minimum BPM.';
comment on column public.profiles.hr_zone_1_max is
  'Block 4 optional physiology input. Heart-rate zone 1 maximum BPM.';
comment on column public.profiles.hr_zone_2_min is
  'Block 4 optional physiology input. Heart-rate zone 2 minimum BPM.';
comment on column public.profiles.hr_zone_2_max is
  'Block 4 optional physiology input. Heart-rate zone 2 maximum BPM.';
comment on column public.profiles.hr_zone_3_min is
  'Block 4 optional physiology input. Heart-rate zone 3 minimum BPM.';
comment on column public.profiles.hr_zone_3_max is
  'Block 4 optional physiology input. Heart-rate zone 3 maximum BPM.';
comment on column public.profiles.hr_zone_4_min is
  'Block 4 optional physiology input. Heart-rate zone 4 minimum BPM.';
comment on column public.profiles.hr_zone_4_max is
  'Block 4 optional physiology input. Heart-rate zone 4 maximum BPM.';
comment on column public.profiles.hr_zone_5_min is
  'Block 4 optional physiology input. Heart-rate zone 5 minimum BPM.';
comment on column public.profiles.hr_zone_5_max is
  'Block 4 optional physiology input. Heart-rate zone 5 maximum BPM.';

comment on table public.profiles is
  'Hidden user-owned profile anchor with rebuilt race-generator input blocks. Other runner setup inputs are still intentionally reset.';

commit;
