import type {
  CompetitorBenchmarkResult,
  FareBreakdown,
  FareCalculationInput,
  LatLng,
} from '../types/domain';

const EARTH_RADIUS_M = 6_371_000;

export function haversineMeters(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

export function isWithinServiceArea(point: LatLng, area: { centerLat: number; centerLng: number; radiusKm: number }): boolean {
  const distanceM = haversineMeters(point, { lat: area.centerLat, lng: area.centerLng });
  return distanceM <= area.radiusKm * 1000;
}

/**
 * Authoritative deterministic fare calculation mirrored with PostgreSQL `calculate_server_fare`.
 * Enforces:
 * - Real road distance > 0 (never straight-line distance)
 * - Transparent breakdown (base, distance, waiting, tolls, surge if enabled, tax)
 * - Legal minimum fare floor (never undercuts regulated AP minimum)
 * - Zero per-ride commission invariant: captainPayoutPaise === totalFarePaise, platformCommissionPaise === 0
 */
export function calculateFareBreakdown(input: FareCalculationInput): FareBreakdown {
  const {
    serviceArea,
    fareConfig,
    pickup,
    dropoff,
    roadDistanceMeters,
    estimatedDurationSeconds,
    waitingMins = 0,
    tollsPaise = 0,
    routeSource = 'osrm',
  } = input;

  if (!serviceArea.isActive) {
    throw new Error('SERVICE_AREA_NOT_SUPPORTED');
  }
  if (!fareConfig.isActive || fareConfig.serviceAreaId !== serviceArea.id) {
    throw new Error('FARE_CONFIG_MISMATCH');
  }
  if (!Number.isFinite(roadDistanceMeters) || roadDistanceMeters <= 0) {
    throw new Error('INVALID_ROAD_DISTANCE');
  }
  if (!Number.isFinite(estimatedDurationSeconds) || estimatedDurationSeconds <= 0) {
    throw new Error('INVALID_DURATION');
  }
  if (!isWithinServiceArea(pickup, serviceArea) || !isWithinServiceArea(dropoff, serviceArea)) {
    throw new Error('ROUTE_OUTSIDE_SERVICE_AREA');
  }

  const billableDistanceM = Math.max(0, Math.round(roadDistanceMeters) - fareConfig.baseDistanceM);
  const effectivePerKmPaise = Math.max(fareConfig.perKmPaise, serviceArea.minLegalPerKmPaise);
  const effectiveBaseFarePaise = Math.max(fareConfig.baseFarePaise, serviceArea.minLegalBaseFarePaise);

  const distanceFarePaise = Math.round((billableDistanceM / 1000) * effectivePerKmPaise);
  const billableWaitMins = Math.max(0, Math.floor(waitingMins) - fareConfig.freeWaitingMins);
  const waitingFarePaise = billableWaitMins * fareConfig.waitingChargePerMinPaise;
  const safeTollsPaise = Math.max(0, Math.round(tollsPaise));

  const subtotalPaise = effectiveBaseFarePaise + distanceFarePaise + waitingFarePaise + safeTollsPaise;

  let surgePaise = 0;
  let guardrailNote = 'STANDARD_TARIFF';
  if (fareConfig.surgeEnabled && fareConfig.surgeMultiplierBps > 10000) {
    surgePaise = Math.round(subtotalPaise * ((fareConfig.surgeMultiplierBps - 10000) / 10000));
    guardrailNote = fareConfig.surgeDisclosure || 'CONFIGURED_SURGE_APPLIED';
  }

  const taxPaise = Math.round((subtotalPaise + surgePaise) * (fareConfig.taxRateBps / 10000));
  let totalFarePaise = subtotalPaise + surgePaise + taxPaise;

  const legalFloor = Math.max(fareConfig.legalMinFarePaise, serviceArea.minLegalBaseFarePaise);
  if (totalFarePaise < legalFloor) {
    totalFarePaise = legalFloor;
    guardrailNote = 'LEGAL_FLOOR_APPLIED';
  }

  return {
    baseFarePaise: effectiveBaseFarePaise,
    distanceFarePaise,
    waitingFarePaise,
    tollsPaise: safeTollsPaise,
    surgePaise,
    taxPaise,
    totalFarePaise,
    captainPayoutPaise: totalFarePaise,
    platformCommissionPaise: 0,
    roadDistanceMeters: Math.round(roadDistanceMeters),
    estimatedDurationSeconds: Math.round(estimatedDurationSeconds),
    guardrailNote,
    routeSource,
  };
}

/**
 * Rejects tampered client fare totals if outside integer tolerance (0 paise).
 */
export function verifyServerFareIntegrity(submittedTotalPaise: number, serverBreakdown: FareBreakdown): boolean {
  return Number.isInteger(submittedTotalPaise) && submittedTotalPaise === serverBreakdown.totalFarePaise;
}

/**
 * Authorized competitor benchmark interface.
 * Never fabricates or scrapes quotes; returns explicit UNAVAILABLE when no licensed feed exists.
 */
export function buildUnavailableBenchmark(reason = 'No authorized or licensed competitor feed configured'): CompetitorBenchmarkResult {
  return {
    available: false,
    sourceType: 'UNAVAILABLE',
    reason,
    quotes: [],
  };
}
