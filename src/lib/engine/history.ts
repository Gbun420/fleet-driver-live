import { Shift, ZoneId, ConfidenceLevel } from '@/types/domain';
import { getMaltaTimeParts } from '@/lib/utils/time';

export interface HistoricalZoneStats {
  zoneId: ZoneId;
  sampleCount: number;
  totalOnlineMinutes: number;
  totalPassengerFares: number;
  rawFarePerHour: number;
  shrunkFarePerHour: number;
  performanceScore: number; // 0-25 score for the recommendation engine
  confidence: ConfidenceLevel;
}

export interface OverallHistoricalPrior {
  overallMeanFarePerHour: number;
  totalRecordedShifts: number;
}

/**
 * Computes baseline global mean from past driver shifts.
 * Default Malta prior is ~€20/hr passenger fares if driver has 0 shifts recorded.
 */
export function calculateOverallPrior(shifts: Shift[]): OverallHistoricalPrior {
  if (shifts.length === 0) {
    return {
      overallMeanFarePerHour: 22.0, // Malta fleet baseline prior
      totalRecordedShifts: 0,
    };
  }

  let totalFares = 0;
  let totalHours = 0;

  for (const shift of shifts) {
    const hours = shift.onlineDurationMinutes / 60;
    if (hours > 0.1) {
      totalFares += shift.passengerFares;
      totalHours += hours;
    }
  }

  const sampleMean = totalHours > 0 ? totalFares / totalHours : 22.0;
  // Blend global shift history with Malta fleet prior (22.0) until at least 10 hours recorded
  const blendWeight = Math.min(1.0, totalHours / 10.0);
  const overallMean = blendWeight * sampleMean + (1 - blendWeight) * 22.0;

  return {
    overallMeanFarePerHour: Math.max(10, Math.min(60, overallMean)),
    totalRecordedShifts: shifts.length,
  };
}

/**
 * Applies empirical Bayes shrinkage to blend small sample zone performance
 * with the driver's overall Malta prior.
 *
 * Formula:
 * weight = n / (n + m)
 * where n is effective sample weight (with recency decay) and m is the shrinkage parameter (m=5).
 * shrunkMean = weight * sampleMean + (1 - weight) * priorMean
 */
export function calculateZoneHistoricalStats(
  zoneId: ZoneId,
  shifts: Shift[],
  overallPrior: OverallHistoricalPrior,
  currentDayOfWeek?: number,
  currentHour?: number
): HistoricalZoneStats {
  const m = 5.0; // Shrinkage constant: requires ~5 shifts before local evidence dominates
  const nowMs = Date.now();

  let weightedFares = 0;
  let weightedHours = 0;
  let sampleCount = 0;

  for (const shift of shifts) {
    if (shift.primaryZoneId !== zoneId) continue;
    const hours = shift.onlineDurationMinutes / 60;
    if (hours <= 0.1) continue;

    sampleCount++;

    // Recency decay: half-life of 45 days
    const shiftDateMs = new Date(shift.startTime).getTime();
    const daysAgo = Math.max(0, (nowMs - shiftDateMs) / (24 * 3600 * 1000));
    const recencyWeight = Math.pow(0.5, daysAgo / 45);

    // Optional slot match bonus (if shift was in similar day-of-week or hour)
    let slotBonus = 1.0;
    if (currentDayOfWeek !== undefined && currentHour !== undefined) {
      const parts = getMaltaTimeParts(shift.startTime);
      if (parts.dayOfWeek === currentDayOfWeek) slotBonus += 0.3;
      if (Math.abs(parts.hour - currentHour) <= 2) slotBonus += 0.3;
    }

    const finalWeight = recencyWeight * slotBonus;
    weightedFares += shift.passengerFares * finalWeight;
    weightedHours += hours * finalWeight;
  }

  const rawFarePerHour = weightedHours > 0 ? weightedFares / weightedHours : overallPrior.overallMeanFarePerHour;
  const n = weightedHours; // effective hours of observation

  // Shrinkage blending
  const lambda = n / (n + m);
  const shrunkFarePerHour = lambda * rawFarePerHour + (1 - lambda) * overallPrior.overallMeanFarePerHour;

  // Determine confidence from sample size
  let confidence: ConfidenceLevel = 'low';
  if (sampleCount >= 8 && n >= 15) {
    confidence = 'high';
  } else if (sampleCount >= 3 && n >= 5) {
    confidence = 'medium';
  }

  // Convert shrunkFarePerHour to 0-25 score for the recommendation engine
  // €15/hr or less -> ~6 pts, €22/hr -> ~14 pts, €35/hr+ -> ~25 pts
  const normalized = Math.max(0, Math.min(25, (shrunkFarePerHour / 32) * 20));

  return {
    zoneId,
    sampleCount,
    totalOnlineMinutes: Math.round(weightedHours * 60),
    totalPassengerFares: Math.round(weightedFares * 100) / 100,
    rawFarePerHour: Math.round(rawFarePerHour * 100) / 100,
    shrunkFarePerHour: Math.round(shrunkFarePerHour * 100) / 100,
    performanceScore: Math.round(normalized * 10) / 10,
    confidence,
  };
}
