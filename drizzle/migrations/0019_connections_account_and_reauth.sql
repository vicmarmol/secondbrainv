ALTER TABLE public.connections
  ADD COLUMN IF NOT EXISTS oauth_nonce text,
  ADD COLUMN IF NOT EXISTS account_email text,
  ADD COLUMN IF NOT EXISTS connected_at timestamptz,
  ADD COLUMN IF NOT EXISTS needs_reauth boolean NOT NULL DEFAULT false;