import { DriverSettings } from '@/types/domain';

export const MALTA_TIMEZONE = 'Europe/Malta';

export const DEFAULT_SETTINGS: DriverSettings = {
  vehicleProfile: 'default',
  // Estimated Bolt platform commission rate (default 20%, may differ from actual invoice charges)
  boltCommissionRate: 0.20,
  // Driver share of post-commission fares, adjusted by vehicle type
  fleetSplitRate: 0.50,     // 50% driver / 50% fleet after Bolt (default/backward compatible)
  // Fuel deduction rate applied to driver's share (0 for electric, 0.10 for hybrid/combustion)
  fuelDeductionRate: 0.00,   // 0.00 for default/electric, 0.10 for hybrid/combustion
  // Displayed weekly passenger fare target (€)
  weeklyPassengerFareTarget: 1900, // €1,900 passenger fares / week
  // Monthly driver payout goal (€)
  monthlyDriverPayoutGoal: 3000,   // €3,000 / month
  // Personal tax / NI reserve percentage
  taxReservePercentage: 0,         // User configurable reserve
  // Hysteresis stability threshold (pts to switch best zone)
  hysteresisThresholdPoints: 6,    // 6 points to switch best zone
  // Airport passenger exit lag (minutes)
  passengerExitLagMinutes: 25,     // 25 minutes after landing
  // Preferred navigation app
  preferredNavigation: 'google',
};

// Bolt Heat TTL in milliseconds: 15 minutes (max 20 minutes)
export const BOLT_HEAT_TTL_MS = 15 * 60 * 1000;

// Rolling 24-hour work duration warning thresholds in minutes
export const WORK_HOURS_CAUTION_MINUTES = 10 * 60; // 10h
export const WORK_HOURS_STRONG_MINUTES = 11 * 60;  // 11h
export const WORK_HOURS_CRITICAL_MINUTES = 12 * 60; // 12h

// Default coordinates for Malta center (approx near Attard/Birkirkara)
export const MALTA_CENTER_COORDS = {
  lat: 35.8989,
  lng: 14.4500,
};

// OpenStreetMap standard tile attribution
export const OSM_ATTRIBUTION = '© OpenStreetMap contributors';

// Cache TTL constants in seconds
export const CACHE_TTL_WEATHER_SECONDS = 300;  // 5 minutes
export const CACHE_TTL_TRAFFIC_SECONDS = 120;  // 2 minutes
export const CACHE_TTL_AIRPORT_SECONDS = 180;  // 3 minutes
export const CACHE_TTL_CRUISE_SECONDS = 900;   // 15 minutes
export const CACHE_TTL_EVENTS_SECONDS = 1800;  // 30 minutes

