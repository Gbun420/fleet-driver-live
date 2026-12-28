import { describe, it, expect } from 'vitest';
import {
  calculateFinancialBreakdown,
  calculateWeeklyProgress,
  calculateRolling24HourWork,
} from '@/lib/engine/finance';
import { DEFAULT_SETTINGS } from '@/config/constants';
import { Shift } from '@/types/domain';

describe('Financial Engine & Business Model', () => {
  it('includes hybrid fuel deductions in the effective payout percentage', () => {
    const breakdown = calculateFinancialBreakdown(100, {
      ...DEFAULT_SETTINGS, vehicleProfile: 'hybrid', fuelDeductionRate: 0.1,
    });
    expect(breakdown.driverPayout).toBe(36);
    expect(breakdown.effectiveSharePercentage).toBe(36);
  });
  it('calculates default Bolt 20% and 50/50 fleet split accurately (40% effective share)', () => {
    const breakdown = calculateFinancialBreakdown(100, DEFAULT_SETTINGS);
    expect(breakdown.passengerFares).toBe(100);
    expect(breakdown.platformCommission).toBe(20);
    expect(breakdown.netAfterPlatform).toBe(80);
    expect(breakdown.driverPayout).toBe(40);
    expect(breakdown.fleetShare).toBe(40);
    expect(breakdown.effectiveSharePercentage).toBe(40);
  });

  it('calculates optional personal tax / NI reserve without altering driver payout', () => {
    const customSettings = {
      ...DEFAULT_SETTINGS,
      taxReservePercentage: 15,
    };
    const breakdown = calculateFinancialBreakdown(200, customSettings);
    expect(breakdown.driverPayout).toBe(80); // 40% of 200
    expect(breakdown.taxReserveAmount).toBe(12); // 15% of 80
    expect(breakdown.payoutAfterTaxReserve).toBe(68);
  });

  it('calculates weekly progress, targets, and monthly pace (4.33 weeks)', () => {
    const weeklyFares = 1900;
    const weeklyOnlineMinutes = 40 * 60; // 40 hours
    const progress = calculateWeeklyProgress(weeklyFares, weeklyOnlineMinutes, DEFAULT_SETTINGS);

    expect(progress.passengerFaresWeek).toBe(1900);
    expect(progress.targetAchieved).toBe(true);
    expect(progress.percentageAchieved).toBe(100);
    expect(progress.remainingFares).toBe(0);
    expect(progress.driverPayoutWeek).toBe(760); // 40% of 1900
    // Monthly pace = 760 * 4.33 = 3290.80
    expect(progress.monthlyPayoutPace).toBeCloseTo(3290.8, 1);
    expect(progress.faresPerHour).toBeCloseTo(47.5, 1);
    expect(progress.payoutPerHour).toBeCloseTo(19.0, 1);
  });
});

describe('Rolling 24-Hour Work Duration Safety Warning', () => {
  const now = new Date('2026-09-13T22:00:00Z');

  it('reports normal status for shifts totaling under 10 hours in last 24h', () => {
    const shifts: Shift[] = [
      {
        id: 's1',
        startTime: '2026-09-13T12:00:00Z',
        endTime: '2026-09-13T18:00:00Z',
        onlineDurationMinutes: 360, // 6 hours
        passengerFares: 150,
        tips: 0,
        tripsCount: 8,
        primaryZoneId: 'sliema-gzira',
      },
    ];

    const status = calculateRolling24HourWork(shifts, undefined, now);
    expect(status.level).toBe('normal');
    expect(status.minutesWorkedLast24Hours).toBe(360);
    expect(status.isApproachingLimit).toBe(false);
  });

  it('triggers caution warning between 10 and 11 hours', () => {
    const shifts: Shift[] = [
      {
        id: 's1',
        startTime: '2026-09-13T08:00:00Z',
        endTime: '2026-09-13T18:30:00Z',
        onlineDurationMinutes: 630, // 10.5 hours
        passengerFares: 250,
        tips: 0,
        tripsCount: 12,
        primaryZoneId: 'sliema-gzira',
      },
    ];

    const status = calculateRolling24HourWork(shifts, undefined, now);
    expect(status.level).toBe('caution');
    expect(status.isApproachingLimit).toBe(true);
  });

  it('triggers strong warning between 11 and 12 hours', () => {
    const shifts: Shift[] = [
      {
        id: 's1',
        startTime: '2026-09-13T08:00:00Z',
        endTime: '2026-09-13T19:30:00Z',
        onlineDurationMinutes: 690, // 11.5 hours
        passengerFares: 280,
        tips: 0,
        tripsCount: 14,
        primaryZoneId: 'st-julians-paceville',
      },
    ];

    const status = calculateRolling24HourWork(shifts, undefined, now);
    expect(status.level).toBe('strong_warning');
    expect(status.isApproachingLimit).toBe(true);
  });

  it('triggers critical warning at 12 hours or more', () => {
    const shifts: Shift[] = [
      {
        id: 's1',
        startTime: '2026-09-13T06:00:00Z',
        endTime: '2026-09-13T18:30:00Z',
        onlineDurationMinutes: 750, // 12.5 hours
        passengerFares: 320,
        tips: 0,
        tripsCount: 16,
        primaryZoneId: 'airport-luqa',
      },
    ];

    const status = calculateRolling24HourWork(shifts, undefined, now);
    expect(status.level).toBe('critical');
    expect(status.isApproachingLimit).toBe(true);
  });
});
