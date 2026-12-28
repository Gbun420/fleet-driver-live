import { Shift, DriverSettings } from '@/types/domain';
import {
  WORK_HOURS_CAUTION_MINUTES,
  WORK_HOURS_STRONG_MINUTES,
  WORK_HOURS_CRITICAL_MINUTES,
} from '@/config/constants';

export interface FinancialBreakdown {
  passengerFares: number;
  platformCommission: number;
  netAfterPlatform: number;
  driverPayout: number;
  fleetShare: number;
  effectiveSharePercentage: number;
  taxReserveAmount: number;
  payoutAfterTaxReserve: number;
}

 /** Calculates complete financial breakdown for a given passenger fare amount
  * according to configured Bolt commission, fleet split, vehicle type, and optional tax reserve.
  */
 export function calculateFinancialBreakdown(
   passengerFares: number,
   settings: DriverSettings
 ): FinancialBreakdown {
   const safeFares = Math.max(0, passengerFares);
   const platformCommission = safeFares * settings.boltCommissionRate;
   const netAfterPlatform = safeFares - platformCommission;

   let driverPayout = 0;
   let fleetShare = 0;
   let effectiveShare = 0;

   // Apply settlement rates based on vehicle profile
   if (settings.vehicleProfile === 'electric') {
     // Electric: 60% driver / 40% fleet after Bolt, no fuel deduction
     driverPayout = netAfterPlatform * settings.fleetSplitRate;
     fleetShare = netAfterPlatform * (1 - settings.fleetSplitRate);
     effectiveShare = (1 - settings.boltCommissionRate) * settings.fleetSplitRate;
   } else if (settings.vehicleProfile === 'hybrid' || settings.vehicleProfile === 'combustion') {
     // Hybrid/Combustion: 50% driver after Bolt, 10% fuel deduction of driver share
     const driverHalf = netAfterPlatform * 0.5;
     const fuelDeduction = driverHalf * settings.fuelDeductionRate;
     driverPayout = driverHalf - fuelDeduction;
     fleetShare = netAfterPlatform * 0.5;
     effectiveShare = (1 - settings.boltCommissionRate) * 0.5 * (1 - settings.fuelDeductionRate);
   } else {
     // default: 50/50 split (backward compatible)
     driverPayout = netAfterPlatform * settings.fleetSplitRate;
     fleetShare = netAfterPlatform * (1 - settings.fleetSplitRate);
     effectiveShare = (1 - settings.boltCommissionRate) * settings.fleetSplitRate;
   }

   const taxReserveAmount = driverPayout * (Math.max(0, settings.taxReservePercentage) / 100);
   const payoutAfterTaxReserve = driverPayout - taxReserveAmount;

   return {
     passengerFares: Math.round(safeFares * 100) / 100,
     platformCommission: Math.round(platformCommission * 100) / 100,
     netAfterPlatform: Math.round(netAfterPlatform * 100) / 100,
     driverPayout: Math.round(driverPayout * 100) / 100,
     fleetShare: Math.round(fleetShare * 100) / 100,
     effectiveSharePercentage: Math.round(effectiveShare * 1000) / 10, // e.g. 40.0%
     taxReserveAmount: Math.round(taxReserveAmount * 100) / 100,
     payoutAfterTaxReserve: Math.round(payoutAfterTaxReserve * 100) / 100,
   };
 }

export interface WeeklyProgress {
  passengerFaresWeek: number;
  weeklyFareTarget: number;
  percentageAchieved: number;
  remainingFares: number;
  driverPayoutWeek: number;
  monthlyPayoutPace: number;
  onlineHoursWeek: number;
  faresPerHour: number;
  payoutPerHour: number;
  targetAchieved: boolean;
}

/**
 * Calculates weekly financial progress, pacing, and efficiency metrics.
 */
export function calculateWeeklyProgress(
  weeklyFares: number,
  weeklyOnlineMinutes: number,
  settings: DriverSettings
): WeeklyProgress {
  const breakdown = calculateFinancialBreakdown(weeklyFares, settings);
  const target = settings.weeklyPassengerFareTarget;
  const achieved = target > 0 ? (weeklyFares / target) * 100 : 0;
  const remaining = Math.max(0, target - weeklyFares);
  const onlineHours = Math.max(0, weeklyOnlineMinutes / 60);

  // Monthly pace using 4.33 weeks per month
  const monthlyPayoutPace = breakdown.driverPayout * 4.33;

  const faresPerHour = onlineHours > 0 ? weeklyFares / onlineHours : 0;
  const payoutPerHour = onlineHours > 0 ? breakdown.driverPayout / onlineHours : 0;

  return {
    passengerFaresWeek: Math.round(weeklyFares * 100) / 100,
    weeklyFareTarget: target,
    percentageAchieved: Math.round(achieved * 10) / 10,
    remainingFares: Math.round(remaining * 100) / 100,
    driverPayoutWeek: breakdown.driverPayout,
    monthlyPayoutPace: Math.round(monthlyPayoutPace * 100) / 100,
    onlineHoursWeek: Math.round(onlineHours * 10) / 10,
    faresPerHour: Math.round(faresPerHour * 100) / 100,
    payoutPerHour: Math.round(payoutPerHour * 100) / 100,
    targetAchieved: weeklyFares >= target,
  };
}

export interface FatigueStatus {
  minutesWorkedLast24Hours: number;
  level: 'normal' | 'caution' | 'strong_warning' | 'critical';
  warningMessage?: string;
  isApproachingLimit: boolean;
}

/**
 * Computes rolling 24-hour work duration across recorded shifts (and optional active shift)
 * and returns the appropriate operational safety warning.
 */
export function calculateRolling24HourWork(
  shifts: Shift[],
  activeShiftStartTime?: string,
  now: Date = new Date()
): FatigueStatus {
  const nowMs = now.getTime();
  const windowStartMs = nowMs - 24 * 60 * 60 * 1000;

  let totalMinutes = 0;

  // Check past recorded shifts
  for (const shift of shifts) {
    const startMs = new Date(shift.startTime).getTime();
    const endMs = shift.endTime ? new Date(shift.endTime).getTime() : startMs + shift.onlineDurationMinutes * 60000;

    if (isNaN(startMs) || isNaN(endMs)) continue;

    // Calculate overlap with [windowStartMs, nowMs]
    const overlapStart = Math.max(startMs, windowStartMs);
    const overlapEnd = Math.min(endMs, nowMs);

    if (overlapEnd > overlapStart) {
      totalMinutes += (overlapEnd - overlapStart) / (60 * 1000);
    }
  }

  // Check currently active shift if one is running
  if (activeShiftStartTime) {
    const activeStartMs = new Date(activeShiftStartTime).getTime();
    if (!isNaN(activeStartMs)) {
      const overlapStart = Math.max(activeStartMs, windowStartMs);
      if (nowMs > overlapStart) {
        totalMinutes += (nowMs - overlapStart) / (60 * 1000);
      }
    }
  }

  const roundedMinutes = Math.round(totalMinutes);
  let level: FatigueStatus['level'] = 'normal';
  let warningMessage: string | undefined;

  if (roundedMinutes >= WORK_HOURS_CRITICAL_MINUTES) {
    level = 'critical';
    warningMessage = `CRITICAL: You have recorded ${(roundedMinutes / 60).toFixed(1)} hours of driving in the last 24h. Take an immediate rest.`;
  } else if (roundedMinutes >= WORK_HOURS_STRONG_MINUTES) {
    level = 'strong_warning';
    warningMessage = `STRONG WARNING: ${(roundedMinutes / 60).toFixed(1)} hours in last 24h. Approaching maximum 12-hour limit.`;
  } else if (roundedMinutes >= WORK_HOURS_CAUTION_MINUTES) {
    level = 'caution';
    warningMessage = `CAUTION: ${(roundedMinutes / 60).toFixed(1)} hours in last 24h. Plan your rest period soon.`;
  }

  return {
    minutesWorkedLast24Hours: roundedMinutes,
    level,
    warningMessage,
    isApproachingLimit: level !== 'normal',
  };
}
