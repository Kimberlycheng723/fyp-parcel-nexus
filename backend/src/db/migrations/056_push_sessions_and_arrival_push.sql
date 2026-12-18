-- Browser Push follows the sign-in session, so a browser stops receiving an account's
-- pushes once that account signs out there. Existing subscriptions re-link the next
-- time their owner opens Parcel Nexus in that browser.
ALTER TABLE push_subscriptions
  ADD COLUMN IF NOT EXISTS session_id UUID REFERENCES auth_sessions(session_id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS push_subscriptions_session_idx ON push_subscriptions(session_id);

-- New accounts get Browser Push on for parcel arrivals; the browser still asks for permission first.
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
    VALUES (NEW.user_id,'PARCEL_ARRIVAL',TRUE,TRUE,TRUE),
      (NEW.user_id,'PARCEL_OVERDUE',TRUE,TRUE,FALSE)
    ON CONFLICT(user_id,notification_type) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- The community parcel alert was retired in migration 045; remove its leftover notifications.
DELETE FROM notifications WHERE type = 'PARCEL_COMMUNITY_ALERT';
ALTER TABLE notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (
  type IN ('PARCEL_ARRIVAL','PARCEL_OVERDUE','DISPUTE_UPDATED',
    'NEW_DEVICE_SIGN_IN','PARCEL_UNIT_CHANGED','PARCEL_ROOM_CHANGED',
    'PARCEL_COLLECTED','COLLECTION_REVERSED','PARCEL_REMOVED','PASSWORD_CHANGED','PASSWORD_RESET_COMPLETED','ACCOUNT_EMAIL_CHANGED')
);
