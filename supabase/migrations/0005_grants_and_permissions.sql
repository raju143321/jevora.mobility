-- ==============================================================================
-- JEVORA — 0005_grants_and_permissions.sql
-- Explicit PostgreSQL Schema, Table, Sequence & Function Grants
-- (RLS policies in 0002_rls_and_security.sql remain strictly enforced)
-- ==============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

-- Public read-only catalog tables (filtered by active RLS policies)
GRANT SELECT ON public.service_areas, public.subscription_plans, public.fare_configs TO anon;

-- Authenticated & service_role table privileges (row access strictly governed by RLS)
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated, service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated, service_role;

-- Explicit RPC execute grants
GRANT EXECUTE ON FUNCTION public.haversine_meters(DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_support_or_admin() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.check_captain_eligibility(UUID, BOOLEAN) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.calculate_server_fare(UUID, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, INTEGER, INTEGER, INTEGER, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_booking_and_dispatch(UUID, TEXT, TEXT, public.payment_method, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.accept_ride_offer(UUID, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.transition_booking_status(UUID, public.booking_status, TEXT, TEXT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.toggle_captain_online(BOOLEAN) TO authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO authenticated, service_role;
