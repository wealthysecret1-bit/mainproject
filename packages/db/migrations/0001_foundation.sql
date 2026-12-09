-- WealthySecret foundation schema.
-- Rules enforced here (not only in app code): append-only ledger + audit log, balanced journals,
-- unique webhook events, idempotency, product-state guard. All timestamps are timestamptz (UTC).

-- ───────────────────────── helpers ─────────────────────────
CREATE FUNCTION ws_forbid_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% on % is not allowed: table is append-only', TG_OP, TG_TABLE_NAME
    USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE FUNCTION ws_touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- ───────────────────────── people ─────────────────────────
CREATE TABLE customers (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164    text UNIQUE CHECK (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  email         text UNIQUE CHECK (email IS NULL OR email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'locked', 'closed')),
  kyc_state     text NOT NULL DEFAULT 'not_started'
                CHECK (kyc_state IN ('not_started','in_progress','action_required','approved','rejected','expired')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz,
  CHECK (phone_e164 IS NOT NULL OR email IS NOT NULL)
);
CREATE TRIGGER customers_touch BEFORE UPDATE ON customers FOR EACH ROW EXECUTE FUNCTION ws_touch_updated_at();

CREATE TABLE staff (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_code   text NOT NULL UNIQUE,
  full_name    text NOT NULL,
  work_email   text NOT NULL UNIQUE,
  status       text NOT NULL DEFAULT 'active' CHECK (status IN ('invited', 'active', 'suspended', 'exited')),
  mfa_enrolled boolean NOT NULL DEFAULT false,
  territory    text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER staff_touch BEFORE UPDATE ON staff FOR EACH ROW EXECUTE FUNCTION ws_touch_updated_at();

CREATE TABLE staff_roles (
  staff_id   uuid NOT NULL REFERENCES staff(id),
  role       text NOT NULL CHECK (role IN ('field_agent','team_leader','customer_support','operations','finance_maker',
                                           'finance_checker','compliance_officer','product_admin','super_admin')),
  granted_by uuid REFERENCES staff(id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (staff_id, role)
);

-- Versioned legal documents and the customer's acceptance evidence (FR-002).
CREATE TABLE legal_documents (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  doc_type     text NOT NULL CHECK (doc_type IN ('terms','privacy','risk_disclosure','data_use','product_terms')),
  version      text NOT NULL,
  content_hash text NOT NULL,
  effective_at timestamptz NOT NULL,
  UNIQUE (doc_type, version)
);

CREATE TABLE consents (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id  uuid NOT NULL REFERENCES customers(id),
  document_id  uuid NOT NULL REFERENCES legal_documents(id),
  purpose      text NOT NULL,
  action       text NOT NULL CHECK (action IN ('granted', 'withdrawn')),
  evidence     jsonb NOT NULL,           -- channel, ip, user agent, screen id
  recorded_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX consents_customer ON consents (customer_id, purpose, recorded_at DESC);
CREATE TRIGGER consents_append_only BEFORE UPDATE OR DELETE ON consents FOR EACH ROW EXECUTE FUNCTION ws_forbid_mutation();

-- ───────────────────────── catalogue & launch gates ─────────────────────────
CREATE TABLE products (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category           text NOT NULL CHECK (category IN ('digital_gold','digital_silver','etf','bond','precious_metal','fixed_return_plan')),
  subcategory        text,
  name               text NOT NULL,
  isin               text UNIQUE CHECK (isin IS NULL OR isin ~ '^[A-Z]{2}[A-Z0-9]{9}[0-9]$'),
  ticker             text,
  issuer             text,
  exchange           text,
  currency           text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  risk_level         text,
  state              text NOT NULL DEFAULT 'draft'
                     CHECK (state IN ('draft','legal_review','partner_review','approved_for_testing','approved_for_launch','suspended','retired')),
  partner_ready      boolean NOT NULL DEFAULT false,
  legal_opinion_ref  text,
  -- Advanced/complex products (leveraged, inverse) stay disabled for retail regardless of state.
  is_complex         boolean NOT NULL DEFAULT false,
  attributes         jsonb NOT NULL DEFAULT '{}'::jsonb,  -- category-specific facts (coupon, maturity, purity, ...)
  owner_staff_id     uuid REFERENCES staff(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER products_touch BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION ws_touch_updated_at();

-- The fixed-return ("1% monthly") plan can never leave draft/legal_review without a recorded legal opinion.
ALTER TABLE products ADD CONSTRAINT fixed_return_requires_legal_opinion
  CHECK (category <> 'fixed_return_plan' OR state IN ('draft','legal_review','retired') OR legal_opinion_ref IS NOT NULL);
ALTER TABLE products ADD CONSTRAINT complex_products_not_launchable
  CHECK (NOT is_complex OR state <> 'approved_for_launch');

CREATE TABLE product_approvals (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id             uuid NOT NULL REFERENCES products(id),
  channel                text NOT NULL CHECK (channel IN ('one_time','mandate_daily','mandate_weekly','mandate_monthly',
                                                          'offline_bank_transfer','company_qr_pos','cash')),
  legal_review_ref       text NOT NULL,
  compliance_approved_by uuid NOT NULL REFERENCES staff(id),
  partner_approval_ref   text NOT NULL,
  requested_by           uuid NOT NULL REFERENCES staff(id),
  approved_at            timestamptz NOT NULL DEFAULT now(),
  expires_at             timestamptz,
  revoked_at             timestamptz,
  revoked_by             uuid REFERENCES staff(id),
  revoke_reason          text,
  -- Dual control: whoever requested activation cannot also be the compliance approver.
  CHECK (requested_by <> compliance_approved_by),
  CHECK (expires_at IS NULL OR expires_at > approved_at),
  CHECK ((revoked_at IS NULL) = (revoked_by IS NULL))
);
CREATE INDEX product_approvals_lookup ON product_approvals (product_id, channel);

-- Approvals are immutable except a one-time revocation.
CREATE FUNCTION ws_product_approvals_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'product approvals cannot be deleted' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.revoked_at IS NOT NULL
     OR (to_jsonb(NEW) - 'revoked_at' - 'revoked_by' - 'revoke_reason') <> (to_jsonb(OLD) - 'revoked_at' - 'revoked_by' - 'revoke_reason') THEN
    RAISE EXCEPTION 'product approvals are immutable; only a single revocation is allowed' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER product_approvals_guard BEFORE UPDATE OR DELETE ON product_approvals
  FOR EACH ROW EXECUTE FUNCTION ws_product_approvals_guard();

-- Kill switches: one row per (product or global, action). Engaged = row exists with released_at NULL.
CREATE TABLE kill_switches (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id  uuid REFERENCES products(id),     -- NULL = platform-wide
  action      text NOT NULL CHECK (action IN ('onboard', 'contribute', 'transact', 'payout')),
  reason      text NOT NULL,
  engaged_by  uuid NOT NULL REFERENCES staff(id),
  engaged_at  timestamptz NOT NULL DEFAULT now(),
  released_by uuid REFERENCES staff(id),
  released_at timestamptz
);
CREATE UNIQUE INDEX kill_switches_one_active
  ON kill_switches (COALESCE(product_id, '00000000-0000-0000-0000-000000000000'::uuid), action) WHERE released_at IS NULL;

CREATE TABLE market_quotes (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id   uuid NOT NULL REFERENCES products(id),
  quote_type   text NOT NULL CHECK (quote_type IN ('nav','inav','last_traded','bid','ask','buy','sell','yield','benchmark')),
  value        numeric(20, 6) NOT NULL CHECK (value >= 0),
  currency     text NOT NULL DEFAULT 'INR',
  source       text NOT NULL,
  is_delayed   boolean NOT NULL,
  observed_at  timestamptz NOT NULL,
  received_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX market_quotes_latest ON market_quotes (product_id, quote_type, observed_at DESC);

-- ───────────────────────── money: payments, webhooks, idempotency ─────────────────────────
CREATE TABLE idempotency_keys (
  scope         text NOT NULL,                -- e.g. 'order.create:<customer_id>'
  key           text NOT NULL CHECK (length(key) BETWEEN 8 AND 200),
  request_hash  text NOT NULL,
  response      jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, key)
);

CREATE TABLE payments (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id           uuid NOT NULL REFERENCES customers(id),
  product_id            uuid NOT NULL REFERENCES products(id),
  provider              text NOT NULL,
  provider_payment_ref  text,
  amount_paise          bigint NOT NULL CHECK (amount_paise > 0),
  currency              text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  state                 text NOT NULL DEFAULT 'initiated'
                        CHECK (state IN ('initiated','awaiting_authorisation','pending','success','failed','expired','settled','reversed')),
  verified_at           timestamptz,         -- set only from a verified provider event / status API
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_payment_ref),
  CHECK (state NOT IN ('success','settled','reversed') OR verified_at IS NOT NULL)
);
CREATE TRIGGER payments_touch BEFORE UPDATE ON payments FOR EACH ROW EXECUTE FUNCTION ws_touch_updated_at();

-- Raw provider events. Unique (provider, provider_event_id) = replay/duplicate protection.
CREATE TABLE provider_events (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider           text NOT NULL,
  provider_event_id  text NOT NULL,
  event_type         text NOT NULL,
  signature_valid    boolean NOT NULL,
  payload            jsonb NOT NULL,
  provider_time      timestamptz,
  received_at        timestamptz NOT NULL DEFAULT now(),
  processed_at       timestamptz,
  processing_result  text,
  UNIQUE (provider, provider_event_id)
);

-- Events are evidence: only processed_at/processing_result may be set, once.
CREATE FUNCTION ws_provider_events_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'provider events cannot be deleted' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF OLD.processed_at IS NOT NULL
     OR (to_jsonb(NEW) - 'processed_at' - 'processing_result') <> (to_jsonb(OLD) - 'processed_at' - 'processing_result') THEN
    RAISE EXCEPTION 'provider events are immutable evidence' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER provider_events_guard BEFORE UPDATE OR DELETE ON provider_events
  FOR EACH ROW EXECUTE FUNCTION ws_provider_events_guard();

-- ───────────────────────── double-entry ledger ─────────────────────────
CREATE TABLE ledger_accounts (
  code        text PRIMARY KEY,
  name        text NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('asset', 'liability', 'equity', 'revenue', 'expense')),
  -- Reporting dimension (PRD §27): keeps customer money, company money and partner-held amounts separate.
  dimension   text NOT NULL CHECK (dimension IN ('company_operating','customer_liability','partner_held','fees_revenue',
                                                 'refunds','taxes','agent_expense','unsettled_gateway')),
  currency    text NOT NULL DEFAULT 'INR',
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE ledger_journals (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_type       text NOT NULL,
  description        text NOT NULL,
  reference_type     text NOT NULL,     -- 'payment' | 'payout' | 'refund' | 'adjustment' ...
  reference_id       text NOT NULL,
  reverses_journal_id uuid REFERENCES ledger_journals(id),
  reason             text,
  posted_by          text NOT NULL,     -- 'system:<job>' or 'staff:<uuid>'
  approved_by        uuid REFERENCES staff(id),
  posted_at          timestamptz NOT NULL DEFAULT now(),
  -- A journal can be reversed at most once.
  UNIQUE (reverses_journal_id),
  -- Each business event posts at most one original journal (idempotent posting).
  CONSTRAINT one_original_per_reference EXCLUDE USING btree (reference_type WITH =, reference_id WITH =, journal_type WITH =)
    WHERE (reverses_journal_id IS NULL),
  CHECK (reverses_journal_id IS NULL OR reason IS NOT NULL)
);

CREATE TABLE ledger_entries (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  journal_id    uuid NOT NULL REFERENCES ledger_journals(id),
  account_code  text NOT NULL REFERENCES ledger_accounts(code),
  direction     text NOT NULL CHECK (direction IN ('debit', 'credit')),
  amount_paise  bigint NOT NULL CHECK (amount_paise > 0),
  currency      text NOT NULL DEFAULT 'INR',
  customer_id   uuid REFERENCES customers(id)
);
CREATE INDEX ledger_entries_journal ON ledger_entries (journal_id);
CREATE INDEX ledger_entries_customer ON ledger_entries (customer_id) WHERE customer_id IS NOT NULL;

CREATE TRIGGER ledger_journals_append_only BEFORE UPDATE OR DELETE ON ledger_journals FOR EACH ROW EXECUTE FUNCTION ws_forbid_mutation();
CREATE TRIGGER ledger_entries_append_only BEFORE UPDATE OR DELETE ON ledger_entries FOR EACH ROW EXECUTE FUNCTION ws_forbid_mutation();

-- At commit, every touched journal must have ≥2 lines and balance per currency.
CREATE FUNCTION ws_check_journal_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  line_count int;
  unbalanced int;
BEGIN
  SELECT count(*) INTO line_count FROM ledger_entries WHERE journal_id = NEW.journal_id;
  IF line_count < 2 THEN
    RAISE EXCEPTION 'journal % must have at least two lines', NEW.journal_id USING ERRCODE = 'check_violation';
  END IF;
  SELECT count(*) INTO unbalanced FROM (
    SELECT currency
    FROM ledger_entries WHERE journal_id = NEW.journal_id
    GROUP BY currency
    HAVING sum(CASE WHEN direction = 'debit' THEN amount_paise ELSE -amount_paise END) <> 0
  ) u;
  IF unbalanced > 0 THEN
    RAISE EXCEPTION 'journal % is not balanced', NEW.journal_id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER ledger_entries_balanced AFTER INSERT ON ledger_entries
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ws_check_journal_balanced();

-- A journal with no lines at all is also rejected at commit.
CREATE FUNCTION ws_check_journal_has_lines() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM ledger_entries WHERE journal_id = NEW.id) THEN
    RAISE EXCEPTION 'journal % has no lines', NEW.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER ledger_journals_have_lines AFTER INSERT ON ledger_journals
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ws_check_journal_has_lines();

-- ───────────────────────── tamper-evident audit log ─────────────────────────
CREATE TABLE audit_log (
  seq          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at  timestamptz NOT NULL DEFAULT now(),
  actor        text NOT NULL,          -- 'staff:<uuid>' | 'customer:<uuid>' | 'system:<name>' | 'provider:<name>'
  action       text NOT NULL,
  target_type  text NOT NULL,
  target_id    text NOT NULL,
  before_state jsonb,
  after_state  jsonb,
  context      jsonb NOT NULL DEFAULT '{}'::jsonb,   -- request id, ip, device (where lawful)
  prev_hash    text NOT NULL,
  hash         text NOT NULL
);
CREATE INDEX audit_log_target ON audit_log (target_type, target_id, seq);

-- Hash chain: each row's hash covers its content and the previous row's hash.
-- Advisory lock serialises writers so the chain has no forks.
CREATE FUNCTION ws_audit_chain() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  last_hash text;
BEGIN
  PERFORM pg_advisory_xact_lock(7412001);
  SELECT hash INTO last_hash FROM audit_log ORDER BY seq DESC LIMIT 1;
  NEW.prev_hash := COALESCE(last_hash, 'GENESIS');
  NEW.hash := encode(sha256(convert_to(
    NEW.prev_hash || '|' || NEW.occurred_at::text || '|' || NEW.actor || '|' || NEW.action || '|' ||
    NEW.target_type || '|' || NEW.target_id || '|' || COALESCE(NEW.before_state::text, '') || '|' ||
    COALESCE(NEW.after_state::text, '') || '|' || NEW.context::text, 'UTF8')), 'hex');
  RETURN NEW;
END $$;
CREATE TRIGGER audit_log_chain BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION ws_audit_chain();
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION ws_forbid_mutation();
-- TRUNCATE bypasses row triggers; block it too.
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log EXECUTE FUNCTION ws_forbid_mutation();
CREATE TRIGGER ledger_entries_no_truncate BEFORE TRUNCATE ON ledger_entries EXECUTE FUNCTION ws_forbid_mutation();
CREATE TRIGGER ledger_journals_no_truncate BEFORE TRUNCATE ON ledger_journals EXECUTE FUNCTION ws_forbid_mutation();

-- Recompute the chain; returns the first broken seq or NULL if intact.
CREATE FUNCTION ws_audit_verify() RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE
  r audit_log%ROWTYPE;
  expected_prev text := 'GENESIS';
  computed text;
BEGIN
  FOR r IN SELECT * FROM audit_log ORDER BY seq LOOP
    computed := encode(sha256(convert_to(
      r.prev_hash || '|' || r.occurred_at::text || '|' || r.actor || '|' || r.action || '|' ||
      r.target_type || '|' || r.target_id || '|' || COALESCE(r.before_state::text, '') || '|' ||
      COALESCE(r.after_state::text, '') || '|' || r.context::text, 'UTF8')), 'hex');
    IF r.prev_hash <> expected_prev OR r.hash <> computed THEN
      RETURN r.seq;
    END IF;
    expected_prev := r.hash;
  END LOOP;
  RETURN NULL;
END $$;

-- ───────────────────────── seed: chart of accounts (placeholder until CA confirms) ─────────────────────────
INSERT INTO ledger_accounts (code, name, kind, dimension) VALUES
  ('GATEWAY_RECEIVABLE', 'Gateway receivable (unsettled)', 'asset', 'unsettled_gateway'),
  ('CUSTOMER_FUNDS_PAYABLE', 'Customer funds pending order execution', 'liability', 'customer_liability'),
  ('PARTNER_SETTLEMENT_PAYABLE', 'Payable to execution partner', 'liability', 'partner_held'),
  ('FEE_REVENUE', 'Platform fee revenue', 'revenue', 'fees_revenue'),
  ('REFUNDS_PAYABLE', 'Refunds payable to customers', 'liability', 'refunds');
