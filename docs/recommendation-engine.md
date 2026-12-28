# Recommendation Engine Architecture

This document describes the scoring methodology, factor weighting, confidence estimation, Bayesian shrinkage, and hysteresis stability used in Ferrugia Bundy Drivers.

---

## 1. Core Principles

The recommendation engine answers:
> **"WHERE SHOULD I POSITION MY VEHICLE RIGHT NOW TO MAXIMISE EXPECTED EARNINGS PER ONLINE HOUR?"**

Recommendations are:
- **Deterministic**: The same input state produces the exact same output score.
- **Explainable**: Every recommendation returns an auditable breakdown of positive and negative factor contributions.
- **Stable**: Hysteresis prevents rapid flip-flopping between closely scoring zones.
- **Non-Linear on Traffic**: High activity is rewarded, but severe gridlock is heavily penalized because slow trip turnaround destroys driver earnings per hour.

---

## 2. Factor Definitions & Component Weights

Opportunity scores are normalized on a scale from **0 to 100**.

| Component | Range | Source | Description |
|---|---|---|---|
| **Base Demand Prior** | `0 to 25` | `config/zones.ts` | Day-of-week and 4-hour slot empirical demand for each Malta zone. |
| **Personal History** | `0 to 25` | `lib/engine/history.ts` | Empirical Bayes shrinkage blending driver's recorded shift earnings with the Malta baseline prior. |
| **Live Traffic Activity** | `0 to 20` | `lib/adapters/traffic.ts` | Moderate congestion indicates healthy active movement. |
| **Airport / Events / Weather** | `0 to 20` | Live adapters | Rain boost, MIA arrivals with 25-minute exit lag, and nearby events. |
| **Manual Bolt Heat** | `0 to 20` | Driver reporting | Driver-reported app surge/heat (expires after 15 minutes). |
| **Distance Penalty** | `0 to -20` | Haversine formula | Penalizes repositioning cost (~1.3 pts per km beyond 1.5 km). |
| **Severe Gridlock Penalty**| `0 to -20` | TrafficMalta | Disincentivizes zones where congestion > 80% stalls turnaround. |

---

## 3. Empirical Bayesian Shrinkage for Driver History

To prevent overfitting small shift datasets:
- If a driver has only 1 shift in St Julian's with high earnings, it is shrunk toward the overall Malta prior (~€22/hr).
- Formula:
  $$\lambda = \frac{n}{n + m}$$
  $$\bar{x}_{\text{shrunk}} = \lambda \bar{x}_{\text{sample}} + (1 - \lambda) \mu_{\text{prior}}$$
  where $m = 5$ shifts and $n$ is effective hours with half-life recency decay of 45 days.
- As the driver logs 15+ shifts in a zone, $\lambda \to 1$ and local evidence dominates with `High` confidence.

---

## 4. Recommendation Stability (Hysteresis)

To eliminate recommendation thrashing:
- The incumbent recommended zone is retained unless a challenger zone exceeds it by at least **6 points** (`hysteresisThresholdPoints`).
- **Exception**: If the incumbent zone experiences severe gridlock ($\le -10$ penalty), the system switches immediately to the highest free-flowing zone.
