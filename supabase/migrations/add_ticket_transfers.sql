-- Transfert de billets contrôlé
-- - Nouveau QR à chaque transfert (ancien QR invalidé via status=transferred)
-- - Audit trail + compteur de transferts
-- - Contrôle par événement (activation + fenêtre de verrouillage)

ALTER TABLE public.tickets
  ADD COLUMN IF NOT EXISTS transfer_count INTEGER NOT NULL DEFAULT 0;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS transfers_enabled BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS transfer_lock_hours INTEGER NOT NULL DEFAULT 6;

CREATE TABLE IF NOT EXISTS public.ticket_transfers (
  id                  SERIAL PRIMARY KEY,
  from_ticket_id      INTEGER NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
  to_ticket_id        INTEGER NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
  from_order_id       INTEGER NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  to_order_id         INTEGER NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  from_user_id        INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  to_user_id          INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  recipient_name      TEXT NOT NULL,
  recipient_email     TEXT NOT NULL,
  transfer_index      INTEGER NOT NULL DEFAULT 1,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ticket_transfers_from_ticket
  ON public.ticket_transfers (from_ticket_id);
CREATE INDEX IF NOT EXISTS idx_ticket_transfers_to_user
  ON public.ticket_transfers (to_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ticket_transfers_from_user
  ON public.ticket_transfers (from_user_id, created_at DESC);

COMMENT ON COLUMN public.tickets.transfer_count IS
  'Nombre de transferts déjà effectués sur la lignée du billet';
COMMENT ON COLUMN public.events.transfers_enabled IS
  'Autorise les transferts pour cet événement';
COMMENT ON COLUMN public.events.transfer_lock_hours IS
  'Heures avant le début de l''événement pendant lesquelles le transfert est bloqué';
