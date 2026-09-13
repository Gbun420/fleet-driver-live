import { describe, it, expect } from 'vitest';
import { scoreAllZones } from '@/lib/engine/scoring';
import { calculateAirportPressureIndex } from '@/lib/adapters/airport';
import { calculateZoneHistoricalStats, calculateOverallPrior } from '@/lib/engine/history';
import {
  WeatherData,
  TrafficData,
  AirportData,
  EventsData,
  FlightArrival,
  Shift,
  ManualBoltHeatObservation,
} from '@/types/domain';
import { MALTA_ZONES } from '@/config/zones';

describe('Airport Pressure Index & Passenger Exit Lag', () => {
  const baseNow = new Date('2026-09-13T20:00:00Z');

  it('correctly accounts for 25-minute passenger exit lag for recently landed flights', () => {
    const flights: FlightArrival[] = [
      {
        flightNumber: 'KM101',
        origin: 'London LHR',
        scheduledArrival: '2026-09-13T19:35:00Z',
        actualArrival: '2026-09-13T19:35:00Z', // landed 25 min ago
        status: 'landed',
      },
      {
        flightNumber: 'FR202',
        origin: 'Rome FCO',
        scheduledArrival: '2026-09-13T20:15:00Z', // arriving in 15 min
        status: 'scheduled',
      },
    ];

    const result = calculateAirportPressureIndex(flights, baseNow, 25);
    expect(result.recentLandedPassengersExitingNow).toBe(1);
    expect(result.arrivalsNext30Min).toBe(1);
    expect(result.pressureIndex).toBeGreaterThan(30);
  });

  it('awards cluster bonus when multiple arrivals land in close succession', () => {
    const flights: FlightArrival[] = [
      { flightNumber: 'KM1', origin: 'Paris', scheduledArrival: '2026-09-13T20:05:00Z', status: 'scheduled' },
      { flightNumber: 'KM2', origin: 'Frankfurt', scheduledArrival: '2026-09-13T20:15:00Z', status: 'scheduled' },
      { flightNumber: 'KM3', origin: 'Munich', scheduledArrival: '2026-09-13T20:25:00Z', status: 'scheduled' },
    ];

    const result = calculateAirportPressureIndex(flights, baseNow, 25);
    expect(result.arrivalsNext30Min).toBe(3);
    // Cluster bonus added
    expect(result.pressureIndex).toBeGreaterThanOrEqual(50);
  });
});

describe('Manual Bolt Heat Observation & Expiry', () => {
  const defaultWeather: WeatherData = {
    status: 'live',
    temperatureC: 22,
    precipitationMm: 0,
    rainMm: 0,
    precipitationProbability: 10,
    weatherCode: 0,
    windSpeedKmh: 15,
    forecastNext3HoursRainMm: 0,
    fetchedAt: '2026-09-13T20:00:00Z',
    source: 'Open-Meteo',
  };

  const defaultTraffic: TrafficData = {
    status: 'live',
    zones: {} as any,
    fetchedAt: '2026-09-13T20:00:00Z',
    source: 'TrafficMalta',
  };

  const defaultAirport: AirportData = {
    status: 'live',
    arrivalsNext30Min: 0,
    arrivalsNext60Min: 0,
    arrivalsNext90Min: 0,
    recentLandedPassengersExitingNow: 0,
    pressureIndex: 0,
    flights: [],
    fetchedAt: '2026-09-13T20:00:00Z',
    source: 'MIA',
  };

  const defaultEvents: EventsData = {
    status: 'live',
    events: [],
    fetchedAt: '2026-09-13T20:00:00Z',
    source: 'VisitMalta',
  };

  it('incorporates active driver bolt heat but ignores expired heat (>15 min)', () => {
    const now = new Date('2026-09-13T20:00:00Z');

    const activeObservation: ManualBoltHeatObservation = {
      id: 'h1',
      zoneId: 'sliema-gzira',
      level: 'very_busy',
      timestamp: '2026-09-13T19:55:00Z', // 5 minutes ago -> active
    };

    const expiredObservation: ManualBoltHeatObservation = {
      id: 'h2',
      zoneId: 'valletta-floriana',
      level: 'very_busy',
      timestamp: '2026-09-13T19:35:00Z', // 25 minutes ago -> expired
    };

    const scored = scoreAllZones({
      driverLocation: MALTA_ZONES['sliema-gzira'].center,
      weather: defaultWeather,
      traffic: defaultTraffic,
      airport: defaultAirport,
      events: defaultEvents,
      boltHeatObservations: [activeObservation, expiredObservation],
      shifts: [],
      currentTime: now,
    });

    const sliema = scored.find((z) => z.zoneId === 'sliema-gzira')!;
    const valletta = scored.find((z) => z.zoneId === 'valletta-floriana')!;

    expect(sliema.components.manualBoltHeat).toBe(20);
    expect(valletta.components.manualBoltHeat).toBe(0); // expired, no points
  });

  it('severely penalizes zones with critical gridlock (>80% congestion)', () => {
    const trafficWithGridlock: TrafficData = {
      status: 'live',
      zones: {
        'msida': {
          zoneId: 'msida',
          congestionPercent: 88,
          status: 'severe_gridlock',
          reportedAt: '2026-09-13T20:00:00Z',
        },
      } as any,
      fetchedAt: '2026-09-13T20:00:00Z',
      source: 'TrafficMalta',
    };

    const scored = scoreAllZones({
      driverLocation: MALTA_ZONES['msida'].center,
      weather: defaultWeather,
      traffic: trafficWithGridlock,
      airport: defaultAirport,
      events: defaultEvents,
      boltHeatObservations: [],
      shifts: [],
      currentTime: new Date('2026-09-13T20:00:00Z'),
    });

    const msida = scored.find((z) => z.zoneId === 'msida')!;
    expect(msida.severeTrafficPenalty).toBe(-15);
    expect(msida.reasons.some((r) => r.factor === 'congestionPenalty')).toBe(true);
  });
});

describe('Historical Performance & Empirical Bayesian Shrinkage', () => {
  it('shrinks a single isolated high observation toward the Malta baseline prior', () => {
    const singleShift: Shift[] = [
      {
        id: 's1',
        startTime: new Date().toISOString(),
        onlineDurationMinutes: 60, // 1 hour
        passengerFares: 50, // very high single hour €50
        tips: 0,
        tripsCount: 2,
        primaryZoneId: 'st-julians-paceville',
      },
    ];

    const prior = calculateOverallPrior(singleShift);
    const stats = calculateZoneHistoricalStats('st-julians-paceville', singleShift, prior);

    // Raw is 50, but shrunk value should be blended down significantly toward prior
    expect(stats.rawFarePerHour).toBe(50);
    expect(stats.shrunkFarePerHour).toBeLessThan(40);
    expect(stats.confidence).toBe('low');
  });

  it('allows 15+ recorded shifts to dominate local evidence with high confidence', () => {
    const manyShifts: Shift[] = [];
    for (let i = 0; i < 15; i++) {
      manyShifts.push({
        id: `s-${i}`,
        startTime: new Date(Date.now() - i * 86400000).toISOString(),
        onlineDurationMinutes: 120, // 2 hours each
        passengerFares: 65, // ~€32.5/hr
        tips: 0,
        tripsCount: 4,
        primaryZoneId: 'sliema-gzira',
      });
    }

    const prior = calculateOverallPrior(manyShifts);
    const stats = calculateZoneHistoricalStats('sliema-gzira', manyShifts, prior);

    expect(stats.sampleCount).toBe(15);
    expect(stats.shrunkFarePerHour).toBeGreaterThan(30);
    expect(stats.confidence).toBe('high');
  });
});
