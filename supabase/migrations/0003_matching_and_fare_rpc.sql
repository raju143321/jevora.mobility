-- ==============================================================================
-- JEVORA — 0003_matching_and_fare_rpc.sql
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
