import type { BookingRecord, BookingStatus, RideOffer, UserRole } from '../types/domain';

export const TERMINAL_BOOKING_STATUSES: ReadonlySet<BookingStatus> = new Set([
  'COMPLETED',
  'CANCELLED',
  'EXPIRED',
]);

export const ACTIVE_TRACKING_STATUSES: ReadonlySet<BookingStatus> = new Set([
  'ACCEPTED',
  'CAPTAIN_ARRIVING',
  'ARRIVED',
  'RIDE_STARTED',
]);

const ALLOWED_TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  SEARCHING: ['REQUESTED', 'CANCELLED', 'EXPIRED'],
  REQUESTED: ['ACCEPTED', 'CANCELLED', 'EXPIRED'],
  ACCEPTED: ['CAPTAIN_ARRIVING', 'ARRIVED', 'CANCELLED'],
  CAPTAIN_ARRIVING: ['ARRIVED', 'CANCELLED'],
  ARRIVED: ['RIDE_STARTED', 'CANCELLED'],
  RIDE_STARTED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  EXPIRED: [],
};

export function isValidTransition(from: BookingStatus, to: BookingStatus): boolean {
  if (from === to) return true;
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function canActorTransition(
  booking: Pick<BookingRecord, 'status' | 'passengerId' | 'captainId' | 'startOtp'>,
  nextStatus: BookingStatus,
  actorId: string,
  actorRole: UserRole,
  otpCode?: string
): { allowed: boolean; reason?: string } {
  if (TERMINAL_BOOKING_STATUSES.has(booking.status)) {
    return { allowed: false, reason: 'TERMINAL_STATE_IMMUTABLE' };
  }

  if (!isValidTransition(booking.status, nextStatus)) {
    return { allowed: false, reason: `INVALID_TRANSITION_${booking.status}_TO_${nextStatus}` };
  }

  const isStaff = actorRole === 'admin' || actorRole === 'support';
  const isPassenger = booking.passengerId === actorId;
  const isCaptain = booking.captainId === actorId;

  if (nextStatus === 'CAPTAIN_ARRIVING' || nextStatus === 'ARRIVED' || nextStatus === 'COMPLETED') {
    return isCaptain ? { allowed: true } : { allowed: false, reason: 'ONLY_ASSIGNED_CAPTAIN' };
  }

  if (nextStatus === 'RIDE_STARTED') {
    if (!isCaptain) return { allowed: false, reason: 'ONLY_ASSIGNED_CAPTAIN' };
    if (!otpCode || otpCode !== booking.startOtp) {
      return { allowed: false, reason: 'INVALID_RIDE_START_OTP' };
    }
    return { allowed: true };
  }

  if (nextStatus === 'CANCELLED') {
    return isPassenger || isCaptain || isStaff
      ? { allowed: true }
      : { allowed: false, reason: 'UNAUTHORIZED_CANCELLATION' };
  }

  if (nextStatus === 'EXPIRED') {
    return isPassenger || isStaff ? { allowed: true } : { allowed: false, reason: 'UNAUTHORIZED_EXPIRY' };
  }

  return isStaff ? { allowed: true } : { allowed: false, reason: 'SERVER_OR_STAFF_ONLY' };
}

/**
 * Deterministic Atomic Acceptance Coordinator (used for verification & local/test concurrency simulations).
 * Mirrors PostgreSQL `accept_ride_offer` FOR UPDATE row-lock semantics:
 * - Strictly one captain can win a booking even under simultaneous async acceptance races
 * - Enforces offer expiry and idempotency keys
 * - Withdraws competing pending offers once assigned
 */
export class AtomicOfferLockCoordinator {
  private bookings = new Map<string, BookingRecord>();
  private offers = new Map<string, RideOffer>();
  private idempotencyLog = new Map<string, { bookingId: string; captainId: string }>();
  private locks = new Map<string, Promise<void>>();

  constructor(initialBookings: BookingRecord[], initialOffers: RideOffer[]) {
    for (const b of initialBookings) this.bookings.set(b.id, { ...b });
    for (const o of initialOffers) this.offers.set(o.id, { ...o });
  }

  private async withBookingLock<T>(bookingId: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(bookingId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.locks.set(bookingId, current);
    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (this.locks.get(bookingId) === current) {
        this.locks.delete(bookingId);
      }
    }
  }

  async acceptOffer(params: {
    offerId: string;
    captainId: string;
    idempotencyKey?: string;
    now?: Date;
    isCaptainEligible?: boolean;
  }): Promise<{ ok: true; booking: BookingRecord } | { ok: false; code: string }> {
    const offer = this.offers.get(params.offerId);
    if (!offer || offer.captainId !== params.captainId) {
      return { ok: false, code: 'OFFER_NOT_FOUND' };
    }

    if (params.idempotencyKey) {
      const prior = this.idempotencyLog.get(`${params.captainId}:${params.idempotencyKey}`);
      if (prior) {
        const existingBooking = this.bookings.get(prior.bookingId);
        if (existingBooking) return { ok: true, booking: { ...existingBooking } };
      }
    }

    if (params.isCaptainEligible === false) {
      return { ok: false, code: 'CAPTAIN_NOT_ELIGIBLE' };
    }

    return this.withBookingLock(offer.bookingId, async () => {
      // Simulate micro-tick async DB work inside transaction lock
      await Promise.resolve();

      const booking = this.bookings.get(offer.bookingId);
      if (!booking) return { ok: false, code: 'BOOKING_NOT_FOUND' };

      const liveOffer = this.offers.get(params.offerId)!;
      const nowMs = (params.now ?? new Date()).getTime();

      if (booking.captainId !== null || (booking.status !== 'SEARCHING' && booking.status !== 'REQUESTED')) {
        if (liveOffer.status === 'PENDING') {
          this.offers.set(liveOffer.id, { ...liveOffer, status: 'WITHDRAWN', respondedAt: new Date(nowMs).toISOString() });
        }
        return { ok: false, code: 'BOOKING_ALREADY_ASSIGNED' };
      }

      if (liveOffer.status !== 'PENDING') {
        return { ok: false, code: 'OFFER_NO_LONGER_PENDING' };
      }

      if (new Date(liveOffer.expiresAt).getTime() <= nowMs) {
        this.offers.set(liveOffer.id, { ...liveOffer, status: 'EXPIRED', respondedAt: new Date(nowMs).toISOString() });
        return { ok: false, code: 'OFFER_EXPIRED' };
      }

      const acceptedAt = new Date(nowMs).toISOString();
      const updatedBooking: BookingRecord = {
        ...booking,
        captainId: params.captainId,
        status: 'ACCEPTED',
        acceptedAt,
      };
      this.bookings.set(booking.id, updatedBooking);
      this.offers.set(liveOffer.id, { ...liveOffer, status: 'ACCEPTED', respondedAt: acceptedAt });

      for (const [oid, other] of this.offers.entries()) {
        if (other.bookingId === booking.id && oid !== liveOffer.id && other.status === 'PENDING') {
          this.offers.set(oid, { ...other, status: 'WITHDRAWN', respondedAt: acceptedAt });
        }
      }

      if (params.idempotencyKey) {
        this.idempotencyLog.set(`${params.captainId}:${params.idempotencyKey}`, {
          bookingId: booking.id,
          captainId: params.captainId,
        });
      }

      return { ok: true, booking: { ...updatedBooking } };
    });
  }

  getBooking(bookingId: string): BookingRecord | undefined {
    return this.bookings.get(bookingId);
  }

  getOffersForBooking(bookingId: string): RideOffer[] {
    return Array.from(this.offers.values()).filter((o) => o.bookingId === bookingId);
  }
}
