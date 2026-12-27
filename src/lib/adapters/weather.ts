import { WeatherData, SourceHealthItem } from '@/types/domain';
import { serverCache } from './cache';
import { CACHE_TTL_WEATHER_SECONDS } from '@/config/constants';

const CACHE_KEY = 'live_weather_malta';
const STALE_TOLERANCE_SECONDS = 3600; // 1 hour

export async function fetchMaltaWeather(): Promise<{
  data: WeatherData;
  health: SourceHealthItem;
}> {
  const startTime = Date.now();
  const cached = serverCache.get<WeatherData>(CACHE_KEY);

  if (cached.isFresh && cached.data) {
    return {
      data: cached.data,
      health: {
        name: 'weather',
        label: 'Open-Meteo Weather',
        status: 'healthy',
        lastSuccessfulFetch: cached.fetchedAt,
        lastAttemptedFetch: new Date().toISOString(),
        ageSeconds: cached.fetchedAt ? Math.floor((Date.now() - new Date(cached.fetchedAt).getTime()) / 1000) : 0,
        latencyMs: 1,
      },
    };
  }

  try {
    // Open-Meteo free API for Malta coordinates
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=35.8989&longitude=14.5146&current=temperature_2m,precipitation,rain,weather_code,wind_speed_10m&hourly=precipitation_probability,rain&forecast_days=1&timezone=Europe%2FBerlin';
    
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);

    const response = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'FleetDriverLive/1.0 (Malta; operations-decision-support)' },
      next: { revalidate: CACHE_TTL_WEATHER_SECONDS },
    });
    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`Open-Meteo HTTP ${response.status}: ${response.statusText}`);
    }

    const json = await response.json();
    const current = json.current || {};
    const hourly = json.hourly || {};

    // Locate current Malta hour index in hourly.time (fallback to 0 if unavailable)
    let currentHourIdx = 0;
    if (Array.isArray(hourly.time)) {
      const nowMalta = new Date();
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Malta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        hour12: false,
      }).formatToParts(nowMalta);
      const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '00';
      const targetHourPrefix = `${getPart('year')}-${getPart('month')}-${getPart('day')}T${getPart('hour')}:00`;
      const foundIdx = hourly.time.findIndex((t: unknown) => String(t).startsWith(targetHourPrefix));
      if (foundIdx >= 0) {
        currentHourIdx = foundIdx;
      }
    }

    // Compute next 3 hours total rain starting from current Malta hour
    let next3hRain = 0;
    if (Array.isArray(hourly.rain) && hourly.rain.length > currentHourIdx) {
      next3hRain = hourly.rain
        .slice(currentHourIdx, currentHourIdx + 3)
        .reduce((acc: number, val: number) => acc + (val || 0), 0);
    }

    const fetchedAt = new Date().toISOString();
    const weatherData: WeatherData = {
      status: 'live',
      temperatureC: typeof current.temperature_2m === 'number' ? current.temperature_2m : null,
      precipitationMm: typeof current.precipitation === 'number' ? current.precipitation : null,
      rainMm: typeof current.rain === 'number' ? current.rain : null,
      precipitationProbability:
        Array.isArray(hourly.precipitation_probability) &&
        hourly.precipitation_probability.length > currentHourIdx
          ? hourly.precipitation_probability[currentHourIdx]
          : null,
      weatherCode: typeof current.weather_code === 'number' ? current.weather_code : null,
      windSpeedKmh: typeof current.wind_speed_10m === 'number' ? current.wind_speed_10m : null,
      forecastNext3HoursRainMm: Math.round(next3hRain * 10) / 10,
      fetchedAt,
      source: 'Open-Meteo API',
    };

    serverCache.set(CACHE_KEY, weatherData, CACHE_TTL_WEATHER_SECONDS, STALE_TOLERANCE_SECONDS);

    return {
      data: weatherData,
      health: {
        name: 'weather',
        label: 'Open-Meteo Weather',
        status: 'healthy',
        lastSuccessfulFetch: fetchedAt,
        lastAttemptedFetch: fetchedAt,
        ageSeconds: 0,
        latencyMs: Date.now() - startTime,
      },
    };
  } catch (error: unknown) {
    const errorMsg = error instanceof Error ? error.message : 'Unknown weather fetch error';
    console.warn('[Weather Adapter] Fetch failed:', errorMsg);

    // If stale data is available in cache, return it with 'stale' status
    if (cached.data) {
      return {
        data: {
          ...cached.data,
          status: 'stale',
        },
        health: {
          name: 'weather',
          label: 'Open-Meteo Weather',
          status: 'stale',
          lastSuccessfulFetch: cached.fetchedAt,
          lastAttemptedFetch: new Date().toISOString(),
          ageSeconds: cached.fetchedAt ? Math.floor((Date.now() - new Date(cached.fetchedAt).getTime()) / 1000) : 0,
          errorSummary: errorMsg,
          isFallback: true,
        },
      };
    }

    // Completely unavailable
    return {
      data: {
        status: 'unavailable',
        temperatureC: null,
        precipitationMm: null,
        rainMm: null,
        precipitationProbability: null,
        weatherCode: null,
        windSpeedKmh: null,
        forecastNext3HoursRainMm: null,
        fetchedAt: new Date().toISOString(),
        source: 'Open-Meteo API (Unavailable)',
      },
      health: {
        name: 'weather',
        label: 'Open-Meteo Weather',
        status: 'unavailable',
        lastAttemptedFetch: new Date().toISOString(),
        errorSummary: errorMsg,
      },
    };
  }
}
