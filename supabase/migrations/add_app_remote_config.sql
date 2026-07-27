-- Config distante Ticket-Booker (force-update / maintenance)
CREATE TABLE IF NOT EXISTS public.app_remote_config (
  id TEXT PRIMARY KEY DEFAULT 'mobile',
  min_app_version TEXT NOT NULL DEFAULT '1.0.0',
  force_update BOOLEAN NOT NULL DEFAULT false,
  maintenance_mode BOOLEAN NOT NULL DEFAULT false,
  maintenance_message TEXT,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.app_remote_config (id)
VALUES ('mobile')
ON CONFLICT (id) DO NOTHING;
