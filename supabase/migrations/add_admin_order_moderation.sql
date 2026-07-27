-- Admin order moderation: disputes, refunds, notes
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS dispute_status TEXT NOT NULL DEFAULT 'none';

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS refund_status TEXT NOT NULL DEFAULT 'none';

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS refund_amount REAL;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS admin_notes TEXT;

CREATE INDEX IF NOT EXISTS idx_orders_dispute_status
  ON public.orders(dispute_status)
  WHERE dispute_status = 'open';

CREATE INDEX IF NOT EXISTS idx_orders_refund_status
  ON public.orders(refund_status)
  WHERE refund_status <> 'none';

CREATE INDEX IF NOT EXISTS idx_orders_transaction_id
  ON public.orders(transaction_id)
  WHERE transaction_id IS NOT NULL;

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

CREATE INDEX IF NOT EXISTS idx_order_disputes_order
  ON public.order_disputes(order_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_order_disputes_status
  ON public.order_disputes(status)
  WHERE status = 'open';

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

CREATE INDEX IF NOT EXISTS idx_order_refunds_order
  ON public.order_refunds(order_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_order_refunds_status
  ON public.order_refunds(status);

DROP TRIGGER IF EXISTS order_refunds_set_updated_at ON public.order_refunds;
CREATE TRIGGER order_refunds_set_updated_at
  BEFORE UPDATE ON public.order_refunds
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.order_disputes DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_refunds DISABLE ROW LEVEL SECURITY;
