import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { LatLng } from '../types/domain';

interface JevoraMapProps {
  center: LatLng;
  pickup?: LatLng | null;
  dropoff?: LatLng | null;
  captainLocation?: LatLng | null;
  routeGeometry?: LatLng[];
  onMapClick?: (point: LatLng) => void;
  heightClassName?: string;
}

const DEFAULT_AP_CENTER: LatLng = { lat: 16.5062, lng: 80.648 }; // Vijayawada, Andhra Pradesh

export function JevoraMap({
  center = DEFAULT_AP_CENTER,
  pickup,
  dropoff,
  captainLocation,
  routeGeometry = [],
  onMapClick,
  heightClassName = 'h-80 sm:h-[420px]',
}: JevoraMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !onMapClick) return;
    const handler = (e: L.LeafletMouseEvent) => {
      onMapClick({ lat: e.latlng.lat, lng: e.latlng.lng });
    };
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [onMapClick]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    if (pickup) {
      L.circleMarker([pickup.lat, pickup.lng], {
        radius: 9,
        color: '#0A1628',
        weight: 3,
        fillColor: '#C6F135',
        fillOpacity: 1,
      })
        .bindTooltip('Pickup', { direction: 'top' })
        .addTo(group);
      boundsPoints.push([pickup.lat, pickup.lng]);
    }

    if (dropoff) {
      L.circleMarker([dropoff.lat, dropoff.lng], {
        radius: 9,
        color: '#FAF9F6',
        weight: 3,
        fillColor: '#0A1628',
        fillOpacity: 1,
      })
        .bindTooltip('Destination', { direction: 'top' })
        .addTo(group);
      boundsPoints.push([dropoff.lat, dropoff.lng]);
    }

    if (captainLocation) {
      L.circleMarker([captainLocation.lat, captainLocation.lng], {
        radius: 10,
        color: '#0A1628',
        weight: 3,
        fillColor: '#22C55E',
        fillOpacity: 1,
      })
        .bindTooltip('Assigned Auto Captain', { permanent: true, direction: 'top' })
        .addTo(group);
      boundsPoints.push([captainLocation.lat, captainLocation.lng]);
    }

    if (routeGeometry.length >= 2) {
      const latLngs = routeGeometry.map((p) => [p.lat, p.lng] as L.LatLngTuple);
      L.polyline(latLngs, {
        color: '#0A1628',
        weight: 5,
        opacity: 0.9,
      }).addTo(group);
      boundsPoints.push(...latLngs);
    }

    if (boundsPoints.length >= 2) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36] });
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 14);
    } else {
      map.setView([center.lat, center.lng], 13);
    }
  }, [center, pickup, dropoff, captainLocation, routeGeometry]);

  return (
    <div
      ref={containerRef}
      aria-label="JEVORA interactive ride map"
      className={`w-full overflow-hidden rounded-2xl border border-warm-200 bg-navy-900/5 ${heightClassName}`}
    />
  );
}
