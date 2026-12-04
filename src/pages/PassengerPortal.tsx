import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  Bell,
  Bookmark,
  CheckCircle,
  Clock,
  CreditCard,
  FileText,
  LifeBuoy,
  LocateFixed,
  MapPin,
  Navigation,
  PhoneCall,
  Receipt,
  Share2,
  ShieldAlert,
  Star,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { AppShell, type NavTab } from '../components/AppShell';
import { JevoraMap } from '../components/JevoraMap';
import { useAuth } from '../contexts/AuthContext';
import { getSupabaseClient } from '../lib/supabase';
import { jevoraApi, type ServerFareEstimateRecord } from '../services/jevoraApi';
import { fetchRoadRoute, reverseGeocode, searchAndhraPradeshPlaces, type PlaceSuggestion } from '../core/routing';
import { ACTIVE_TRACKING_STATUSES, TERMINAL_BOOKING_STATUSES } from '../core/bookingStateMachine';
import { canPassengerViewCaptainLocation, computeBackoffWithJitterMs, isGpsPointStale } from '../core/realtimeTracking';
import {
  formatINR,
  type BookingRecord,
  type CaptainLocationPoint,
  type CompetitorBenchmarkResult,
  type LatLng,
  type PaymentMethod,
  type ServiceArea,
} from '../types/domain';

interface SavedLocation {
  id: string;
  label: string;
  address: string;
  lat: number;
  lng: number;
  place_type: string;
}

interface TrustedContact {
  id: string;
  name: string;
  phone: string;
  relationship: string;
}

interface DigitalReceipt {
  id: string;
  booking_id: string;
  receipt_number: string;
  total_fare_paise: number;
  captain_payout_paise: number;
  platform_commission_paise: number;
  fare_breakdown: Record<string, number>;
  issued_at: string;
}

export function PassengerPortal() {
  const { user, profile, refreshProfile } = useAuth();
  const [activeTab, setActiveTab] = useState('book');

  // Service Areas & Map State
  const [serviceAreas, setServiceAreas] = useState<ServiceArea[]>([]);
  const [selectedArea, setSelectedArea] = useState<ServiceArea | null>(null);
  const [mapClickTarget, setMapClickTarget] = useState<'pickup' | 'dropoff'>('pickup');

  const [pickup, setPickup] = useState<LatLng | null>(null);
  const [pickupAddress, setPickupAddress] = useState('');
  const [dropoff, setDropoff] = useState<LatLng | null>(null);
  const [dropoffAddress, setDropoffAddress] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [geoStatus, setGeoStatus] = useState<string>('');

  // Route, Fare & Benchmark
  const [routeGeometry, setRouteGeometry] = useState<LatLng[]>([]);
  const [fareEstimate, setFareEstimate] = useState<ServerFareEstimateRecord | null>(null);
  const [benchmark, setBenchmark] = useState<CompetitorBenchmarkResult | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(profile?.preferredPaymentMethod ?? 'UPI');
  const [fareBusy, setFareBusy] = useState(false);
  const [bookingBusy, setBookingBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Active Ride & Tracking
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [activeBooking, setActiveBooking] = useState<BookingRecord | null>(null);
  const [captainLocation, setCaptainLocation] = useState<CaptainLocationPoint | null>(null);
  const [gpsStale, setGpsStale] = useState(false);

  // Saved Places, Receipts, Trusted Contacts, Support, Notifications
  const [savedLocations, setSavedLocations] = useState<SavedLocation[]>([]);
  const [newPlaceLabel, setNewPlaceLabel] = useState('Home');
  const [trustedContacts, setTrustedContacts] = useState<TrustedContact[]>([]);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactRel, setContactRel] = useState('Family');
  const [receipts, setReceipts] = useState<DigitalReceipt[]>([]);

  // Review & Support forms
  const [ratingValue, setRatingValue] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [supportSubject, setSupportSubject] = useState('');
  const [supportDesc, setSupportDesc] = useState('');
  const [sosNotes, setSosNotes] = useState('Emergency assistance requested during trip.');

  // Push notifications
  const [pushStatus, setPushStatus] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const realtimeChannelRef = useRef<ReturnType<NonNullable<ReturnType<typeof getSupabaseClient>>['channel']> | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const loadInitialData = useCallback(async () => {
    if (!user) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    try {
      const areas = await jevoraApi.listServiceAreas();
      setServiceAreas(areas);
      if (areas.length > 0 && !selectedArea) {
        setSelectedArea(areas[0]);
      }

      const [myBookings, savedRes, contactsRes, receiptsRes] = await Promise.all([
        jevoraApi.getPassengerBookings(user.id),
        supabase.from('saved_locations').select('*').eq('passenger_id', user.id).order('created_at', { ascending: false }),
        supabase.from('trusted_contacts').select('*').eq('passenger_id', user.id).order('created_at', { ascending: false }),
        supabase.from('digital_receipts').select('*').eq('passenger_id', user.id).order('issued_at', { ascending: false }),
      ]);

      setBookings(myBookings);
      const current = myBookings.find((b) => !TERMINAL_BOOKING_STATUSES.has(b.status)) ?? null;
      setActiveBooking(current);
      setSavedLocations((savedRes.data as SavedLocation[]) ?? []);
      setTrustedContacts((contactsRes.data as TrustedContact[]) ?? []);
      setReceipts((receiptsRes.data as DigitalReceipt[]) ?? []);
    } catch (err) {
      setActionError((err as Error).message);
    }
  }, [user, selectedArea]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  // Real-time subscription scoped ONLY to the passenger's active booking & assigned captain
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase || !user || !activeBooking) {
      setCaptainLocation(null);
      return;
    }

    let attempt = 0;
    let disposed = false;

    const cleanupChannel = () => {
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (realtimeChannelRef.current) {
        void supabase.removeChannel(realtimeChannelRef.current);
        realtimeChannelRef.current = null;
      }
    };

    const connect = () => {
      cleanupChannel();
      if (disposed) return;

      const channel = supabase
        .channel(`passenger-booking-${activeBooking.id}`)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'bookings',
            filter: `id=eq.${activeBooking.id}`,
          },
          (payload) => {
            const nextStatus = payload.new.status as BookingRecord['status'];
            setActiveBooking((prev) =>
              prev
                ? {
                    ...prev,
                    status: nextStatus,
                    captainId: (payload.new.captain_id as string | null) ?? null,
                  }
                : null
            );
            if (TERMINAL_BOOKING_STATUSES.has(nextStatus)) {
              setCaptainLocation(null);
              cleanupChannel();
              void loadInitialData();
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'captain_locations',
            filter: `booking_id=eq.${activeBooking.id}`,
          },
          (payload) => {
            const row = payload.new as Record<string, unknown>;
            if (!row || !row.captain_id) return;
            const point: CaptainLocationPoint = {
              captainId: String(row.captain_id),
              bookingId: row.booking_id ? String(row.booking_id) : null,
              lat: Number(row.lat),
              lng: Number(row.lng),
              heading: row.heading ? Number(row.heading) : null,
              speedMps: row.speed_mps ? Number(row.speed_mps) : null,
              accuracyM: row.accuracy_m ? Number(row.accuracy_m) : null,
              recordedAt: String(row.recorded_at),
            };
            if (
              canPassengerViewCaptainLocation({
                bookingStatus: activeBooking.status,
                assignedCaptainId: activeBooking.captainId,
                bookingId: activeBooking.id,
                point,
              })
            ) {
              setCaptainLocation(point);
              setGpsStale(isGpsPointStale(point.recordedAt));
            }
          }
        )
        .subscribe((status) => {
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            const delay = computeBackoffWithJitterMs(attempt++);
            reconnectTimerRef.current = window.setTimeout(connect, delay);
          } else if (status === 'SUBSCRIBED') {
            attempt = 0;
          }
        });

      realtimeChannelRef.current = channel;
    };

    if (ACTIVE_TRACKING_STATUSES.has(activeBooking.status) || !TERMINAL_BOOKING_STATUSES.has(activeBooking.status)) {
      connect();
    }

    const staleTimer = window.setInterval(() => {
      if (captainLocation) {
        setGpsStale(isGpsPointStale(captainLocation.recordedAt));
      }
    }, 5000);

    return () => {
      disposed = true;
      window.clearInterval(staleTimer);
      cleanupChannel();
    };
  }, [activeBooking, user, loadInitialData, captainLocation]);

  const detectCurrentLocation = () => {
    setActionError(null);
    if (!navigator.geolocation) {
      setGeoStatus('Geolocation is not supported by this browser.');
      return;
    }
    setGeoStatus('Requesting GPS permission...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const pt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setPickup(pt);
        setGeoStatus(`GPS locked (±${Math.round(pos.coords.accuracy)}m)`);
        const addr = await reverseGeocode(pt);
        setPickupAddress(addr);
      },
      (err) => {
        setGeoStatus(`Location permission denied or unavailable: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleMapClick = async (pt: LatLng) => {
    const addr = await reverseGeocode(pt);
    if (mapClickTarget === 'pickup') {
      setPickup(pt);
      setPickupAddress(addr);
      setMapClickTarget('dropoff');
    } else {
      setDropoff(pt);
      setDropoffAddress(addr);
    }
    setFareEstimate(null);
  };

  const handlePlaceSearch = async (query: string) => {
    setSearchQuery(query);
    if (query.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    try {
      const results = await searchAndhraPradeshPlaces(query);
      setSuggestions(results);
    } catch (err) {
      setActionError((err as Error).message);
    }
  };

  const applySuggestion = (s: PlaceSuggestion) => {
    if (mapClickTarget === 'pickup') {
      setPickup({ lat: s.lat, lng: s.lng });
      setPickupAddress(s.displayName);
      setMapClickTarget('dropoff');
    } else {
      setDropoff({ lat: s.lat, lng: s.lng });
      setDropoffAddress(s.displayName);
    }
    setSuggestions([]);
    setSearchQuery('');
    setFareEstimate(null);
  };

  const handleCalculateFare = async () => {
    if (!pickup || !dropoff || !selectedArea) {
      setActionError('Select both pickup and destination within an active Andhra Pradesh city.');
      return;
    }
    setFareBusy(true);
    setActionError(null);
    try {
      const road = await fetchRoadRoute(pickup, dropoff);
      setRouteGeometry(road.geometry);

      const serverEst = await jevoraApi.calculateServerFare({
        serviceAreaId: selectedArea.id,
        pickupLat: pickup.lat,
        pickupLng: pickup.lng,
        dropoffLat: dropoff.lat,
        dropoffLng: dropoff.lng,
        roadDistanceM: road.distanceMeters,
        estimatedDurationS: road.durationSeconds,
        routeSource: road.source,
      });
      setFareEstimate(serverEst);

      const bench = await jevoraApi.fetchCompetitorBenchmark({
        fareEstimateId: serverEst.id,
        serviceAreaId: selectedArea.id,
        jevoraFarePaise: serverEst.totalFarePaise,
      });
      setBenchmark(bench);
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setFareBusy(false);
    }
  };

  const handleConfirmBooking = async () => {
    if (!fareEstimate) return;
    setBookingBusy(true);
    setActionError(null);
    try {
      const booking = await jevoraApi.createBookingAndDispatch({
        fareEstimateId: fareEstimate.id,
        pickupAddress: pickupAddress || `${pickup?.lat.toFixed(4)}, ${pickup?.lng.toFixed(4)}`,
        dropoffAddress: dropoffAddress || `${dropoff?.lat.toFixed(4)}, ${dropoff?.lng.toFixed(4)}`,
        paymentMethod,
        idempotencyKey: `bk_${crypto.randomUUID()}`,
      });
      setActiveBooking(booking);
      setFareEstimate(null);
      setActionNotice('Ride request created. Matching nearby verified Auto Captains.');
      await loadInitialData();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBookingBusy(false);
    }
  };

  const handleCancelBooking = async () => {
    if (!activeBooking) return;
    try {
      await jevoraApi.transitionBookingStatus({
        bookingId: activeBooking.id,
        nextStatus: 'CANCELLED',
        reason: 'Cancelled by passenger',
      });
      setActiveBooking(null);
      setCaptainLocation(null);
      setActionNotice('Booking cancelled.');
      await loadInitialData();
    } catch (err) {
      setActionError((err as Error).message);
    }
  };

  const handleSaveCurrentPickup = async () => {
    if (!user || !pickup) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase.from('saved_locations').insert({
      passenger_id: user.id,
      label: newPlaceLabel.trim() || 'Saved Place',
      address: pickupAddress,
      lat: pickup.lat,
      lng: pickup.lng,
      place_type: 'FAVORITE',
    });
    if (error) setActionError(error.message);
    else {
      setActionNotice('Location saved.');
      await loadInitialData();
    }
  };

  const handleAddTrustedContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase.from('trusted_contacts').insert({
      passenger_id: user.id,
      name: contactName.trim(),
      phone: contactPhone.trim(),
      relationship: contactRel.trim(),
      notify_on_sos: true,
    });
    if (error) setActionError(error.message);
    else {
      setContactName('');
      setContactPhone('');
      setActionNotice('Trusted contact added.');
      await loadInitialData();
    }
  };

  const handleShareTrip = async () => {
    if (!activeBooking) return;
    const shareUrl = `${window.location.origin}/?share=${activeBooking.shareToken}`;
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(shareUrl);
      setActionNotice('Live trip share link copied to clipboard.');
    }
  };

  const handleTriggerSos = async () => {
    try {
      await jevoraApi.triggerEmergencySos({
        bookingId: activeBooking?.id ?? null,
        lat: pickup?.lat,
        lng: pickup?.lng,
        notes: sosNotes,
      });
      setActionNotice('Emergency SOS incident logged and escalated to JEVORA Support Desk.');
    } catch (err) {
      setActionError((err as Error).message);
    }
  };

  const handleEnablePush = async () => {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setPushStatus(perm);
    const supabase = getSupabaseClient();
    if (supabase && user && perm === 'granted') {
      await supabase.from('profiles').update({ push_enabled: true }).eq('id', user.id);
      await refreshProfile();
    }
  };

  const handleSubmitReview = async (bookingId: string, captainId: string) => {
    if (!user) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase.from('ride_reviews').insert({
      booking_id: bookingId,
      passenger_id: user.id,
      captain_id: captainId,
      rating: ratingValue,
      comment: ratingComment.trim(),
    });
    if (error) setActionError(error.message);
    else {
      setRatingComment('');
      setActionNotice('Thank you! Your captain rating has been recorded.');
    }
  };

  const handleCreateSupportTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await jevoraApi.createSupportTicket({
        bookingId: activeBooking?.id ?? null,
        category: 'PASSENGER_SUPPORT',
        subject: supportSubject,
        description: supportDesc,
      });
      setSupportSubject('');
      setSupportDesc('');
      setActionNotice('Support ticket created. Our Andhra Pradesh support team will respond shortly.');
    } catch (err) {
      setActionError((err as Error).message);
    }
  };

  const tabs: NavTab[] = [
    { id: 'book', label: 'Book Ride', icon: <Navigation className="h-4 w-4" /> },
    { id: 'history', label: 'Rides & Receipts', icon: <Receipt className="h-4 w-4" /> },
    { id: 'safety', label: 'Safety & SOS', icon: <ShieldAlert className="h-4 w-4" /> },
    { id: 'account', label: 'Profile & Support', icon: <LifeBuoy className="h-4 w-4" /> },
  ];

  const mapCenter: LatLng = selectedArea
    ? { lat: selectedArea.centerLat, lng: selectedArea.centerLng }
    : { lat: 16.5062, lng: 80.648 };

  return (
    <AppShell tabs={tabs} activeTab={activeTab} onSelectTab={setActiveTab} badgeText="₹0 Commission Model">
      {actionError && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)} className="font-bold">Dismiss</button>
        </div>
      )}
      {actionNotice && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          <span>{actionNotice}</span>
          <button type="button" onClick={() => setActionNotice(null)} className="font-bold">Dismiss</button>
        </div>
      )}

      {activeTab === 'book' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Booking Controls */}
          <div className="lg:col-span-5 space-y-5">
            {activeBooking ? (
              <div className="jevora-card p-5 space-y-4 border-lime-500">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-navy-700">
                      Active Booking
                    </span>
                    <h2 className="font-display text-lg font-bold text-navy-900">{activeBooking.status}</h2>
                  </div>
                  <div className="rounded-xl bg-navy-900 px-3 py-1.5 text-center text-warm-50">
                    <div className="text-[10px] text-lime-400">START OTP</div>
                    <div className="font-mono text-base font-bold tracking-widest">{activeBooking.startOtp}</div>
                  </div>
                </div>

                <div className="rounded-xl bg-warm-100 p-3 text-xs space-y-1.5">
                  <div><strong>Pickup:</strong> {activeBooking.pickupAddress}</div>
                  <div><strong>Drop:</strong> {activeBooking.dropoffAddress}</div>
                  <div className="flex items-center justify-between pt-1 border-t border-warm-200">
                    <span>Agreed Fare ({activeBooking.paymentMethod})</span>
                    <strong className="text-sm">{formatINR(activeBooking.agreedFarePaise)}</strong>
                  </div>
                  <div className="text-[11px] text-emerald-800 font-semibold">
                    100% goes to your Auto Captain · JEVORA commission: ₹0
                  </div>
                </div>

                {activeBooking.captainId ? (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-emerald-900">
                      <UserCheck className="h-4 w-4" />
                      Assigned Captain ID: {activeBooking.captainId.slice(0, 8)}...
                    </div>
                    <div className="text-emerald-800">
                      {captainLocation
                        ? `Live GPS updated ${new Date(captainLocation.recordedAt).toLocaleTimeString()}${gpsStale ? ' (Stale signal >30s)' : ''}`
                        : 'Waiting for assigned captain live GPS update...'}
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 flex items-center gap-2">
                    <Clock className="h-4 w-4 shrink-0" />
                    <span>Searching for eligible online Auto Captains in your service area...</span>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={handleShareTrip} className="jevora-btn-outline flex-1 text-xs">
                    <Share2 className="h-3.5 w-3.5" />
                    Share Trip
                  </button>
                  <button type="button" onClick={() => setActiveTab('safety')} className="jevora-btn-navy flex-1 text-xs">
                    <AlertOctagon className="h-3.5 w-3.5 text-lime-500" />
                    SOS Help
                  </button>
                  {activeBooking.status !== 'RIDE_STARTED' && (
                    <button
                      type="button"
                      onClick={handleCancelBooking}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-bold text-red-800 hover:bg-red-100"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel Ride
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="jevora-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold">Plan Your Auto Ride</h2>
                  <button
                    type="button"
                    onClick={detectCurrentLocation}
                    className="inline-flex items-center gap-1 rounded-lg bg-navy-900/5 px-2.5 py-1.5 text-xs font-semibold text-navy-900 hover:bg-navy-900/10"
                  >
                    <LocateFixed className="h-3.5 w-3.5" />
                    My GPS
                  </button>
                </div>

                {geoStatus && <div className="text-[11px] text-navy-700">{geoStatus}</div>}

                <div>
                  <label className="block text-xs font-semibold text-navy-700 mb-1">Andhra Pradesh Service City</label>
                  <select
                    className="jevora-input"
                    value={selectedArea?.id ?? ''}
                    onChange={(e) => {
                      const next = serviceAreas.find((a) => a.id === e.target.value) ?? null;
                      setSelectedArea(next);
                      setFareEstimate(null);
                    }}
                  >
                    {serviceAreas.length === 0 && <option value="">Connect Supabase to load cities</option>}
                    {serviceAreas.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.city} — {a.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Place Search */}
                <div className="relative">
                  <label className="block text-xs font-semibold text-navy-700 mb-1">
                    Search {mapClickTarget === 'pickup' ? 'Pickup' : 'Destination'} (or click map)
                  </label>
                  <input
                    type="text"
                    className="jevora-input"
                    placeholder="Type railway station, bus stand, college, landmark..."
                    value={searchQuery}
                    onChange={(e) => void handlePlaceSearch(e.target.value)}
                  />
                  {suggestions.length > 0 && (
                    <div className="absolute z-20 mt-1 w-full rounded-xl border border-warm-200 bg-white shadow-lg max-h-48 overflow-auto">
                      {suggestions.map((s, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => applySuggestion(s)}
                          className="w-full px-3 py-2 text-left text-xs hover:bg-warm-100 border-b border-warm-100 last:border-0"
                        >
                          {s.displayName}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Selected Pins */}
                <div className="space-y-2">
                  <div
                    onClick={() => setMapClickTarget('pickup')}
                    className={`cursor-pointer rounded-xl border p-3 text-xs ${
                      mapClickTarget === 'pickup' ? 'border-navy-900 bg-lime-500/15' : 'border-warm-200'
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-lime-700" />
                      Pickup {mapClickTarget === 'pickup' && '(Click map to set)'}
                    </div>
                    <div className="mt-1 text-navy-800 truncate">{pickupAddress || 'Not selected yet'}</div>
                  </div>

                  <div
                    onClick={() => setMapClickTarget('dropoff')}
                    className={`cursor-pointer rounded-xl border p-3 text-xs ${
                      mapClickTarget === 'dropoff' ? 'border-navy-900 bg-lime-500/15' : 'border-warm-200'
                    }`}
                  >
                    <div className="font-bold flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-navy-900" />
                      Destination {mapClickTarget === 'dropoff' && '(Click map to set)'}
                    </div>
                    <div className="mt-1 text-navy-800 truncate">{dropoffAddress || 'Not selected yet'}</div>
                  </div>
                </div>

                {/* Saved Locations Quick Pick */}
                {savedLocations.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {savedLocations.map((loc) => (
                      <button
                        key={loc.id}
                        type="button"
                        onClick={() => {
                          setDropoff({ lat: loc.lat, lng: loc.lng });
                          setDropoffAddress(loc.address);
                          setFareEstimate(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-full bg-warm-100 px-3 py-1 text-[11px] font-semibold hover:bg-lime-500/30"
                      >
                        <Bookmark className="h-3 w-3" />
                        {loc.label}
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleCalculateFare}
                  disabled={fareBusy || !pickup || !dropoff}
                  className="jevora-btn-navy w-full"
                >
                  {fareBusy ? 'Calculating Road Route & Server Fare...' : 'Get Transparent Fare Estimate'}
                </button>

                {/* Transparent Fare Breakdown BEFORE Booking */}
                {fareEstimate && (
                  <div className="rounded-2xl border-2 border-navy-900 bg-warm-50 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-[11px] font-bold uppercase text-navy-700">Server-Verified Fare</div>
                        <div className="font-display text-2xl font-bold text-navy-900">
                          {formatINR(fareEstimate.totalFarePaise)}
                        </div>
                      </div>
                      <div className="text-right text-xs text-navy-700">
                        <div>{(fareEstimate.roadDistanceM / 1000).toFixed(2)} km road route</div>
                        <div>~{Math.ceil(fareEstimate.estimatedDurationS / 60)} mins</div>
                      </div>
                    </div>

                    <div className="border-t border-warm-200 pt-2 text-xs space-y-1">
                      <div className="flex justify-between">
                        <span>Base Fare</span>
                        <span>{formatINR(fareEstimate.baseFarePaise)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Road Distance Charge</span>
                        <span>{formatINR(fareEstimate.distanceFarePaise)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Taxes</span>
                        <span>{formatINR(fareEstimate.taxPaise)}</span>
                      </div>
                      <div className="flex justify-between font-bold text-emerald-800 pt-1 border-t border-warm-200">
                        <span>JEVORA Platform Commission</span>
                        <span>₹0 (100% to Captain)</span>
                      </div>
                    </div>

                    {benchmark && (
                      <div className="rounded-lg bg-white border border-warm-200 p-2.5 text-[11px] text-navy-700">
                        <strong>Competitor Benchmark:</strong>{' '}
                        {benchmark.available
                          ? `${benchmark.quotes.length} authorized quote(s) loaded`
                          : 'Unavailable (no licensed feed configured; JEVORA fare calculated independently)'}
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-semibold mb-1">Payment Method</label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {(['UPI', 'CASH', 'CARD', 'WALLET'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setPaymentMethod(m)}
                            className={`rounded-lg py-1.5 text-xs font-bold border ${
                              paymentMethod === m
                                ? 'bg-navy-900 text-warm-50 border-navy-900'
                                : 'bg-white text-navy-800 border-warm-200'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleConfirmBooking}
                      disabled={bookingBusy}
                      className="jevora-btn-primary w-full"
                    >
                      <CheckCircle className="h-4 w-4" />
                      {bookingBusy ? 'Confirming...' : `Confirm JEVORA Auto · ${formatINR(fareEstimate.totalFarePaise)}`}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Quick Save Pickup */}
            {pickup && !activeBooking && (
              <div className="jevora-card p-4 flex items-center gap-2">
                <input
                  type="text"
                  className="jevora-input text-xs"
                  value={newPlaceLabel}
                  onChange={(e) => setNewPlaceLabel(e.target.value)}
                  placeholder="Label (Home, Work)"
                />
                <button type="button" onClick={handleSaveCurrentPickup} className="jevora-btn-outline shrink-0 text-xs">
                  Save Pickup
                </button>
              </div>
            )}
          </div>

          {/* Interactive Map */}
          <div className="lg:col-span-7">
            <div className="jevora-card p-3">
              <JevoraMap
                center={mapCenter}
                pickup={
                  activeBooking
                    ? { lat: activeBooking.pickupLat, lng: activeBooking.pickupLng }
                    : pickup
                }
                dropoff={
                  activeBooking
                    ? { lat: activeBooking.dropoffLat, lng: activeBooking.dropoffLng }
                    : dropoff
                }
                captainLocation={
                  captainLocation && activeBooking && ACTIVE_TRACKING_STATUSES.has(activeBooking.status)
                    ? { lat: captainLocation.lat, lng: captainLocation.lng }
                    : null
                }
                routeGeometry={routeGeometry}
                onMapClick={activeBooking ? undefined : (pt) => void handleMapClick(pt)}
                heightClassName="h-96 lg:h-[600px]"
              />
            </div>
          </div>
        </div>
      )}

      {activeTab === 'history' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="jevora-card p-5 space-y-4">
            <h2 className="font-display text-lg font-bold">Ride History</h2>
            {bookings.length === 0 ? (
              <p className="text-xs text-navy-700">No rides recorded yet.</p>
            ) : (
              <div className="space-y-3">
                {bookings.map((b) => (
                  <div key={b.id} className="rounded-xl border border-warm-200 p-3.5 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-navy-900">{b.status}</span>
                      <span className="font-mono font-bold">{formatINR(b.agreedFarePaise)}</span>
                    </div>
                    <div className="text-navy-700">
                      {b.pickupAddress} → {b.dropoffAddress}
                    </div>
                    {b.status === 'COMPLETED' && b.captainId && (
                      <div className="pt-2 border-t border-warm-100 flex items-center gap-2">
                        <select
                          className="jevora-input py-1 text-xs w-24"
                          value={ratingValue}
                          onChange={(e) => setRatingValue(Number(e.target.value))}
                        >
                          {[5, 4, 3, 2, 1].map((n) => (
                            <option key={n} value={n}>{n} ★</option>
                          ))}
                        </select>
                        <input
                          type="text"
                          className="jevora-input py-1 text-xs"
                          placeholder="Review captain..."
                          value={ratingComment}
                          onChange={(e) => setRatingComment(e.target.value)}
                        />
                        <button
                          type="button"
                          onClick={() => void handleSubmitReview(b.id, b.captainId!)}
                          className="jevora-btn-navy py-1.5 px-3 text-xs shrink-0"
                        >
                          <Star className="h-3.5 w-3.5 text-lime-500" />
                          Rate
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="jevora-card p-5 space-y-4">
            <h2 className="font-display text-lg font-bold">Digital Receipts</h2>
            {receipts.length === 0 ? (
              <p className="text-xs text-navy-700">Digital receipts appear automatically after completed rides.</p>
            ) : (
              <div className="space-y-3">
                {receipts.map((r) => (
                  <div key={r.id} className="rounded-xl border border-warm-200 bg-warm-50 p-4 text-xs space-y-1.5">
                    <div className="flex justify-between font-bold">
                      <span className="inline-flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5" />
                        {r.receipt_number}
                      </span>
                      <span>{formatINR(r.total_fare_paise)}</span>
                    </div>
                    <div className="text-navy-700">
                      Issued: {new Date(r.issued_at).toLocaleString()}
                    </div>
                    <div className="text-emerald-800 font-semibold">
                      Captain Payout: {formatINR(r.captain_payout_paise)} · JEVORA Fee: ₹0
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'safety' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="jevora-card p-6 space-y-4 border-red-200">
            <div className="flex items-center gap-2 text-red-700">
              <AlertOctagon className="h-6 w-6" />
              <h2 className="font-display text-xl font-bold">Emergency SOS Assistance</h2>
            </div>
            <p className="text-xs text-navy-700">
              Triggering SOS creates an immediate priority incident in JEVORA Customer Support with your active
              booking and latest coordinates.
            </p>
            <textarea
              className="jevora-input text-xs"
              rows={3}
              value={sosNotes}
              onChange={(e) => setSosNotes(e.target.value)}
            />
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleTriggerSos}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-3 text-sm font-bold text-white hover:bg-red-700"
              >
                <ShieldAlert className="h-4 w-4" />
                Trigger JEVORA SOS
              </button>
              <a
                href="tel:112"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-navy-900/20 bg-white px-4 py-3 text-sm font-bold text-navy-900"
              >
                <PhoneCall className="h-4 w-4" />
                Dial 112 (Emergency)
              </a>
            </div>
          </div>

          <div className="jevora-card p-6 space-y-4">
            <h2 className="font-display text-lg font-bold">Trusted Contacts</h2>
            <form onSubmit={handleAddTrustedContact} className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <input
                type="text"
                required
                className="jevora-input text-xs"
                placeholder="Name"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
              />
              <input
                type="tel"
                required
                className="jevora-input text-xs"
                placeholder="+91..."
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
              />
              <input
                type="text"
                className="jevora-input text-xs"
                placeholder="Relationship"
                value={contactRel}
                onChange={(e) => setContactRel(e.target.value)}
              />
              <button type="submit" className="jevora-btn-navy sm:col-span-3 text-xs">
                Add Trusted Contact
              </button>
            </form>
            <div className="space-y-2">
              {trustedContacts.map((tc) => (
                <div key={tc.id} className="flex items-center justify-between rounded-xl border border-warm-200 p-3 text-xs">
                  <div>
                    <div className="font-bold">{tc.name}</div>
                    <div className="text-navy-700">{tc.relationship}</div>
                  </div>
                  <div className="font-mono">{tc.phone}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'account' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="jevora-card p-6 space-y-4">
            <h2 className="font-display text-lg font-bold">Passenger Profile & Alerts</h2>
            <div className="text-xs space-y-2">
              <div><strong>Name:</strong> {profile?.fullName || 'Not set'}</div>
              <div><strong>Phone:</strong> {profile?.phone || 'Not set'}</div>
              <div className="flex items-center gap-2 pt-2">
                <CreditCard className="h-4 w-4 text-navy-700" />
                <span>Default Payment: <strong>{paymentMethod}</strong></span>
              </div>
              <div className="pt-2">
                <button type="button" onClick={handleEnablePush} className="jevora-btn-outline text-xs">
                  <Bell className="h-3.5 w-3.5" />
                  Push Notifications: {pushStatus}
                </button>
              </div>
            </div>
          </div>

          <div className="jevora-card p-6 space-y-4">
            <h2 className="font-display text-lg font-bold">Customer Support</h2>
            <form onSubmit={handleCreateSupportTicket} className="space-y-3">
              <input
                type="text"
                required
                className="jevora-input text-xs"
                placeholder="Subject (e.g. Fare inquiry, lost item)"
                value={supportSubject}
                onChange={(e) => setSupportSubject(e.target.value)}
              />
              <textarea
                required
                rows={4}
                className="jevora-input text-xs"
                placeholder="Describe your issue..."
                value={supportDesc}
                onChange={(e) => setSupportDesc(e.target.value)}
              />
              <button type="submit" className="jevora-btn-primary text-xs">
                Submit Support Ticket
              </button>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}
