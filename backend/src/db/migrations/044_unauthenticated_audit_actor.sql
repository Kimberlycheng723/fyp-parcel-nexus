BEGIN;
ALTER TABLE audit_logs DROP CONSTRAINT IF EXISTS audit_logs_actor_role_check;
ALTER TABLE audit_logs ADD CONSTRAINT audit_logs_actor_role_check
  CHECK (actor_role IN ('SUPER_ADMIN', 'ADMIN', 'GUARD', 'RESIDENT', 'SYSTEM', 'UNAUTHENTICATED'));
COMMIT;
