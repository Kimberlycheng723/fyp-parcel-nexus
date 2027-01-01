UPDATE courier_companies
SET badge_color = '#EF4444'
WHERE created_by IS NULL
  AND courier_name = 'Pos Laju'
  AND courier_code = 'POS'
  AND badge_color = '#2563EB';

UPDATE courier_companies
SET courier_code = 'G'
WHERE created_by IS NULL
  AND courier_name = 'GDEX'
  AND courier_code = 'GDEX'
  AND NOT EXISTS (
    SELECT 1 FROM courier_companies WHERE LOWER(courier_code) = 'g'
  );
