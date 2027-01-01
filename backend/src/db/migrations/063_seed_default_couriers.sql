-- Built-in couriers are created by the system, not by a guard.
ALTER TABLE courier_companies ALTER COLUMN created_by DROP NOT NULL;

INSERT INTO courier_companies (courier_name, courier_code, badge_color, status)
SELECT defaults.courier_name, defaults.courier_code, defaults.badge_color, 'ACTIVE'
FROM (VALUES
  ('J&T Express', 'J&T', '#EF4444'),
  ('Ninja Van', 'NV', '#EF4444'),
  ('Pos Laju', 'POS', '#2563EB'),
  ('SPX Express', 'SPX', '#F97316'),
  ('GDEX', 'GDEX', '#F4B400'),
  ('City-Link Express', 'CL', '#16A34A')
) AS defaults(courier_name, courier_code, badge_color)
WHERE NOT EXISTS (
  SELECT 1 FROM courier_companies c
  WHERE (defaults.courier_code = 'SPX' AND LOWER(c.courier_name) = 'shopee express')
     OR (defaults.courier_code = 'NV' AND LOWER(c.courier_name) = 'ninjavan')
)
ON CONFLICT DO NOTHING;
