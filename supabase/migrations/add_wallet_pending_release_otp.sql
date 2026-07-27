-- Solde ventes en attente (jusqu'à fin d'événement) + OTP reversement organisateur

DO $$ BEGIN
  ALTER TYPE public.wallet_ledger_entry_type ADD VALUE IF NOT EXISTS 'sale_pending';
EXCEPTION
  WHEN duplicate_object THEN NULL;
  WHEN undefined_object THEN NULL;
END $$;

-- Fallback si ADD VALUE IF NOT EXISTS n'est pas supporté
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum e
    JOIN pg_type t ON t.oid = e.enumtypid
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE n.nspname = 'public'
      AND t.typname = 'wallet_ledger_entry_type'
      AND e.enumlabel = 'sale_pending'
  ) THEN
    ALTER TYPE public.wallet_ledger_entry_type ADD VALUE 'sale_pending';
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.organizer_wallet_payout_otps (
  id              SERIAL PRIMARY KEY,
  organizer_id    INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount          INTEGER NOT NULL CHECK (amount > 0),
  code_hash       TEXT NOT NULL,
  expires_at      TIMESTAMPTZ NOT NULL,
  attempts        INTEGER NOT NULL DEFAULT 0,
  max_attempts    INTEGER NOT NULL DEFAULT 5,
  consumed_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallet_payout_otps_organizer_created
  ON public.organizer_wallet_payout_otps(organizer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_wallet_payout_otps_active
  ON public.organizer_wallet_payout_otps(organizer_id, expires_at)
  WHERE consumed_at IS NULL;

ALTER TABLE public.organizer_wallet_payout_otps DISABLE ROW LEVEL SECURITY;
