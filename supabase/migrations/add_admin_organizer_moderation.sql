-- Admin organizer moderation: validation lifecycle + commission + event suspend
DO $$ BEGIN
  CREATE TYPE public.organizer_status AS ENUM ('pending', 'approved', 'rejected', 'suspended');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS organizer_status public.organizer_status;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS commission_rate REAL;

-- Existing organizers are treated as already validated
UPDATE public.users
SET organizer_status = 'approved'
WHERE role = 'organizer'
  AND organizer_status IS NULL;

CREATE INDEX IF NOT EXISTS idx_users_organizer_status
  ON public.users(organizer_status)
  WHERE role = 'organizer';

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_events_is_suspended ON public.events(is_suspended)
  WHERE is_suspended = true;
