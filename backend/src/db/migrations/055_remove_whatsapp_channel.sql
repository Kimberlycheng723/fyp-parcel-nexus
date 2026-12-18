-- WhatsApp was never offered as a notification channel, so remove its unused preference column.
-- Both trigger functions referenced the column, so they are replaced first.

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
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION initialize_user_notification_preferences()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP='UPDATE' AND OLD.role IS DISTINCT FROM NEW.role THEN
    DELETE FROM notification_preferences WHERE user_id=NEW.user_id;
  END IF;
  INSERT INTO notification_preferences(user_id,notification_type,in_app_enabled,email_enabled,browser_push_enabled)
  VALUES (NEW.user_id,'DISPUTE_UPDATED',TRUE,TRUE,FALSE),
    (NEW.user_id,'NEW_DEVICE_SIGN_IN',TRUE,TRUE,TRUE)
  ON CONFLICT(user_id,notification_type) DO NOTHING;
  IF NEW.role='RESIDENT' THEN
    INSERT INTO notification_preferences(user_id,notification_type,in_app_enabled,email_enabled,browser_push_enabled)
    VALUES (NEW.user_id,'PARCEL_ARRIVAL',TRUE,TRUE,FALSE),
      (NEW.user_id,'PARCEL_OVERDUE',TRUE,TRUE,FALSE)
    ON CONFLICT(user_id,notification_type) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

ALTER TABLE notification_preferences DROP COLUMN IF EXISTS whatsapp_enabled;
