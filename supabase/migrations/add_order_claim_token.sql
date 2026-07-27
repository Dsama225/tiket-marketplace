-- Lien post-paiement : activation compte + rattachement commande
-- Token stocké en hash (SHA-256) ; plaintext envoyé une seule fois au client.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS claim_token_hash TEXT,
  ADD COLUMN IF NOT EXISTS claim_token_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS claim_token_used_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_claim_token_hash
  ON public.orders (claim_token_hash)
  WHERE claim_token_hash IS NOT NULL;

COMMENT ON COLUMN public.orders.claim_token_hash IS
  'SHA-256 du token one-shot pour créer un compte et rattacher la commande';
COMMENT ON COLUMN public.orders.claim_token_expires_at IS
  'Expiration du lien de claim (typ. 7 jours)';
COMMENT ON COLUMN public.orders.claim_token_used_at IS
  'Horodatage d''utilisation du token (null = encore valide)';
