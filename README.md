# Ferrugia Bundy Drivers (Malta Y-Plate Operations)

**Ferrugia Bundy Drivers** is an operational decision-support application purpose-built for self-employed Malta Y-plate passenger transport drivers.

Its primary operational objective is:
> **"WHERE SHOULD I POSITION MY VEHICLE RIGHT NOW TO MAXIMISE EXPECTED EARNINGS PER ONLINE HOUR?"**

The system combines real-time live external signals (weather, traffic, airport arrivals, upcoming events, and driver-reported Bolt heat) with the driver's own historical shift performance to recommend the optimal repositioning zone across the Maltese Islands.

---

## Key Features

1. **Deterministic, Explainable Recommendations**: Every recommended zone displays an Opportunity Score (0–100), confidence level (`High`, `Medium`, `Low`), distance/time, and a transparent bulleted factor breakdown (e.g. `+14 Strong Friday evening baseline`, `+8 Active rain boosting ride demand`, `-15 Severe gridlock penalty`).
2. **Recommendation Stability (Hysteresis)**: Prevents erratic zone flip-flopping (e.g. Sliema ↔ Valletta) by requiring a configurable lead (+6 pts default) before switching the recommended zone.
3. **No Fake Live Data**: Production UI never fabricates traffic, flights, weather, or surge. Failed external feeds display as `Unavailable` or `Stale Cache` and gracefully reduce recommendation confidence.
4. **Driver Performance & Empirical Bayes Shrinkage**: Blends the driver's logged shifts with Malta fleet baseline priors to weight local performance fairly without overfitting small samples.
5. **Operational Fatigue & 12-Hour Safety Warning**: Monitors rolling 24-hour work duration across recorded shifts with automated caution (10h), strong warning (11h), and critical alerts (12h+).
6. **Financial Pacing Dashboard**: Built on Malta industry realities (20% Bolt platform commission, 50/50 driver/fleet split, 40% effective net share, €1,900 weekly target, and €3,290 monthly pace).
7. **Local-First Privacy**: Geolocation is processed strictly in memory for distance calculations; raw GPS coordinates are never stored or transmitted remotely. All shifts and settings persist locally in IndexedDB.

---

## Technology Stack

- **Framework**: [Next.js 15+](https://nextjs.org/) (App Router, Server Route Handlers)
- **Language**: [TypeScript](https://www.typescriptlang.org/) (Strict mode, zero `any`)
- **Styling**: [Tailwind CSS](https://tailwindcss.com/) with a professional operations-dashboard visual palette
- **Mapping**: [MapLibre GL JS](https://maplibre.org/) with OpenStreetMap-compatible vector/raster tiles
- **Client Persistence**: IndexedDB via `idb` (offline-capable, full JSON/CSV export & backup)
- **Unit Testing**: [Vitest](https://vitest.dev/)

---

## Getting Started

### Prerequisites
- Node.js >= 18.0.0 (Tested on Node.js v20+)
- npm >= 9.0.0

### Installation
```bash
npm install
```

### Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

### Running Unit Tests
```bash
npm test
```

### Building for Production
```bash
npm run build
npm start
```

---

## Live Data Sources

| Source | Provider | Refresh Interval | Cache TTL | Purpose |
|---|---|---|---|---|
| **Weather** | Open-Meteo API | ~5–10 min | 5 min | Rain mm, wind, precipitation probability |
| **Traffic** | TrafficMalta Public Feed | ~2 min | 2 min | Congestion levels, road incidents, gridlock penalty |
| **Airport Arrivals** | Malta International Airport (MIA) | ~3 min | 3 min | Flight arrivals in 30/60/90m, 25m passenger exit lag |
| **Public Events** | VisitMalta Events Portal | ~30 min | 30 min | Concerts, festivals, sports, public celebrations |
| **Bolt Heat** | Driver-supplied signal | On-demand | 15 min | Local heat levels (None, Normal, Busy, Very Busy) |

---

## Deployment

Deployable to [Vercel](https://vercel.com) or any standard Node.js HTTPS environment (HTTPS is required for browser Geolocation APIs).

---

## Documentation Links

- [Recommendation Engine Architecture](docs/recommendation-engine.md)
- [External Data Sources & Failure Modes](docs/data-sources.md)
