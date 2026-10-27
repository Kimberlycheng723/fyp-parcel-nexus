BEGIN;

-- Read the unit after an audit event, preferring an explicit updated unit.
ALTER TABLE disputes DISABLE TRIGGER set_disputes_updated_at;
WITH context AS (
  SELECT d.dispute_id, recorded.unit_reference, historical.unit_id
  FROM disputes d
  LEFT JOIN LATERAL (
    SELECT COALESCE(NULLIF(btrim(a.metadata->>'new_unit'), ''),
      NULLIF(btrim(a.metadata->'changes'->'unit'->>'after'), ''), NULLIF(btrim(a.metadata->>'unit'), '')) AS unit_reference
    FROM audit_logs a
    WHERE a.entity_type = 'PARCEL' AND a.entity_id = d.parcel_id AND a.created_at <= d.created_at
      AND COALESCE(NULLIF(btrim(a.metadata->>'new_unit'), ''),
        NULLIF(btrim(a.metadata->'changes'->'unit'->>'after'), ''), NULLIF(btrim(a.metadata->>'unit'), '')) IS NOT NULL
    ORDER BY a.created_at DESC, (NULLIF(btrim(a.metadata->>'new_unit'), '') IS NOT NULL) DESC,
      a.audit_log_id DESC LIMIT 1
  ) recorded ON TRUE
  LEFT JOIN units historical ON historical.full_unit_code = recorded.unit_reference
  WHERE d.legacy_issue_type IS NOT NULL AND d.parcel_id IS NOT NULL AND recorded.unit_reference IS NOT NULL
)
UPDATE disputes d SET reporter_unit_id = context.unit_id, reporter_unit_reference = context.unit_reference,
  reporter_unit_source = 'AUDIT_CONTEXT_MIGRATION' FROM context WHERE d.dispute_id = context.dispute_id;
ALTER TABLE disputes ENABLE TRIGGER set_disputes_updated_at;

COMMIT;
