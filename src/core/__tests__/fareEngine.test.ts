import { describe, expect, it } from 'vitest';
import {
  buildUnavailableBenchmark,
  calculateFareBreakdown,
  verifyServerFareIntegrity,
} from '../fareEngine';
import type { FareConfig, ServiceArea } from '../../types/domain';

const vijayawada: ServiceArea = {
  id: 'area-vja',
  name: 'Vijayawada Metro Zone',
  city: 'Vijayawada',
  state: 'Andhra Pradesh',
  centerLat: 16.5062,
  centerLng: 80.648,
  radiusKm: 22,
  minLegalBaseFarePaise: 3000,
  minLegalPerKmPaise: 1400,
  isActive: true,
};

const fareConfig: FareConfig = {
  id: 'cfg-vja',
  serviceAreaId: 'area-vja',
  vehicleCategory: 'AUTO',
  baseFarePaise: 3500, // ₹35 for first 1.5 km
  baseDistanceM: 1500,
  perKmPaise: 1500, // ₹15/km thereafter
  waitingChargePerMinPaise: 100, // ₹1/min
  freeWaitingMins: 3,
  taxRateBps: 500, // 5%
  legalMinFarePaise: 3500,
  surgeEnabled: false,
  surgeMultiplierBps: 10000,
  isActive: true,
};

describe('Server-side Fare Calculation Engine', () => {
  it('computes transparent fare using road distance and enforces ₹0 commission', () => {
    const breakdown = calculateFareBreakdown({
      serviceArea: vijayawada,
      fareConfig,
      pickup: { lat: 16.5062, lng: 80.648 },
      dropoff: { lat: 16.5262, lng: 80.668 },
      roadDistanceMeters: 5500, // 4 km billable beyond 1.5 km
      estimatedDurationSeconds: 900,
      waitingMins: 5, // 2 mins billable beyond 3 free mins
      tollsPaise: 0,
    });

    // Base 3500 + Distance (4 * 1500 = 6000) + Wait (2 * 100 = 200) = 9700 subtotal
    // Tax 5% of 9700 = 485 -> Total = 10185 paise (₹101.85)
    expect(breakdown.baseFarePaise).toBe(3500);
    expect(breakdown.distanceFarePaise).toBe(6000);
    expect(breakdown.waitingFarePaise).toBe(200);
    expect(breakdown.taxPaise).toBe(485);
    expect(breakdown.totalFarePaise).toBe(10185);
    expect(breakdown.captainPayoutPaise).toBe(10185);
    expect(breakdown.platformCommissionPaise).toBe(0);
  });

  it('enforces legal minimum fare floor for short trips', () => {
    const breakdown = calculateFareBreakdown({
      serviceArea: vijayawada,
      fareConfig: { ...fareConfig, baseFarePaise: 3000, legalMinFarePaise: 4000 },
      pickup: { lat: 16.5062, lng: 80.648 },
      dropoff: { lat: 16.51, lng: 80.65 },
      roadDistanceMeters: 800,
      estimatedDurationSeconds: 180,
    });

    expect(breakdown.totalFarePaise).toBe(4000);
    expect(breakdown.guardrailNote).toBe('LEGAL_FLOOR_APPLIED');
    expect(breakdown.captainPayoutPaise).toBe(4000);
    expect(breakdown.platformCommissionPaise).toBe(0);
  });

  it('rejects tampered frontend fare amounts', () => {
    const serverBreakdown = calculateFareBreakdown({
      serviceArea: vijayawada,
      fareConfig,
      pickup: { lat: 16.5062, lng: 80.648 },
      dropoff: { lat: 16.5262, lng: 80.668 },
      roadDistanceMeters: 3500,
      estimatedDurationSeconds: 600,
    });

    expect(verifyServerFareIntegrity(serverBreakdown.totalFarePaise, serverBreakdown)).toBe(true);
    expect(verifyServerFareIntegrity(serverBreakdown.totalFarePaise - 500, serverBreakdown)).toBe(false);
  });

  it('rejects zero road distance and out-of-area routes', () => {
    expect(() =>
      calculateFareBreakdown({
        serviceArea: vijayawada,
        fareConfig,
        pickup: { lat: 16.5062, lng: 80.648 },
        dropoff: { lat: 16.5262, lng: 80.668 },
        roadDistanceMeters: 0,
        estimatedDurationSeconds: 300,
      })
    ).toThrow('INVALID_ROAD_DISTANCE');

    expect(() =>
      calculateFareBreakdown({
        serviceArea: vijayawada,
        fareConfig,
        pickup: { lat: 16.5062, lng: 80.648 },
        dropoff: { lat: 17.6868, lng: 83.2185 }, // Visakhapatnam (outside Vijayawada geofence)
        roadDistanceMeters: 350000,
        estimatedDurationSeconds: 20000,
      })
    ).toThrow('ROUTE_OUTSIDE_SERVICE_AREA');
  });

  it('marks competitor benchmark unavailable when no licensed API is configured', () => {
    const bench = buildUnavailableBenchmark();
    expect(bench.available).toBe(false);
    expect(bench.sourceType).toBe('UNAVAILABLE');
    expect(bench.quotes).toHaveLength(0);
  });
});
