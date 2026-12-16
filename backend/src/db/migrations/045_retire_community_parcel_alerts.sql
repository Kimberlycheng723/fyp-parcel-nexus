BEGIN;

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
      (NEW.user_id,'PARCEL_OVERDUE',TRUE,TRUE,FALSE,FALSE)
    ON CONFLICT(user_id,notification_type) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DELETE FROM notification_preferences WHERE notification_type='PARCEL_COMMUNITY_ALERT';
ALTER TABLE notification_preferences DROP CONSTRAINT notification_preferences_type_check;
ALTER TABLE notification_preferences ADD CONSTRAINT notification_preferences_type_check CHECK (
  notification_type IN ('PARCEL_ARRIVAL','PARCEL_OVERDUE','DISPUTE_UPDATED','NEW_DEVICE_SIGN_IN','PARCEL_UNIT_CHANGED','PARCEL_ROOM_CHANGED')
);

COMMIT;
