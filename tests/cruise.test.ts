import { describe, it, expect } from 'vitest';
import { calculateCruisePressureIndex } from '@/lib/adapters/cruise';
import { scoreAllZones } from '@/lib/engine/scoring';
import {
  AirportData,
  CruiseArrival,
  CruiseData,
  EventsData,
  ManualBoltHeatObservation,
  TrafficData,
  WeatherData,
} from '@/types/domain';
import { MALTA_ZONES } from '@/config/zones';

const baseWeather: WeatherData = {
  status: 'live',
  temperatureC: 24,
  precipitationMm: 0,
  rainMm: 0,
  precipitationProbability: 5,
  weatherCode: 0,
  windSpeedKmh: 10,
  forecastNext3HoursRainMm: 0,
  fetchedAt: '2026-09-13T09:00:00Z',
  source: 'Open-Meteo',
};

const baseTraffic: TrafficData = {
  status: 'unavailable',
  zones: {} as TrafficData['zones'],
  fetchedAt: '2026-09-13T09:00:00Z',
  source: 'TrafficMalta',
};

const baseAirport: AirportData = {
  status: 'unavailable',
  arrivalsNext30Min: 0,
  arrivalsNext60Min: 0,
  arrivalsNext90Min: 0,
  recentLandedPassengersExitingNow: 0,
  pressureIndex: 0,
  flights: [],
  fetchedAt: '2026-09-13T09:00:00Z',
  source: 'MIA',
};

const baseEvents: EventsData = {
  status: 'unavailable',
  events: [],
  fetchedAt: '2026-09-13T09:00:00Z',
  source: 'VisitMalta',
};

describe('Valletta Cruise Port Pressure & Scoring', () => {
  it('computes high pressure index when ships are disembarking at Pinto Wharf', () => {
    const now = new Date('2026-09-13T08:30:00Z');
    const arrivals: CruiseArrival[] = [
      {
        id: 'c1',
        vesselName: 'MSC World Europa',
        berth: 'Pinto Wharf',
        arrivalTime: '2026-09-13T08:00:00Z', // 30m ago -> disembarking peak
        departureTime: '2026-09-13T18:00:00Z',
        passengerCapacity: 5000,
        status: 'disembarking',
      },
      {
        id: 'c2',
        vesselName: 'Costa Smeralda',
        berth: 'Boiler Wharf',
        arrivalTime: '2026-09-13T10:30:00Z', // arriving in 2h
        passengerCapacity: 4000,
        status: 'scheduled',
      },
    ];

    const metrics = calculateCruisePressureIndex(arrivals, now);
    expect(metrics.disembarkingNow).toBe(1);
    expect(metrics.shipsInPortNow).toBe(1);
    expect(metrics.arrivingNext4Hours).toBe(1);
    expect(metrics.pressureIndex).toBeGreaterThanOrEqual(55);
  });

  it('boosts Valletta/Floriana, Sliema/Gzira, and Three Cities during cruise disembarkation', () => {
    const now = new Date('2026-09-13T08:30:00Z');
    const activeCruise: CruiseData = {
      status: 'live',
      shipsInPortNow: 2,
      disembarkingNow: 2,
      arrivingNext4Hours: 0,
      estimatedPassengersInWindow: 3600,
      pressureIndex: 90,
      arrivals: [],
      fetchedAt: now.toISOString(),
      source: 'Valletta Cruise Port Schedule',
    };

    const noCruise: CruiseData = {
      status: 'unavailable',
      shipsInPortNow: 0,
      disembarkingNow: 0,
      arrivingNext4Hours: 0,
      estimatedPassengersInWindow: 0,
      pressureIndex: 0,
      arrivals: [],
      fetchedAt: now.toISOString(),
      source: 'Valletta Cruise Port (Unavailable)',
    };

    const withCruise = scoreAllZones({
      driverLocation: MALTA_ZONES['valletta-floriana'].center,
      weather: baseWeather,
      traffic: baseTraffic,
      airport: baseAirport,
      cruise: activeCruise,
      events: baseEvents,
      boltHeatObservations: [],
      shifts: [],
      currentTime: now,
    });

    const withoutCruise = scoreAllZones({
      driverLocation: MALTA_ZONES['valletta-floriana'].center,
      weather: baseWeather,
      traffic: baseTraffic,
      airport: baseAirport,
      cruise: noCruise,
      events: baseEvents,
      boltHeatObservations: [],
      shifts: [],
      currentTime: now,
    });

    const vallettaWith = withCruise.find((z) => z.zoneId === 'valletta-floriana')!;
    const vallettaWithout = withoutCruise.find((z) => z.zoneId === 'valletta-floriana')!;
    const sliemaWith = withCruise.find((z) => z.zoneId === 'sliema-gzira')!;
    const threeCitiesWith = withCruise.find((z) => z.zoneId === 'three-cities')!;

    expect(vallettaWith.opportunityScore).toBeGreaterThan(vallettaWithout.opportunityScore);
    expect(vallettaWith.reasons.some((r) => r.factor === 'cruise')).toBe(true);
    expect(sliemaWith.reasons.some((r) => r.factor === 'cruise')).toBe(true);
    expect(threeCitiesWith.reasons.some((r) => r.factor === 'cruise')).toBe(true);
  });

  it('picks the latest BoltHeat observation per zone when multiple exist', () => {
    const now = new Date('2026-09-13T12:00:00Z');
    const observations: ManualBoltHeatObservation[] = [
      {
        id: 'new',
        zoneId: 'valletta-floriana',
        level: 'very_busy',
        timestamp: '2026-09-13T11:58:00Z',
      },
      {
        id: 'old',
        zoneId: 'valletta-floriana',
        level: 'normal',
        timestamp: '2026-09-13T11:50:00Z',
      },
    ];

    const scored = scoreAllZones({
      driverLocation: MALTA_ZONES['valletta-floriana'].center,
      weather: baseWeather,
      traffic: baseTraffic,
      airport: baseAirport,
      events: baseEvents,
      boltHeatObservations: observations,
      shifts: [],
      currentTime: now,
    });

    const valletta = scored.find((z) => z.zoneId === 'valletta-floriana')!;
    expect(valletta.components.manualBoltHeat).toBe(20);
  });
});
