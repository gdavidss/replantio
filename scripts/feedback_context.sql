-- Additive migration: existing feedback and RLS policies remain unchanged.
alter table public.replantio_feedback add column if not exists context jsonb;
notify pgrst, 'reload schema';
