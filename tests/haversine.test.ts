import { describe, it, expect } from 'vitest';
import { calculateHaversineDistanceKm, estimateTravelMinutes } from '@/lib/utils/haversine';
import { MALTA_ZONES } from '@/config/zones';

describe('Geographic Repositioning & Haversine Distance', () => {
  it('calculates distance between Valletta and Sliema accurately (~1.5-2.0 km)', () => {
    const valletta = MALTA_ZONES['valletta-floriana'].center;
    const sliema = MALTA_ZONES['sliema-gzira'].center;

    const distance = calculateHaversineDistanceKm(valletta, sliema);
    expect(distance).toBeGreaterThan(1.2);
    expect(distance).toBeLessThan(2.2);
  });

  it('calculates distance from Airport to St Julian’s (~8-10 km)', () => {
    const airport = MALTA_ZONES['airport-luqa'].center;
    const stJulians = MALTA_ZONES['st-julians-paceville'].center;

    const distance = calculateHaversineDistanceKm(airport, stJulians);
    expect(distance).toBeGreaterThan(7.0);
    expect(distance).toBeLessThan(11.0);
  });

  it('estimates travel time accounting for distance and traffic congestion multipliers', () => {
    const dist = 5.0; // 5 km
    const normalTime = estimateTravelMinutes(dist, 1.0); // 5/30 * 60 + 1.5 = 11.5 -> 12 min
    const congestedTime = estimateTravelMinutes(dist, 1.5); // ~17 min

    expect(normalTime).toBe(12);
    expect(congestedTime).toBeGreaterThan(normalTime);
  });

  it('returns 0 travel minutes when already inside the zone (<0.3 km)', () => {
    expect(estimateTravelMinutes(0.1, 1.0)).toBe(0);
  });
});
