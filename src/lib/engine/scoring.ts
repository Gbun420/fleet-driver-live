import {
  ZoneId,
  ZoneOpportunity,
  RecommendationReason,
  ConfidenceLevel,
  Coordinates,
  WeatherData,
  TrafficData,
  AirportData,
  CruiseData,
  EventsData,
  ManualBoltHeatObservation,
  Shift,
} from '@/types/domain';
import { ALL_ZONE_IDS, MALTA_ZONES } from '@/config/zones';
import { calculateHaversineDistanceKm, estimateTravelMinutes } from '@/lib/utils/haversine';
import { getMaltaTimeParts } from '@/lib/utils/time';
import { BOLT_HEAT_TTL_MS, MALTA_CENTER_COORDS } from '@/config/constants';
import { calculateOverallPrior, calculateZoneHistoricalStats } from './history';

export interface ScoringInputs {
  driverLocation: Coordinates | null;
  manualZoneId?: ZoneId;
  weather: WeatherData;
  traffic: TrafficData;
  airport: AirportData;
  cruise?: CruiseData;
  events: EventsData;
  boltHeatObservations: ManualBoltHeatObservation[];
  shifts: Shift[];
  currentTime?: Date;
}

/**
 * Calculates deterministic opportunity scores (0-100) and structured factor explanations
 * across all supported Malta operating zones.
 */
export function scoreAllZones(inputs: ScoringInputs): ZoneOpportunity[] {
  const now = inputs.currentTime || new Date();
  const timeParts = getMaltaTimeParts(now);
  const hour = timeParts.hour;
  const dayOfWeek = timeParts.dayOfWeek;
  const nowMs = now.getTime();

  // Find 4-hour slot index (0, 4, 8, 12, 16, 20)
  const slotHour = Math.floor(hour / 4) * 4;

  const referenceCoords = inputs.driverLocation || (
    inputs.manualZoneId ? MALTA_ZONES[inputs.manualZoneId]?.center : MALTA_CENTER_COORDS
  );

  const overallPrior = calculateOverallPrior(inputs.shifts);

  // Filter active valid Bolt heat observations (not expired), keeping latest per zone
  const activeBoltHeatMap: Partial<Record<ZoneId, ManualBoltHeatObservation>> = {};
  for (const obs of inputs.boltHeatObservations) {
    const obsTime = new Date(obs.timestamp).getTime();
    if (!isNaN(obsTime) && nowMs - obsTime <= BOLT_HEAT_TTL_MS) {
      const existing = activeBoltHeatMap[obs.zoneId];
      if (!existing || obsTime > new Date(existing.timestamp).getTime()) {
        activeBoltHeatMap[obs.zoneId] = obs;
      }
    }
  }

  const results: ZoneOpportunity[] = [];

  for (const zoneId of ALL_ZONE_IDS) {
    const zoneDef = MALTA_ZONES[zoneId];
    const reasons: RecommendationReason[] = [];

    // 1. Base Demand Prior (0 - 25)
    const dayPriors = zoneDef.baseDemandPrior.weekdayPriors[dayOfWeek] || {};
    const baseDemand = dayPriors[slotHour] ?? 14;
    reasons.push({
      factor: 'baseDemand',
      contribution: baseDemand,
      text: `${zoneDef.name} ${getDayTimeLabel(dayOfWeek, hour)} baseline demand`,
    });

    // 2. Personal History (0 - 25)
    const historyStats = calculateZoneHistoricalStats(zoneId, inputs.shifts, overallPrior, dayOfWeek, hour);
    const personalHistoryScore = historyStats.performanceScore;
    if (historyStats.sampleCount > 0) {
      const diffPercent = Math.round(((historyStats.shrunkFarePerHour - overallPrior.overallMeanFarePerHour) / overallPrior.overallMeanFarePerHour) * 100);
      reasons.push({
        factor: 'history',
        contribution: Math.round(personalHistoryScore),
        text: diffPercent >= 0
          ? `Your historical fare/hr is +${diffPercent}% above Malta average here`
          : `Your historical fare/hr is ${diffPercent}% below average here`,
      });
    }

    // 3. Live Demand Signals & Traffic (0 - 20)
    let liveTrafficScore = 10;
    let severeTrafficPenalty = 0;
    const zoneTraffic = inputs.traffic.zones?.[zoneId];
    const trafficStatus = zoneTraffic?.status || (inputs.traffic.status === 'unavailable' ? 'unknown' : 'free');

    if (zoneTraffic && inputs.traffic.status !== 'unavailable') {
      const congestion = zoneTraffic.congestionPercent;
      if (congestion >= 80) {
        // Severe gridlock strongly penalizes expected earnings per hour
        severeTrafficPenalty = -15;
        liveTrafficScore = 2;
        reasons.push({
          factor: 'congestionPenalty',
          contribution: -15,
          text: `Severe gridlock (${congestion}%) severely reduces passenger turnaround and trip pace`,
        });
      } else if (congestion >= 55) {
        // High traffic: strong demand but throughput reduced
        liveTrafficScore = 12;
        severeTrafficPenalty = -5;
        reasons.push({
          factor: 'traffic',
          contribution: 7,
          text: `Heavy traffic indicates high local passenger movement`,
        });
      } else if (congestion >= 25) {
        // Moderate traffic: healthy optimal operational activity
        liveTrafficScore = 16;
        reasons.push({
          factor: 'traffic',
          contribution: 16,
          text: `Moderate traffic flow with good operational throughput`,
        });
      } else {
        // Free flow / low activity
        liveTrafficScore = 8;
      }
    }

    // 4. Airport, Events, and Weather (0 - 20)
    let externalContextScore = 0;

    // Weather impact
    const rain = inputs.weather.rainMm ?? 0;
    const prob = inputs.weather.precipitationProbability ?? 0;
    if (inputs.weather.status !== 'unavailable') {
      if (rain > 2.0 || prob > 70) {
        externalContextScore += 8;
        reasons.push({
          factor: 'weather',
          contribution: 8,
          text: `Active rain increases ride demand across commercial/harbour areas`,
        });
      } else if (rain > 0.2 || prob > 40) {
        externalContextScore += 4;
        reasons.push({
          factor: 'weather',
          contribution: 4,
          text: `Scattered showers boosting passenger app requests`,
        });
      }
    }

    // Airport pressure impact (especially for Airport / Luqa and adjacent south zones)
    if (inputs.airport.status !== 'unavailable') {
      if (zoneId === 'airport-luqa') {
        const airportContrib = Math.round((inputs.airport.pressureIndex / 100) * 14);
        externalContextScore += airportContrib;
        if (inputs.airport.pressureIndex >= 30) {
          reasons.push({
            factor: 'airport',
            contribution: airportContrib,
            text: `${inputs.airport.arrivalsNext60Min} arrivals in next hour; ${inputs.airport.recentLandedPassengersExitingNow} flight(s) exiting terminals`,
          });
        }
      } else if (zoneDef.adjacentZoneIds.includes('airport-luqa') && inputs.airport.pressureIndex >= 50) {
        externalContextScore += 4;
      }
    }

    // Cruise liner berthing / disembarkation impact (Valletta Waterfront / Floriana / Sliema / Three Cities)
    if (inputs.cruise && inputs.cruise.status !== 'unavailable' && inputs.cruise.pressureIndex > 0) {
      const cruisePressure = inputs.cruise.pressureIndex;
      if (zoneId === 'valletta-floriana') {
        const cruiseContrib = Math.max(2, Math.round((cruisePressure / 100) * 16));
        externalContextScore += cruiseContrib;
        reasons.push({
          factor: 'cruise',
          contribution: cruiseContrib,
          text:
            inputs.cruise.disembarkingNow > 0
              ? `${inputs.cruise.disembarkingNow} cruise ship(s) disembarking at Valletta Waterfront`
              : `${inputs.cruise.shipsInPortNow} cruise ship(s) in Grand Harbour (${inputs.cruise.arrivingNext4Hours} arriving soon)`,
        });
      } else if (zoneId === 'sliema-gzira' && cruisePressure >= 25) {
        const cruiseContrib = Math.max(1, Math.round((cruisePressure / 100) * 8));
        externalContextScore += cruiseContrib;
        reasons.push({
          factor: 'cruise',
          contribution: cruiseContrib,
          text: 'Cruise passenger ferry & harbour excursion overflow',
        });
      } else if (zoneId === 'three-cities' && cruisePressure >= 35) {
        const cruiseContrib = Math.max(1, Math.round((cruisePressure / 100) * 6));
        externalContextScore += cruiseContrib;
        reasons.push({
          factor: 'cruise',
          contribution: cruiseContrib,
          text: 'Grand Harbour cruise traffic boosting Three Cities rides',
        });
      }
    }

    // Events impact
    if (inputs.events.status !== 'unavailable' && inputs.events.events.length > 0) {
      const zoneEvents = inputs.events.events.filter((e) => e.zoneId === zoneId);
      if (zoneEvents.length > 0) {
        const topEvent = zoneEvents[0];
        const eventScore = topEvent.expectedDemandImpact === 'high' ? 10 : 6;
        externalContextScore += eventScore;
        reasons.push({
          factor: 'events',
          contribution: eventScore,
          text: `Nearby event: "${topEvent.title}" at ${topEvent.venue}`,
        });
      }
    }
    externalContextScore = Math.min(22, externalContextScore);

    // 5. Manual Bolt Heat (0 - 20)
    let manualBoltHeatScore = 0;
    const activeBoltHeat = activeBoltHeatMap[zoneId];
    if (activeBoltHeat) {
      if (activeBoltHeat.level === 'very_busy') manualBoltHeatScore = 20;
      else if (activeBoltHeat.level === 'busy') manualBoltHeatScore = 14;
      else if (activeBoltHeat.level === 'normal') manualBoltHeatScore = 6;
      else if (activeBoltHeat.level === 'none') manualBoltHeatScore = 0;

      if (manualBoltHeatScore > 0) {
        reasons.push({
          factor: 'boltHeat',
          contribution: manualBoltHeatScore,
          text: `Driver reported "${activeBoltHeat.level.replace('_', ' ').toUpperCase()}" Bolt heat recently`,
        });
      }
    }

    // 6. Distance / Repositioning Penalty (0 to -20)
    const distanceKm = calculateHaversineDistanceKm(referenceCoords, zoneDef.center);
    const estimatedMinutes = estimateTravelMinutes(
      distanceKm,
      trafficStatus === 'severe_gridlock' ? 1.8 : trafficStatus === 'congested' ? 1.4 : 1.0
    );

    // Reposition penalty: ~1.2 points per km away, max -20
    let repositionPenalty = 0;
    if (distanceKm > 1.5) {
      repositionPenalty = -Math.min(20, Math.round((distanceKm - 1.5) * 1.3));
      reasons.push({
        factor: 'distance',
        contribution: repositionPenalty,
        text: `${distanceKm.toFixed(1)} km away (~${estimatedMinutes} min travel time)`,
      });
    }

    // Compute raw composite sum
    const rawTotal =
      baseDemand +
      personalHistoryScore +
      liveTrafficScore +
      externalContextScore +
      manualBoltHeatScore +
      repositionPenalty +
      severeTrafficPenalty;

    // Normalise to 0-100
    const opportunityScore = Math.max(5, Math.min(100, Math.round(rawTotal)));

    // Confidence model calculation based on available sources & driver history
    let confidenceScore = 0;
    if (inputs.driverLocation) confidenceScore += 25;
    if (inputs.weather.status === 'live') confidenceScore += 15;
    if (inputs.traffic.status === 'live') confidenceScore += 20;
    if (inputs.airport.status === 'live' || inputs.airport.status === 'scheduled') confidenceScore += 15;
    if (inputs.cruise && (inputs.cruise.status === 'live' || inputs.cruise.status === 'scheduled')) confidenceScore += 10;
    if (inputs.events.status === 'live') confidenceScore += 10;
    if (historyStats.confidence === 'high') confidenceScore += 20;
    else if (historyStats.confidence === 'medium') confidenceScore += 12;
    else confidenceScore += 5;
    if (activeBoltHeat) confidenceScore += 10;

    let confidence: ConfidenceLevel = 'low';
    if (confidenceScore >= 65) confidence = 'high';
    else if (confidenceScore >= 40) confidence = 'medium';

    // Formulate primary reason from highest positive contribution
    const positiveReasons = reasons.filter((r) => r.contribution > 0);
    positiveReasons.sort((a, b) => b.contribution - a.contribution);
    const primaryReason = positiveReasons[0]?.text || `${zoneDef.name} baseline operating demand`;

    results.push({
      zoneId,
      zoneName: zoneDef.name,
      category: zoneDef.category,
      opportunityScore,
      confidence,
      distanceKm,
      estimatedTravelMinutes: estimatedMinutes,
      trafficStatus,
      reasons,
      primaryReason,
      repositionPenalty,
      severeTrafficPenalty,
      components: {
        baseDemand,
        personalHistory: Math.round(personalHistoryScore),
        liveDemandSignals: liveTrafficScore,
        airportEventsWeather: externalContextScore,
        manualBoltHeat: manualBoltHeatScore,
      },
    });
  }

  // Sort descending by opportunity score, with nearer distance as tie breaker
  results.sort((a, b) => {
    if (b.opportunityScore !== a.opportunityScore) {
      return b.opportunityScore - a.opportunityScore;
    }
    return a.distanceKm - b.distanceKm;
  });

  return results;
}

function getDayTimeLabel(dayOfWeek: number, hour: number): string {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayName = days[dayOfWeek] || '';
  let timeOfDay = 'morning';
  if (hour >= 20 || hour < 4) timeOfDay = 'night / late evening';
  else if (hour >= 16) timeOfDay = 'evening peak';
  else if (hour >= 12) timeOfDay = 'afternoon';
  return `${dayName} ${timeOfDay}`;
}
