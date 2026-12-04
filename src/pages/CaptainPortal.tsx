import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Car,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  IndianRupee,
  LifeBuoy,
  Navigation,
  Power,
  Radio,
  ShieldCheck,
  Upload,
  XCircle,
} from 'lucide-react';
import { AppShell, type NavTab } from '../components/AppShell';
import { useAuth } from '../contexts/AuthContext';
import { getSupabaseClient } from '../lib/supabase';
import { jevoraApi } from '../services/jevoraApi';
import { evaluateCaptainEligibility } from '../core/captainEligibility';
import { GpsPublishThrottler } from '../core/realtimeTracking';
import {
  DOCUMENT_LABELS,
  formatINR,
  REQUIRED_CAPTAIN_DOCUMENTS,
  type BookingRecord,
  type CaptainAccountStatus,
  type CaptainDocumentRecord,
  type CaptainSubscription,
  type DocumentType,
  type RideOffer,
  type ServiceArea,
  type SubscriptionPlan,
} from '../types/domain';

export function CaptainPortal() {
  const { user, profile } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');

  const [serviceAreas, setServiceAreas] = useState<ServiceArea[]>([]);
  const [accountStatus, setAccountStatus] = useState<CaptainAccountStatus>('PENDING_REVIEW');
  const [isOnline, setIsOnline] = useState(false);
  const [isAvailable, setIsAvailable] = useState(true);
  const [serviceAreaId, setServiceAreaId] = useState('');
  const [address, setAddress] = useState('');
  const [dlNumber, setDlNumber] = useState('');
  const [identityLast4, setIdentityLast4] = useState('');
  const [totalRides, setTotalRides] = useState(0);
  const [totalEarningsPaise, setTotalEarningsPaise] = useState(0);
  const [ratingAvg, setRatingAvg] = useState(5.0);

  // Vehicle
  const [vehicleModel, setVehicleModel] = useState('');
  const [vehicleRegNo, setVehicleRegNo] = useState('');
  const [vehicleColor, setVehicleColor] = useState('Yellow/Black');
  const [hasApprovedVehicle, setHasApprovedVehicle] = useState(false);

  // Docs & Subscriptions
  const [documents, setDocuments] = useState<CaptainDocumentRecord[]>([]);
  const [plans, setPlans] = useState<SubscriptionPlan[]>([]);
  const [subscriptions, setSubscriptions] = useState<CaptainSubscription[]>([]);

  // Offers & Active Ride
  const [offers, setOffers] = useState<RideOffer[]>([]);
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [activeBooking, setActiveBooking] = useState<BookingRecord | null>(null);
  const [rideOtpInput, setRideOtpInput] = useState('');
  const [currentGps, setCurrentGps] = useState<{ lat: number; lng: number } | null>(null);

  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [supportSubject, setSupportSubject] = useState('');
  const [supportDesc, setSupportDesc] = useState('');

  const throttlerRef = useRef(new GpsPublishThrottler({ minIntervalMs: 3000, minDistanceMeters: 15 }));

  const loadCaptainState = useCallback(async () => {
    if (!user) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    try {
      const [areas, capRes, vehRes, docsRes, allPlans, mySubs, myOffers, myBookings] = await Promise.all([
        jevoraApi.listServiceAreas(),
        supabase.from('captains').select('*').eq('id', user.id).maybeSingle(),
        supabase.from('vehicles').select('*').eq('captain_id', user.id),
        supabase.from('captain_documents').select('*').eq('captain_id', user.id),
        jevoraApi.listSubscriptionPlans(),
        jevoraApi.getCaptainSubscriptions(user.id),
        jevoraApi.getPendingCaptainOffers(user.id),
        jevoraApi.getCaptainBookings(user.id),
      ]);

      setServiceAreas(areas);
      if (capRes.data) {
        setAccountStatus(capRes.data.account_status as CaptainAccountStatus);
        setIsOnline(Boolean(capRes.data.is_online));
        setIsAvailable(Boolean(capRes.data.is_available));
        setServiceAreaId(capRes.data.service_area_id ?? (areas[0]?.id ?? ''));
        setAddress(capRes.data.address ?? '');
        setDlNumber(capRes.data.driving_licence_number ?? '');
        setIdentityLast4(capRes.data.identity_doc_last4 ?? '');
        setTotalRides(Number(capRes.data.total_rides ?? 0));
        setTotalEarningsPaise(Number(capRes.data.total_earnings_paise ?? 0));
        setRatingAvg(Number(capRes.data.rating_avg ?? 5.0));
      } else if (areas[0]) {
        setServiceAreaId(areas[0].id);
      }

      const vehList = (vehRes.data ?? []) as Array<Record<string, unknown>>;
      setHasApprovedVehicle(vehList.some((v) => v.approval_status === 'APPROVED'));
      if (vehList[0]) {
        setVehicleModel(String(vehList[0].make_model ?? ''));
        setVehicleRegNo(String(vehList[0].registration_number ?? ''));
        setVehicleColor(String(vehList[0].color ?? 'Yellow/Black'));
      }

      setDocuments(
        ((docsRes.data ?? []) as Array<Record<string, unknown>>).map((d) => ({
          id: String(d.id),
          captainId: String(d.captain_id),
          docType: d.doc_type as DocumentType,
          documentNumber: String(d.document_number ?? ''),
          filePath: d.file_path ? String(d.file_path) : null,
          status: d.status as CaptainDocumentRecord['status'],
          rejectionReason: d.rejection_reason ? String(d.rejection_reason) : null,
          expiresAt: d.expires_at ? String(d.expires_at) : null,
        }))
      );

      setPlans(allPlans);
      setSubscriptions(mySubs);
      setOffers(myOffers);
      setBookings(myBookings);
      const live = myBookings.find((b) =>
        ['ACCEPTED', 'CAPTAIN_ARRIVING', 'ARRIVED', 'RIDE_STARTED'].includes(b.status)
      );
      setActiveBooking(live ?? null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [user]);

  useEffect(() => {
    void loadCaptainState();
  }, [loadCaptainState]);

  // Real-time ride offers subscription for this captain
  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase || !user) return;

    const channel = supabase
      .channel(`captain-offers-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'ride_offers', filter: `captain_id=eq.${user.id}` },
        () => {
          void loadCaptainState();
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user, loadCaptainState]);

  // Authorized GPS publisher when captain is online or on active ride
  useEffect(() => {
    if (!user || (!isOnline && !activeBooking) || !navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const pt = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCurrentGps(pt);
        if (throttlerRef.current.shouldPublish(pt)) {
          void jevoraApi.publishCaptainLocation({
            captainId: user.id,
            bookingId: activeBooking?.id ?? null,
            lat: pt.lat,
            lng: pt.lng,
            heading: pos.coords.heading,
            speedMps: pos.coords.speed,
            accuracyM: pos.coords.accuracy,
            recordedAt: new Date().toISOString(),
          });
        }
      },
      (err) => {
        setError(`GPS watch error: ${err.message}`);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [user, isOnline, activeBooking]);

  const selectedArea = serviceAreas.find((a) => a.id === serviceAreaId) ?? null;
  const eligibility = evaluateCaptainEligibility({
    accountStatus,
    documents,
    hasApprovedVehicle,
    subscriptions,
    isOnline,
    isAvailable,
    serviceArea: selectedArea,
    currentLocation: currentGps,
    requireOnline: false,
  });

  const handleToggleOnline = async () => {
    setError(null);
    try {
      const res = await jevoraApi.toggleCaptainOnline(!isOnline);
      setIsOnline(res.online);
      if (!res.online && !res.eligibility.eligible) {
        setError(`Cannot go online: ${res.eligibility.reasons.join(', ')}`);
      }
      await loadCaptainState();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSaveRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setError(null);

    const { error: capErr } = await supabase.from('captains').upsert({
      id: user.id,
      service_area_id: serviceAreaId || null,
      address: address.trim(),
      driving_licence_number: dlNumber.trim(),
      identity_doc_last4: identityLast4.trim(),
    });
    if (capErr) {
      setError(capErr.message);
      return;
    }

    if (vehicleRegNo.trim() && vehicleModel.trim()) {
      const { error: vehErr } = await supabase.from('vehicles').upsert(
        {
          captain_id: user.id,
          category: 'AUTO',
          make_model: vehicleModel.trim(),
          registration_number: vehicleRegNo.trim().toUpperCase(),
          color: vehicleColor.trim(),
        },
        { onConflict: 'registration_number' }
      );
      if (vehErr) {
        setError(vehErr.message);
        return;
      }
    }

    setNotice('Captain profile and vehicle details submitted for admin verification.');
    await loadCaptainState();
  };

  const handleUploadDocument = async (docType: DocumentType, file: File, docNum: string, expDate: string) => {
    if (!user) return;
    setError(null);
    try {
      const path = await jevoraApi.uploadCaptainFile('captain-documents', user.id, file);
      await jevoraApi.upsertCaptainDocument({
        captainId: user.id,
        docType,
        documentNumber: docNum,
        filePath: path,
        expiresAt: expDate || null,
      });
      setNotice(`${DOCUMENT_LABELS[docType]} uploaded and submitted for review.`);
      await loadCaptainState();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleAcceptOffer = async (offerId: string) => {
    setError(null);
    try {
      const booking = await jevoraApi.acceptRideOffer(offerId, `accept_${offerId}`);
      setActiveBooking(booking);
      setNotice('Ride accepted! 100% of this fare belongs to you.');
      await loadCaptainState();
    } catch (err) {
      setError((err as Error).message);
      await loadCaptainState();
    }
  };

  const handleProgressRide = async (nextStatus: BookingRecord['status']) => {
    if (!activeBooking) return;
    setError(null);
    try {
      const updated = await jevoraApi.transitionBookingStatus({
        bookingId: activeBooking.id,
        nextStatus,
        otpCode: nextStatus === 'RIDE_STARTED' ? rideOtpInput.trim() : undefined,
      });
      setActiveBooking(updated.status === 'COMPLETED' ? null : updated);
      setRideOtpInput('');
      setNotice(`Ride updated to ${updated.status}.`);
      await loadCaptainState();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleCheckoutPlan = async (planId: string) => {
    setError(null);
    try {
      const res = await jevoraApi.initiateSubscriptionCheckout(planId, `sub_${crypto.randomUUID()}`);
      if (res.status === 'GATEWAY_CREDENTIALS_MISSING') {
        setNotice(res.message ?? 'Payment gateway secret is not configured.');
      } else {
        setNotice(`Subscription checkout initialized (Order: ${res.orderId}).`);
      }
      await loadCaptainState();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const activeSub = subscriptions.find(
    (s) => s.status === 'ACTIVE' && s.endsAt && new Date(s.endsAt).getTime() > Date.now()
  );

  const tabs: NavTab[] = [
    { id: 'dashboard', label: 'Duty & Rides', icon: <Radio className="h-4 w-4" /> },
    { id: 'documents', label: 'KYC & Vehicle', icon: <FileCheck2 className="h-4 w-4" /> },
    { id: 'subscriptions', label: 'Subscriptions', icon: <CreditCard className="h-4 w-4" /> },
    { id: 'earnings', label: 'Earnings (₹0 Fee)', icon: <IndianRupee className="h-4 w-4" /> },
  ];

  return (
    <AppShell tabs={tabs} activeTab={activeTab} onSelectTab={setActiveTab} badgeText="100% Fare to Captain">
      {/* Zero-commission guarantee banner */}
      <div className="mb-5 rounded-2xl bg-navy-900 px-5 py-3.5 text-warm-50 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold">
          <BadgeCheck className="h-5 w-5 text-lime-500 shrink-0" />
          <span>100% agreed ride fare belongs to the captain. JEVORA ride commission: ₹0.</span>
        </div>
        <div className="text-xs text-lime-400 font-semibold">
          {activeSub ? `Active Pass until ${new Date(activeSub.endsAt!).toLocaleDateString()}` : 'Subscription Inactive'}
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900">{error}</div>
      )}
      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">{notice}</div>
      )}

      {activeTab === 'dashboard' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-5 space-y-5">
            {/* Online Toggle & 7-Gate Readiness */}
            <div className="jevora-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold uppercase text-navy-700">Captain Status</div>
                  <div className="font-display text-xl font-bold">{isOnline ? 'ONLINE & READY' : 'OFFLINE'}</div>
                </div>
                <button
                  type="button"
                  onClick={handleToggleOnline}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                    isOnline ? 'bg-emerald-600 text-white' : 'bg-navy-900 text-lime-500'
                  }`}
                >
                  <Power className="h-4 w-4" />
                  {isOnline ? 'Go Offline' : 'Go Online'}
                </button>
              </div>

              <div className="space-y-1.5 rounded-xl bg-warm-50 p-3 text-xs">
                <div className="font-bold text-navy-900 mb-1">7-Point Dispatch Eligibility Gate</div>
                {[
                  ['Account Approved', eligibility.checks.accountApproved],
                  ['All Legal Documents Valid', eligibility.checks.documentsValid],
                  ['Auto Vehicle Approved', eligibility.checks.vehicleApproved],
                  ['Active Weekly/Monthly Pass', eligibility.checks.subscriptionActive],
                  ['Available for Assignment', eligibility.checks.available],
                  ['Inside AP Service Area GPS', eligibility.checks.withinServiceArea],
                ].map(([label, ok]) => (
                  <div key={String(label)} className="flex items-center justify-between">
                    <span>{label}</span>
                    {ok ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : (
                      <XCircle className="h-4 w-4 text-amber-600" />
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Active Ride Control */}
            {activeBooking && (
              <div className="jevora-card p-5 space-y-4 border-lime-500">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-bold">Active Trip · {activeBooking.status}</h3>
                  <span className="font-mono font-bold">{formatINR(activeBooking.agreedFarePaise)}</span>
                </div>
                <div className="text-xs space-y-1">
                  <div><strong>Pickup:</strong> {activeBooking.pickupAddress}</div>
                  <div><strong>Drop:</strong> {activeBooking.dropoffAddress}</div>
                </div>
                <a
                  href={`https://www.google.com/maps/dir/?api=1&destination=${activeBooking.status === 'RIDE_STARTED' ? `${activeBooking.dropoffLat},${activeBooking.dropoffLng}` : `${activeBooking.pickupLat},${activeBooking.pickupLng}`}`}
                  target="_blank"
                  rel="noreferrer"
                  className="jevora-btn-outline w-full text-xs"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  Open Turn-by-Turn Navigation
                </a>

                <div className="space-y-2 pt-2 border-t border-warm-200">
                  {activeBooking.status === 'ACCEPTED' && (
                    <button type="button" onClick={() => void handleProgressRide('CAPTAIN_ARRIVING')} className="jevora-btn-navy w-full text-xs">
                      Mark En Route to Pickup
                    </button>
                  )}
                  {(activeBooking.status === 'ACCEPTED' || activeBooking.status === 'CAPTAIN_ARRIVING') && (
                    <button type="button" onClick={() => void handleProgressRide('ARRIVED')} className="jevora-btn-primary w-full text-xs">
                      Mark Arrived at Pickup
                    </button>
                  )}
                  {activeBooking.status === 'ARRIVED' && (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={4}
                        className="jevora-input font-mono text-center"
                        placeholder="4-digit Passenger OTP"
                        value={rideOtpInput}
                        onChange={(e) => setRideOtpInput(e.target.value)}
                      />
                      <button type="button" onClick={() => void handleProgressRide('RIDE_STARTED')} className="jevora-btn-primary shrink-0 text-xs">
                        Start Ride
                      </button>
                    </div>
                  )}
                  {activeBooking.status === 'RIDE_STARTED' && (
                    <button type="button" onClick={() => void handleProgressRide('COMPLETED')} className="jevora-btn-primary w-full text-xs">
                      Complete Ride & Collect {formatINR(activeBooking.agreedFarePaise)}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Incoming Ride Requests */}
          <div className="lg:col-span-7 space-y-4">
            <div className="jevora-card p-5 space-y-4">
              <h2 className="font-display text-lg font-bold">Incoming Ride Offers</h2>
              {offers.length === 0 ? (
                <div className="rounded-xl bg-warm-50 p-6 text-center text-xs text-navy-700">
                  No incoming ride offers right now. Stay online inside your service area to receive requests.
                </div>
              ) : (
                <div className="space-y-3">
                  {offers.map((offer) => (
                    <div key={offer.id} className="rounded-2xl border border-navy-900/15 bg-warm-50 p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="font-display text-lg font-bold">
                          {offer.agreedFarePaise ? formatINR(offer.agreedFarePaise) : 'Fare Verified'}
                        </span>
                        <span className="rounded-full bg-lime-500 px-2.5 py-0.5 text-[11px] font-bold">
                          0% Commission
                        </span>
                      </div>
                      <div className="text-xs space-y-1">
                        <div><strong>Pickup:</strong> {offer.pickupAddress || 'Passenger Pickup'}</div>
                        <div><strong>Drop:</strong> {offer.dropoffAddress || 'Passenger Destination'}</div>
                        <div className="text-navy-700">
                          Expires: {new Date(offer.expiresAt).toLocaleTimeString()}
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleAcceptOffer(offer.id)}
                          className="jevora-btn-primary flex-1 text-xs"
                        >
                          Accept Ride
                        </button>
                        <button
                          type="button"
                          onClick={() => void jevoraApi.rejectRideOffer(offer.id).then(loadCaptainState)}
                          className="jevora-btn-outline flex-1 text-xs"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'documents' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form onSubmit={handleSaveRegistration} className="lg:col-span-5 jevora-card p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Car className="h-5 w-5 text-navy-900" />
              <h2 className="font-display text-lg font-bold">Captain & Auto Registration</h2>
            </div>
            <div className="text-xs text-navy-700">
              Captain Name: <strong>{profile?.fullName || profile?.phone || 'Pending'}</strong> · Account:{' '}
              <strong>{accountStatus}</strong>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Operating AP City</label>
              <select className="jevora-input text-xs" value={serviceAreaId} onChange={(e) => setServiceAreaId(e.target.value)}>
                {serviceAreas.map((a) => (
                  <option key={a.id} value={a.id}>{a.city}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Residential Address</label>
              <input className="jevora-input text-xs" required value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Driving Licence No.</label>
                <input className="jevora-input text-xs font-mono" required value={dlNumber} onChange={(e) => setDlNumber(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Identity Last 4 Digits</label>
                <input className="jevora-input text-xs font-mono" maxLength={4} required value={identityLast4} onChange={(e) => setIdentityLast4(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Auto Make & Model</label>
                <input className="jevora-input text-xs" placeholder="Bajaj RE Compact" required value={vehicleModel} onChange={(e) => setVehicleModel(e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Registration Number</label>
                <input className="jevora-input text-xs font-mono uppercase" placeholder="AP16..." required value={vehicleRegNo} onChange={(e) => setVehicleRegNo(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Vehicle Color</label>
              <input className="jevora-input text-xs" value={vehicleColor} onChange={(e) => setVehicleColor(e.target.value)} />
            </div>
            <button type="submit" className="jevora-btn-navy w-full text-xs">
              Save & Submit for Verification
            </button>
          </form>

          <div className="lg:col-span-7 jevora-card p-5 space-y-4">
            <h2 className="font-display text-lg font-bold">Legal Document Verification</h2>
            <p className="text-xs text-navy-700">
              All uploaded documents are stored privately and reviewed by an authorized JEVORA Administrator.
            </p>
            <div className="space-y-3">
              {[...REQUIRED_CAPTAIN_DOCUMENTS, 'OTHER' as const].map((docType) => {
                const existing = documents.find((d) => d.docType === docType);
                return (
                  <DocumentUploadRow
                    key={docType}
                    docType={docType}
                    existing={existing}
                    onUpload={handleUploadDocument}
                  />
                );
              })}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'subscriptions' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-4">
            <div className="jevora-card p-5 space-y-4">
              <h2 className="font-display text-lg font-bold">Weekly & Monthly Captain Passes</h2>
              <p className="text-xs text-navy-700">
                Pricing is configured by the JEVORA Admin Dashboard. Subscribe to unlock unlimited ₹0-commission rides.
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {plans.map((p) => (
                  <div key={p.id} className="rounded-2xl border border-navy-900/15 bg-warm-50 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="rounded-full bg-navy-900 px-2.5 py-0.5 text-[10px] font-bold text-lime-500">
                        {p.billingCycle}
                      </span>
                      {p.isConfigurableDraft && (
                        <span className="text-[10px] font-semibold text-amber-700">Admin-Configurable</span>
                      )}
                    </div>
                    <div className="font-display text-lg font-bold">{p.name}</div>
                    <div className="font-display text-2xl font-bold text-navy-900">
                      {formatINR(p.pricePaise)}{' '}
                      <span className="text-xs font-normal text-navy-700">/ {p.durationDays} days</span>
                    </div>
                    <p className="text-xs text-navy-700">{p.description}</p>
                    <button
                      type="button"
                      onClick={() => void handleCheckoutPlan(p.id)}
                      className="jevora-btn-primary w-full text-xs"
                    >
                      Activate {p.billingCycle} Pass
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 jevora-card p-5 space-y-4">
            <h2 className="font-display text-lg font-bold">Subscription History</h2>
            {subscriptions.length === 0 ? (
              <p className="text-xs text-navy-700">No subscriptions purchased yet.</p>
            ) : (
              <div className="space-y-2.5">
                {subscriptions.map((s) => (
                  <div key={s.id} className="rounded-xl border border-warm-200 p-3 text-xs space-y-1">
                    <div className="flex justify-between font-bold">
                      <span>{s.planName || s.billingCycle || 'Subscription'}</span>
                      <span>{s.status}</span>
                    </div>
                    {s.endsAt && (
                      <div className="text-navy-700">Valid until: {new Date(s.endsAt).toLocaleString()}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'earnings' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="jevora-card p-6 space-y-4">
            <h2 className="font-display text-lg font-bold">Captain Earnings Ledger</h2>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl bg-navy-900 p-3.5 text-warm-50">
                <div className="text-[11px] text-lime-400">Total Earned</div>
                <div className="font-display text-xl font-bold">{formatINR(totalEarningsPaise)}</div>
              </div>
              <div className="rounded-xl bg-warm-100 p-3.5">
                <div className="text-[11px] text-navy-700">Completed Rides</div>
                <div className="font-display text-xl font-bold">{totalRides}</div>
              </div>
              <div className="rounded-xl bg-warm-100 p-3.5">
                <div className="text-[11px] text-navy-700">Rating</div>
                <div className="font-display text-xl font-bold">{ratingAvg.toFixed(2)} ★</div>
              </div>
            </div>
            <div className="space-y-2">
              {bookings.map((b) => (
                <div key={b.id} className="rounded-xl border border-warm-200 p-3 text-xs flex justify-between items-center">
                  <div>
                    <div className="font-bold">{b.status}</div>
                    <div className="text-navy-700 truncate max-w-xs">{b.pickupAddress} → {b.dropoffAddress}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold">{formatINR(b.captainPayoutPaise)}</div>
                    <div className="text-[10px] text-emerald-700">Fee: ₹0</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="jevora-card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <LifeBuoy className="h-5 w-5" />
              <h2 className="font-display text-lg font-bold">Captain Support</h2>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await jevoraApi.createSupportTicket({
                  category: 'CAPTAIN_SUPPORT',
                  subject: supportSubject,
                  description: supportDesc,
                });
                setSupportSubject('');
                setSupportDesc('');
                setNotice('Support ticket created.');
              }}
              className="space-y-3"
            >
              <input
                type="text"
                required
                className="jevora-input text-xs"
                placeholder="Subject (Document review, subscription, payout)"
                value={supportSubject}
                onChange={(e) => setSupportSubject(e.target.value)}
              />
              <textarea
                required
                rows={4}
                className="jevora-input text-xs"
                placeholder="Describe your question..."
                value={supportDesc}
                onChange={(e) => setSupportDesc(e.target.value)}
              />
              <button type="submit" className="jevora-btn-navy text-xs">
                Send to Support
              </button>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  );
}

function DocumentUploadRow({
  docType,
  existing,
  onUpload,
}: {
  docType: DocumentType;
  existing?: CaptainDocumentRecord;
  onUpload: (docType: DocumentType, file: File, docNum: string, expDate: string) => Promise<void>;
}) {
  const [docNum, setDocNum] = useState(existing?.documentNumber ?? '');
  const [expDate, setExpDate] = useState(existing?.expiresAt ?? '');
  const [uploading, setUploading] = useState(false);

  const status = existing?.status ?? 'NOT_SUBMITTED';
  return (
    <div className="rounded-xl border border-warm-200 p-3.5 text-xs space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-bold flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-navy-900" />
          {DOCUMENT_LABELS[docType]}
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
            status === 'APPROVED'
              ? 'bg-emerald-100 text-emerald-900'
              : status === 'REJECTED' || status === 'RESUBMISSION_REQUIRED' || status === 'EXPIRED'
                ? 'bg-red-100 text-red-900'
                : 'bg-amber-100 text-amber-900'
          }`}
        >
          {status}
        </span>
      </div>
      {existing?.rejectionReason && (
        <div className="rounded-lg bg-red-50 p-2 text-red-900">
          <strong>Rejection Reason:</strong> {existing.rejectionReason}
        </div>
      )}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <input
          type="text"
          className="jevora-input py-1.5 text-xs"
          placeholder="Document No."
          value={docNum}
          onChange={(e) => setDocNum(e.target.value)}
        />
        <input
          type="date"
          className="jevora-input py-1.5 text-xs"
          value={expDate}
          onChange={(e) => setExpDate(e.target.value)}
        />
        <label className="jevora-btn-outline py-1.5 px-3 text-xs cursor-pointer">
          <Upload className="h-3.5 w-3.5" />
          <span>{uploading ? 'Uploading...' : status === 'NOT_SUBMITTED' ? 'Upload' : 'Resubmit'}</span>
          <input
            type="file"
            className="hidden"
            accept="image/*,.pdf"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setUploading(true);
              try {
                await onUpload(docType, file, docNum, expDate);
              } finally {
                setUploading(false);
              }
            }}
          />
        </label>
      </div>
    </div>
  );
}
