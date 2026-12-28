import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { Shift, Trip, DriverSettings, ManualBoltHeatObservation } from '@/types/domain';
import { DEFAULT_SETTINGS } from '@/config/constants';

interface FleetDriverDB extends DBSchema {
  shifts: {
    key: string;
    value: Shift;
    indexes: { 'by-start': string };
  };
  trips: {
    key: string;
    value: Trip;
    indexes: { 'by-shift': string };
  };
  bolt_heat: {
    key: string;
    value: ManualBoltHeatObservation;
    indexes: { 'by-timestamp': string };
  };
  settings: {
    key: string;
    value: DriverSettings;
  };
  active_shift: {
    key: string;
    value: {
      shift: Shift;
      lastUpdated: string;
    };
  };
}

const DB_NAME = 'fleet_driver_live_db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<FleetDriverDB>> | null = null;

export function getDatabase(): Promise<IDBPDatabase<FleetDriverDB>> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('IndexedDB is only accessible in browser client environment'));
  }
  if (!dbPromise) {
    dbPromise = openDB<FleetDriverDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('shifts')) {
          const shiftStore = db.createObjectStore('shifts', { keyPath: 'id' });
          shiftStore.createIndex('by-start', 'startTime');
        }
        if (!db.objectStoreNames.contains('trips')) {
          const tripStore = db.createObjectStore('trips', { keyPath: 'id' });
          tripStore.createIndex('by-shift', 'shiftId');
        }
        if (!db.objectStoreNames.contains('bolt_heat')) {
          const heatStore = db.createObjectStore('bolt_heat', { keyPath: 'id' });
          heatStore.createIndex('by-timestamp', 'timestamp');
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings');
        }
        if (!db.objectStoreNames.contains('active_shift')) {
          db.createObjectStore('active_shift');
        }
      },
    });
  }
  return dbPromise;
}

// Shifts Operations
export async function getAllShifts(): Promise<Shift[]> {
  try {
    const db = await getDatabase();
    const shifts = await db.getAllFromIndex('shifts', 'by-start');
    return shifts.reverse();
  } catch (err) {
    console.error('[DB] getAllShifts failed:', err);
    return [];
  }
}

export async function saveShift(shift: Shift): Promise<void> {
  const db = await getDatabase();
  await db.put('shifts', shift);
}

// Active Shift (Recovery across refresh/crash)
export async function getActiveShift(): Promise<Shift | null> {
  try {
    const db = await getDatabase();
    const record = await db.get('active_shift', 'current');
    return record?.shift || null;
  } catch (err) {
    console.error('[DB] getActiveShift error:', err);
    return null;
  }
}

export async function setActiveShift(shift: Shift | null): Promise<void> {
  try {
    const db = await getDatabase();
    if (shift) {
      await db.put('active_shift', { shift, lastUpdated: new Date().toISOString() }, 'current');
    } else {
      await db.delete('active_shift', 'current');
    }
  } catch (err) {
    console.error('[DB] setActiveShift error:', err);
  }
}

// Bolt Heat Observations
export async function saveBoltHeatObservation(obs: ManualBoltHeatObservation): Promise<void> {
  try {
    const db = await getDatabase();
    await db.put('bolt_heat', obs);
  } catch (err) {
    console.error('[DB] saveBoltHeatObservation error:', err);
  }
}

export async function getRecentBoltHeatObservations(maxAgeMinutes: number = 20): Promise<ManualBoltHeatObservation[]> {
  try {
    const db = await getDatabase();
    const all = await db.getAllFromIndex('bolt_heat', 'by-timestamp');
    const threshold = Date.now() - maxAgeMinutes * 60 * 1000;
    return all.filter((o) => new Date(o.timestamp).getTime() >= threshold);
  } catch (err) {
    console.error('[DB] getRecentBoltHeatObservations error:', err);
    return [];
  }
}

// Settings Operations
export async function getDriverSettings(): Promise<DriverSettings> {
  try {
    const db = await getDatabase();
    const saved = await db.get('settings', 'driver_settings');
    return saved ? { ...DEFAULT_SETTINGS, ...saved } : DEFAULT_SETTINGS;
  } catch (err) {
    console.error('[DB] getDriverSettings error:', err);
    return DEFAULT_SETTINGS;
  }
}

export async function saveDriverSettings(settings: DriverSettings): Promise<void> {
  const db = await getDatabase();
  await db.put('settings', settings, 'driver_settings');
}

// Earnings calculation based on vehicle profile
function calculateEarnings(
  passengerFares: number,
  vehicleProfile: string,
  boltCommissionRate: number,
  fleetSplitRate: number,
  fuelDeductionRate: number
) {
  const commission = Math.round(passengerFares * boltCommissionRate * 100) / 100;
  const postCommission = Math.round(passengerFares * (1 - boltCommissionRate) * 100) / 100;

  let fleetShare = 0;
  let fuelDeduction = 0;
  let driverEarnings = 0;

  if (vehicleProfile === 'electric') {
    fleetShare = Math.round(postCommission * (1 - fleetSplitRate) * 100) / 100;
    driverEarnings = Math.round(postCommission * fleetSplitRate * 100) / 100;
  } else if (vehicleProfile === 'hybrid' || vehicleProfile === 'combustion') {
    const driverHalf = Math.round(postCommission * 0.5 * 100) / 100;
    fuelDeduction = Math.round(driverHalf * fuelDeductionRate * 100) / 100;
    fleetShare = Math.round(postCommission * 0.5 * 100) / 100;
    driverEarnings = Math.round((postCommission * 0.5 - fuelDeduction) * 100) / 100;
  } else {
    // default: 50/50 split
    fleetShare = Math.round(postCommission * (1 - fleetSplitRate) * 100) / 100;
    driverEarnings = Math.round(postCommission * fleetSplitRate * 100) / 100;
  }

  return { commission, postCommission, fleetShare, fuelDeduction, driverEarnings };
}

// Data Export & Import
export async function exportAllDataJson(): Promise<string> {
  const db = await getDatabase();
  const shifts = await db.getAll('shifts');
  const trips = await db.getAll('trips');
  const settings = (await db.get('settings', 'driver_settings')) || DEFAULT_SETTINGS;
  const boltHeat = await db.getAll('bolt_heat');

  const exportPayload = {
    version: '1.0',
    exportedAt: new Date().toISOString(),
    data: {
      shifts,
      trips,
      settings,
      boltHeat,
    },
  };

  return JSON.stringify(exportPayload, null, 2);
}

export async function importDataJson(jsonString: string): Promise<boolean> {
  try {
    const parsed = JSON.parse(jsonString);
    if (!parsed?.data?.shifts) {
      throw new Error('Invalid backup file structure: missing shifts array');
    }

    // Merge parsed settings with defaults to preserve backward compatibility
    const mergedSettings = { ...DEFAULT_SETTINGS, ...parsed.data.settings };

    const db = await getDatabase();
    const tx = db.transaction(['shifts', 'trips', 'settings', 'bolt_heat'], 'readwrite');

    if (Array.isArray(parsed.data.shifts)) {
      for (const shift of parsed.data.shifts) {
        await tx.objectStore('shifts').put(shift);
      }
    }
    if (Array.isArray(parsed.data.trips)) {
      for (const trip of parsed.data.trips) {
        await tx.objectStore('trips').put(trip);
      }
    }
    if (parsed.data.settings) {
      await tx.objectStore('settings').put(mergedSettings, 'driver_settings');
    }
    if (Array.isArray(parsed.data.boltHeat)) {
      for (const heat of parsed.data.boltHeat) {
        await tx.objectStore('bolt_heat').put(heat);
      }
    }

    await tx.done;
    return true;
  } catch (err) {
    console.error('[DB] importDataJson error:', err);
    return false;
  }
}

export async function exportShiftsCsv(): Promise<string> {
  const shifts = await getAllShifts();
  const form = await getDriverSettings();
  const headers = [
    'ID',
    'Start Time',
    'End Time',
    'Duration (min)',
    'Passenger Fares (€)',
    'Bolt Commission (€)',
    'Fleet Share (€)',
    'Fuel Deduction (€)',
    'Tips (€)',
    'Driver Earnings (€)',
    'Trips Count',
    'Primary Zone',
    'Fares Per Hour (€/h)',
    'Notes',
  ];

  const rows = shifts.map((s) => {
    const hours = s.onlineDurationMinutes > 0 ? s.onlineDurationMinutes / 60 : 0;
    const { commission, postCommission, fleetShare, fuelDeduction, driverEarnings } = calculateEarnings(
      s.passengerFares,
      form.vehicleProfile,
      form.boltCommissionRate,
      form.fleetSplitRate,
      form.fuelDeductionRate
    );

    const rate = hours > 0 ? (s.passengerFares / hours).toFixed(2) : '0.00';

    return [
      `"${s.id}"`,
      `"${s.startTime}"`,
      `"${s.endTime || ''}"`,
      s.onlineDurationMinutes,
      s.passengerFares.toFixed(2),
      commission.toFixed(2),
      fleetShare.toFixed(2),
      fuelDeduction.toFixed(2),
      s.tips.toFixed(2),
      driverEarnings.toFixed(2),
      s.tripsCount,
      `"${s.primaryZoneId}"`,
      rate,
      `"${(s.notes || '').replace(/"/g, '""')}"`,
    ].join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

export async function seedSampleShifts(): Promise<number> {
  const db = await getDatabase();
  const tx = db.transaction('shifts', 'readwrite');
  const store = tx.objectStore('shifts');

  const now = Date.now();
  const sampleShifts: Shift[] = [
    {
      id: `seed-1`,
      startTime: new Date(now - 1 * 86400000).toISOString(),
      endTime: new Date(now - 1 * 86400000 + 5 * 3600000).toISOString(),
      onlineDurationMinutes: 300,
      passengerFares: 145.50,
      tips: 8.00,
      tripsCount: 9,
      primaryZoneId: 'sliema-gzira',
      notes: 'Evening peak along The Strand and Ferries',
    },
    {
      id: `seed-2`,
      startTime: new Date(now - 2 * 86400000).toISOString(),
      endTime: new Date(now - 2 * 86400000 + 6 * 3600000).toISOString(),
      onlineDurationMinutes: 360,
      passengerFares: 195.00,
      tips: 12.50,
      tripsCount: 11,
      primaryZoneId: 'st-julians-paceville',
      notes: 'Friday night clubbing and bar dispersal',
    },
    {
      id: `seed-3`,
      startTime: new Date(now - 3 * 86400000).toISOString(),
      endTime: new Date(now - 3 * 86400000 + 7 * 3600000).toISOString(),
      onlineDurationMinutes: 420,
      passengerFares: 180.00,
      tips: 10.00,
      tripsCount: 10,
      primaryZoneId: 'airport-luqa',
      notes: 'Midday arrivals wave at MIA',
    },
    {
      id: `seed-4`,
      startTime: new Date(now - 4 * 86400000).toISOString(),
      endTime: new Date(now - 4 * 86400000 + 4 * 3600000).toISOString(),
      onlineDurationMinutes: 240,
      passengerFares: 95.00,
      tips: 4.00,
      tripsCount: 6,
      primaryZoneId: 'valletta-floriana',
      notes: 'Cruise passenger pickups at Waterfront',
    },
    {
      id: `seed-5`,
      startTime: new Date(now - 5 * 86400000).toISOString(),
      endTime: new Date(now - 5 * 86400000 + 5 * 3600000).toISOString(),
      onlineDurationMinutes: 300,
      passengerFares: 152.00,
      tips: 7.00,
      tripsCount: 9,
      primaryZoneId: 'sliema-gzira',
      notes: 'Retail and dining trips',
    },
    {
      id: `seed-6`,
      startTime: new Date(now - 6 * 86400000).toISOString(),
      endTime: new Date(now - 6 * 86400000 + 6 * 3600000).toISOString(),
      onlineDurationMinutes: 360,
      passengerFares: 188.00,
      tips: 11.00,
      tripsCount: 12,
      primaryZoneId: 'st-julians-paceville',
      notes: 'Nightlife shift',
    },
    {
      id: `seed-7`,
      startTime: new Date(now - 7 * 86400000).toISOString(),
      endTime: new Date(now - 7 * 86400000 + 6 * 3600000).toISOString(),
      onlineDurationMinutes: 360,
      passengerFares: 160.00,
      tips: 6.00,
      tripsCount: 9,
      primaryZoneId: 'st-pauls-bay-bugibba',
      notes: 'Hotel zone transfers',
    },
  ];

  for (const s of sampleShifts) {
    await store.put(s);
  }
  await tx.done;
  return sampleShifts.length;
}

export async function clearAllShifts(): Promise<void> {
  const db = await getDatabase();
  await db.clear('shifts');
}
