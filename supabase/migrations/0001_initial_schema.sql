-- ==============================================================================
-- JEVORA — 0001_initial_schema.sql
-- Production PostgreSQL Schema (Money stored in integer paise: ₹1 = 100 paise)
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
