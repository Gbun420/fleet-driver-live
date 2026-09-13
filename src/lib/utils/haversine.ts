import { Coordinates } from '@/types/domain';

/**
 * Calculate straight-line distance in kilometres using the Haversine formula.
 */
export function calculateHaversineDistanceKm(
  coord1: Coordinates,
  coord2: Coordinates
): number {
  const R = 6371; // Earth radius in kilometres
  const dLat = ((coord2.lat - coord1.lat) * Math.PI) / 180;
  const dLon = ((coord2.lng - coord1.lng) * Math.PI) / 180;
  const lat1 = (coord1.lat * Math.PI) / 180;
  const lat2 = (coord2.lat * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;

  return Math.round(distance * 100) / 100; // 2 decimals
}

/**
 * Estimate travel time in minutes based on distance on Malta roads.
 * Malta's road network features roundabouts, urban speed limits (30-50 km/h)
 * and bypasses (60-80 km/h). Average operational repositioning speed ~30 km/h,
 * plus a small fixed startup delay (1.5 min).
 */
export function estimateTravelMinutes(
  distanceKm: number,
  trafficCongestionMultiplier: number = 1.0
): number {
  if (distanceKm <= 0.3) return 0;
  const baseMinutes = (distanceKm / 30) * 60 + 1.5;
  const total = baseMinutes * Math.max(1.0, trafficCongestionMultiplier);
  return Math.max(1, Math.round(total));
}
