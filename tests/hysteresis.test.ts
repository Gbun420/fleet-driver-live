import { describe, it, expect } from 'vitest';
import { applyRecommendationHysteresis, HysteresisState } from '@/lib/engine/hysteresis';
import { ZoneOpportunity } from '@/types/domain';

describe('Recommendation Stability & Hysteresis Filter', () => {
  const mockRankedZones = (
    sliemaScore: number,
    vallettaScore: number,
    sliemaSeverePenalty: number = 0
  ): ZoneOpportunity[] => [
    {
      zoneId: 'valletta-floriana',
      zoneName: 'Valletta / Floriana',
      category: 'historic_leisure',
      opportunityScore: vallettaScore,
      confidence: 'high',
      distanceKm: 2.0,
      estimatedTravelMinutes: 6,
      trafficStatus: 'free',
      reasons: [],
      primaryReason: 'Valletta baseline',
      repositionPenalty: 0,
      severeTrafficPenalty: 0,
      components: { baseDemand: 20, personalHistory: 15, liveDemandSignals: 10, airportEventsWeather: 5, manualBoltHeat: 0 },
    },
    {
      zoneId: 'sliema-gzira',
      zoneName: 'Sliema / Gżira',
      category: 'commercial_harbour',
      opportunityScore: sliemaScore,
      confidence: 'high',
      distanceKm: 1.0,
      estimatedTravelMinutes: 3,
      trafficStatus: sliemaSeverePenalty < -10 ? 'severe_gridlock' : 'moderate',
      reasons: [],
      primaryReason: 'Sliema baseline',
      repositionPenalty: 0,
      severeTrafficPenalty: sliemaSeverePenalty,
      components: { baseDemand: 18, personalHistory: 15, liveDemandSignals: 12, airportEventsWeather: 5, manualBoltHeat: 0 },
    },
  ];

  it('retains incumbent zone when challenger leads by less than hysteresis threshold (e.g. +3 pts < 6 threshold)', () => {
    // Incumbent is Sliema (score 75). Valletta scores 78 (+3 lead).
    const previousState: HysteresisState = {
      currentRecommendedZoneId: 'sliema-gzira',
      lastOpportunityScore: 75,
      lockedAtTimestamp: '2026-09-13T20:00:00Z',
    };

    const zones = mockRankedZones(75, 78);
    const result = applyRecommendationHysteresis(zones, previousState, 6);

    // Should retain Sliema to prevent rapid flipping
    expect(result.effectiveBestZone.zoneId).toBe('sliema-gzira');
    expect(result.isHysteresisActive).toBe(true);
  });

  it('switches to challenger zone when score margin exceeds threshold (e.g. +8 pts >= 6 threshold)', () => {
    // Incumbent is Sliema (score 70). Valletta scores 79 (+9 lead).
    const previousState: HysteresisState = {
      currentRecommendedZoneId: 'sliema-gzira',
      lastOpportunityScore: 70,
      lockedAtTimestamp: '2026-09-13T20:00:00Z',
    };

    const zones = mockRankedZones(70, 79);
    const result = applyRecommendationHysteresis(zones, previousState, 6);

    expect(result.effectiveBestZone.zoneId).toBe('valletta-floriana');
    expect(result.isHysteresisActive).toBe(false);
    expect(result.switchReason).toContain('Valletta / Floriana');
  });

  it('immediately switches away from incumbent if incumbent suffers severe gridlock', () => {
    const previousState: HysteresisState = {
      currentRecommendedZoneId: 'sliema-gzira',
      lastOpportunityScore: 75,
      lockedAtTimestamp: '2026-09-13T20:00:00Z',
    };

    // Sliema has -15 severe traffic penalty
    const zones = mockRankedZones(65, 68, -15);
    const result = applyRecommendationHysteresis(zones, previousState, 6);

    expect(result.effectiveBestZone.zoneId).toBe('valletta-floriana');
    expect(result.switchReason).toContain('critical congestion penalty');
  });
});
