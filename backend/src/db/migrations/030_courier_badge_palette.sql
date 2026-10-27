BEGIN;
ALTER TABLE courier_companies
DROP CONSTRAINT IF EXISTS courier_companies_badge_color_check;

ALTER TABLE courier_companies
ADD CONSTRAINT courier_companies_badge_color_check
CHECK (badge_color IS NULL OR badge_color IN (
  '#EF4444', '#F97316', '#F4B400', '#16A34A',
  '#2563EB', '#0F766E', '#7C3AED', '#DB2777',
  '#92400E', '#374151', '#64748B', '#4F46E5'
));
COMMIT;
