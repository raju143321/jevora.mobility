import { getEnvConfig } from '../config/env';
import type { LatLng } from '../types/domain';

export interface RoadRouteResult {
  distanceMeters: number;
  durationSeconds: number;
  geometry: LatLng[];
  source: string;
}

export interface PlaceSuggestion {
  displayName: string;
  lat: number;
  lng: number;
}

/**
 * Computes actual road route & distance using OSRM (never straight-line distance).
 * Throws an explicit error if the routing provider is unreachable or returns no road route.
 */
export async function fetchRoadRoute(pickup: LatLng, dropoff: LatLng): Promise<RoadRouteResult> {
  const { osrmBaseUrl } = getEnvConfig();
  const url = `${osrmBaseUrl}/route/v1/driving/${pickup.lng},${pickup.lat};${dropoff.lng},${dropoff.lat}?overview=full&geometries=geojson`;

  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Routing service error (HTTP ${response.status}).`);
  }

  const data = (await response.json()) as {
    code?: string;
    routes?: Array<{
      distance: number;
      duration: number;
      geometry?: { coordinates: [number, number][] };
    }>;
  };

  const route = data.routes?.[0];
  if (!route || !Number.isFinite(route.distance) || route.distance <= 0) {
    throw new Error('No drivable road route found between selected pickup and destination.');
  }

  const geometry: LatLng[] =
    route.geometry?.coordinates.map(([lng, lat]) => ({ lat, lng })) ?? [pickup, dropoff];

  return {
    distanceMeters: Math.round(route.distance),
    durationSeconds: Math.round(route.duration),
    geometry,
    source: 'osrm',
  };
}

/**
 * Searches real places in Andhra Pradesh via Nominatim OpenStreetMap geocoder.
 */
export async function searchAndhraPradeshPlaces(query: string): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];

  const { nominatimBaseUrl } = getEnvConfig();
  const params = new URLSearchParams({
    q: `${trimmed}, Andhra Pradesh, India`,
    format: 'jsonv2',
    limit: '6',
    countrycodes: 'in',
  });

  const response = await fetch(`${nominatimBaseUrl}/search?${params.toString()}`, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`Geocoding service unavailable (HTTP ${response.status}).`);
  }

  const rows = (await response.json()) as Array<{
    display_name: string;
    lat: string;
    lon: string;
  }>;

  return rows.map((row) => ({
    displayName: row.display_name,
    lat: Number.parseFloat(row.lat),
    lng: Number.parseFloat(row.lon),
  }));
}

export async function reverseGeocode(point: LatLng): Promise<string> {
  const { nominatimBaseUrl } = getEnvConfig();
  const params = new URLSearchParams({
    lat: point.lat.toString(),
    lon: point.lng.toString(),
    format: 'jsonv2',
  });
  try {
    const response = await fetch(`${nominatimBaseUrl}/reverse?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
    const data = (await response.json()) as { display_name?: string };
    return data.display_name || `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
  } catch {
    return `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
  }
}
