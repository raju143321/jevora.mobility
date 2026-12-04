export type UserRole = 'passenger' | 'captain' | 'admin' | 'support';

export type CaptainAccountStatus = 'PENDING_REVIEW' | 'APPROVED' | 'SUSPENDED' | 'REJECTED';

export type DocumentType =
  | 'DRIVING_LICENCE'
  | 'RC'
  | 'INSURANCE'
  | 'PUC'
  | 'PERMIT'
  | 'FITNESS_CERTIFICATE'
  | 'OTHER';

export type DocumentStatus =
  | 'NOT_SUBMITTED'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'EXPIRED'
  | 'RESUBMISSION_REQUIRED';

export type SubscriptionCycle = 'WEEKLY' | 'MONTHLY';
export type SubscriptionStatus = 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED';

export type BookingStatus =
  | 'SEARCHING'
  | 'REQUESTED'
  | 'ACCEPTED'
  | 'CAPTAIN_ARRIVING'
  | 'ARRIVED'
  | 'RIDE_STARTED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'EXPIRED';

export type OfferStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED' | 'WITHDRAWN';
export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'WALLET';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED';
export type CompetitorSourceType = 'AUTHORIZED_API' | 'LICENSED_FEED' | 'UNAVAILABLE';
export type SupportTicketStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
export type SosStatus = 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED';

export interface LatLng {
  lat: number;
  lng: number;
}

export interface ServiceArea {
  id: string;
  name: string;
  city: string;
  state: string;
  centerLat: number;
  centerLng: number;
  radiusKm: number;
  minLegalBaseFarePaise: number;
  minLegalPerKmPaise: number;
  isActive: boolean;
}

export interface FareConfig {
  id: string;
  serviceAreaId: string;
  vehicleCategory: 'AUTO';
  baseFarePaise: number;
  baseDistanceM: number;
  perKmPaise: number;
  waitingChargePerMinPaise: number;
  freeWaitingMins: number;
  taxRateBps: number;
  legalMinFarePaise: number;
  surgeEnabled: boolean;
  surgeMultiplierBps: number;
  surgeDisclosure?: string | null;
  isActive: boolean;
}

export interface FareCalculationInput {
  serviceArea: ServiceArea;
  fareConfig: FareConfig;
  pickup: LatLng;
  dropoff: LatLng;
  roadDistanceMeters: number;
  estimatedDurationSeconds: number;
  waitingMins?: number;
  tollsPaise?: number;
  routeSource?: string;
}

export interface FareBreakdown {
  baseFarePaise: number;
  distanceFarePaise: number;
  waitingFarePaise: number;
  tollsPaise: number;
  surgePaise: number;
  taxPaise: number;
  totalFarePaise: number;
  captainPayoutPaise: number;
  platformCommissionPaise: 0;
  roadDistanceMeters: number;
  estimatedDurationSeconds: number;
  guardrailNote: string;
  routeSource: string;
}

export interface CompetitorBenchmarkResult {
  available: boolean;
  sourceType: CompetitorSourceType;
  reason?: string;
  quotes: Array<{
    providerName: string;
    quotedFarePaise: number | null;
    jevoraFarePaise: number;
    fetchedAt: string;
  }>;
}

export interface CaptainDocumentRecord {
  id: string;
  captainId: string;
  docType: DocumentType;
  documentNumber: string;
  filePath?: string | null;
  status: DocumentStatus;
  rejectionReason?: string | null;
  expiresAt?: string | null;
  reviewedAt?: string | null;
  submittedAt?: string | null;
}

export interface SubscriptionPlan {
  id: string;
  code: string;
  name: string;
  billingCycle: SubscriptionCycle;
  durationDays: number;
  pricePaise: number;
  currency: string;
  description: string;
  isActive: boolean;
  isConfigurableDraft: boolean;
}

export interface CaptainSubscription {
  id: string;
  captainId: string;
  planId: string;
  planName?: string;
  billingCycle?: SubscriptionCycle;
  status: SubscriptionStatus;
  startsAt: string | null;
  endsAt: string | null;
  autoRenew: boolean;
}

export interface BookingRecord {
  id: string;
  passengerId: string;
  captainId: string | null;
  vehicleId: string | null;
  fareEstimateId: string;
  serviceAreaId: string;
  status: BookingStatus;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  dropoffAddress: string;
  dropoffLat: number;
  dropoffLng: number;
  roadDistanceM: number;
  estimatedDurationS: number;
  agreedFarePaise: number;
  captainPayoutPaise: number;
  platformCommissionPaise: 0;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  startOtp: string;
  cancellationReason?: string | null;
  shareToken: string;
  createdAt: string;
  acceptedAt?: string | null;
  arrivedAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  cancelledAt?: string | null;
}

export interface RideOffer {
  id: string;
  bookingId: string;
  captainId: string;
  captainToPickupM: number | null;
  status: OfferStatus;
  expiresAt: string;
  respondedAt?: string | null;
  pickupAddress?: string;
  dropoffAddress?: string;
  agreedFarePaise?: number;
  roadDistanceM?: number;
}

export interface CaptainLocationPoint {
  captainId: string;
  bookingId: string | null;
  lat: number;
  lng: number;
  heading: number | null;
  speedMps: number | null;
  accuracyM: number | null;
  recordedAt: string;
}

export const REQUIRED_CAPTAIN_DOCUMENTS: readonly DocumentType[] = [
  'DRIVING_LICENCE',
  'RC',
  'INSURANCE',
  'PUC',
  'PERMIT',
  'FITNESS_CERTIFICATE',
] as const;

export const DOCUMENT_LABELS: Record<DocumentType, string> = {
  DRIVING_LICENCE: 'Driving Licence (Transport / Auto)',
  RC: 'Registration Certificate (RC)',
  INSURANCE: 'Commercial Vehicle Insurance',
  PUC: 'Pollution Under Control (PUC)',
  PERMIT: 'AP Auto-Rickshaw Contract Permit',
  FITNESS_CERTIFICATE: 'Fitness Certificate (FC)',
  OTHER: 'Additional Identity / KYC Document',
};

export function formatINR(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: rupees % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}
