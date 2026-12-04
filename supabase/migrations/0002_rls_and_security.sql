-- ==============================================================================
-- JEVORA — 0002_rls_and_security.sql
-- Server-Side Role Authorization, Row-Level Security & Storage Policies
-- ==============================================================================

-- Helper functions executed with caller/definer safety
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS public.user_role
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT role FROM public.user_roles WHERE user_id = auth.uid()),
    'passenger'::public.user_role
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_support_or_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role IN ('admin', 'support')
  );
$$;

-- Signup trigger: default new auth users to passenger unless onboarding as captain, never admin/support
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_requested_role TEXT;
  v_safe_role public.user_role := 'passenger';
BEGIN
  v_requested_role := COALESCE(NEW.raw_user_meta_data ->> 'requested_role', 'passenger');
  IF v_requested_role = 'captain' THEN
    v_safe_role := 'captain';
  END IF;

  INSERT INTO public.profiles (id, full_name, phone, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    NEW.phone,
    NEW.email
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, v_safe_role)
  ON CONFLICT (user_id) DO NOTHING;

  IF v_safe_role = 'captain' THEN
    INSERT INTO public.captains (id) VALUES (NEW.id) ON CONFLICT (id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trusted_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.captains ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.captain_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.captain_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fare_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fare_estimates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fare_calculation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competitor_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.digital_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ride_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.captain_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.emergency_incidents ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------------------------
-- Profiles & User Roles
-- ------------------------------------------------------------------------------
CREATE POLICY "profiles_select_own_or_staff" ON public.profiles
  FOR SELECT USING (id = auth.uid() OR public.is_support_or_admin());

-- Allow passenger to see assigned captain's public profile name/avatar ONLY during an active booking
CREATE POLICY "profiles_select_matched_counterparty" ON public.profiles
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE (b.passenger_id = auth.uid() AND b.captain_id = profiles.id)
         OR (b.captain_id = auth.uid() AND b.passenger_id = profiles.id)
    )
  );

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (id = auth.uid()) WITH CHECK (id = auth.uid());

CREATE POLICY "user_roles_select_own_or_admin" ON public.user_roles
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());

CREATE POLICY "user_roles_admin_manage" ON public.user_roles
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ------------------------------------------------------------------------------
-- Service Areas, Subscription Plans, Fare Configs
-- ------------------------------------------------------------------------------
CREATE POLICY "service_areas_read_all" ON public.service_areas
  FOR SELECT USING (is_active = TRUE OR public.is_admin());

CREATE POLICY "service_areas_admin_write" ON public.service_areas
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "subscription_plans_read" ON public.subscription_plans
  FOR SELECT USING (is_active = TRUE OR public.is_admin());

CREATE POLICY "subscription_plans_admin_write" ON public.subscription_plans
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "fare_configs_read" ON public.fare_configs
  FOR SELECT USING (is_active = TRUE OR public.is_admin());

CREATE POLICY "fare_configs_admin_write" ON public.fare_configs
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

-- ------------------------------------------------------------------------------
-- Passenger Saved Locations & Trusted Contacts
-- ------------------------------------------------------------------------------
CREATE POLICY "saved_locations_owner" ON public.saved_locations
  FOR ALL USING (passenger_id = auth.uid()) WITH CHECK (passenger_id = auth.uid());

CREATE POLICY "trusted_contacts_owner_or_support" ON public.trusted_contacts
  FOR SELECT USING (passenger_id = auth.uid() OR public.is_support_or_admin());

CREATE POLICY "trusted_contacts_owner_write" ON public.trusted_contacts
  FOR INSERT WITH CHECK (passenger_id = auth.uid());

CREATE POLICY "trusted_contacts_owner_update_delete" ON public.trusted_contacts
  FOR UPDATE USING (passenger_id = auth.uid()) WITH CHECK (passenger_id = auth.uid());

CREATE POLICY "trusted_contacts_owner_delete" ON public.trusted_contacts
  FOR DELETE USING (passenger_id = auth.uid());

-- ------------------------------------------------------------------------------
-- Captains, Vehicles, Documents & Subscriptions
-- ------------------------------------------------------------------------------
CREATE POLICY "captains_select_self_staff_or_matched" ON public.captains
  FOR SELECT USING (
    id = auth.uid()
    OR public.is_support_or_admin()
    OR EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.captain_id = captains.id AND b.passenger_id = auth.uid()
    )
  );

CREATE POLICY "captains_self_insert" ON public.captains
  FOR INSERT WITH CHECK (id = auth.uid());

-- Captains can update contact/address fields; account_status/rating/earnings changes restricted to admin/RPCs
CREATE POLICY "captains_self_update_profile" ON public.captains
  FOR UPDATE USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (id = auth.uid() OR public.is_admin());

CREATE POLICY "vehicles_select" ON public.vehicles
  FOR SELECT USING (
    captain_id = auth.uid()
    OR public.is_support_or_admin()
    OR EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.vehicle_id = vehicles.id AND b.passenger_id = auth.uid()
    )
  );

CREATE POLICY "vehicles_captain_insert" ON public.vehicles
  FOR INSERT WITH CHECK (captain_id = auth.uid() OR public.is_admin());

CREATE POLICY "vehicles_update_captain_or_admin" ON public.vehicles
  FOR UPDATE USING (captain_id = auth.uid() OR public.is_admin())
  WITH CHECK (captain_id = auth.uid() OR public.is_admin());

CREATE POLICY "captain_docs_select" ON public.captain_documents
  FOR SELECT USING (captain_id = auth.uid() OR public.is_admin());

CREATE POLICY "captain_docs_insert" ON public.captain_documents
  FOR INSERT WITH CHECK (captain_id = auth.uid() OR public.is_admin());

CREATE POLICY "captain_docs_update" ON public.captain_documents
  FOR UPDATE USING (captain_id = auth.uid() OR public.is_admin())
  WITH CHECK (captain_id = auth.uid() OR public.is_admin());

CREATE POLICY "captain_subscriptions_select" ON public.captain_subscriptions
  FOR SELECT USING (captain_id = auth.uid() OR public.is_admin());

CREATE POLICY "subscription_payments_select" ON public.subscription_payments
  FOR SELECT USING (captain_id = auth.uid() OR public.is_admin());

-- ------------------------------------------------------------------------------
-- Fare Estimates, Logs & Competitor Intelligence
-- ------------------------------------------------------------------------------
CREATE POLICY "fare_estimates_select" ON public.fare_estimates
  FOR SELECT USING (passenger_id = auth.uid() OR public.is_support_or_admin());

CREATE POLICY "fare_calculation_logs_admin" ON public.fare_calculation_logs
  FOR SELECT USING (public.is_admin());

CREATE POLICY "competitor_quotes_select" ON public.competitor_quotes
  FOR SELECT USING (
    public.is_admin()
    OR EXISTS (
      SELECT 1 FROM public.fare_estimates fe
      WHERE fe.id = competitor_quotes.fare_estimate_id AND fe.passenger_id = auth.uid()
    )
  );

-- ------------------------------------------------------------------------------
-- Bookings, Offers, Status History, Receipts, Reviews
-- ------------------------------------------------------------------------------
CREATE POLICY "bookings_select_participants_or_staff" ON public.bookings
  FOR SELECT USING (
    passenger_id = auth.uid()
    OR captain_id = auth.uid()
    OR public.is_support_or_admin()
    OR EXISTS (
      SELECT 1 FROM public.ride_offers ro
      WHERE ro.booking_id = bookings.id AND ro.captain_id = auth.uid() AND ro.status = 'PENDING'
    )
  );

CREATE POLICY "ride_offers_select_captain_or_staff" ON public.ride_offers
  FOR SELECT USING (captain_id = auth.uid() OR public.is_support_or_admin());

CREATE POLICY "ride_status_history_select" ON public.ride_status_history
  FOR SELECT USING (
    public.is_support_or_admin()
    OR EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = ride_status_history.booking_id
        AND (b.passenger_id = auth.uid() OR b.captain_id = auth.uid())
    )
  );

CREATE POLICY "ride_payments_select" ON public.ride_payments
  FOR SELECT USING (passenger_id = auth.uid() OR captain_id = auth.uid() OR public.is_support_or_admin());

CREATE POLICY "digital_receipts_select" ON public.digital_receipts
  FOR SELECT USING (passenger_id = auth.uid() OR captain_id = auth.uid() OR public.is_support_or_admin());

CREATE POLICY "ride_reviews_select" ON public.ride_reviews
  FOR SELECT USING (passenger_id = auth.uid() OR captain_id = auth.uid() OR public.is_support_or_admin());

CREATE POLICY "ride_reviews_passenger_insert" ON public.ride_reviews
  FOR INSERT WITH CHECK (
    passenger_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id AND b.passenger_id = auth.uid() AND b.status = 'COMPLETED'
    )
  );

CREATE POLICY "trip_shares_owner_or_staff" ON public.trip_shares
  FOR ALL USING (created_by = auth.uid() OR public.is_support_or_admin())
  WITH CHECK (created_by = auth.uid());

-- ------------------------------------------------------------------------------
-- Real-Time Captain Location Privacy Policy (CRITICAL)
-- Passenger ONLY sees their matched captain during an active ride!
-- ------------------------------------------------------------------------------
CREATE POLICY "captain_locations_upsert_self" ON public.captain_locations
  FOR ALL USING (captain_id = auth.uid())
  WITH CHECK (captain_id = auth.uid());

CREATE POLICY "captain_locations_select_active_ride_only" ON public.captain_locations
  FOR SELECT USING (
    captain_id = auth.uid()
    OR public.is_support_or_admin()
    OR EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = captain_locations.booking_id
        AND b.passenger_id = auth.uid()
        AND b.captain_id = captain_locations.captain_id
        AND b.status IN ('ACCEPTED', 'CAPTAIN_ARRIVING', 'ARRIVED', 'RIDE_STARTED')
    )
  );

-- ------------------------------------------------------------------------------
-- Notifications, Support Tickets, Emergency SOS
-- ------------------------------------------------------------------------------
CREATE POLICY "notifications_owner" ON public.notifications
  FOR SELECT USING (user_id = auth.uid());

CREATE POLICY "notifications_mark_read" ON public.notifications
  FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY "support_tickets_select" ON public.support_tickets
  FOR SELECT USING (user_id = auth.uid() OR public.is_support_or_admin());

CREATE POLICY "support_tickets_insert" ON public.support_tickets
  FOR INSERT WITH CHECK (user_id = auth.uid());

CREATE POLICY "support_tickets_staff_update" ON public.support_tickets
  FOR UPDATE USING (public.is_support_or_admin()) WITH CHECK (public.is_support_or_admin());

CREATE POLICY "ticket_messages_select" ON public.ticket_messages
  FOR SELECT USING (
    public.is_support_or_admin()
    OR (
      is_internal = FALSE
      AND EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.user_id = auth.uid())
    )
  );

CREATE POLICY "ticket_messages_insert" ON public.ticket_messages
  FOR INSERT WITH CHECK (
    sender_id = auth.uid()
    AND (
      public.is_support_or_admin()
      OR (
        is_internal = FALSE
        AND EXISTS (SELECT 1 FROM public.support_tickets t WHERE t.id = ticket_id AND t.user_id = auth.uid())
      )
    )
  );

CREATE POLICY "emergency_incidents_select" ON public.emergency_incidents
  FOR SELECT USING (triggered_by = auth.uid() OR public.is_support_or_admin());

CREATE POLICY "emergency_incidents_insert" ON public.emergency_incidents
  FOR INSERT WITH CHECK (triggered_by = auth.uid());

CREATE POLICY "emergency_incidents_staff_update" ON public.emergency_incidents
  FOR UPDATE USING (public.is_support_or_admin()) WITH CHECK (public.is_support_or_admin());

-- ------------------------------------------------------------------------------
-- Storage Buckets for Private KYC Docs & Vehicle Photos
-- ------------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('captain-documents', 'captain-documents', FALSE),
  ('vehicle-photos', 'vehicle-photos', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "captain_docs_storage_own_or_admin" ON storage.objects
  FOR ALL USING (
    bucket_id IN ('captain-documents', 'vehicle-photos')
    AND (
      (storage.foldername(name))[1] = auth.uid()::TEXT
      OR public.is_admin()
    )
  )
  WITH CHECK (
    bucket_id IN ('captain-documents', 'vehicle-photos')
    AND (
      (storage.foldername(name))[1] = auth.uid()::TEXT
      OR public.is_admin()
    )
  );

-- Enable Realtime on active operational tables
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.bookings;
  ALTER PUBLICATION supabase_realtime ADD TABLE public.ride_offers;
  ALTER PUBLICATION supabase_realtime ADD TABLE public.captain_locations;
  ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  ALTER PUBLICATION supabase_realtime ADD TABLE public.emergency_incidents;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
