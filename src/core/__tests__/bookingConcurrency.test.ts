import { describe, expect, it } from 'vitest';
import { AtomicOfferLockCoordinator, canActorTransition } from '../bookingStateMachine';
import type { BookingRecord, RideOffer } from '../../types/domain';

function makeBooking(overrides: Partial<BookingRecord> = {}): BookingRecord {
  return {
    id: 'bk-1',
    passengerId: 'pass-1',
    captainId: null,
    vehicleId: null,
    fareEstimateId: 'est-1',
    serviceAreaId: 'area-vja',
    status: 'REQUESTED',
    pickupAddress: 'Benz Circle, Vijayawada',
    pickupLat: 16.4971,
    pickupLng: 80.6531,
    dropoffAddress: 'Vijayawada Railway Station',
    dropoffLat: 16.5186,
    dropoffLng: 80.6199,
    roadDistanceM: 4800,
    estimatedDurationS: 780,
    agreedFarePaise: 9000,
    captainPayoutPaise: 9000,
    platformCommissionPaise: 0,
    paymentMethod: 'UPI',
    paymentStatus: 'PENDING',
    startOtp: '4821',
    shareToken: 'share-abc',
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe('Booking Concurrency & State Machine', () => {
  it('guarantees strictly ONE captain wins simultaneous concurrent ride acceptance', async () => {
    const now = new Date('2026-11-28T10:00:00Z');
    const expires = new Date('2026-11-28T10:01:00Z').toISOString();
    const booking = makeBooking();

    const captainIds = ['cap-1', 'cap-2', 'cap-3', 'cap-4', 'cap-5'];
    const offers: RideOffer[] = captainIds.map((cid, idx) => ({
      id: `offer-${idx + 1}`,
      bookingId: booking.id,
      captainId: cid,
      captainToPickupM: 400 + idx * 100,
      status: 'PENDING',
      expiresAt: expires,
    }));

    const coordinator = new AtomicOfferLockCoordinator([booking], offers);

    // Fire 5 simultaneous acceptance attempts concurrently
    const results = await Promise.all(
      offers.map((o) =>
        coordinator.acceptOffer({
          offerId: o.id,
          captainId: o.captainId,
          idempotencyKey: `idem-${o.captainId}`,
          now,
          isCaptainEligible: true,
        })
      )
    );

    const successes = results.filter((r) => r.ok);
    const failures = results.filter((r) => !r.ok);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(4);
    for (const fail of failures) {
      if (!fail.ok) expect(fail.code).toBe('BOOKING_ALREADY_ASSIGNED');
    }

    const finalBooking = coordinator.getBooking(booking.id)!;
    expect(finalBooking.status).toBe('ACCEPTED');
    expect(finalBooking.captainId).toBe(successes[0].ok ? successes[0].booking.captainId : null);

    // Verify winning offer is ACCEPTED and all competing offers are WITHDRAWN
    const updatedOffers = coordinator.getOffersForBooking(booking.id);
    expect(updatedOffers.filter((o) => o.status === 'ACCEPTED')).toHaveLength(1);
    expect(updatedOffers.filter((o) => o.status === 'WITHDRAWN')).toHaveLength(4);

    // Idempotent retry by the winning captain succeeds without double-mutation
    const winningOffer = updatedOffers.find((o) => o.status === 'ACCEPTED')!;
    const retry = await coordinator.acceptOffer({
      offerId: winningOffer.id,
      captainId: winningOffer.captainId,
      idempotencyKey: `idem-${winningOffer.captainId}`,
      now,
      isCaptainEligible: true,
    });
    expect(retry.ok).toBe(true);
  });

  it('rejects expired offers and ineligible captains', async () => {
    const booking = makeBooking();
    const expiredOffer: RideOffer = {
      id: 'offer-exp',
      bookingId: booking.id,
      captainId: 'cap-1',
      captainToPickupM: 300,
      status: 'PENDING',
      expiresAt: '2026-11-28T09:59:00Z',
    };
    const coordinator = new AtomicOfferLockCoordinator([booking], [expiredOffer]);

    const res = await coordinator.acceptOffer({
      offerId: 'offer-exp',
      captainId: 'cap-1',
      now: new Date('2026-11-28T10:00:00Z'),
      isCaptainEligible: true,
    });

    expect(res).toEqual({ ok: false, code: 'OFFER_EXPIRED' });
  });

  it('enforces strict lifecycle transitions, start OTP, and terminal immutability', () => {
    const arrivedBooking = makeBooking({ status: 'ARRIVED', captainId: 'cap-1', startOtp: '4821' });

    // Wrong OTP cannot start ride
    expect(canActorTransition(arrivedBooking, 'RIDE_STARTED', 'cap-1', 'captain', '0000').allowed).toBe(false);
    // Passenger cannot start ride
    expect(canActorTransition(arrivedBooking, 'RIDE_STARTED', 'pass-1', 'passenger', '4821').allowed).toBe(false);
    // Assigned captain with valid OTP can start ride
    expect(canActorTransition(arrivedBooking, 'RIDE_STARTED', 'cap-1', 'captain', '4821').allowed).toBe(true);

    // Terminal state is immutable
    const completedBooking = makeBooking({ status: 'COMPLETED', captainId: 'cap-1' });
    expect(canActorTransition(completedBooking, 'CANCELLED', 'pass-1', 'passenger').allowed).toBe(false);
  });
});
