BEGIN;

CREATE TABLE IF NOT EXISTS recognized_browsers (
  recognized_browser_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  browser_key TEXT NOT NULL,
  first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  trusted_until TIMESTAMPTZ NOT NULL,
  trust_version INTEGER NOT NULL DEFAULT 1,
  revoked_at TIMESTAMPTZ,
  UNIQUE(user_id, token_hash, browser_key)
);
ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS recognized_browser_id UUID REFERENCES recognized_browsers(recognized_browser_id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS auth_sessions_user_history_idx ON auth_sessions(user_id);

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (
  type IN ('PARCEL_ARRIVAL','PARCEL_OVERDUE','DISPUTE_UPDATED','PARCEL_COMMUNITY_ALERT','NEW_DEVICE_SIGN_IN')
);
ALTER TABLE notification_preferences DROP CONSTRAINT IF EXISTS notification_preferences_type_check;
ALTER TABLE notification_preferences ADD CONSTRAINT notification_preferences_type_check CHECK (
  notification_type IN ('PARCEL_ARRIVAL','PARCEL_OVERDUE','DISPUTE_UPDATED','PARCEL_COMMUNITY_ALERT','NEW_DEVICE_SIGN_IN')
);

CREATE OR REPLACE FUNCTION enforce_notification_preference_role_policy()
RETURNS TRIGGER AS $$
DECLARE recipient_role TEXT;
BEGIN
  SELECT role INTO recipient_role FROM users WHERE user_id=NEW.user_id;
  IF recipient_role IS NULL THEN RAISE EXCEPTION 'Notification preference recipient does not exist.'; END IF;
  IF recipient_role<>'RESIDENT' AND NEW.notification_type NOT IN ('DISPUTE_UPDATED','NEW_DEVICE_SIGN_IN') THEN
    RAISE EXCEPTION 'Notification type % is not supported for role %.', NEW.notification_type, recipient_role;
  END IF;
  IF recipient_role<>'RESIDENT' AND NEW.whatsapp_enabled=TRUE THEN
    RAISE EXCEPTION 'WhatsApp is not supported for role %.', recipient_role;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION initialize_user_notification_preferences()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP='UPDATE' AND OLD.role IS DISTINCT FROM NEW.role THEN
    DELETE FROM notification_preferences WHERE user_id=NEW.user_id;
  END IF;
  INSERT INTO notification_preferences(user_id,notification_type,in_app_enabled,email_enabled,whatsapp_enabled,browser_push_enabled)
  VALUES (NEW.user_id,'DISPUTE_UPDATED',TRUE,TRUE,FALSE,FALSE),
    (NEW.user_id,'NEW_DEVICE_SIGN_IN',TRUE,TRUE,FALSE,TRUE)
  ON CONFLICT(user_id,notification_type) DO NOTHING;
  IF NEW.role='RESIDENT' THEN
    INSERT INTO notification_preferences(user_id,notification_type,in_app_enabled,email_enabled,whatsapp_enabled,browser_push_enabled)
    VALUES (NEW.user_id,'PARCEL_ARRIVAL',TRUE,TRUE,FALSE,FALSE),
      (NEW.user_id,'PARCEL_OVERDUE',TRUE,TRUE,FALSE,FALSE),
      (NEW.user_id,'PARCEL_COMMUNITY_ALERT',TRUE,FALSE,FALSE,FALSE)
    ON CONFLICT(user_id,notification_type) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

INSERT INTO notification_preferences(user_id,notification_type,in_app_enabled,email_enabled,whatsapp_enabled,browser_push_enabled)
SELECT user_id,'NEW_DEVICE_SIGN_IN',TRUE,TRUE,FALSE,TRUE FROM users
ON CONFLICT(user_id,notification_type) DO NOTHING;

COMMIT;
