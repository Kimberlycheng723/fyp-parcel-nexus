BEGIN;

ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_type_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_type_check CHECK (
  type IN ('PARCEL_ARRIVAL','PARCEL_OVERDUE','DISPUTE_UPDATED','PARCEL_COMMUNITY_ALERT','NEW_DEVICE_SIGN_IN','PARCEL_UNIT_CHANGED','PARCEL_ROOM_CHANGED')
);
ALTER TABLE notification_preferences DROP CONSTRAINT IF EXISTS notification_preferences_type_check;
ALTER TABLE notification_preferences ADD CONSTRAINT notification_preferences_type_check CHECK (
  notification_type IN ('PARCEL_ARRIVAL','PARCEL_OVERDUE','DISPUTE_UPDATED','PARCEL_COMMUNITY_ALERT','NEW_DEVICE_SIGN_IN','PARCEL_UNIT_CHANGED','PARCEL_ROOM_CHANGED')
);

INSERT INTO notification_preferences(user_id,notification_type,in_app_enabled,email_enabled,whatsapp_enabled,browser_push_enabled)
SELECT user_id,'PARCEL_ROOM_CHANGED',TRUE,TRUE,FALSE,FALSE FROM users WHERE role='RESIDENT'
ON CONFLICT(user_id,notification_type) DO NOTHING;

COMMIT;
