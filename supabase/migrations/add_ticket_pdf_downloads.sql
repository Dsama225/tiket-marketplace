-- =============================================================================
-- Migration : table ticket_pdf_downloads (statistiques — téléchargements PDF)
-- =============================================================================
-- À exécuter dans Supabase Dashboard → SQL Editor → New query → Run
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.ticket_pdf_downloads (
  id             SERIAL PRIMARY KEY,
  ticket_id      INTEGER NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
  event_id       INTEGER NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  downloaded_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ticket_pdf_downloads_event_id ON public.ticket_pdf_downloads(event_id);
CREATE INDEX IF NOT EXISTS idx_ticket_pdf_downloads_downloaded_at ON public.ticket_pdf_downloads(downloaded_at DESC);

ALTER TABLE public.ticket_pdf_downloads DISABLE ROW LEVEL SECURITY;
