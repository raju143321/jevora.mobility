import type { BookingStatus, CaptainLocationPoint, LatLng } from '../types/domain';
import { ACTIVE_TRACKING_STATUSES } from './bookingStateMachine';
import { haversineMeters } from './fareEngine';

export interface ThrottleOptions {
  minIntervalMs?: number;
  minDistanceMeters?: number;
}

/**
 * Throttles captain GPS emissions so neither battery nor Supabase Realtime is flooded.
 */
export class GpsPublishThrottler {
  private lastPublishedAtMs = 0;
  private lastPoint: LatLng | null = null;
  private readonly minIntervalMs: number;
  private readonly minDistanceMeters: number;

  constructor(options: ThrottleOptions = {}) {
    this.minIntervalMs = options.minIntervalMs ?? 3000;
    this.minDistanceMeters = options.minDistanceMeters ?? 15;
  }

  shouldPublish(point: LatLng, nowMs = Date.now()): boolean {
    if (!this.lastPoint) {
      this.lastPoint = point;
      this.lastPublishedAtMs = nowMs;
      return true;
    }
    const elapsed = nowMs - this.lastPublishedAtMs;
    const moved = haversineMeters(this.lastPoint, point);
    if (elapsed >= this.minIntervalMs || moved >= this.minDistanceMeters) {
      this.lastPoint = point;
      this.lastPublishedAtMs = nowMs;
      return true;
    }
    return false;
  }

  reset(): void {
    this.lastPoint = null;
    this.lastPublishedAtMs = 0;
  }
}

export function isGpsPointStale(recordedAtIso: string, staleThresholdMs = 30_000, nowMs = Date.now()): boolean {
  const ts = new Date(recordedAtIso).getTime();
  if (!Number.isFinite(ts)) return true;
  return nowMs - ts > staleThresholdMs;
}

/**
 * Exponential backoff with full jitter for Realtime reconnection.
 */
export function computeBackoffWithJitterMs(
  attempt: number,
  baseMs = 1000,
  capMs = 30_000,
  randomFn: () => number = Math.random
): number {
  const exp = Math.min(capMs, baseMs * Math.pow(2, Math.max(0, attempt)));
  const factor = 0.5 + 0.5 * Math.min(1, Math.max(0, randomFn()));
  return Math.round(exp * factor);
}

/**
 * Client-side defense-in-depth filter mirroring RLS:
 * Only exposes assigned captain location while ride is active.
 */
export function canPassengerViewCaptainLocation(params: {
  bookingStatus: BookingStatus;
  assignedCaptainId: string | null;
  bookingId: string;
  point: CaptainLocationPoint;
}): boolean {
  if (!ACTIVE_TRACKING_STATUSES.has(params.bookingStatus)) return false;
  if (!params.assignedCaptainId) return false;
  return (
    params.point.captainId === params.assignedCaptainId &&
    params.point.bookingId === params.bookingId
  );
}
