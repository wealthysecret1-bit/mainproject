-- Stored calculator illustrations (PRD FR-039..FR-041, §33): reproducible, versioned, unique ID.
CREATE TABLE illustrations (
  id              text PRIMARY KEY,               -- human-shareable, e.g. ILL-20261209-3F9A2C7B
  formula_id      text NOT NULL,
  formula_version int  NOT NULL,
  inputs          jsonb NOT NULL,
  outputs         jsonb NOT NULL,
  assumptions     jsonb NOT NULL,
  labels          jsonb NOT NULL,
  computed_at     timestamptz NOT NULL,
  created_by      text NOT NULL,                  -- 'anonymous' | 'customer:<uuid>' | 'staff:<uuid>'
  shared_with     text,
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER illustrations_append_only BEFORE UPDATE OR DELETE ON illustrations FOR EACH ROW EXECUTE FUNCTION ws_forbid_mutation();
