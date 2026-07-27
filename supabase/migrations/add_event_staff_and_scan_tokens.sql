-- Staff members per event (scanner / manager roles)
DO $$ BEGIN
  CREATE TYPE public.event_staff_role AS ENUM ('scanner', 'manager');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.event_staff (
  id          SERIAL PRIMARY KEY,
  event_id    INTEGER NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role        public.event_staff_role NOT NULL DEFAULT 'scanner',
  invited_by  INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at  TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS event_staff_active_unique
  ON public.event_staff (event_id, user_id)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_event_staff_user_id ON public.event_staff(user_id);
CREATE INDEX IF NOT EXISTS idx_event_staff_event_id ON public.event_staff(event_id);

-- Temporary scan links for volunteers without accounts
CREATE TABLE IF NOT EXISTS public.event_scan_tokens (
  id          SERIAL PRIMARY KEY,
  event_id    INTEGER NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  token       TEXT NOT NULL UNIQUE,
  label       TEXT,
  created_by  INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_event_scan_tokens_event_id ON public.event_scan_tokens(event_id);
CREATE INDEX IF NOT EXISTS idx_event_scan_tokens_token ON public.event_scan_tokens(token);

ALTER TABLE public.event_staff DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_scan_tokens DISABLE ROW LEVEL SECURITY;
