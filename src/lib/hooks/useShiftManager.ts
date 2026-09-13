'use client';

import { useState, useEffect, useCallback } from 'react';
import { Shift, ZoneId } from '@/types/domain';
import {
  getActiveShift,
  setActiveShift,
  saveShift,
  getAllShifts,
} from '@/lib/storage/db';
import { calculateRolling24HourWork, FatigueStatus } from '@/lib/engine/finance';

export interface ShiftManagerState {
  activeShift: Shift | null;
  shiftsHistory: Shift[];
  isShiftActive: boolean;
  activeDurationMinutes: number;
  fatigueStatus: FatigueStatus;
  startShift: (primaryZoneId: ZoneId) => Promise<void>;
  addFare: (passengerFare: number, tip?: number) => Promise<void>;
  endShift: () => Promise<Shift | null>;
  refreshHistory: () => Promise<void>;
}

export function useShiftManager(): ShiftManagerState {
  const [activeShift, setActiveShiftState] = useState<Shift | null>(null);
  const [shiftsHistory, setShiftsHistory] = useState<Shift[]>([]);
  const [activeDurationMinutes, setActiveDurationMinutes] = useState<number>(0);
  const [fatigueStatus, setFatigueStatus] = useState<FatigueStatus>({
    minutesWorkedLast24Hours: 0,
    level: 'normal',
    isApproachingLimit: false,
  });

  const refreshHistory = useCallback(async () => {
    try {
      const history = await getAllShifts();
      setShiftsHistory(history);
    } catch (err) {
      console.error('Failed to load shifts history:', err);
    }
  }, []);

  // Initial load
  useEffect(() => {
    let isMounted = true;

    async function init() {
      try {
        const current = await getActiveShift();
        if (isMounted && current) {
          setActiveShiftState(current);
          const startMs = new Date(current.startTime).getTime();
          const elapsedMin = Math.max(0, (Date.now() - startMs) / 60000);
          setActiveDurationMinutes(Math.round(elapsedMin));
        }
        const history = await getAllShifts();
        if (isMounted) {
          setShiftsHistory(history);
        }
      } catch (err) {
        console.error('Failed initializing shift manager:', err);
      }
    }

    init();
    return () => {
      isMounted = false;
    };
  }, []);

  // Update duration timer and fatigue every 10 seconds
  useEffect(() => {
    function tick() {
      if (activeShift) {
        const startMs = new Date(activeShift.startTime).getTime();
        const elapsedMin = Math.max(0, (Date.now() - startMs) / 60000);
        setActiveDurationMinutes(Math.round(elapsedMin));
      } else {
        setActiveDurationMinutes(0);
      }

      const fatigue = calculateRolling24HourWork(
        shiftsHistory,
        activeShift?.startTime,
        new Date()
      );
      setFatigueStatus(fatigue);
    }

    tick();
    const interval = setInterval(tick, 10000);
    return () => clearInterval(interval);
  }, [activeShift, shiftsHistory]);

  const startShift = useCallback(async (primaryZoneId: ZoneId) => {
    const newShift: Shift = {
      id: `shift-${Date.now()}`,
      startTime: new Date().toISOString(),
      onlineDurationMinutes: 0,
      passengerFares: 0,
      tips: 0,
      tripsCount: 0,
      primaryZoneId,
    };

    await setActiveShift(newShift);
    setActiveShiftState(newShift);
    setActiveDurationMinutes(0);
  }, []);

  const addFare = useCallback(async (passengerFare: number, tip: number = 0) => {
    if (!activeShift) return;

    const startMs = new Date(activeShift.startTime).getTime();
    const currentDurationMin = Math.max(1, Math.round((Date.now() - startMs) / 60000));

    const updated: Shift = {
      ...activeShift,
      passengerFares: Math.round((activeShift.passengerFares + passengerFare) * 100) / 100,
      tips: Math.round((activeShift.tips + tip) * 100) / 100,
      tripsCount: activeShift.tripsCount + 1,
      onlineDurationMinutes: currentDurationMin,
    };

    await setActiveShift(updated);
    setActiveShiftState(updated);
  }, [activeShift]);

  const endShift = useCallback(async (): Promise<Shift | null> => {
    if (!activeShift) return null;

    const now = new Date();
    const startMs = new Date(activeShift.startTime).getTime();
    const finalDurationMin = Math.max(1, Math.round((now.getTime() - startMs) / 60000));

    const completedShift: Shift = {
      ...activeShift,
      endTime: now.toISOString(),
      onlineDurationMinutes: finalDurationMin,
    };

    await saveShift(completedShift);
    await setActiveShift(null);
    setActiveShiftState(null);
    setActiveDurationMinutes(0);

    await refreshHistory();
    return completedShift;
  }, [activeShift, refreshHistory]);

  return {
    activeShift,
    shiftsHistory,
    isShiftActive: !!activeShift,
    activeDurationMinutes,
    fatigueStatus,
    startShift,
    addFare,
    endShift,
    refreshHistory,
  };
}
