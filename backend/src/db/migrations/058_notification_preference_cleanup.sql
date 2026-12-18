-- Password changes are security notices, not configurable preferences.
DELETE FROM notification_preferences WHERE notification_type = 'PASSWORD_CHANGED';
UPDATE notification_preferences SET browser_push_enabled = FALSE, email_enabled = TRUE
WHERE notification_type = 'PASSWORD_RESET_COMPLETED';

ALTER TABLE notification_preferences ADD CONSTRAINT notification_preferences_visible_channels_check
CHECK (notification_type <> 'PASSWORD_CHANGED' AND
  (notification_type <> 'PASSWORD_RESET_COMPLETED' OR (email_enabled AND NOT browser_push_enabled)));
