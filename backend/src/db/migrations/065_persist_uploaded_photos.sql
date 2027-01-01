CREATE TABLE uploaded_photos (
  category text NOT NULL CHECK (category IN ('parcel', 'issue', 'collection')),
  filename text NOT NULL CHECK (filename ~ '^[0-9]+-[0-9a-f-]+\.(jpg|jpeg|png|webp)$' OR filename ~ '^[0-9a-f-]{36}\.(jpg|png|webp)$'),
  content bytea NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 5242880),
  PRIMARY KEY (category, filename)
);
