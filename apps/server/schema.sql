CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  password_salt text NOT NULL,
  password_hash text NOT NULL,
  revision bigint NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
  digest text PRIMARY KEY,
  account uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS ledger_items (
  account uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  key text NOT NULL,
  version bigint NOT NULL,
  value jsonb,
  PRIMARY KEY (account, key),
  UNIQUE (account, version)
);
CREATE TABLE IF NOT EXISTS operations (
  account uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  id text NOT NULL,
  key text NOT NULL,
  version bigint NOT NULL,
  PRIMARY KEY (account, id)
);
