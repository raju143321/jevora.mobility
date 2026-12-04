-- ==============================================================================
-- JEVORA — 0004_seed_ap_config.sql
-- Launch Service Areas (Andhra Pradesh), Configurable Tariff Drafts & Plans
-- NOTE: No fake captains, fake GPS, or fake completed rides are seeded.
-- ==============================================================================

INSERT INTO public.service_areas (name, city, state, center_lat, center_lng, radius_km, min_legal_base_fare_paise, min_legal_per_km_paise, is_active)
VALUES
  ('Vijayawada Metro Zone', 'Vijayawada', 'Andhra Pradesh', 16.5062, 80.6480, 22.0, 3000, 1400, TRUE),
  ('Visakhapatnam Coastal Zone', 'Visakhapatnam', 'Andhra Pradesh', 17.6868, 83.2185, 25.0, 3000, 1400, TRUE),
  ('Guntur Urban Zone', 'Guntur', 'Andhra Pradesh', 16.3067, 80.4365, 18.0, 3000, 1400, TRUE),
  ('Tirupati Temple & Transit Zone', 'Tirupati', 'Andhra Pradesh', 13.6288, 79.4192, 20.0, 3000, 1400, TRUE),
  ('Rajahmundry Godavari Zone', 'Rajahmundry', 'Andhra Pradesh', 17.0005, 81.8040, 18.0, 3000, 1400, TRUE),
  ('Kakinada Port Zone', 'Kakinada', 'Andhra Pradesh', 16.9891, 82.2475, 18.0, 3000, 1400, TRUE)
ON CONFLICT (city, state) DO NOTHING;

-- Initial Admin-Configurable Fare Rules per Service Area
INSERT INTO public.fare_configs (
  service_area_id, vehicle_category, base_fare_paise, base_distance_m,
  per_km_paise, waiting_charge_per_min_paise, free_waiting_mins,
  tax_rate_bps, legal_min_fare_paise, surge_enabled, surge_multiplier_bps, is_active
)
SELECT
  sa.id, 'AUTO', 3500, 1500, 1500, 100, 3, 500, 3500, FALSE, 10000, TRUE
FROM public.service_areas sa
WHERE NOT EXISTS (
  SELECT 1 FROM public.fare_configs fc WHERE fc.service_area_id = sa.id AND fc.vehicle_category = 'AUTO'
);

-- Initial Admin-Configurable Subscription Plans (Illustrative drafts — editable in Admin Console)
INSERT INTO public.subscription_plans (
  code, name, billing_cycle, duration_days, price_paise, description, is_active, is_configurable_draft
)
VALUES
  (
    'CAPTAIN_WEEKLY_DRAFT',
    'Weekly Captain Pass',
    'WEEKLY',
    7,
    19900,
    '7 days of unlimited ride offers with 0% JEVORA ride commission. Configurable in Admin Dashboard.',
    TRUE,
    TRUE
  ),
  (
    'CAPTAIN_MONTHLY_DRAFT',
    'Monthly Captain Pass',
    'MONTHLY',
    30,
    69900,
    '30 days of unlimited ride offers with 0% JEVORA ride commission. Configurable in Admin Dashboard.',
    TRUE,
    TRUE
  )
ON CONFLICT (code) DO NOTHING;
