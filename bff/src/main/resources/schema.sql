CREATE TABLE IF NOT EXISTS payins (
  id                     uuid PRIMARY KEY DEFAULT uuidv7(),
  merchant_id            text NOT NULL,
  client_order_id        varchar(64) NOT NULL,
  reference              text NOT NULL UNIQUE,
  link_token             text NOT NULL UNIQUE,
  status                 text NOT NULL,
  version                integer NOT NULL,
  amount                 numeric(78,0) NOT NULL CHECK (amount > 0),
  asset                  text NOT NULL,
  network                text NOT NULL,
  country_code           char(2) NOT NULL,
  payer_document_type    text NOT NULL,
  payer_document_number  text NOT NULL,
  payer_name             text NOT NULL,
  payer_email            text NOT NULL,
  description            text,
  expiration_minutes     integer NOT NULL,
  webhook_url            text,
  source_wallet_address  text,
  deposit_address        text,
  expires_at             timestamptz,
  hold_reason            text,
  -- The transaction that counts for the order; the others were reverted.
  current_tx_hash        text,
  created_at             timestamptz NOT NULL,
  UNIQUE (merchant_id, client_order_id)
);

CREATE TABLE IF NOT EXISTS payin_status_history (
  payin_id    uuid NOT NULL REFERENCES payins(id),
  version     integer NOT NULL,
  status      text NOT NULL,
  changed_at  timestamptz NOT NULL,
  PRIMARY KEY (payin_id, version)
);

CREATE TABLE IF NOT EXISTS transactions (
  payin_id       uuid NOT NULL REFERENCES payins(id),
  tx_hash        text NOT NULL,
  block_number   bigint NOT NULL,
  from_address   text NOT NULL,
  amount         numeric(78,0) NOT NULL,
  confirmations  integer NOT NULL,
  reverted       boolean NOT NULL DEFAULT false,
  PRIMARY KEY (payin_id, tx_hash)
);

CREATE TABLE IF NOT EXISTS idempotency_keys (
  merchant_id   text NOT NULL,
  key           text NOT NULL,
  request_hash  text NOT NULL,
  payin_id      uuid REFERENCES payins(id),
  PRIMARY KEY (merchant_id, key)
);
