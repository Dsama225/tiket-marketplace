-- Admin versements : statuts + référence de paiement
-- IMPORTANT: exécuter chaque bloc dans sa propre transaction (enum ADD VALUE
-- doit être commit avant usage dans un index). Voir scripts/apply-admin-payouts-migration.mjs

DO $$ BEGIN
  ALTER TYPE public.wallet_payout_status ADD VALUE IF NOT EXISTS 'deferred';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- COMMIT required before next statement that uses 'deferred'

DO $$ BEGIN
  ALTER TYPE public.wallet_payout_status ADD VALUE IF NOT EXISTS 'failed';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.organizer_wallet_payouts
  ADD COLUMN IF NOT EXISTS payment_reference TEXT;

ALTER TABLE public.organizer_wallet_payouts
  ADD COLUMN IF NOT EXISTS admin_note TEXT;

-- Une seule demande active (pending ou reportée) par organisateur
DROP INDEX IF EXISTS idx_wallet_payouts_one_pending;
CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_payouts_one_active
  ON public.organizer_wallet_payouts(organizer_id)
  WHERE status IN ('pending', 'deferred');
