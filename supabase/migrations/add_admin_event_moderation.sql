-- Admin event moderation: publication lifecycle, sales block, correction request, reports
DO $$ BEGIN
  CREATE TYPE public.event_publication_status AS ENUM ('draft', 'published', 'cancelled');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS publication_status public.event_publication_status NOT NULL DEFAULT 'published';

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS sales_blocked BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS correction_requested_at TIMESTAMPTZ;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS correction_note TEXT;

-- Existing rows stay published / sellable
UPDATE public.events
SET publication_status = 'published'
WHERE publication_status IS NULL;

CREATE INDEX IF NOT EXISTS idx_events_publication_status
  ON public.events(publication_status);

CREATE INDEX IF NOT EXISTS idx_events_sales_blocked
  ON public.events(sales_blocked)
  WHERE sales_blocked = true;

CREATE INDEX IF NOT EXISTS idx_events_correction_requested
  ON public.events(correction_requested_at)
  WHERE correction_requested_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.event_reports (
  id                 SERIAL PRIMARY KEY,
  reported_event_id  INTEGER NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  reporter_user_id   INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  report_type        TEXT NOT NULL DEFAULT 'other',
  message            TEXT NOT NULL,
  status             TEXT NOT NULL DEFAULT 'open',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_event_reports_event
  ON public.event_reports(reported_event_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_event_reports_status
  ON public.event_reports(status)
  WHERE status = 'open';

ALTER TABLE public.event_reports DISABLE ROW LEVEL SECURITY;
