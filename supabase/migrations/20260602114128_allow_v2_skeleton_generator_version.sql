-- Allow the temporary v2 skeleton generator to save plans while v1 remains
-- preserved for legacy/reference tests.

alter table public.training_plans
  drop constraint if exists training_plans_generator_version_valid;

alter table public.training_plans
  add constraint training_plans_generator_version_valid
    check (generator_version in ('rule_based_v1', 'rule_based_v2_skeleton'));
