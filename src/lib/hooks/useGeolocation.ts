'use client';

import { useState, useEffect, useCallback } from 'react';
import { Coordinates, ZoneId } from '@/types/domain';
import { MALTA_ZONES, ALL_ZONE_IDS } from '@/config/zones';
import { calculateHaversineDistanceKm } from '@/lib/utils/haversine';

export interface GeolocationState {
  coords: Coordinates | null;
  accuracyMeters: number | null;
  detectedZoneId: ZoneId | null;
  manualZoneId: ZoneId | null;
  effectiveZoneId: ZoneId;
  permissionStatus: 'prompt' | 'granted' | 'denied' | 'unavailable';
  error: string | null;
  setManualZone: (zoneId: ZoneId) => void;
  retryGeolocation: () => void;
}

export function useGeolocation(): GeolocationState {
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [accuracyMeters, setAccuracyMeters] = useState<number | null>(null);
  const [manualZoneId, setManualZoneId] = useState<ZoneId | null>(null);
  const [permissionStatus, setPermissionStatus] = useState<GeolocationState['permissionStatus']>('prompt');
  const [error, setError] = useState<string | null>(null);

  // Find nearest zone from coordinates
  const detectedZoneId = useCallback((): ZoneId | null => {
    if (!coords) return null;
    let minDistance = Infinity;
    let nearest: ZoneId | null = null;

    for (const zoneId of ALL_ZONE_IDS) {
      const zone = MALTA_ZONES[zoneId];
      const dist = calculateHaversineDistanceKm(coords, zone.center);
      if (dist < minDistance) {
        minDistance = dist;
        nearest = zoneId;
      }
    }

    return nearest;
  }, [coords])();

  const handleSuccess = useCallback((pos: GeolocationPosition) => {
    setCoords({
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
    });
    setAccuracyMeters(pos.coords.accuracy);
    setPermissionStatus('granted');
    setError(null);
  }, []);

  const handleError = useCallback((err: GeolocationPositionError) => {
    if (err.code === err.PERMISSION_DENIED) {
      setPermissionStatus('denied');
      setError('Location permission denied. Please select your operating zone manually.');
    } else if (err.code === err.POSITION_UNAVAILABLE) {
      setPermissionStatus('unavailable');
      setError('GPS signal unavailable. Using manual zone selection.');
    } else {
      setError('GPS acquisition timed out.');
    }
  }, []);

  const startWatching = useCallback(() => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      setPermissionStatus('unavailable');
      setError('Browser does not support geolocation.');
      return () => {};
    }

    const options: PositionOptions = {
      enableHighAccuracy: true,
      maximumAge: 15000,
      timeout: 10000,
    };

    const watchId = navigator.geolocation.watchPosition(handleSuccess, handleError, options);

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [handleSuccess, handleError]);

  useEffect(() => {
    const cleanup = startWatching();
    return cleanup;
  }, [startWatching]);

  const setManualZone = useCallback((zoneId: ZoneId) => {
    setManualZoneId(zoneId);
  }, []);

  const retryGeolocation = useCallback(() => {
    setError(null);
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(handleSuccess, handleError, {
        enableHighAccuracy: true,
        timeout: 8000,
      });
    }
  }, [handleSuccess, handleError]);

  const effectiveZoneId: ZoneId = manualZoneId || detectedZoneId || 'sliema-gzira';

  return {
    coords,
    accuracyMeters,
    detectedZoneId,
    manualZoneId,
    effectiveZoneId,
    permissionStatus,
    error,
    setManualZone,
    retryGeolocation,
  };
}
