'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Crosshair } from 'lucide-react';
import { Coordinates, ZoneId, ZoneOpportunity } from '@/types/domain';
import { MALTA_ZONES, ALL_ZONE_IDS } from '@/config/zones';
import { MALTA_CENTER_COORDS } from '@/config/constants';

interface LiveMapProps {
  driverLocation: Coordinates | null;
  rankedZones: ZoneOpportunity[];
  selectedZoneId?: ZoneId;
  onSelectZone: (zoneId: ZoneId) => void;
}

export const LiveMap: React.FC<LiveMapProps> = ({
  driverLocation,
  rankedZones,
  selectedZoneId,
  onSelectZone,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const [isMapLoaded, setIsMapLoaded] = useState(false);
  const [mapError, setMapError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    let isCancelled = false;
    let loadTimeout: number | undefined;

    async function initMap() {
      if (!mapContainerRef.current || mapInstanceRef.current) return;

      try {
        setMapError(false);
        setIsMapLoaded(false);
        const maplibre = await import('maplibre-gl');
        import('maplibre-gl/dist/maplibre-gl.css');
        maplibre.setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString());

        if (isCancelled) return;

        const map = new maplibre.Map({
          container: mapContainerRef.current,
          style: 'https://tiles.openfreemap.org/styles/liberty',
          center: [MALTA_CENTER_COORDS.lng, MALTA_CENTER_COORDS.lat],
          zoom: 11,
          attributionControl: false,
        });
        mapInstanceRef.current = map;

        map.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');
        map.addControl(new maplibre.AttributionControl({ compact: false }), 'bottom-right');
        loadTimeout = window.setTimeout(() => {
          if (!isCancelled && !map.loaded()) setMapError(true);
        }, 12000);

        map.on('load', () => {
          if (!isCancelled) {
            window.clearTimeout(loadTimeout);
            map.resize();
            setIsMapLoaded(true);
            setMapError(false);
          }
        });
        map.on('error', () => {
          if (!isCancelled && !map.loaded()) setMapError(true);
        });
      } catch (err) {
        console.error('Failed to initialize MapLibre GL:', err);
        if (!isCancelled) setMapError(true);
      }
    }

    initMap();

    return () => {
      isCancelled = true;
      window.clearTimeout(loadTimeout);
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, [retryCount]);

  // Update Markers whenever zones or driver position change
  useEffect(() => {
    if (!mapInstanceRef.current || !isMapLoaded) return;

    for (const marker of markersRef.current) {
      marker.remove();
    }
    markersRef.current = [];

    import('maplibre-gl').then((maplibregl) => {
      const map = mapInstanceRef.current;
      if (!map) return;

      // 1. Driver Position Marker
      if (driverLocation) {
        const driverEl = document.createElement('div');
        driverEl.className =
          'w-5 h-5 rounded-full bg-blue-500 border-2 border-white shadow-lg ring-4 ring-blue-500/30 animate-pulse';
        driverEl.title = 'Your Current Position';

        const driverMarker = new maplibregl.Marker({ element: driverEl })
          .setLngLat([driverLocation.lng, driverLocation.lat])
          .addTo(map);

        markersRef.current.push(driverMarker);
      }

      // 2. Zone Opportunity Markers
      for (const zoneId of ALL_ZONE_IDS) {
        const zoneDef = MALTA_ZONES[zoneId];
        const opp = rankedZones.find((z) => z.zoneId === zoneId);
        const score = opp?.opportunityScore ?? 50;
        const isSelected = selectedZoneId === zoneId;

        const el = document.createElement('div');
        const colorClass =
          score >= 75
            ? 'bg-emerald-600 border-emerald-300'
            : score >= 50
            ? 'bg-amber-600 border-amber-300'
            : 'bg-slate-700 border-slate-400';

        el.className = `flex items-center justify-center rounded-full text-white font-mono font-bold text-[11px] shadow-md cursor-pointer transition transform hover:scale-110 ${colorClass} ${
          isSelected ? 'w-8 h-8 ring-4 ring-blue-400 z-30' : 'w-7 h-7 border z-10'
        }`;
        el.innerText = `${score}`;

        el.addEventListener('click', () => {
          onSelectZone(zoneId);
        });

        const popup = new maplibregl.Popup({ offset: 15, closeButton: false }).setHTML(
          `<div style="font-size: 12px; font-family: sans-serif;">
            <strong style="color: #60a5fa;">${zoneDef.name}</strong><br/>
            Opportunity Score: <b>${score}/100</b><br/>
            ${opp ? `${opp.distanceKm.toFixed(1)} km (~${opp.estimatedTravelMinutes} min)` : ''}
          </div>`
        );

        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([zoneDef.center.lng, zoneDef.center.lat])
          .setPopup(popup)
          .addTo(map);

        markersRef.current.push(marker);

        // 3. Pickup Hotspot Pins
        if (zoneDef.hotspots) {
          for (const hs of zoneDef.hotspots) {
            const hsEl = document.createElement('div');
            hsEl.className =
              'w-3.5 h-3.5 rotate-45 bg-cyan-400 border-2 border-slate-950 shadow cursor-pointer hover:scale-125 transition z-20';
            hsEl.title = `${hs.name} (${hs.kind || 'pickup'})`;

            const hsPopup = new maplibregl.Popup({ offset: 12, closeButton: false }).setHTML(
              `<div style="font-size: 11px; font-family: sans-serif; max-width: 220px;">
                <strong style="color: #22d3ee;">${hs.name}</strong>
                ${hs.kind ? `<span style="margin-left:4px; font-size:9px; text-transform:uppercase; color:#94a3b8;">[${hs.kind}]</span>` : ''}
                ${hs.notes ? `<div style="color:#cbd5e1; margin-top:3px;">${hs.notes}</div>` : ''}
                <div style="margin-top:6px; display:flex; gap:8px;">
                  <a href="https://www.google.com/maps/dir/?api=1&destination=${hs.lat},${hs.lng}" target="_blank" rel="noopener noreferrer" style="color:#60a5fa; text-decoration:underline;">Google Maps</a>
                  <a href="https://waze.com/ul?ll=${hs.lat},${hs.lng}&navigate=yes" target="_blank" rel="noopener noreferrer" style="color:#22d3ee; text-decoration:underline;">Waze</a>
                </div>
              </div>`
            );

            const hsMarker = new maplibregl.Marker({ element: hsEl })
              .setLngLat([hs.lng, hs.lat])
              .setPopup(hsPopup)
              .addTo(map);

            markersRef.current.push(hsMarker);
          }
        }
      }
    });
  }, [isMapLoaded, driverLocation, rankedZones, selectedZoneId, onSelectZone]);

  // Fly to selected zone if changed
  useEffect(() => {
    if (!mapInstanceRef.current || !selectedZoneId) return;
    const zoneDef = MALTA_ZONES[selectedZoneId];
    if (zoneDef) {
      mapInstanceRef.current.flyTo({
        center: [zoneDef.center.lng, zoneDef.center.lat],
        zoom: 12.5,
        speed: 1.2,
      });
    }
  }, [selectedZoneId]);

  const handleRecenter = () => {
    if (!mapInstanceRef.current) return;
    if (driverLocation) {
      mapInstanceRef.current.flyTo({
        center: [driverLocation.lng, driverLocation.lat],
        zoom: 12.5,
        speed: 1.2,
      });
    } else {
      mapInstanceRef.current.flyTo({
        center: [MALTA_CENTER_COORDS.lng, MALTA_CENTER_COORDS.lat],
        zoom: 11,
        speed: 1.2,
      });
    }
  };

  return (
    <div className="dashboard-card overflow-hidden my-4">
      <div className="px-4 py-2.5 bg-slate-900/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-blue-400" />
          <h3 className="text-xs font-bold tracking-tight text-white uppercase">
            Malta Operational Map
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> High (&gt;75)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" /> Moderate
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rotate-45 bg-cyan-400 inline-block" /> Pickup Hotspot
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" /> Driver GPS
          </span>
          <button
            type="button"
            onClick={handleRecenter}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[10px] font-semibold transition"
            title={driverLocation ? 'Recenter on Driver GPS' : 'Recenter on Malta'}
          >
            <Crosshair className="w-3 h-3 text-blue-400" />
            <span>Recenter</span>
          </button>
        </div>
      </div>
      <div className="relative">
        <div ref={mapContainerRef} className="w-full h-72 md:h-96 bg-slate-950" aria-label="Map of Malta with driver and zone markers" />
        {!isMapLoaded && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/90 text-sm text-slate-200" role="status" data-testid="map-status">
            {mapError ? (
              <div className="text-center p-4">
                <p>Map tiles are unavailable. Zone recommendations remain in the list.</p>
                <button type="button" className="mt-3 rounded bg-blue-700 px-4 py-2 text-white" onClick={() => setRetryCount((count) => count + 1)}>Retry map</button>
              </div>
            ) : 'Loading Malta map…'}
          </div>
        )}
      </div>
      <p className="px-4 py-2 text-[11px] text-slate-400">
        Basemap: <a className="underline" href="https://openfreemap.org/" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> · © <a className="underline" href="https://openmaptiles.org/" target="_blank" rel="noopener noreferrer">OpenMapTiles</a> · Data © <a className="underline" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>. Map tiles are geographic context, not live traffic or ride demand.
      </p>
    </div>
  );
};
