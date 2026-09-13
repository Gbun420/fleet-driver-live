import { ZoneOpportunity, ZoneId } from '@/types/domain';

export interface HysteresisState {
  currentRecommendedZoneId: ZoneId | null;
  lastOpportunityScore: number;
  lockedAtTimestamp: string;
  reasonForSelection?: string;
}

export interface HysteresisResult {
  effectiveBestZone: ZoneOpportunity;
  isHysteresisActive: boolean;
  switchReason?: string;
  updatedState: HysteresisState;
}

/**
 * Applies hysteresis to recommendation ranking to prevent jitter/thrashing.
 * A challenger zone must exceed the incumbent zone by at least `thresholdPoints` (default 6)
 * to become the new primary recommendation, unless the incumbent is critically penalized.
 */
export function applyRecommendationHysteresis(
  rankedZones: ZoneOpportunity[],
  previousState: HysteresisState | null,
  thresholdPoints: number = 6
): HysteresisResult {
  if (rankedZones.length === 0) {
    throw new Error('rankedZones cannot be empty');
  }

  const rawBestZone = rankedZones[0];

  // If no previous recommendation was set, adopt the top zone immediately
  if (!previousState || !previousState.currentRecommendedZoneId) {
    return {
      effectiveBestZone: rawBestZone,
      isHysteresisActive: false,
      updatedState: {
        currentRecommendedZoneId: rawBestZone.zoneId,
        lastOpportunityScore: rawBestZone.opportunityScore,
        lockedAtTimestamp: new Date().toISOString(),
        reasonForSelection: 'Initial recommendation baseline',
      },
    };
  }

  // Find the incumbent zone in current rankings
  const incumbentZone = rankedZones.find(
    (z) => z.zoneId === previousState.currentRecommendedZoneId
  );

  // If incumbent zone no longer exists or suffers severe gridlock penalty, switch immediately
  if (!incumbentZone || incumbentZone.severeTrafficPenalty <= -10) {
    return {
      effectiveBestZone: rawBestZone,
      isHysteresisActive: false,
      switchReason: `Switched from ${incumbentZone?.zoneName || 'previous zone'} due to critical congestion penalty`,
      updatedState: {
        currentRecommendedZoneId: rawBestZone.zoneId,
        lastOpportunityScore: rawBestZone.opportunityScore,
        lockedAtTimestamp: new Date().toISOString(),
        reasonForSelection: `Significant operational improvement in ${rawBestZone.zoneName}`,
      },
    };
  }

  // Check if raw best zone is different from incumbent
  if (rawBestZone.zoneId !== incumbentZone.zoneId) {
    const scoreMargin = rawBestZone.opportunityScore - incumbentZone.opportunityScore;
    if (scoreMargin >= thresholdPoints) {
      // Challenger zone decisively beats incumbent
      return {
        effectiveBestZone: rawBestZone,
        isHysteresisActive: false,
        switchReason: `Recommendation switched to ${rawBestZone.zoneName} (+${scoreMargin} pts advantage over ${incumbentZone.zoneName})`,
        updatedState: {
          currentRecommendedZoneId: rawBestZone.zoneId,
          lastOpportunityScore: rawBestZone.opportunityScore,
          lockedAtTimestamp: new Date().toISOString(),
          reasonForSelection: `Exceeded threshold margin (+${scoreMargin} pts)`,
        },
      };
    } else {
      // Retain incumbent to prevent recommendation thrashing
      return {
        effectiveBestZone: incumbentZone,
        isHysteresisActive: true,
        switchReason: `Retaining ${incumbentZone.zoneName} for stability (${rawBestZone.zoneName} lead of +${scoreMargin} pts is below the ${thresholdPoints} pt threshold)`,
        updatedState: {
          ...previousState,
          lastOpportunityScore: incumbentZone.opportunityScore,
        },
      };
    }
  }

  // Incumbent is still the best zone
  return {
    effectiveBestZone: rawBestZone,
    isHysteresisActive: false,
    updatedState: {
      currentRecommendedZoneId: rawBestZone.zoneId,
      lastOpportunityScore: rawBestZone.opportunityScore,
      lockedAtTimestamp: previousState.lockedAtTimestamp,
      reasonForSelection: 'Continuing top operational position',
    },
  };
}
