-- Ledger portefeuille + demandes de retrait organisateur
DO $$ BEGIN
  CREATE TYPE public.wallet_ledger_entry_type AS ENUM (
    'sale_net',
    'payout_hold',
    'payout_release',
    'adjustment'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.wallet_payout_status AS ENUM (
    'pending',
    'cancelled',
    'paid',
    'rejected'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.organizer_wallet_ledger (
  id                SERIAL PRIMARY KEY,
  organizer_id      INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  wallet_id         INTEGER REFERENCES public.organizer_wallets(id) ON DELETE SET NULL,
  entry_type        public.wallet_ledger_entry_type NOT NULL,
  amount            INTEGER NOT NULL,
  currency          TEXT NOT NULL DEFAULT 'XOF',
  balance_after     INTEGER NOT NULL,
  reference_type    TEXT,
  reference_id      INTEGER,
  idempotency_key   TEXT NOT NULL UNIQUE,
  description       TEXT,
  metadata          JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallet_ledger_organizer_created
  ON public.organizer_wallet_ledger(organizer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wallet_ledger_reference
  ON public.organizer_wallet_ledger(reference_type, reference_id);

CREATE TABLE IF NOT EXISTS public.organizer_wallet_payouts (
  id                SERIAL PRIMARY KEY,
  organizer_id      INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  wallet_id         INTEGER NOT NULL REFERENCES public.organizer_wallets(id) ON DELETE CASCADE,
  amount            INTEGER NOT NULL CHECK (amount > 0),
  currency          TEXT NOT NULL DEFAULT 'XOF',
  status            public.wallet_payout_status NOT NULL DEFAULT 'pending',
  payout_method     public.wallet_payout_method NOT NULL,
  account_name      TEXT NOT NULL,
  account_number    TEXT NOT NULL,
  bank_name         TEXT,
  ledger_hold_id    INTEGER REFERENCES public.organizer_wallet_ledger(id) ON DELETE SET NULL,
  rejection_reason  TEXT,
  requested_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at      TIMESTAMPTZ,
  processed_by      TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallet_payouts_organizer_status
  ON public.organizer_wallet_payouts(organizer_id, status, requested_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_payouts_one_pending
  ON public.organizer_wallet_payouts(organizer_id)
  WHERE status = 'pending';

DROP TRIGGER IF EXISTS organizer_wallet_payouts_set_updated_at ON public.organizer_wallet_payouts;
CREATE TRIGGER organizer_wallet_payouts_set_updated_at
  BEFORE UPDATE ON public.organizer_wallet_payouts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.organizer_wallet_ledger DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizer_wallet_payouts DISABLE ROW LEVEL SECURITY;
