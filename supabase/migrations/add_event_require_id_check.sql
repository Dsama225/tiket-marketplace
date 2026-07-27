-- Contrôle complémentaire à l'entrée : exiger une pièce d'identité (événements opt-in)
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS require_id_check BOOLEAN NOT NULL DEFAULT FALSE;
