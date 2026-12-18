CREATE TABLE IF NOT EXISTS dispute_message_photos (
  message_id UUID NOT NULL REFERENCES dispute_messages(message_id) ON DELETE CASCADE,
  position SMALLINT NOT NULL CHECK (position BETWEEN 2 AND 3),
  photo_filename TEXT NOT NULL,
  photo_mime_type TEXT NOT NULL CHECK (photo_mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  PRIMARY KEY (message_id, position)
);
