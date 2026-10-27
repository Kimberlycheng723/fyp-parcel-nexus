BEGIN;

ALTER TABLE disputes ADD COLUMN IF NOT EXISTS reporter_unit_source TEXT NOT NULL DEFAULT 'ACCOUNT_AT_REPORT';
-- Legacy reports predate the reporter-unit snapshot. Prefer their historical
-- parcel audit context, never the resident's potentially changed account unit.
ALTER TABLE disputes DISABLE TRIGGER set_disputes_updated_at;
WITH context AS (
  SELECT d.dispute_id, recorded.unit_reference,
    CASE WHEN recorded.unit_reference IS NOT NULL THEN historical.unit_id ELSE p.unit_id END AS unit_id,
    COALESCE(recorded.unit_reference, parcel_unit.full_unit_code) AS unit_reference_to_store
  FROM disputes d
  JOIN parcels p ON p.parcel_id = d.parcel_id
  JOIN units parcel_unit ON parcel_unit.unit_id = p.unit_id
  LEFT JOIN LATERAL (
    SELECT a.metadata->>'unit' AS unit_reference FROM audit_logs a
    WHERE a.entity_type = 'PARCEL' AND a.entity_id = p.parcel_id AND a.created_at <= d.created_at
      AND NULLIF(btrim(a.metadata->>'unit'), '') IS NOT NULL
    ORDER BY a.created_at DESC, a.audit_log_id DESC LIMIT 1
  ) recorded ON TRUE
  LEFT JOIN units historical ON historical.full_unit_code = recorded.unit_reference
  WHERE d.legacy_issue_type IS NOT NULL AND d.reporter_unit_source = 'ACCOUNT_AT_REPORT'
)
UPDATE disputes d SET reporter_unit_id = context.unit_id, reporter_unit_reference = context.unit_reference_to_store,
  reporter_unit_source = CASE WHEN context.unit_reference IS NULL THEN 'PARCEL_CONTEXT_MIGRATION' ELSE 'AUDIT_CONTEXT_MIGRATION' END
  FROM context WHERE d.dispute_id = context.dispute_id;
ALTER TABLE disputes ENABLE TRIGGER set_disputes_updated_at;

COMMIT;
