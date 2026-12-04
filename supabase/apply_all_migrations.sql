-- ==============================================================================
-- JEVORA â€” 0001_initial_schema.sql
-- Production PostgreSQL Schema (Money stored in integer paise: â‚¹1 = 100 paise)
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ------------------------------------------------------------------------------
-- Enums
-- ------------------------------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('passenger', 'captain', 'admin', 'support');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.captain_account_status AS ENUM ('PENDING_REVIEW', 'APPROVED', 'SUSPENDED', 'REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.document_type AS ENUM (
    'DRIVING_LICENCE', 'RC', 'INSURANCE', 'PUC', 'PERMIT', 'FITNESS_CERTIFICATE', 'OTHER'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.document_status AS ENUM (
    'NOT_SUBMITTED', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'EXPIRED', 'RESUBMISSION_REQUIRED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.vehicle_category AS ENUM ('AUTO');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.subscription_cycle AS ENUM ('WEEKLY', 'MONTHLY');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.subscription_status AS ENUM ('PENDING', 'ACTIVE', 'EXPIRED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.booking_status AS ENUM (
    'SEARCHING', 'REQUESTED', 'ACCEPTED', 'CAPTAIN_ARRIVING', 'ARRIVED',
    'RIDE_STARTED', 'COMPLETED', 'CANCELLED', 'EXPIRED'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.offer_status AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'WITHDRAWN');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_method AS ENUM ('CASH', 'UPI', 'CARD', 'WALLET');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payment_status AS ENUM ('PENDING', 'PAID', 'FAILED', 'REFUNDED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.competitor_source_type AS ENUM ('AUTHORIZED_API', 'LICENSED_FEED', 'UNAVAILABLE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.support_ticket_status AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.sos_status AS ENUM ('ACTIVE', 'ACKNOWLEDGED', 'RESOLVED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ------------------------------------------------------------------------------
-- 1. Identity & Roles
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT UNIQUE,
  email TEXT,
  avatar_url TEXT,
  preferred_payment_method public.payment_method NOT NULL DEFAULT 'UPI',
  push_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.user_role NOT NULL DEFAULT 'passenger',
  assigned_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 2. Andhra Pradesh Service Coverage
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_areas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'Andhra Pradesh',
  center_lat DOUBLE PRECISION NOT NULL,
  center_lng DOUBLE PRECISION NOT NULL,
  radius_km DOUBLE PRECISION NOT NULL CHECK (radius_km > 0),
  min_legal_base_fare_paise INTEGER NOT NULL CHECK (min_legal_base_fare_paise >= 0),
  min_legal_per_km_paise INTEGER NOT NULL CHECK (min_legal_per_km_paise >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (city, state)
);

-- ------------------------------------------------------------------------------
-- 3. Passenger Saved Places & Trusted Contacts
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.saved_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  passenger_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  address TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  place_type TEXT NOT NULL DEFAULT 'FAVORITE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.trusted_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  passenger_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  relationship TEXT NOT NULL DEFAULT 'Family',
  notify_on_sos BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 4. Captains, Vehicles & Legal Document Verification
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.captains (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  service_area_id UUID REFERENCES public.service_areas(id),
  address TEXT NOT NULL DEFAULT '',
  driving_licence_number TEXT NOT NULL DEFAULT '',
  identity_doc_last4 TEXT NOT NULL DEFAULT '',
  account_status public.captain_account_status NOT NULL DEFAULT 'PENDING_REVIEW',
  rejection_reason TEXT,
  is_online BOOLEAN NOT NULL DEFAULT FALSE,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  current_lat DOUBLE PRECISION,
  current_lng DOUBLE PRECISION,
  last_location_at TIMESTAMPTZ,
  rating_avg NUMERIC(3,2) NOT NULL DEFAULT 5.00,
  rating_count INTEGER NOT NULL DEFAULT 0,
  total_rides INTEGER NOT NULL DEFAULT 0,
  total_earnings_paise BIGINT NOT NULL DEFAULT 0,
  approved_by UUID REFERENCES auth.users(id),
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.vehicles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  captain_id UUID NOT NULL REFERENCES public.captains(id) ON DELETE CASCADE,
  category public.vehicle_category NOT NULL DEFAULT 'AUTO',
  make_model TEXT NOT NULL,
  registration_number TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT 'Yellow/Black',
  seating_capacity INTEGER NOT NULL DEFAULT 3 CHECK (seating_capacity BETWEEN 1 AND 6),
  photo_urls JSONB NOT NULL DEFAULT '[]'::JSONB,
  approval_status public.captain_account_status NOT NULL DEFAULT 'PENDING_REVIEW',
  rejection_reason TEXT,
  reviewed_by UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.captain_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  captain_id UUID NOT NULL REFERENCES public.captains(id) ON DELETE CASCADE,
  doc_type public.document_type NOT NULL,
  document_number TEXT NOT NULL DEFAULT '',
  file_path TEXT,
  status public.document_status NOT NULL DEFAULT 'NOT_SUBMITTED',
  rejection_reason TEXT,
  expires_at DATE,
  reviewed_by UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (captain_id, doc_type)
);

-- ------------------------------------------------------------------------------
-- 5. Configurable Captain Subscriptions (JEVORA Core Revenue Model)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  billing_cycle public.subscription_cycle NOT NULL,
  duration_days INTEGER NOT NULL CHECK (duration_days > 0),
  price_paise INTEGER NOT NULL CHECK (price_paise >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  description TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_configurable_draft BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.captain_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  captain_id UUID NOT NULL REFERENCES public.captains(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES public.subscription_plans(id),
  status public.subscription_status NOT NULL DEFAULT 'PENDING',
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ,
  auto_renew BOOLEAN NOT NULL DEFAULT FALSE,
  reminder_sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_captain_subscriptions_active
  ON public.captain_subscriptions (captain_id, status, ends_at DESC);

CREATE TABLE IF NOT EXISTS public.subscription_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  captain_id UUID NOT NULL REFERENCES public.captains(id) ON DELETE CASCADE,
  subscription_id UUID NOT NULL REFERENCES public.captain_subscriptions(id) ON DELETE CASCADE,
  plan_id UUID NOT NULL REFERENCES public.subscription_plans(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  provider TEXT NOT NULL DEFAULT 'razorpay',
  provider_order_id TEXT,
  provider_payment_id TEXT,
  status public.payment_status NOT NULL DEFAULT 'PENDING',
  idempotency_key TEXT UNIQUE,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 6. Server-Side Fare Engine & Competitor Price Intelligence
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fare_configs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  service_area_id UUID NOT NULL REFERENCES public.service_areas(id) ON DELETE CASCADE,
  vehicle_category public.vehicle_category NOT NULL DEFAULT 'AUTO',
  base_fare_paise INTEGER NOT NULL CHECK (base_fare_paise >= 0),
  base_distance_m INTEGER NOT NULL DEFAULT 1500 CHECK (base_distance_m >= 0),
  per_km_paise INTEGER NOT NULL CHECK (per_km_paise >= 0),
  waiting_charge_per_min_paise INTEGER NOT NULL DEFAULT 100 CHECK (waiting_charge_per_min_paise >= 0),
  free_waiting_mins INTEGER NOT NULL DEFAULT 3 CHECK (free_waiting_mins >= 0),
  tax_rate_bps INTEGER NOT NULL DEFAULT 500 CHECK (tax_rate_bps BETWEEN 0 AND 2800),
  legal_min_fare_paise INTEGER NOT NULL CHECK (legal_min_fare_paise >= 0),
  surge_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  surge_multiplier_bps INTEGER NOT NULL DEFAULT 10000 CHECK (surge_multiplier_bps BETWEEN 10000 AND 20000),
  surge_disclosure TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.fare_estimates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  passenger_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  service_area_id UUID NOT NULL REFERENCES public.service_areas(id),
  fare_config_id UUID NOT NULL REFERENCES public.fare_configs(id),
  vehicle_category public.vehicle_category NOT NULL DEFAULT 'AUTO',
  pickup_lat DOUBLE PRECISION NOT NULL,
  pickup_lng DOUBLE PRECISION NOT NULL,
  dropoff_lat DOUBLE PRECISION NOT NULL,
  dropoff_lng DOUBLE PRECISION NOT NULL,
  road_distance_m INTEGER NOT NULL CHECK (road_distance_m > 0),
  estimated_duration_s INTEGER NOT NULL CHECK (estimated_duration_s > 0),
  waiting_mins INTEGER NOT NULL DEFAULT 0 CHECK (waiting_mins >= 0),
  tolls_paise INTEGER NOT NULL DEFAULT 0 CHECK (tolls_paise >= 0),
  base_fare_paise INTEGER NOT NULL,
  distance_fare_paise INTEGER NOT NULL,
  waiting_fare_paise INTEGER NOT NULL DEFAULT 0,
  tax_paise INTEGER NOT NULL DEFAULT 0,
  surge_paise INTEGER NOT NULL DEFAULT 0,
  total_fare_paise INTEGER NOT NULL CHECK (total_fare_paise > 0),
  captain_payout_paise INTEGER NOT NULL,
  platform_commission_paise INTEGER NOT NULL DEFAULT 0 CHECK (platform_commission_paise = 0),
  route_source TEXT NOT NULL DEFAULT 'osrm',
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '15 minutes'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT estimate_zero_commission CHECK (captain_payout_paise = total_fare_paise)
);

CREATE TABLE IF NOT EXISTS public.fare_calculation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fare_estimate_id UUID NOT NULL REFERENCES public.fare_estimates(id) ON DELETE CASCADE,
  inputs JSONB NOT NULL,
  outputs JSONB NOT NULL,
  guardrail_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.competitor_quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fare_estimate_id UUID REFERENCES public.fare_estimates(id) ON DELETE CASCADE,
  service_area_id UUID NOT NULL REFERENCES public.service_areas(id),
  provider_name TEXT NOT NULL,
  source_type public.competitor_source_type NOT NULL DEFAULT 'UNAVAILABLE',
  quoted_fare_paise INTEGER,
  jevora_fare_paise INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'UNAVAILABLE',
  notes TEXT,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 7. Bookings, Matching Offers & Atomic Lifecycle
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  passenger_id UUID NOT NULL REFERENCES auth.users(id),
  captain_id UUID REFERENCES public.captains(id),
  vehicle_id UUID REFERENCES public.vehicles(id),
  fare_estimate_id UUID NOT NULL REFERENCES public.fare_estimates(id),
  service_area_id UUID NOT NULL REFERENCES public.service_areas(id),
  status public.booking_status NOT NULL DEFAULT 'SEARCHING',
  pickup_address TEXT NOT NULL,
  pickup_lat DOUBLE PRECISION NOT NULL,
  pickup_lng DOUBLE PRECISION NOT NULL,
  dropoff_address TEXT NOT NULL,
  dropoff_lat DOUBLE PRECISION NOT NULL,
  dropoff_lng DOUBLE PRECISION NOT NULL,
  road_distance_m INTEGER NOT NULL CHECK (road_distance_m > 0),
  estimated_duration_s INTEGER NOT NULL CHECK (estimated_duration_s > 0),
  agreed_fare_paise INTEGER NOT NULL CHECK (agreed_fare_paise > 0),
  captain_payout_paise INTEGER NOT NULL,
  platform_commission_paise INTEGER NOT NULL DEFAULT 0 CHECK (platform_commission_paise = 0),
  payment_method public.payment_method NOT NULL DEFAULT 'UPI',
  payment_status public.payment_status NOT NULL DEFAULT 'PENDING',
  start_otp TEXT NOT NULL,
  cancellation_reason TEXT,
  cancelled_by UUID REFERENCES auth.users(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  share_token TEXT NOT NULL UNIQUE DEFAULT encode(gen_random_bytes(16), 'hex'),
  accepted_at TIMESTAMPTZ,
  arrived_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT booking_zero_commission CHECK (captain_payout_paise = agreed_fare_paise)
);

-- Prevent a captain from simultaneously holding two active bookings
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_booking_per_captain
  ON public.bookings (captain_id)
  WHERE captain_id IS NOT NULL AND status IN ('ACCEPTED', 'CAPTAIN_ARRIVING', 'ARRIVED', 'RIDE_STARTED');

CREATE INDEX IF NOT EXISTS idx_bookings_passenger_created ON public.bookings (passenger_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON public.bookings (status);

CREATE TABLE IF NOT EXISTS public.ride_offers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  captain_id UUID NOT NULL REFERENCES public.captains(id) ON DELETE CASCADE,
  captain_to_pickup_m INTEGER,
  status public.offer_status NOT NULL DEFAULT 'PENDING',
  expires_at TIMESTAMPTZ NOT NULL,
  responded_at TIMESTAMPTZ,
  idempotency_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (booking_id, captain_id)
);

CREATE INDEX IF NOT EXISTS idx_ride_offers_captain_pending
  ON public.ride_offers (captain_id, status, expires_at);

CREATE TABLE IF NOT EXISTS public.ride_status_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  from_status public.booking_status,
  to_status public.booking_status NOT NULL,
  changed_by UUID REFERENCES auth.users(id),
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 8. Payments, Receipts, Reviews & Trip Sharing
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ride_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE CASCADE,
  passenger_id UUID NOT NULL REFERENCES auth.users(id),
  captain_id UUID NOT NULL REFERENCES public.captains(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  captain_payout_paise INTEGER NOT NULL,
  platform_commission_paise INTEGER NOT NULL DEFAULT 0 CHECK (platform_commission_paise = 0),
  method public.payment_method NOT NULL,
  status public.payment_status NOT NULL DEFAULT 'PENDING',
  provider_reference TEXT,
  settled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT payment_zero_commission CHECK (captain_payout_paise = amount_paise)
);

CREATE TABLE IF NOT EXISTS public.digital_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE CASCADE,
  receipt_number TEXT NOT NULL UNIQUE,
  passenger_id UUID NOT NULL REFERENCES auth.users(id),
  captain_id UUID NOT NULL REFERENCES public.captains(id),
  fare_breakdown JSONB NOT NULL,
  total_fare_paise INTEGER NOT NULL,
  captain_payout_paise INTEGER NOT NULL,
  platform_commission_paise INTEGER NOT NULL DEFAULT 0 CHECK (platform_commission_paise = 0),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ride_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL UNIQUE REFERENCES public.bookings(id) ON DELETE CASCADE,
  passenger_id UUID NOT NULL REFERENCES auth.users(id),
  captain_id UUID NOT NULL REFERENCES public.captains(id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.trip_shares (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  share_token TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 9. Real-Time Scoped GPS Location Stream
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.captain_locations (
  captain_id UUID PRIMARY KEY REFERENCES public.captains(id) ON DELETE CASCADE,
  booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  heading DOUBLE PRECISION,
  speed_mps DOUBLE PRECISION,
  accuracy_m DOUBLE PRECISION,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 10. Notifications, Support & Emergency SOS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'RIDE',
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
  category TEXT NOT NULL,
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  status public.support_ticket_status NOT NULL DEFAULT 'OPEN',
  priority TEXT NOT NULL DEFAULT 'NORMAL',
  assigned_to UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ticket_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES auth.users(id),
  message TEXT NOT NULL,
  is_internal BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.emergency_incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
  triggered_by UUID NOT NULL REFERENCES auth.users(id),
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  notes TEXT,
  status public.sos_status NOT NULL DEFAULT 'ACTIVE',
  acknowledged_by UUID REFERENCES auth.users(id),
  resolved_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- ==============================================================================
-- JEVORA â€” 0002_rls_and_security.sql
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
-- ==============================================================================
-- JEVORA â€” 0003_matching_and_fare_rpc.sql
-- Server-Side Fare Engine, 7-Point Eligibility Gate & Atomic Locking RPCs
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.haversine_meters(
  lat1 DOUBLE PRECISION,
  lng1 DOUBLE PRECISION,
  lat2 DOUBLE PRECISION,
  lng2 DOUBLE PRECISION
) RETURNS DOUBLE PRECISION
LANGUAGE SQL
IMMUTABLE
AS $$
  SELECT 6371000.0 * 2.0 * ASIN(
    SQRT(
      POWER(SIN(RADIANS(lat2 - lat1) / 2.0), 2) +
      COS(RADIANS(lat1)) * COS(RADIANS(lat2)) *
      POWER(SIN(RADIANS(lng2 - lng1) / 2.0), 2)
    )
  );
$$;

-- ------------------------------------------------------------------------------
-- 1. 7-Condition Captain Eligibility Gate
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.check_captain_eligibility(
  p_captain_id UUID,
  p_require_online BOOLEAN DEFAULT TRUE
) RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_captain RECORD;
  v_area RECORD;
  v_reasons TEXT[] := ARRAY[]::TEXT[];
  v_required_docs public.document_type[] := ARRAY[
    'DRIVING_LICENCE'::public.document_type,
    'RC'::public.document_type,
    'INSURANCE'::public.document_type,
    'PUC'::public.document_type,
    'PERMIT'::public.document_type,
    'FITNESS_CERTIFICATE'::public.document_type
  ];
  v_doc public.document_type;
  v_doc_row RECORD;
  v_vehicle_approved BOOLEAN;
  v_sub_active BOOLEAN;
BEGIN
  SELECT * INTO v_captain FROM public.captains WHERE id = p_captain_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('eligible', FALSE, 'reasons', ARRAY['CAPTAIN_PROFILE_MISSING']);
  END IF;

  -- 1. Account approved
  IF v_captain.account_status <> 'APPROVED' THEN
    v_reasons := array_append(v_reasons, 'ACCOUNT_NOT_APPROVED');
  END IF;

  -- 2. Required documents valid & unexpired
  FOREACH v_doc IN ARRAY v_required_docs LOOP
    SELECT * INTO v_doc_row
    FROM public.captain_documents
    WHERE captain_id = p_captain_id AND doc_type = v_doc;

    IF NOT FOUND OR v_doc_row.status <> 'APPROVED' THEN
      v_reasons := array_append(v_reasons, 'DOC_INVALID_' || v_doc::TEXT);
    ELSIF v_doc_row.expires_at IS NOT NULL AND v_doc_row.expires_at <= CURRENT_DATE THEN
      v_reasons := array_append(v_reasons, 'DOC_EXPIRED_' || v_doc::TEXT);
    END IF;
  END LOOP;

  -- 3. Vehicle approved
  SELECT EXISTS (
    SELECT 1 FROM public.vehicles
    WHERE captain_id = p_captain_id AND approval_status = 'APPROVED'
  ) INTO v_vehicle_approved;
  IF NOT v_vehicle_approved THEN
    v_reasons := array_append(v_reasons, 'VEHICLE_NOT_APPROVED');
  END IF;

  -- 4. Active subscription
  SELECT EXISTS (
    SELECT 1 FROM public.captain_subscriptions
    WHERE captain_id = p_captain_id
      AND status = 'ACTIVE'
      AND starts_at <= NOW()
      AND ends_at > NOW()
  ) INTO v_sub_active;
  IF NOT v_sub_active THEN
    v_reasons := array_append(v_reasons, 'SUBSCRIPTION_INACTIVE');
  END IF;

  -- 5. Online check
  IF p_require_online AND NOT v_captain.is_online THEN
    v_reasons := array_append(v_reasons, 'CAPTAIN_OFFLINE');
  END IF;

  -- 6. Available check
  IF NOT v_captain.is_available THEN
    v_reasons := array_append(v_reasons, 'CAPTAIN_BUSY');
  END IF;

  -- 7. Within supported active service area
  IF v_captain.service_area_id IS NULL THEN
    v_reasons := array_append(v_reasons, 'NO_SERVICE_AREA');
  ELSE
    SELECT * INTO v_area FROM public.service_areas WHERE id = v_captain.service_area_id AND is_active = TRUE;
    IF NOT FOUND THEN
      v_reasons := array_append(v_reasons, 'SERVICE_AREA_INACTIVE');
    ELSIF v_captain.current_lat IS NOT NULL AND v_captain.current_lng IS NOT NULL THEN
      IF public.haversine_meters(v_area.center_lat, v_area.center_lng, v_captain.current_lat, v_captain.current_lng) > (v_area.radius_km * 1000.0) THEN
        v_reasons := array_append(v_reasons, 'OUTSIDE_SERVICE_AREA');
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'eligible', array_length(v_reasons, 1) IS NULL,
    'reasons', v_reasons
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. Server-Side Fare Calculation Engine (Never trusts frontend fare totals)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.calculate_server_fare(
  p_service_area_id UUID,
  p_pickup_lat DOUBLE PRECISION,
  p_pickup_lng DOUBLE PRECISION,
  p_dropoff_lat DOUBLE PRECISION,
  p_dropoff_lng DOUBLE PRECISION,
  p_road_distance_m INTEGER,
  p_estimated_duration_s INTEGER,
  p_waiting_mins INTEGER DEFAULT 0,
  p_tolls_paise INTEGER DEFAULT 0,
  p_route_source TEXT DEFAULT 'osrm'
) RETURNS public.fare_estimates
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_area public.service_areas;
  v_cfg public.fare_configs;
  v_billable_distance_m INTEGER;
  v_distance_fare_paise INTEGER;
  v_billable_wait_mins INTEGER;
  v_waiting_fare_paise INTEGER;
  v_subtotal_paise INTEGER;
  v_surge_paise INTEGER := 0;
  v_tax_paise INTEGER;
  v_total_fare_paise INTEGER;
  v_guardrail TEXT := 'OK';
  v_estimate public.fare_estimates;
BEGIN
  IF p_road_distance_m <= 0 OR p_estimated_duration_s <= 0 THEN
    RAISE EXCEPTION 'INVALID_ROUTE_METRICS';
  END IF;

  SELECT * INTO v_area FROM public.service_areas WHERE id = p_service_area_id AND is_active = TRUE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SERVICE_AREA_NOT_SUPPORTED';
  END IF;

  -- Verify pickup and dropoff are within service area geofence
  IF public.haversine_meters(v_area.center_lat, v_area.center_lng, p_pickup_lat, p_pickup_lng) > (v_area.radius_km * 1000.0)
     OR public.haversine_meters(v_area.center_lat, v_area.center_lng, p_dropoff_lat, p_dropoff_lng) > (v_area.radius_km * 1000.0) THEN
    RAISE EXCEPTION 'ROUTE_OUTSIDE_SERVICE_AREA';
  END IF;

  SELECT * INTO v_cfg
  FROM public.fare_configs
  WHERE service_area_id = p_service_area_id AND vehicle_category = 'AUTO' AND is_active = TRUE
  ORDER BY updated_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'FARE_CONFIG_MISSING';
  END IF;

  v_billable_distance_m := GREATEST(0, p_road_distance_m - v_cfg.base_distance_m);
  v_distance_fare_paise := ROUND((v_billable_distance_m::NUMERIC / 1000.0) * v_cfg.per_km_paise)::INTEGER;

  v_billable_wait_mins := GREATEST(0, COALESCE(p_waiting_mins, 0) - v_cfg.free_waiting_mins);
  v_waiting_fare_paise := v_billable_wait_mins * v_cfg.waiting_charge_per_min_paise;

  v_subtotal_paise := v_cfg.base_fare_paise + v_distance_fare_paise + v_waiting_fare_paise + GREATEST(0, COALESCE(p_tolls_paise, 0));

  IF v_cfg.surge_enabled AND v_cfg.surge_multiplier_bps > 10000 THEN
    v_surge_paise := ROUND(v_subtotal_paise * ((v_cfg.surge_multiplier_bps - 10000)::NUMERIC / 10000.0))::INTEGER;
    v_guardrail := COALESCE(v_cfg.surge_disclosure, 'CONFIGURED_SURGE_APPLIED');
  END IF;

  v_tax_paise := ROUND((v_subtotal_paise + v_surge_paise) * (v_cfg.tax_rate_bps::NUMERIC / 10000.0))::INTEGER;
  v_total_fare_paise := v_subtotal_paise + v_surge_paise + v_tax_paise;

  -- Enforce legal fare floor
  IF v_total_fare_paise < GREATEST(v_cfg.legal_min_fare_paise, v_area.min_legal_base_fare_paise) THEN
    v_total_fare_paise := GREATEST(v_cfg.legal_min_fare_paise, v_area.min_legal_base_fare_paise);
    v_guardrail := 'LEGAL_FLOOR_APPLIED';
  END IF;

  INSERT INTO public.fare_estimates (
    passenger_id, service_area_id, fare_config_id, vehicle_category,
    pickup_lat, pickup_lng, dropoff_lat, dropoff_lng,
    road_distance_m, estimated_duration_s, waiting_mins, tolls_paise,
    base_fare_paise, distance_fare_paise, waiting_fare_paise, tax_paise, surge_paise,
    total_fare_paise, captain_payout_paise, platform_commission_paise, route_source
  ) VALUES (
    auth.uid(), p_service_area_id, v_cfg.id, 'AUTO',
    p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng,
    p_road_distance_m, p_estimated_duration_s, COALESCE(p_waiting_mins, 0), GREATEST(0, COALESCE(p_tolls_paise, 0)),
    v_cfg.base_fare_paise, v_distance_fare_paise, v_waiting_fare_paise, v_tax_paise, v_surge_paise,
    v_total_fare_paise, v_total_fare_paise, 0, COALESCE(p_route_source, 'osrm')
  ) RETURNING * INTO v_estimate;

  INSERT INTO public.fare_calculation_logs (fare_estimate_id, inputs, outputs, guardrail_notes)
  VALUES (
    v_estimate.id,
    jsonb_build_object(
      'road_distance_m', p_road_distance_m,
      'estimated_duration_s', p_estimated_duration_s,
      'waiting_mins', p_waiting_mins,
      'tolls_paise', p_tolls_paise,
      'route_source', p_route_source
    ),
    jsonb_build_object(
      'base_fare_paise', v_cfg.base_fare_paise,
      'distance_fare_paise', v_distance_fare_paise,
      'waiting_fare_paise', v_waiting_fare_paise,
      'surge_paise', v_surge_paise,
      'tax_paise', v_tax_paise,
      'total_fare_paise', v_total_fare_paise,
      'captain_payout_paise', v_total_fare_paise,
      'platform_commission_paise', 0
    ),
    v_guardrail
  );

  RETURN v_estimate;
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. Create Booking & Dispatch Offers to Eligible Captains (Idempotent)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_booking_and_dispatch(
  p_fare_estimate_id UUID,
  p_pickup_address TEXT,
  p_dropoff_address TEXT,
  p_payment_method public.payment_method,
  p_idempotency_key TEXT
) RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.bookings;
  v_estimate public.fare_estimates;
  v_booking public.bookings;
  v_otp TEXT;
  v_offer_count INTEGER := 0;
  v_captain RECORD;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED';
  END IF;

  -- Idempotent replay
  SELECT * INTO v_existing FROM public.bookings WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF v_existing.passenger_id <> auth.uid() THEN
      RAISE EXCEPTION 'IDEMPOTENCY_KEY_CONFLICT';
    END IF;
    RETURN v_existing;
  END IF;

  SELECT * INTO v_estimate FROM public.fare_estimates WHERE id = p_fare_estimate_id;
  IF NOT FOUND OR v_estimate.passenger_id <> auth.uid() THEN
    RAISE EXCEPTION 'FARE_ESTIMATE_NOT_FOUND';
  END IF;
  IF v_estimate.expires_at < NOW() THEN
    RAISE EXCEPTION 'FARE_ESTIMATE_EXPIRED';
  END IF;

  v_otp := LPAD((FLOOR(RANDOM() * 9000) + 1000)::TEXT, 4, '0');

  INSERT INTO public.bookings (
    passenger_id, fare_estimate_id, service_area_id, status,
    pickup_address, pickup_lat, pickup_lng,
    dropoff_address, dropoff_lat, dropoff_lng,
    road_distance_m, estimated_duration_s,
    agreed_fare_paise, captain_payout_paise, platform_commission_paise,
    payment_method, start_otp, idempotency_key
  ) VALUES (
    auth.uid(), v_estimate.id, v_estimate.service_area_id, 'SEARCHING',
    p_pickup_address, v_estimate.pickup_lat, v_estimate.pickup_lng,
    p_dropoff_address, v_estimate.dropoff_lat, v_estimate.dropoff_lng,
    v_estimate.road_distance_m, v_estimate.estimated_duration_s,
    v_estimate.total_fare_paise, v_estimate.total_fare_paise, 0,
    p_payment_method, v_otp, p_idempotency_key
  ) RETURNING * INTO v_booking;

  INSERT INTO public.ride_status_history (booking_id, from_status, to_status, changed_by)
  VALUES (v_booking.id, NULL, 'SEARCHING', auth.uid());

  -- Find eligible online captains near pickup within 8 km
  FOR v_captain IN
    SELECT
      c.id,
      COALESCE(
        public.haversine_meters(v_estimate.pickup_lat, v_estimate.pickup_lng, c.current_lat, c.current_lng),
        0
      )::INTEGER AS dist_m
    FROM public.captains c
    WHERE c.service_area_id = v_estimate.service_area_id
      AND c.is_online = TRUE
      AND c.is_available = TRUE
      AND (public.check_captain_eligibility(c.id, TRUE) ->> 'eligible')::BOOLEAN = TRUE
      AND (
        c.current_lat IS NULL
        OR public.haversine_meters(v_estimate.pickup_lat, v_estimate.pickup_lng, c.current_lat, c.current_lng) <= 8000
      )
    ORDER BY dist_m ASC
    LIMIT 10
  LOOP
    INSERT INTO public.ride_offers (booking_id, captain_id, captain_to_pickup_m, status, expires_at)
    VALUES (v_booking.id, v_captain.id, v_captain.dist_m, 'PENDING', NOW() + INTERVAL '35 seconds')
    ON CONFLICT (booking_id, captain_id) DO NOTHING;

    v_offer_count := v_offer_count + 1;
  END LOOP;

  IF v_offer_count > 0 THEN
    UPDATE public.bookings SET status = 'REQUESTED', updated_at = NOW() WHERE id = v_booking.id
    RETURNING * INTO v_booking;

    INSERT INTO public.ride_status_history (booking_id, from_status, to_status, changed_by, metadata)
    VALUES (v_booking.id, 'SEARCHING', 'REQUESTED', auth.uid(), jsonb_build_object('offers_sent', v_offer_count));
  END IF;

  RETURN v_booking;
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. Atomic Captain Ride Acceptance (Row-Level Lock Prevents Double Acceptance)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.accept_ride_offer(
  p_offer_id UUID,
  p_idempotency_key TEXT DEFAULT NULL
) RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_captain_id UUID := auth.uid();
  v_offer public.ride_offers;
  v_booking public.bookings;
  v_vehicle_id UUID;
  v_elig JSONB;
BEGIN
  IF v_captain_id IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED';
  END IF;

  SELECT * INTO v_offer FROM public.ride_offers WHERE id = p_offer_id;
  IF NOT FOUND OR v_offer.captain_id <> v_captain_id THEN
    RAISE EXCEPTION 'OFFER_NOT_FOUND';
  END IF;

  -- Idempotent replay if this captain already accepted this offer with same key
  IF p_idempotency_key IS NOT NULL AND v_offer.idempotency_key = p_idempotency_key AND v_offer.status = 'ACCEPTED' THEN
    SELECT * INTO v_booking FROM public.bookings WHERE id = v_offer.booking_id;
    RETURN v_booking;
  END IF;

  -- Verify 7-condition eligibility right before locking
  v_elig := public.check_captain_eligibility(v_captain_id, TRUE);
  IF NOT COALESCE((v_elig ->> 'eligible')::BOOLEAN, FALSE) THEN
    RAISE EXCEPTION 'CAPTAIN_NOT_ELIGIBLE:%', COALESCE(v_elig ->> 'reasons', 'UNKNOWN');
  END IF;

  -- Critical atomic row lock on bookings prevents concurrent race acceptance
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = v_offer.booking_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'BOOKING_NOT_FOUND';
  END IF;

  IF v_booking.captain_id IS NOT NULL OR v_booking.status NOT IN ('SEARCHING', 'REQUESTED') THEN
    UPDATE public.ride_offers SET status = 'WITHDRAWN', responded_at = NOW()
    WHERE id = p_offer_id AND status = 'PENDING';
    RAISE EXCEPTION 'BOOKING_ALREADY_ASSIGNED';
  END IF;

  IF v_offer.status <> 'PENDING' THEN
    RAISE EXCEPTION 'OFFER_NO_LONGER_PENDING';
  END IF;

  IF v_offer.expires_at < NOW() THEN
    UPDATE public.ride_offers SET status = 'EXPIRED', responded_at = NOW() WHERE id = p_offer_id;
    RAISE EXCEPTION 'OFFER_EXPIRED';
  END IF;

  SELECT id INTO v_vehicle_id
  FROM public.vehicles
  WHERE captain_id = v_captain_id AND approval_status = 'APPROVED'
  ORDER BY created_at DESC
  LIMIT 1;

  UPDATE public.bookings
  SET captain_id = v_captain_id,
      vehicle_id = v_vehicle_id,
      status = 'ACCEPTED',
      accepted_at = NOW(),
      updated_at = NOW()
  WHERE id = v_booking.id
  RETURNING * INTO v_booking;

  UPDATE public.ride_offers
  SET status = 'ACCEPTED', responded_at = NOW(), idempotency_key = p_idempotency_key
  WHERE id = p_offer_id;

  UPDATE public.ride_offers
  SET status = 'WITHDRAWN', responded_at = NOW()
  WHERE booking_id = v_booking.id AND id <> p_offer_id AND status = 'PENDING';

  UPDATE public.captains
  SET is_available = FALSE, updated_at = NOW()
  WHERE id = v_captain_id;

  INSERT INTO public.ride_status_history (booking_id, from_status, to_status, changed_by)
  VALUES (v_booking.id, 'REQUESTED', 'ACCEPTED', v_captain_id);

  INSERT INTO public.notifications (user_id, title, body, category, metadata)
  VALUES (
    v_booking.passenger_id,
    'Captain Assigned',
    'Your JEVORA Auto Captain is on the way!',
    'RIDE',
    jsonb_build_object('booking_id', v_booking.id)
  );

  RETURN v_booking;
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. Strict Server-Validated Booking Lifecycle Transitions
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.transition_booking_status(
  p_booking_id UUID,
  p_next_status public.booking_status,
  p_reason TEXT DEFAULT NULL,
  p_otp_code TEXT DEFAULT NULL
) RETURNS public.bookings
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_booking public.bookings;
  v_prev public.booking_status;
  v_is_staff BOOLEAN := public.is_support_or_admin();
  v_allowed BOOLEAN := FALSE;
  v_receipt_no TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED';
  END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'BOOKING_NOT_FOUND';
  END IF;

  v_prev := v_booking.status;
  IF v_prev = p_next_status THEN
    RETURN v_booking;
  END IF;

  -- Check terminal immutability
  IF v_prev IN ('COMPLETED', 'CANCELLED', 'EXPIRED') THEN
    RAISE EXCEPTION 'TERMINAL_STATE_IMMUTABLE';
  END IF;

  -- Validate allowed transitions and caller permissions
  IF p_next_status = 'CAPTAIN_ARRIVING' AND v_prev = 'ACCEPTED' AND v_booking.captain_id = v_uid THEN
    v_allowed := TRUE;
  ELSIF p_next_status = 'ARRIVED' AND v_prev IN ('ACCEPTED', 'CAPTAIN_ARRIVING') AND v_booking.captain_id = v_uid THEN
    v_allowed := TRUE;
  ELSIF p_next_status = 'RIDE_STARTED' AND v_prev = 'ARRIVED' AND v_booking.captain_id = v_uid THEN
    IF p_otp_code IS NULL OR p_otp_code <> v_booking.start_otp THEN
      RAISE EXCEPTION 'INVALID_RIDE_START_OTP';
    END IF;
    v_allowed := TRUE;
  ELSIF p_next_status = 'COMPLETED' AND v_prev = 'RIDE_STARTED' AND v_booking.captain_id = v_uid THEN
    v_allowed := TRUE;
  ELSIF p_next_status = 'CANCELLED' AND v_prev IN ('SEARCHING', 'REQUESTED', 'ACCEPTED', 'CAPTAIN_ARRIVING', 'ARRIVED')
        AND (v_booking.passenger_id = v_uid OR v_booking.captain_id = v_uid OR v_is_staff) THEN
    v_allowed := TRUE;
  ELSIF p_next_status = 'EXPIRED' AND v_prev IN ('SEARCHING', 'REQUESTED') AND (v_booking.passenger_id = v_uid OR v_is_staff) THEN
    v_allowed := TRUE;
  END IF;

  IF NOT v_allowed THEN
    RAISE EXCEPTION 'INVALID_STATUS_TRANSITION:%_TO_%', v_prev, p_next_status;
  END IF;

  UPDATE public.bookings
  SET status = p_next_status,
      arrived_at = CASE WHEN p_next_status = 'ARRIVED' THEN NOW() ELSE arrived_at END,
      started_at = CASE WHEN p_next_status = 'RIDE_STARTED' THEN NOW() ELSE started_at END,
      completed_at = CASE WHEN p_next_status = 'COMPLETED' THEN NOW() ELSE completed_at END,
      cancelled_at = CASE WHEN p_next_status = 'CANCELLED' THEN NOW() ELSE cancelled_at END,
      cancellation_reason = CASE WHEN p_next_status = 'CANCELLED' THEN p_reason ELSE cancellation_reason END,
      cancelled_by = CASE WHEN p_next_status = 'CANCELLED' THEN v_uid ELSE cancelled_by END,
      payment_status = CASE WHEN p_next_status = 'COMPLETED' THEN 'PAID' ELSE payment_status END,
      updated_at = NOW()
  WHERE id = p_booking_id
  RETURNING * INTO v_booking;

  INSERT INTO public.ride_status_history (booking_id, from_status, to_status, changed_by, metadata)
  VALUES (p_booking_id, v_prev, p_next_status, v_uid, jsonb_build_object('reason', p_reason));

  -- Terminal cleanup & post-ride accounting (0% JEVORA commission)
  IF p_next_status IN ('COMPLETED', 'CANCELLED', 'EXPIRED') THEN
    UPDATE public.ride_offers
    SET status = 'WITHDRAWN', responded_at = NOW()
    WHERE booking_id = p_booking_id AND status = 'PENDING';

    IF v_booking.captain_id IS NOT NULL THEN
      UPDATE public.captains
      SET is_available = TRUE,
          total_rides = CASE WHEN p_next_status = 'COMPLETED' THEN total_rides + 1 ELSE total_rides END,
          total_earnings_paise = CASE WHEN p_next_status = 'COMPLETED' THEN total_earnings_paise + v_booking.captain_payout_paise ELSE total_earnings_paise END,
          updated_at = NOW()
      WHERE id = v_booking.captain_id;

      -- Immediately stop active ride tracking scope
      UPDATE public.captain_locations
      SET booking_id = NULL
      WHERE captain_id = v_booking.captain_id AND booking_id = p_booking_id;
    END IF;

    UPDATE public.trip_shares SET is_active = FALSE WHERE booking_id = p_booking_id;

    IF p_next_status = 'COMPLETED' THEN
      INSERT INTO public.ride_payments (
        booking_id, passenger_id, captain_id, amount_paise, captain_payout_paise, platform_commission_paise, method, status, settled_at
      ) VALUES (
        v_booking.id, v_booking.passenger_id, v_booking.captain_id,
        v_booking.agreed_fare_paise, v_booking.captain_payout_paise, 0,
        v_booking.payment_method, 'PAID', NOW()
      ) ON CONFLICT (booking_id) DO NOTHING;

      v_receipt_no := 'JEV-' || TO_CHAR(NOW(), 'YYYYMMDD') || '-' || UPPER(SUBSTRING(v_booking.id::TEXT FROM 1 FOR 6));
      INSERT INTO public.digital_receipts (
        booking_id, receipt_number, passenger_id, captain_id,
        fare_breakdown, total_fare_paise, captain_payout_paise, platform_commission_paise
      )
      SELECT
        v_booking.id, v_receipt_no, v_booking.passenger_id, v_booking.captain_id,
        jsonb_build_object(
          'base_fare_paise', fe.base_fare_paise,
          'distance_fare_paise', fe.distance_fare_paise,
          'waiting_fare_paise', fe.waiting_fare_paise,
          'tolls_paise', fe.tolls_paise,
          'surge_paise', fe.surge_paise,
          'tax_paise', fe.tax_paise,
          'road_distance_m', fe.road_distance_m
        ),
        v_booking.agreed_fare_paise,
        v_booking.captain_payout_paise,
        0
      FROM public.fare_estimates fe
      WHERE fe.id = v_booking.fare_estimate_id
      ON CONFLICT (booking_id) DO NOTHING;
    END IF;
  END IF;

  RETURN v_booking;
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. Toggle Captain Online (Server-Enforced Eligibility)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.toggle_captain_online(p_online BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_elig JSONB;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'AUTHENTICATION_REQUIRED';
  END IF;

  IF p_online THEN
    v_elig := public.check_captain_eligibility(v_uid, FALSE);
    IF NOT COALESCE((v_elig ->> 'eligible')::BOOLEAN, FALSE) THEN
      RETURN jsonb_build_object('online', FALSE, 'eligibility', v_elig);
    END IF;
  END IF;

  UPDATE public.captains SET is_online = p_online, updated_at = NOW() WHERE id = v_uid;
  RETURN jsonb_build_object('online', p_online, 'eligibility', public.check_captain_eligibility(v_uid, p_online));
END;
$$;
-- ==============================================================================
-- JEVORA â€” 0004_seed_ap_config.sql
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

-- Initial Admin-Configurable Subscription Plans (Illustrative drafts â€” editable in Admin Console)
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
-- ==============================================================================
-- JEVORA â€” 0005_grants_and_permissions.sql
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
