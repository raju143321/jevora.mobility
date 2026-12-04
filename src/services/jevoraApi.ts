import { getSupabaseClient } from '../lib/supabase';
import type {
  BookingRecord,
  BookingStatus,
  CaptainAccountStatus,
  CaptainDocumentRecord,
  CaptainLocationPoint,
  CaptainSubscription,
  CompetitorBenchmarkResult,
  DocumentStatus,
  DocumentType,
  FareConfig,
  PaymentMethod,
  RideOffer,
  ServiceArea,
  SosStatus,
  SubscriptionPlan,
  SupportTicketStatus,
} from '../types/domain';
import { buildUnavailableBenchmark } from '../core/fareEngine';

function requireSupabase() {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase credentials are not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  }
  return client;
}

export interface ServerFareEstimateRecord {
  id: string;
  serviceAreaId: string;
  roadDistanceM: number;
  estimatedDurationS: number;
  baseFarePaise: number;
  distanceFarePaise: number;
  waitingFarePaise: number;
  tollsPaise: number;
  surgePaise: number;
  taxPaise: number;
  totalFarePaise: number;
  captainPayoutPaise: number;
  platformCommissionPaise: 0;
  routeSource: string;
  expiresAt: string;
}

function mapBooking(row: Record<string, unknown>): BookingRecord {
  return {
    id: String(row.id),
    passengerId: String(row.passenger_id),
    captainId: row.captain_id ? String(row.captain_id) : null,
    vehicleId: row.vehicle_id ? String(row.vehicle_id) : null,
    fareEstimateId: String(row.fare_estimate_id),
    serviceAreaId: String(row.service_area_id),
    status: row.status as BookingStatus,
    pickupAddress: String(row.pickup_address),
    pickupLat: Number(row.pickup_lat),
    pickupLng: Number(row.pickup_lng),
    dropoffAddress: String(row.dropoff_address),
    dropoffLat: Number(row.dropoff_lat),
    dropoffLng: Number(row.dropoff_lng),
    roadDistanceM: Number(row.road_distance_m),
    estimatedDurationS: Number(row.estimated_duration_s),
    agreedFarePaise: Number(row.agreed_fare_paise),
    captainPayoutPaise: Number(row.captain_payout_paise),
    platformCommissionPaise: 0,
    paymentMethod: row.payment_method as PaymentMethod,
    paymentStatus: row.payment_status as BookingRecord['paymentStatus'],
    startOtp: String(row.start_otp ?? ''),
    cancellationReason: row.cancellation_reason ? String(row.cancellation_reason) : null,
    shareToken: String(row.share_token ?? ''),
    createdAt: String(row.created_at),
    acceptedAt: row.accepted_at ? String(row.accepted_at) : null,
    arrivedAt: row.arrived_at ? String(row.arrived_at) : null,
    startedAt: row.started_at ? String(row.started_at) : null,
    completedAt: row.completed_at ? String(row.completed_at) : null,
    cancelledAt: row.cancelled_at ? String(row.cancelled_at) : null,
  };
}

export const jevoraApi = {
  async listServiceAreas(): Promise<ServiceArea[]> {
    const supabase = requireSupabase();
    const { data, error } = await supabase.from('service_areas').select('*').order('city');
    if (error) throw error;
    return (data ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      city: r.city,
      state: r.state,
      centerLat: r.center_lat,
      centerLng: r.center_lng,
      radiusKm: r.radius_km,
      minLegalBaseFarePaise: r.min_legal_base_fare_paise,
      minLegalPerKmPaise: r.min_legal_per_km_paise,
      isActive: r.is_active,
    }));
  },

  async calculateServerFare(params: {
    serviceAreaId: string;
    pickupLat: number;
    pickupLng: number;
    dropoffLat: number;
    dropoffLng: number;
    roadDistanceM: number;
    estimatedDurationS: number;
    waitingMins?: number;
    tollsPaise?: number;
    routeSource?: string;
  }): Promise<ServerFareEstimateRecord> {
    const supabase = requireSupabase();
    const { data, error } = await supabase.rpc('calculate_server_fare', {
      p_service_area_id: params.serviceAreaId,
      p_pickup_lat: params.pickupLat,
      p_pickup_lng: params.pickupLng,
      p_dropoff_lat: params.dropoffLat,
      p_dropoff_lng: params.dropoffLng,
      p_road_distance_m: params.roadDistanceM,
      p_estimated_duration_s: params.estimatedDurationS,
      p_waiting_mins: params.waitingMins ?? 0,
      p_tolls_paise: params.tollsPaise ?? 0,
      p_route_source: params.routeSource ?? 'osrm',
    });
    if (error) throw error;
    return {
      id: data.id,
      serviceAreaId: data.service_area_id,
      roadDistanceM: data.road_distance_m,
      estimatedDurationS: data.estimated_duration_s,
      baseFarePaise: data.base_fare_paise,
      distanceFarePaise: data.distance_fare_paise,
      waitingFarePaise: data.waiting_fare_paise,
      tollsPaise: data.tolls_paise,
      surgePaise: data.surge_paise,
      taxPaise: data.tax_paise,
      totalFarePaise: data.total_fare_paise,
      captainPayoutPaise: data.captain_payout_paise,
      platformCommissionPaise: 0,
      routeSource: data.route_source,
      expiresAt: data.expires_at,
    };
  },

  async fetchCompetitorBenchmark(params: {
    fareEstimateId?: string;
    serviceAreaId: string;
    jevoraFarePaise: number;
  }): Promise<CompetitorBenchmarkResult> {
    const supabase = getSupabaseClient();
    if (!supabase) return buildUnavailableBenchmark('Backend not connected');
    const { data, error } = await supabase.functions.invoke('competitor-benchmark', {
      body: params,
    });
    if (error || !data) {
      return buildUnavailableBenchmark(error?.message || 'Authorized competitor benchmark unavailable');
    }
    return data as CompetitorBenchmarkResult;
  },

  async createBookingAndDispatch(params: {
    fareEstimateId: string;
    pickupAddress: string;
    dropoffAddress: string;
    paymentMethod: PaymentMethod;
    idempotencyKey: string;
  }): Promise<BookingRecord> {
    const supabase = requireSupabase();
    const { data, error } = await supabase.rpc('create_booking_and_dispatch', {
      p_fare_estimate_id: params.fareEstimateId,
      p_pickup_address: params.pickupAddress,
      p_dropoff_address: params.dropoffAddress,
      p_payment_method: params.paymentMethod,
      p_idempotency_key: params.idempotencyKey,
    });
    if (error) throw error;
    return mapBooking(data as Record<string, unknown>);
  },

  async transitionBookingStatus(params: {
    bookingId: string;
    nextStatus: BookingStatus;
    reason?: string;
    otpCode?: string;
  }): Promise<BookingRecord> {
    const supabase = requireSupabase();
    const { data, error } = await supabase.rpc('transition_booking_status', {
      p_booking_id: params.bookingId,
      p_next_status: params.nextStatus,
      p_reason: params.reason ?? null,
      p_otp_code: params.otpCode ?? null,
    });
    if (error) throw error;
    return mapBooking(data as Record<string, unknown>);
  },

  async acceptRideOffer(offerId: string, idempotencyKey: string): Promise<BookingRecord> {
    const supabase = requireSupabase();
    const { data, error } = await supabase.rpc('accept_ride_offer', {
      p_offer_id: offerId,
      p_idempotency_key: idempotencyKey,
    });
    if (error) throw error;
    return mapBooking(data as Record<string, unknown>);
  },

  async rejectRideOffer(offerId: string): Promise<void> {
    const supabase = requireSupabase();
    const { error } = await supabase
      .from('ride_offers')
      .update({ status: 'REJECTED', responded_at: new Date().toISOString() })
      .eq('id', offerId);
    if (error) throw error;
  },

  async getPassengerBookings(passengerId: string): Promise<BookingRecord[]> {
    const supabase = requireSupabase();
    const { data, error } = await supabase
      .from('bookings')
      .select('*')
      .eq('passenger_id', passengerId)
      .order('created_at', { ascending: false })
      .limit(30);
    if (error) throw error;
    return (data ?? []).map((r) => mapBooking(r as Record<string, unknown>));
  },

  async getCaptainBookings(captainId: string): Promise<BookingRecord[]> {
    const supabase = requireSupabase();
    const { data, error } = await supabase
      .from('bookings')
      .select('*')
      .eq('captain_id', captainId)
      .order('created_at', { ascending: false })
      .limit(30);
    if (error) throw error;
    return (data ?? []).map((r) => mapBooking(r as Record<string, unknown>));
  },

  async getPendingCaptainOffers(captainId: string): Promise<RideOffer[]> {
    const supabase = requireSupabase();
    const { data, error } = await supabase
      .from('ride_offers')
      .select('*, bookings(pickup_address, dropoff_address, agreed_fare_paise, road_distance_m)')
      .eq('captain_id', captainId)
      .eq('status', 'PENDING')
      .gt('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((row: Record<string, unknown>) => {
      const b = row.bookings as Record<string, unknown> | null;
      return {
        id: String(row.id),
        bookingId: String(row.booking_id),
        captainId: String(row.captain_id),
        captainToPickupM: row.captain_to_pickup_m ? Number(row.captain_to_pickup_m) : null,
        status: row.status as RideOffer['status'],
        expiresAt: String(row.expires_at),
        pickupAddress: b ? String(b.pickup_address) : undefined,
        dropoffAddress: b ? String(b.dropoff_address) : undefined,
        agreedFarePaise: b ? Number(b.agreed_fare_paise) : undefined,
        roadDistanceM: b ? Number(b.road_distance_m) : undefined,
      };
    });
  },

  async toggleCaptainOnline(online: boolean) {
    const supabase = requireSupabase();
    const { data, error } = await supabase.rpc('toggle_captain_online', { p_online: online });
    if (error) throw error;
    return data as { online: boolean; eligibility: { eligible: boolean; reasons: string[] } };
  },

  async publishCaptainLocation(point: CaptainLocationPoint): Promise<void> {
    const supabase = requireSupabase();
    const { error } = await supabase.from('captain_locations').upsert({
      captain_id: point.captainId,
      booking_id: point.bookingId,
      lat: point.lat,
      lng: point.lng,
      heading: point.heading,
      speed_mps: point.speedMps,
      accuracy_m: point.accuracyM,
      recorded_at: point.recordedAt,
    });
    if (error) throw error;

    await supabase
      .from('captains')
      .update({
        current_lat: point.lat,
        current_lng: point.lng,
        last_location_at: point.recordedAt,
      })
      .eq('id', point.captainId);
  },

  async uploadCaptainFile(bucket: 'captain-documents' | 'vehicle-photos', captainId: string, file: File): Promise<string> {
    const supabase = requireSupabase();
    const ext = file.name.split('.').pop() || 'bin';
    const path = `${captainId}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const { error } = await supabase.storage.from(bucket).upload(path, file, { upsert: true });
    if (error) throw error;
    return path;
  },

  async upsertCaptainDocument(params: {
    captainId: string;
    docType: DocumentType;
    documentNumber: string;
    filePath: string;
    expiresAt: string | null;
  }): Promise<void> {
    const supabase = requireSupabase();
    const { error } = await supabase.from('captain_documents').upsert(
      {
        captain_id: params.captainId,
        doc_type: params.docType,
        document_number: params.documentNumber,
        file_path: params.filePath,
        expires_at: params.expiresAt,
        status: 'SUBMITTED' as DocumentStatus,
        rejection_reason: null,
        submitted_at: new Date().toISOString(),
      },
      { onConflict: 'captain_id,doc_type' }
    );
    if (error) throw error;
  },

  async listSubscriptionPlans(): Promise<SubscriptionPlan[]> {
    const supabase = requireSupabase();
    const { data, error } = await supabase.from('subscription_plans').select('*').order('duration_days');
    if (error) throw error;
    return (data ?? []).map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      billingCycle: r.billing_cycle,
      durationDays: r.duration_days,
      pricePaise: r.price_paise,
      currency: r.currency,
      description: r.description,
      isActive: r.is_active,
      isConfigurableDraft: r.is_configurable_draft,
    }));
  },

  async getCaptainSubscriptions(captainId: string): Promise<CaptainSubscription[]> {
    const supabase = requireSupabase();
    const { data, error } = await supabase
      .from('captain_subscriptions')
      .select('*, subscription_plans(name, billing_cycle)')
      .eq('captain_id', captainId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r: Record<string, unknown>) => {
      const p = r.subscription_plans as Record<string, unknown> | null;
      return {
        id: String(r.id),
        captainId: String(r.captain_id),
        planId: String(r.plan_id),
        planName: p ? String(p.name) : undefined,
        billingCycle: p ? (p.billing_cycle as CaptainSubscription['billingCycle']) : undefined,
        status: r.status as CaptainSubscription['status'],
        startsAt: r.starts_at ? String(r.starts_at) : null,
        endsAt: r.ends_at ? String(r.ends_at) : null,
        autoRenew: Boolean(r.auto_renew),
      };
    });
  },

  async initiateSubscriptionCheckout(planId: string, idempotencyKey: string) {
    const supabase = requireSupabase();
    const { data, error } = await supabase.functions.invoke('subscription-checkout', {
      body: { planId, idempotencyKey },
    });
    if (error) throw error;
    return data as {
      status?: string;
      message?: string;
      subscriptionId?: string;
      orderId?: string;
      amountPaise?: number;
    };
  },

  async triggerEmergencySos(params: { bookingId?: string | null; lat?: number; lng?: number; notes: string }) {
    const supabase = requireSupabase();
    const { data: authData } = await supabase.auth.getUser();
    if (!authData.user) throw new Error('Authentication required');
    const { data, error } = await supabase
      .from('emergency_incidents')
      .insert({
        booking_id: params.bookingId ?? null,
        triggered_by: authData.user.id,
        lat: params.lat ?? null,
        lng: params.lng ?? null,
        notes: params.notes,
        status: 'ACTIVE' as SosStatus,
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  async createSupportTicket(params: {
    bookingId?: string | null;
    category: string;
    subject: string;
    description: string;
  }) {
    const supabase = requireSupabase();
    const { data: authData } = await supabase.auth.getUser();
    if (!authData.user) throw new Error('Authentication required');
    const { data, error } = await supabase
      .from('support_tickets')
      .insert({
        user_id: authData.user.id,
        booking_id: params.bookingId ?? null,
        category: params.category,
        subject: params.subject,
        description: params.description,
        status: 'OPEN' as SupportTicketStatus,
      })
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  // Admin Operations
  async adminReviewDocument(params: {
    documentId: string;
    status: DocumentStatus;
    rejectionReason?: string;
  }) {
    const supabase = requireSupabase();
    const { data: authData } = await supabase.auth.getUser();
    const { error } = await supabase
      .from('captain_documents')
      .update({
        status: params.status,
        rejection_reason: params.rejectionReason ?? null,
        reviewed_by: authData.user?.id ?? null,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', params.documentId);
    if (error) throw error;
  },

  async adminUpdateCaptainStatus(captainId: string, status: CaptainAccountStatus, reason?: string) {
    const supabase = requireSupabase();
    const { data: authData } = await supabase.auth.getUser();
    const { error } = await supabase
      .from('captains')
      .update({
        account_status: status,
        rejection_reason: reason ?? null,
        approved_by: status === 'APPROVED' ? authData.user?.id ?? null : null,
        approved_at: status === 'APPROVED' ? new Date().toISOString() : null,
      })
      .eq('id', captainId);
    if (error) throw error;
  },

  async adminUpdateSubscriptionPlan(planId: string, pricePaise: number, isActive: boolean) {
    const supabase = requireSupabase();
    const { error } = await supabase
      .from('subscription_plans')
      .update({ price_paise: pricePaise, is_active: isActive, is_configurable_draft: false })
      .eq('id', planId);
    if (error) throw error;
  },

  async adminUpdateFareConfig(configId: string, patch: Partial<{
    base_fare_paise: number;
    per_km_paise: number;
    waiting_charge_per_min_paise: number;
    tax_rate_bps: number;
    legal_min_fare_paise: number;
    surge_enabled: boolean;
    surge_multiplier_bps: number;
  }>) {
    const supabase = requireSupabase();
    const { error } = await supabase.from('fare_configs').update(patch).eq('id', configId);
    if (error) throw error;
  },

  async adminListPendingCaptains(): Promise<
    Array<{
      id: string;
      accountStatus: CaptainAccountStatus;
      drivingLicenceNumber: string;
      address: string;
      documents: CaptainDocumentRecord[];
    }>
  > {
    const supabase = requireSupabase();
    const { data, error } = await supabase
      .from('captains')
      .select('id, account_status, driving_licence_number, address, captain_documents(*)')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((c: Record<string, unknown>) => ({
      id: String(c.id),
      accountStatus: c.account_status as CaptainAccountStatus,
      drivingLicenceNumber: String(c.driving_licence_number ?? ''),
      address: String(c.address ?? ''),
      documents: ((c.captain_documents as Record<string, unknown>[]) ?? []).map((d) => ({
        id: String(d.id),
        captainId: String(d.captain_id),
        docType: d.doc_type as DocumentType,
        documentNumber: String(d.document_number ?? ''),
        filePath: d.file_path ? String(d.file_path) : null,
        status: d.status as DocumentStatus,
        rejectionReason: d.rejection_reason ? String(d.rejection_reason) : null,
        expiresAt: d.expires_at ? String(d.expires_at) : null,
        reviewedAt: d.reviewed_at ? String(d.reviewed_at) : null,
        submittedAt: d.submitted_at ? String(d.submitted_at) : null,
      })),
    }));
  },

  async adminListFareConfigs(): Promise<FareConfig[]> {
    const supabase = requireSupabase();
    const { data, error } = await supabase.from('fare_configs').select('*').order('updated_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => ({
      id: r.id,
      serviceAreaId: r.service_area_id,
      vehicleCategory: r.vehicle_category,
      baseFarePaise: r.base_fare_paise,
      baseDistanceM: r.base_distance_m,
      perKmPaise: r.per_km_paise,
      waitingChargePerMinPaise: r.waiting_charge_per_min_paise,
      freeWaitingMins: r.free_waiting_mins,
      taxRateBps: r.tax_rate_bps,
      legalMinFarePaise: r.legal_min_fare_paise,
      surgeEnabled: r.surge_enabled,
      surgeMultiplierBps: r.surge_multiplier_bps,
      surgeDisclosure: r.surge_disclosure,
      isActive: r.is_active,
    }));
  },

  async askAiAssistant(params: {
    message: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
    role: string;
  }): Promise<{ mode: string; reply: string | null; reason?: string }> {
    const supabase = getSupabaseClient();
    if (!supabase) {
      return { mode: 'OFFLINE_COPILOT', reply: null, reason: 'Supabase not configured' };
    }
    const { data, error } = await supabase.functions.invoke('ai-assistant', {
      body: params,
    });
    if (error || !data) {
      return { mode: 'OFFLINE_COPILOT', reply: null, reason: error?.message };
    }
    return data as { mode: string; reply: string | null; reason?: string };
  },
};
