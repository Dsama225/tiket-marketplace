-- Admin user moderation + audit + reports
DO $$ BEGIN
  CREATE TYPE public.user_account_status AS ENUM ('active', 'suspended', 'banned', 'deleted');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS account_status public.user_account_status NOT NULL DEFAULT 'active';

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS purchase_blocked BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS organizer_access_blocked BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS flagged_dispute BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS flagged_fraud BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS anonymized_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_users_account_status ON public.users(account_status);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON public.users(created_at DESC);

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id              SERIAL PRIMARY KEY,
  admin_email     TEXT NOT NULL,
  target_user_id  INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  action          TEXT NOT NULL,
  reason          TEXT,
  metadata        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_target ON public.admin_audit_logs(target_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created ON public.admin_audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS public.user_reports (
  id                SERIAL PRIMARY KEY,
  reported_user_id  INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reporter_user_id  INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  report_type       TEXT NOT NULL DEFAULT 'other',
  message           TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'open',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_reports_reported ON public.user_reports(reported_user_id, created_at DESC);
