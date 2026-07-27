-- Lie public.users à Supabase Auth (auth.users)
-- Exécuter dans Supabase → SQL Editor sur une base existante.

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS auth_id UUID UNIQUE;

COMMENT ON COLUMN public.users.auth_id IS
  'UUID Supabase Auth — visible dans Dashboard → Authentication → Users';
