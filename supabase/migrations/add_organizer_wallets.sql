-- Portefeuille organisateur : KYC + validation admin avant accès
DO $$ BEGIN
  CREATE TYPE public.wallet_request_status AS ENUM (
    'none',
    'pending',
    'approved',
    'rejected',
    'suspended'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.wallet_payout_method AS ENUM (
    'orange_money',
    'mtn_momo',
    'wave',
    'flooz',
    'bank'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.organizer_wallets (
  id                    SERIAL PRIMARY KEY,
  organizer_id          INTEGER NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  status                public.wallet_request_status NOT NULL DEFAULT 'pending',
  legal_name            TEXT NOT NULL,
  document_type         TEXT NOT NULL CHECK (document_type IN ('id_card', 'company')),
  id_document_front_path TEXT,
  id_document_back_path  TEXT,
  company_document_path  TEXT,
  payout_method         public.wallet_payout_method NOT NULL,
  account_name          TEXT NOT NULL,
  account_number        TEXT NOT NULL,
  bank_name             TEXT,
  email_verified_at_submit BOOLEAN NOT NULL DEFAULT false,
  rejection_reason      TEXT,
  reviewed_by           TEXT,
  reviewed_at           TIMESTAMPTZ,
  submitted_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_organizer_wallets_status
  ON public.organizer_wallets(status);

CREATE INDEX IF NOT EXISTS idx_organizer_wallets_submitted
  ON public.organizer_wallets(submitted_at DESC);

DROP TRIGGER IF EXISTS organizer_wallets_set_updated_at ON public.organizer_wallets;
CREATE TRIGGER organizer_wallets_set_updated_at
  BEFORE UPDATE ON public.organizer_wallets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Bucket privé pour pièces d'identité / docs entreprise (accès via URL signée admin)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'organizer-wallet-docs',
  'organizer-wallet-docs',
  FALSE,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']::text[]
)
ON CONFLICT (id) DO NOTHING;
