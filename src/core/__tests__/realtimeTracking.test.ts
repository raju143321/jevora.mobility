import { describe, expect, it } from 'vitest';
import {
  canPassengerViewCaptainLocation,
  computeBackoffWithJitterMs,
  GpsPublishThrottler,
  isGpsPointStale,
} from '../realtimeTracking';

describe('Real-Time GPS & Scoped Tracking', () => {
  it('throttles frequent GPS emissions unless interval or displacement threshold is met', () => {
    const throttler = new GpsPublishThrottler({ minIntervalMs: 3000, minDistanceMeters: 20 });
    expect(throttler.shouldPublish({ lat: 16.5062, lng: 80.648 }, 1000)).toBe(true);
    // 1 second later at same spot -> suppressed
    expect(throttler.shouldPublish({ lat: 16.5062, lng: 80.648 }, 2000)).toBe(false);
    // 3.5 seconds later -> allowed
    expect(throttler.shouldPublish({ lat: 16.5062, lng: 80.648 }, 4500)).toBe(true);
  });

  it('detects stale GPS points older than threshold', () => {
    const now = Date.parse('2026-11-28T12:00:45Z');
    expect(isGpsPointStale('2026-11-28T12:00:30Z', 30_000, now)).toBe(false);
    expect(isGpsPointStale('2026-11-28T12:00:00Z', 30_000, now)).toBe(true);
  });

  it('computes bounded exponential backoff with jitter', () => {
    expect(computeBackoffWithJitterMs(0, 1000, 30_000, () => 0)).toBe(500);
    expect(computeBackoffWithJitterMs(0, 1000, 30_000, () => 1)).toBe(1000);
    expect(computeBackoffWithJitterMs(10, 1000, 30_000, () => 1)).toBe(30_000);
  });

  it('restricts captain GPS visibility exclusively to the matched passenger during an active ride', () => {
    const point = {
      captainId: 'cap-1',
      bookingId: 'bk-1',
      lat: 16.5062,
      lng: 80.648,
      heading: 90,
      speedMps: 8,
      accuracyM: 5,
      recordedAt: '2026-11-28T12:00:00Z',
    };

    expect(
      canPassengerViewCaptainLocation({
        bookingStatus: 'CAPTAIN_ARRIVING',
        assignedCaptainId: 'cap-1',
        bookingId: 'bk-1',
        point,
      })
    ).toBe(true);

    // Stops immediately when ride completes or cancels
    expect(
      canPassengerViewCaptainLocation({
        bookingStatus: 'COMPLETED',
        assignedCaptainId: 'cap-1',
        bookingId: 'bk-1',
        point,
      })
    ).toBe(false);

    // Blocks unassigned or other captains
    expect(
      canPassengerViewCaptainLocation({
        bookingStatus: 'RIDE_STARTED',
        assignedCaptainId: 'cap-2',
        bookingId: 'bk-1',
        point,
      })
    ).toBe(false);
  });
});
