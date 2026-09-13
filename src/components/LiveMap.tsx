'use client';

import React, { useEffect, useRef, useState } from 'react';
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

  useEffect(() => {
    let isCancelled = false;

    async function initMap() {
      if (!mapContainerRef.current || mapInstanceRef.current) return;

      try {
        const maplibre = await import('maplibre-gl');
        // Import styles if needed
        import('maplibre-gl/dist/maplibre-gl.css');

        if (isCancelled) return;

        // Clean OSM style using standard CartoDB Dark Matter / OSM tiles
        const map = new maplibre.Map({
          container: mapContainerRef.current,
          style: {
            version: 8,
            sources: {
              'osm-tiles': {
                type: 'raster',
                tiles: [
                  'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
                  'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
                ],
                tileSize: 256,
                attribution: '© OpenStreetMap contributors, © CARTO',
              },
            },
            layers: [
              {
                id: 'osm-layer',
                type: 'raster',
                source: 'osm-tiles',
                minzoom: 0,
                maxzoom: 19,
              },
            ],
          },
          center: [MALTA_CENTER_COORDS.lng, MALTA_CENTER_COORDS.lat],
          zoom: 11,
          attributionControl: false,
        });

        map.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');
        map.addControl(new maplibre.AttributionControl({ compact: true }), 'bottom-right');

        map.on('load', () => {
          if (!isCancelled) {
            mapInstanceRef.current = map;
            setIsMapLoaded(true);
          }
        });
      } catch (err) {
        console.error('Failed to initialize MapLibre GL:', err);
      }
    }

    initMap();

    return () => {
      isCancelled = true;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // Update Markers whenever zones or driver position change
  useEffect(() => {
    if (!mapInstanceRef.current || !isMapLoaded) return;

    // Clear existing markers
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
        driverEl.className = 'w-5 h-5 rounded-full bg-blue-500 border-2 border-white shadow-lg ring-4 ring-blue-500/30 animate-pulse';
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
        const colorClass = score >= 75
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

  return (
    <div className="dashboard-card overflow-hidden my-4">
      <div className="px-4 py-2.5 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-blue-400" />
          <h3 className="text-xs font-bold tracking-tight text-white uppercase">
            Malta Operational Map
          </h3>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> High (&gt;75)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500 inline-block" /> Moderate
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" /> Driver GPS
          </span>
        </div>
      </div>
      <div ref={mapContainerRef} className="w-full h-72 md:h-96 relative bg-slate-950" />
    </div>
  );
};
