export type ConfidenceLevel = 'low' | 'medium' | 'high';

export type SourceStatus = 'healthy' | 'stale' | 'unavailable' | 'permission_denied';

export interface SourceHealthItem {
  name: 'gps' | 'weather' | 'traffic' | 'airport' | 'cruise' | 'events' | 'driver_history' | 'bolt_heat';
  label: string;
  status: SourceStatus;
  lastSuccessfulFetch?: string; // ISO string
  lastAttemptedFetch?: string;  // ISO string
  ageSeconds?: number;
  latencyMs?: number;
  errorSummary?: string;
  isFallback?: boolean;
}

export interface Coordinates {
  lat: number;
  lng: number;
}

export type ZoneId =
  | 'airport-luqa'
  | 'valletta-floriana'
  | 'sliema-gzira'
  | 'st-julians-paceville'
  | 'msida'
  | 'marsa'
  | 'paola-south'
  | 'st-pauls-bay-bugibba'
  | 'mdina-rabat'
  | 'attard-ta-qali'
  | 'melliha'
  | 'mosta'
  | 'birkirkara'
  | 'three-cities'
  | 'marsaskala'
  | 'birzebbuga';

export interface PickupHotspot {
  id: string;
  name: string;
  lat: number;
  lng: number;
  notes?: string;
  kind?: 'airport' | 'cruise' | 'ferry' | 'nightlife' | 'transit' | 'commercial';
}

export interface ZoneDefinition {
  id: ZoneId;
  name: string;
  category: 'tourism_nightlife' | 'commercial_harbour' | 'transport_hub' | 'residential_central' | 'historic_leisure' | 'coastal_resort';
  center: Coordinates;
  radiusKm: number;
  aliases: string[];
  adjacentZoneIds: ZoneId[];
  hotspots?: PickupHotspot[];
  baseDemandPrior: {
    // 0-25 baseline demand score by day (0=Sunday to 6=Saturday) and 4-hour slots
    weekdayPriors: Record<number, Record<number, number>>;
  };
}

export type BoltHeatLevel = 'none' | 'normal' | 'busy' | 'very_busy';

export interface ManualBoltHeatObservation {
  id: string;
  zoneId: ZoneId;
  level: BoltHeatLevel;
  timestamp: string; // ISO string in Europe/Malta context
}

export interface Shift {
  id: string;
  startTime: string; // ISO string
  endTime?: string;  // ISO string
  onlineDurationMinutes: number;
  passengerFares: number;
  tips: number;
  tripsCount: number;
  primaryZoneId: ZoneId;
  notes?: string;
  weatherSummary?: string;
  eventSummary?: string;
  manualBoltHeat?: BoltHeatLevel;
}

export interface Trip {
  id: string;
  shiftId: string;
  fare: number;
  pickupTime: string;
  pickupZoneId: ZoneId;
  dropoffZoneId: ZoneId;
  endTime?: string;
  durationMinutes?: number;
  distanceKm?: number;
}

export interface DriverSettings {
  boltCommissionRate: number;      // e.g. 0.20 (20%)
  fleetSplitRate: number;          // e.g. 0.50 (50% driver / 50% fleet after Bolt)
  weeklyPassengerFareTarget: number; // e.g. 1900 (€)
  monthlyDriverPayoutGoal: number;   // e.g. 3000 (€)
  taxReservePercentage: number;     // e.g. 15 (%)
  hysteresisThresholdPoints: number;// e.g. 6 (points required to switch recommended zone)
  passengerExitLagMinutes: number;  // e.g. 25 minutes
  preferredNavigation: 'google' | 'apple' | 'waze';
}

export interface WeatherData {
  status: 'live' | 'stale' | 'unavailable';
  temperatureC: number | null;
  precipitationMm: number | null;
  rainMm: number | null;
  precipitationProbability: number | null;
  weatherCode: number | null;
  windSpeedKmh: number | null;
  forecastNext3HoursRainMm: number | null;
  fetchedAt: string;
  source: string;
}

export interface TrafficZoneData {
  zoneId: ZoneId;
  congestionPercent: number; // 0-100
  status: 'free' | 'moderate' | 'congested' | 'severe_gridlock';
  reportedAt: string;
  incidentNotes?: string;
}

export interface TrafficData {
  status: 'live' | 'stale' | 'unavailable';
  zones: Record<ZoneId, TrafficZoneData>;
  fetchedAt: string;
  source: string;
}

export interface FlightArrival {
  flightNumber: string;
  origin: string;
  scheduledArrival: string; // Europe/Malta ISO
  estimatedArrival?: string;
  actualArrival?: string;
  status: 'scheduled' | 'landed' | 'delayed' | 'cancelled' | 'active';
  delayMinutes?: number;
}

export interface AirportData {
  status: 'live' | 'scheduled' | 'stale' | 'unavailable';
  arrivalsNext30Min: number;
  arrivalsNext60Min: number;
  arrivalsNext90Min: number;
  recentLandedPassengersExitingNow: number; // calculated with exit lag
  pressureIndex: number; // 0-100
  flights: FlightArrival[];
  fetchedAt: string;
  source: string;
}

export interface MaltaEvent {
  id: string;
  title: string;
  locality: string;
  venue: string;
  category: string;
  zoneId: ZoneId;
  startDate: string; // ISO
  endDate?: string;   // ISO
  isEstimatedWindow: boolean;
  expectedDemandImpact: 'low' | 'medium' | 'high';
  sourceUrl?: string;
}

export interface EventsData {
  status: 'live' | 'stale' | 'unavailable';
  events: MaltaEvent[];
  fetchedAt: string;
  source: string;
}

export interface CruiseArrival {
  id: string;
  vesselName: string;
  cruiseLine?: string;
  berth?: string;
  arrivalTime: string; // ISO
  departureTime?: string; // ISO
  passengerCapacity?: number;
  status: 'scheduled' | 'berthed' | 'disembarking' | 'departing' | 'departed' | 'cancelled';
}

export interface CruiseData {
  status: 'live' | 'scheduled' | 'stale' | 'unavailable';
  shipsInPortNow: number;
  disembarkingNow: number;
  arrivingNext4Hours: number;
  estimatedPassengersInWindow: number;
  pressureIndex: number; // 0-100
  arrivals: CruiseArrival[];
  fetchedAt: string;
  source: string;
}

export interface RecommendationReason {
  factor: 'baseDemand' | 'history' | 'traffic' | 'weather' | 'airport' | 'cruise' | 'events' | 'boltHeat' | 'distance' | 'congestionPenalty';
  contribution: number; // positive or negative points
  text: string;
}

export interface ZoneOpportunity {
  zoneId: ZoneId;
  zoneName: string;
  category: string;
  opportunityScore: number; // 0-100
  confidence: ConfidenceLevel;
  distanceKm: number;
  estimatedTravelMinutes: number;
  trafficStatus: 'free' | 'moderate' | 'congested' | 'severe_gridlock' | 'unknown';
  reasons: RecommendationReason[];
  primaryReason: string;
  repositionPenalty: number;
  severeTrafficPenalty: number;
  components: {
    baseDemand: number;
    personalHistory: number;
    liveDemandSignals: number;
    airportEventsWeather: number;
    manualBoltHeat: number;
  };
}

export interface RecommendationResult {
  bestZone: ZoneOpportunity;
  rankedZones: ZoneOpportunity[];
  generatedAt: string;
  driverPosition: Coordinates | null;
  usingManualLocation: boolean;
  isHysteresisLocked: boolean;
  lockedZoneId?: ZoneId;
  sourceHealth: SourceHealthItem[];
}
