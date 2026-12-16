BEGIN;

ALTER TABLE notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (
  type IN ('PARCEL_ARRIVAL','PARCEL_OVERDUE','DISPUTE_UPDATED','PARCEL_COMMUNITY_ALERT',
    'NEW_DEVICE_SIGN_IN','PARCEL_UNIT_CHANGED','PARCEL_ROOM_CHANGED',
    'PARCEL_COLLECTED','COLLECTION_REVERSED','PARCEL_REMOVED','PASSWORD_CHANGED','PASSWORD_RESET_COMPLETED','ACCOUNT_EMAIL_CHANGED')
);

ALTER TABLE notification_preferences DROP CONSTRAINT notification_preferences_type_check;
ALTER TABLE notification_preferences ADD CONSTRAINT notification_preferences_type_check CHECK (
  notification_type IN ('PARCEL_ARRIVAL','PARCEL_OVERDUE','DISPUTE_UPDATED','NEW_DEVICE_SIGN_IN',
    'PARCEL_UNIT_CHANGED','PARCEL_ROOM_CHANGED',
    'PARCEL_COLLECTED','COLLECTION_REVERSED','PARCEL_REMOVED','PASSWORD_CHANGED','PASSWORD_RESET_COMPLETED','ACCOUNT_EMAIL_CHANGED')
);

CREATE OR REPLACE FUNCTION enforce_notification_preference_role_policy()
RETURNS TRIGGER AS $$
DECLARE recipient_role TEXT;
BEGIN
  SELECT role INTO recipient_role FROM users WHERE user_id = NEW.user_id;
  IF recipient_role IS NULL THEN
    RAISE EXCEPTION 'Notification preference recipient does not exist.';
  END IF;
  IF recipient_role <> 'RESIDENT' AND NEW.notification_type NOT IN (
    'DISPUTE_UPDATED','NEW_DEVICE_SIGN_IN','PASSWORD_CHANGED','PASSWORD_RESET_COMPLETED','ACCOUNT_EMAIL_CHANGED'
  ) THEN
    RAISE EXCEPTION 'Notification type % is not supported for role %.', NEW.notification_type, recipient_role;
  END IF;
  IF recipient_role <> 'RESIDENT' AND NEW.whatsapp_enabled = TRUE THEN
    RAISE EXCEPTION 'WhatsApp is not supported for role %.', recipient_role;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

COMMIT;
