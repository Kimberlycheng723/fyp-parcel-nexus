-- Grouped notifications.
-- group_keys: one notification can stand for several parcels (a registration batch or an
--   overdue round); each parcel's own key is kept so it is never notified twice.
-- thread_key / thread_count: replies and mentions on one issue update a single unread
--   notification instead of adding one per message.
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS group_keys TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS thread_key TEXT;
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS thread_count INTEGER NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS notifications_group_keys_idx ON notifications USING GIN (group_keys);
CREATE INDEX IF NOT EXISTS notifications_unread_thread_idx ON notifications(recipient_user_id, thread_key)
  WHERE is_read = FALSE AND thread_key IS NOT NULL;
