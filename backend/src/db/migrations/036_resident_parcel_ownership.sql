BEGIN;

LOCK TABLE users, parcels IN SHARE ROW EXCLUSIVE MODE;

-- Backfill once, before allowing multiple historical accounts for a unit.
-- Unowned legacy parcels must never be adopted by a later resident.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'parcels' AND column_name = 'resident_user_id') THEN
    ALTER TABLE parcels ADD COLUMN resident_user_id UUID REFERENCES users(user_id) ON DELETE RESTRICT;
    UPDATE parcels p SET resident_user_id = (
      SELECT u.user_id FROM users u WHERE u.unit_id = p.unit_id AND u.role = 'RESIDENT'
      ORDER BY u.created_at, u.user_id LIMIT 1
    );
  END IF;
END $$;

DROP INDEX IF EXISTS users_one_resident_per_unit_idx;
CREATE UNIQUE INDEX users_one_resident_per_unit_idx ON users(unit_id)
  WHERE role = 'RESIDENT' AND unit_id IS NOT NULL AND status IN ('PENDING_ACTIVATION', 'ACTIVE');
CREATE INDEX IF NOT EXISTS parcels_resident_created_idx ON parcels(resident_user_id, created_at DESC);

-- Serialize unit occupancy changes with parcel registration for that unit.
CREATE OR REPLACE FUNCTION lock_resident_occupancy() RETURNS TRIGGER AS $$
BEGIN
  IF NEW.role = 'RESIDENT' THEN
    IF TG_OP = 'UPDATE' THEN
      PERFORM 1 FROM units WHERE unit_id IN (OLD.unit_id, NEW.unit_id) ORDER BY unit_id FOR UPDATE;
    ELSE
      PERFORM 1 FROM units WHERE unit_id = NEW.unit_id FOR UPDATE;
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS lock_resident_occupancy ON users;
CREATE TRIGGER lock_resident_occupancy BEFORE INSERT OR UPDATE OF unit_id, status ON users
  FOR EACH ROW EXECUTE FUNCTION lock_resident_occupancy();

CREATE OR REPLACE FUNCTION capture_parcel_resident() RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.unit_id IS NOT DISTINCT FROM OLD.unit_id THEN
    NEW.resident_user_id := OLD.resident_user_id;
    RETURN NEW;
  END IF;
  PERFORM 1 FROM units WHERE unit_id = NEW.unit_id FOR UPDATE;
  SELECT user_id INTO NEW.resident_user_id FROM users
    WHERE unit_id = NEW.unit_id AND role = 'RESIDENT' AND status IN ('PENDING_ACTIVATION', 'ACTIVE')
    LIMIT 1;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS capture_parcel_resident ON parcels;
CREATE TRIGGER capture_parcel_resident BEFORE INSERT OR UPDATE OF unit_id, resident_user_id ON parcels
  FOR EACH ROW EXECUTE FUNCTION capture_parcel_resident();

COMMIT;
