-- =============================================================================
-- BilletCI — Schéma Supabase
-- =============================================================================
-- Coller ce script dans : Supabase Dashboard → SQL Editor → New query → Run
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Fonction utilitaire : mise à jour automatique de updated_at
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- -----------------------------------------------------------------------------
-- 1. UTILISATEURS (acheteurs + organisateurs)
-- -----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('client', 'organizer');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.user_account_status AS ENUM ('active', 'suspended', 'banned', 'deleted');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.organizer_status AS ENUM ('pending', 'approved', 'rejected', 'suspended');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.users (
  id            SERIAL PRIMARY KEY,
  auth_id       UUID UNIQUE,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  phone         TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          public.user_role NOT NULL DEFAULT 'client',
  avatar_url    TEXT,
  account_status public.user_account_status NOT NULL DEFAULT 'active',
  organizer_status public.organizer_status,
  commission_rate REAL,
  purchase_blocked BOOLEAN NOT NULL DEFAULT false,
  organizer_access_blocked BOOLEAN NOT NULL DEFAULT false,
  flagged_dispute BOOLEAN NOT NULL DEFAULT false,
  flagged_fraud BOOLEAN NOT NULL DEFAULT false,
  session_version INTEGER NOT NULL DEFAULT 0,
  deleted_at    TIMESTAMPTZ,
  anonymized_at TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS role public.user_role NOT NULL DEFAULT 'client';

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS auth_id UUID UNIQUE;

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

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS organizer_status public.organizer_status;

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS commission_rate REAL;

CREATE INDEX IF NOT EXISTS idx_users_account_status ON public.users(account_status);
CREATE INDEX IF NOT EXISTS idx_users_created_at ON public.users(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_users_organizer_status
  ON public.users(organizer_status)
  WHERE role = 'organizer';
COMMENT ON COLUMN public.users.auth_id IS
  'UUID Supabase Auth — lié à Authentication → Users dans le dashboard';

DROP TRIGGER IF EXISTS users_set_updated_at ON public.users;
CREATE TRIGGER users_set_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. ÉVÉNEMENTS
-- -----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.event_publication_status AS ENUM ('draft', 'published', 'cancelled');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.events (
  id                        SERIAL PRIMARY KEY,
  title                     TEXT NOT NULL,
  description               TEXT NOT NULL,
  category                  TEXT NOT NULL,
  city                      TEXT NOT NULL,
  venue                     TEXT NOT NULL,
  address                   TEXT,
  map_url                   TEXT,
  date                      TIMESTAMPTZ NOT NULL,
  end_date                  TIMESTAMPTZ,
  image_url                 TEXT NOT NULL,
  images                    TEXT[] NOT NULL DEFAULT '{}',
  currency                  TEXT NOT NULL DEFAULT 'XOF',
  total_seats               INTEGER,
  remaining_seats           INTEGER,
  is_featured               BOOLEAN NOT NULL DEFAULT FALSE,
  is_suspended              BOOLEAN NOT NULL DEFAULT FALSE,
  publication_status        public.event_publication_status NOT NULL DEFAULT 'published',
  sales_blocked             BOOLEAN NOT NULL DEFAULT FALSE,
  require_id_check          BOOLEAN NOT NULL DEFAULT FALSE,
  transfers_enabled         BOOLEAN NOT NULL DEFAULT TRUE,
  transfer_lock_hours       INTEGER NOT NULL DEFAULT 6,
  correction_requested_at   TIMESTAMPTZ,
  correction_note           TEXT,
  organizer_id              INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS publication_status public.event_publication_status NOT NULL DEFAULT 'published';
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS sales_blocked BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS require_id_check BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS transfers_enabled BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS transfer_lock_hours INTEGER NOT NULL DEFAULT 6;
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS correction_requested_at TIMESTAMPTZ;
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS correction_note TEXT;

CREATE INDEX IF NOT EXISTS idx_events_category ON public.events(category);
CREATE INDEX IF NOT EXISTS idx_events_is_suspended ON public.events(is_suspended)
  WHERE is_suspended = true;
CREATE INDEX IF NOT EXISTS idx_events_sales_blocked ON public.events(sales_blocked)
  WHERE sales_blocked = true;
CREATE INDEX IF NOT EXISTS idx_events_publication_status ON public.events(publication_status);
CREATE INDEX IF NOT EXISTS idx_events_city ON public.events(city);
CREATE INDEX IF NOT EXISTS idx_events_date ON public.events(date);
CREATE INDEX IF NOT EXISTS idx_events_is_featured ON public.events(is_featured) WHERE is_featured = TRUE;
CREATE INDEX IF NOT EXISTS idx_events_organizer_id ON public.events(organizer_id);

DROP TRIGGER IF EXISTS events_set_updated_at ON public.events;
CREATE TRIGGER events_set_updated_at
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 3. TYPES DE BILLETS (tarifs par événement)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ticket_types (
  id               SERIAL PRIMARY KEY,
  event_id         INTEGER NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  description      TEXT NOT NULL DEFAULT '',
  price            REAL NOT NULL,
  currency         TEXT NOT NULL DEFAULT 'XOF',
  total_seats      INTEGER,
  remaining_seats  INTEGER,
  max_per_order    INTEGER NOT NULL DEFAULT 10,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ticket_types_event_id ON public.ticket_types(event_id);

-- -----------------------------------------------------------------------------
-- 4. PANIER
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cart_items (
  id              SERIAL PRIMARY KEY,
  session_id      TEXT,
  user_id         INTEGER REFERENCES public.users(id) ON DELETE CASCADE,
  ticket_type_id  INTEGER NOT NULL REFERENCES public.ticket_types(id) ON DELETE CASCADE,
  quantity        INTEGER NOT NULL DEFAULT 1,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cart_items_user_id ON public.cart_items(user_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_session_id ON public.cart_items(session_id);

DROP TRIGGER IF EXISTS cart_items_set_updated_at ON public.cart_items;
CREATE TRIGGER cart_items_set_updated_at
  BEFORE UPDATE ON public.cart_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 5. COMMANDES
-- Statuts applicatifs : pending | paid | cancelled | refunded
-- Méthodes de paiement : orange_money | mtn_momo | wave | flooz | card
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.orders (
  id              SERIAL PRIMARY KEY,
  user_id         INTEGER REFERENCES public.users(id) ON DELETE SET NULL,
  status          TEXT NOT NULL DEFAULT 'pending',
  total           REAL NOT NULL,
  currency        TEXT NOT NULL DEFAULT 'XOF',
  payment_method  TEXT NOT NULL,
  holder_name     TEXT NOT NULL,
  holder_email    TEXT NOT NULL,
  holder_phone    TEXT NOT NULL,
  transaction_id  TEXT,
  claim_token_hash TEXT,
  claim_token_expires_at TIMESTAMPTZ,
  claim_token_used_at TIMESTAMPTZ,
  dispute_status  TEXT NOT NULL DEFAULT 'none',
  refund_status   TEXT NOT NULL DEFAULT 'none',
  refund_amount   REAL,
  admin_notes     TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON public.orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON public.orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_dispute_status ON public.orders(dispute_status) WHERE dispute_status = 'open';
CREATE INDEX IF NOT EXISTS idx_orders_refund_status ON public.orders(refund_status) WHERE refund_status <> 'none';
CREATE INDEX IF NOT EXISTS idx_orders_transaction_id ON public.orders(transaction_id) WHERE transaction_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_claim_token_hash
  ON public.orders (claim_token_hash)
  WHERE claim_token_hash IS NOT NULL;

DROP TRIGGER IF EXISTS orders_set_updated_at ON public.orders;
CREATE TRIGGER orders_set_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 6. LIGNES DE COMMANDE
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.order_items (
  id              SERIAL PRIMARY KEY,
  order_id        INTEGER NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  ticket_type_id  INTEGER NOT NULL REFERENCES public.ticket_types(id),
  quantity        INTEGER NOT NULL,
  unit_price      REAL NOT NULL,
  currency        TEXT NOT NULL DEFAULT 'XOF',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_ticket_type_id ON public.order_items(ticket_type_id);

-- -----------------------------------------------------------------------------
-- 6b. LITIGES & REMBOURSEMENTS COMMANDE (admin)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.order_disputes (
  id                SERIAL PRIMARY KEY,
  order_id          INTEGER NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  category          TEXT NOT NULL DEFAULT 'support',
  status            TEXT NOT NULL DEFAULT 'open',
  reason            TEXT NOT NULL,
  escalate_dispute  BOOLEAN NOT NULL DEFAULT false,
  escalate_fraud    BOOLEAN NOT NULL DEFAULT false,
  opened_by         TEXT NOT NULL,
  closed_by         TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at         TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_order_disputes_order ON public.order_disputes(order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_disputes_status ON public.order_disputes(status) WHERE status = 'open';

CREATE TABLE IF NOT EXISTS public.order_refunds (
  id            SERIAL PRIMARY KEY,
  order_id      INTEGER NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  amount        REAL NOT NULL,
  currency      TEXT NOT NULL DEFAULT 'XOF',
  status        TEXT NOT NULL DEFAULT 'requested',
  reason        TEXT,
  requested_by  TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_order_refunds_order ON public.order_refunds(order_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_refunds_status ON public.order_refunds(status);

DROP TRIGGER IF EXISTS order_refunds_set_updated_at ON public.order_refunds;
CREATE TRIGGER order_refunds_set_updated_at
  BEFORE UPDATE ON public.order_refunds
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 7. BILLETS (instances avec QR code)
-- Statuts applicatifs : valid | used | transferred | cancelled | blocked
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tickets (
  id              SERIAL PRIMARY KEY,
  order_id        INTEGER NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  ticket_type_id  INTEGER NOT NULL REFERENCES public.ticket_types(id),
  holder_name     TEXT NOT NULL,
  holder_email    TEXT NOT NULL,
  qr_code         TEXT NOT NULL UNIQUE,
  status          TEXT NOT NULL DEFAULT 'valid',
  transfer_count  INTEGER NOT NULL DEFAULT 0,
  price           REAL NOT NULL,
  currency        TEXT NOT NULL DEFAULT 'XOF',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tickets_order_id ON public.tickets(order_id);
CREATE INDEX IF NOT EXISTS idx_tickets_ticket_type_id ON public.tickets(ticket_type_id);
CREATE INDEX IF NOT EXISTS idx_tickets_qr_code ON public.tickets(qr_code);
CREATE INDEX IF NOT EXISTS idx_tickets_holder_email ON public.tickets(holder_email);

ALTER TABLE public.tickets
  ADD COLUMN IF NOT EXISTS transfer_count INTEGER NOT NULL DEFAULT 0;

DROP TRIGGER IF EXISTS tickets_set_updated_at ON public.tickets;
CREATE TRIGGER tickets_set_updated_at
  BEFORE UPDATE ON public.tickets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 7b. HISTORIQUE DES TRANSFERTS DE BILLETS
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 8. AVIS / NOTES (1 à 5 étoiles)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.reviews (
  id          SERIAL PRIMARY KEY,
  event_id    INTEGER NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  rating      INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (event_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_reviews_event_id ON public.reviews(event_id);
CREATE INDEX IF NOT EXISTS idx_reviews_user_id ON public.reviews(user_id);

-- -----------------------------------------------------------------------------
-- 9. TÉLÉCHARGEMENTS PDF BILLET (analytics organisateur)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ticket_pdf_downloads (
  id             SERIAL PRIMARY KEY,
  ticket_id      INTEGER NOT NULL REFERENCES public.tickets(id) ON DELETE CASCADE,
  event_id       INTEGER NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  downloaded_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ticket_pdf_downloads_event_id ON public.ticket_pdf_downloads(event_id);
CREATE INDEX IF NOT EXISTS idx_ticket_pdf_downloads_downloaded_at ON public.ticket_pdf_downloads(downloaded_at DESC);

-- -----------------------------------------------------------------------------
-- 10. ÉQUIPE ÉVÉNEMENT (staff) + LIENS DE SCAN TEMPORAIRES
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 10b. MODÉRATION ADMIN — audit + signalements utilisateurs
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 11. PORTEFEUILLE ORGANISATEUR (KYC + validation admin)
-- -----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.wallet_request_status AS ENUM (
    'none', 'pending', 'approved', 'rejected', 'suspended'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.wallet_payout_method AS ENUM (
    'orange_money', 'mtn_momo', 'wave', 'flooz', 'bank'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS public.organizer_wallets (
  id                      SERIAL PRIMARY KEY,
  organizer_id            INTEGER NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  status                  public.wallet_request_status NOT NULL DEFAULT 'pending',
  legal_name              TEXT NOT NULL,
  document_type           TEXT NOT NULL CHECK (document_type IN ('id_card', 'company')),
  id_document_front_path  TEXT,
  id_document_back_path   TEXT,
  company_document_path   TEXT,
  payout_method           public.wallet_payout_method NOT NULL,
  account_name            TEXT NOT NULL,
  account_number          TEXT NOT NULL,
  bank_name               TEXT,
  email_verified_at_submit BOOLEAN NOT NULL DEFAULT false,
  rejection_reason        TEXT,
  reviewed_by             TEXT,
  reviewed_at             TIMESTAMPTZ,
  submitted_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_organizer_wallets_status
  ON public.organizer_wallets(status);

CREATE INDEX IF NOT EXISTS idx_organizer_wallets_submitted
  ON public.organizer_wallets(submitted_at DESC);

DROP TRIGGER IF EXISTS organizer_wallets_set_updated_at ON public.organizer_wallets;
CREATE TRIGGER organizer_wallets_set_updated_at
  BEFORE UPDATE ON public.organizer_wallets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 12. STOCKAGE — images d'événements + docs KYC portefeuille
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'event-images',
  'event-images',
  TRUE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'organizer-wallet-docs',
  'organizer-wallet-docs',
  FALSE,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']::text[]
)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- Row Level Security (RLS)
-- L'API Express utilise Drizzle avec DATABASE_URL (rôle postgres / service).
-- Désactiver RLS sur les tables applicatives pour éviter les blocages.
-- Si vous utilisez Supabase Auth + client JS directement, réactivez RLS
-- et définissez des policies adaptées.
-- -----------------------------------------------------------------------------
ALTER TABLE public.users        DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.events       DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_types DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items   DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders       DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items  DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_disputes DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_refunds  DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.tickets      DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.reviews      DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_pdf_downloads DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_staff        DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_scan_tokens  DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs   DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_reports       DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_reports      DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizer_wallets  DISABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 11b. LEDGER + VERSEMENTS ORGANISATEUR
-- -----------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.wallet_ledger_entry_type AS ENUM (
    'sale_pending', 'sale_net', 'payout_hold', 'payout_release', 'adjustment'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TYPE public.wallet_ledger_entry_type ADD VALUE IF NOT EXISTS 'sale_pending';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE public.wallet_payout_status AS ENUM (
    'pending', 'cancelled', 'paid', 'rejected', 'deferred', 'failed'
  );
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TYPE public.wallet_payout_status ADD VALUE IF NOT EXISTS 'deferred';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TYPE public.wallet_payout_status ADD VALUE IF NOT EXISTS 'failed';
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
  payment_reference TEXT,
  admin_note        TEXT,
  requested_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at      TIMESTAMPTZ,
  processed_by      TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wallet_payouts_organizer_status
  ON public.organizer_wallet_payouts(organizer_id, status, requested_at DESC);

DROP INDEX IF EXISTS idx_wallet_payouts_one_pending;
CREATE UNIQUE INDEX IF NOT EXISTS idx_wallet_payouts_one_active
  ON public.organizer_wallet_payouts(organizer_id)
  WHERE status IN ('pending', 'deferred');

DROP TRIGGER IF EXISTS organizer_wallet_payouts_set_updated_at ON public.organizer_wallet_payouts;
CREATE TRIGGER organizer_wallet_payouts_set_updated_at
  BEFORE UPDATE ON public.organizer_wallet_payouts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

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

ALTER TABLE public.organizer_wallet_ledger DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizer_wallet_payouts DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizer_wallet_payout_otps DISABLE ROW LEVEL SECURITY;

-- =============================================================================
-- Fin du schéma (structure uniquement — aucune donnée métier).
-- Données dynamiques = créées via l'API (inscription, organisateur, admin).
-- =============================================================================
