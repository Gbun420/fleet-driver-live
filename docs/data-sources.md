# External Data Sources & Failure Modes

Ferrugia Bundy Drivers adheres to the strict **No Fake Live Data** rule:
- Production UI never displays fabricated traffic, weather, flights, or events.
- If a source fails or changes format, it displays as `Unavailable` or `Stale Cache`.
- The recommendation engine recalculates with lowered confidence instead of failing.

---

## Source Inventory

### 1. Open-Meteo Weather
- **Endpoint**: `https://api.open-meteo.com/v1/forecast`
- **Parameters**: `latitude=35.8989`, `longitude=14.5146` (Malta), `current=temperature_2m,precipitation,rain,weather_code,wind_speed_10m`
- **Freshness TTL**: 5 minutes (stale tolerance 60 min).
- **Influence**: Rain $> 2$ mm adds $+8$ pts; scattered showers add $+4$ pts.

### 2. TrafficMalta Public Feed
- **Endpoint**: `https://traffic.transport.gov.mt/public-traffic-status`
- **Method**: Server-side fetch with HTML/JSON resilient parsing.
- **Freshness TTL**: 2 minutes (stale tolerance 10 min).
- **Influence**: Free flow $= +8$ pts, Moderate flow $= +16$ pts, Heavy $= +7$ pts, Severe Gridlock $(>80\%) = -15$ pts penalty.

### 3. Malta International Airport (MIA) Arrivals
- **Endpoint**: `https://www.maltairport.com/wp-json/fl/v1/flights?type=arrivals`
- **Method**: Official JSON arrivals feed parsing.
- **Freshness TTL**: 3 minutes (stale tolerance 15 min).
- **Exit Lag**: Configurable 15–35 min lag (default 25 min) modeling baggage collection and terminal exit to the taxi rank.
- **Influence**: Calculates Airport Pressure Index ($0–100$) boosting Airport/Luqa and adjacent southern zones.

### 4. VisitMalta Events Portal
- **Endpoint**: `https://www.visitmalta.com/en/events-calendar/`
- **Method**: Dynamic events calendar parser with locality mapping to standard Zone IDs.
- **Freshness TTL**: 30 minutes (stale tolerance 2 hours).
- **Influence**: Adds $+6$ to $+10$ points to the host zone for high-attendance cultural/sporting/music events.

### 5. Manual Bolt Heat
- **Source**: Driver reporting via modal (None, Normal, Busy, Very Busy).
- **Expiry**: Strict 15-minute TTL. Observations older than 20 minutes are ignored completely.
