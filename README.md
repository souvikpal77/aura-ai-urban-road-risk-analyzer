# AURA — AI Urban Road-risk Analyzer

> **Don't wait for the crash. Detect the danger.**

AURA is a proactive road-safety intelligence platform that analyzes interactions between pedestrians, two-wheelers, and vehicles to identify emerging road-risk patterns before they become incidents. Designed as a decision-support tool for municipal road-safety teams, traffic engineers, and mobility researchers, AURA prioritizes explainable trajectory reasoning over black-box alerts or post-crash counting.

---

## 1. Product Overview

Conventional traffic monitoring systems react after collisions happen or count isolated objects per frame. AURA shifts focus to **pairwise road-user interactions**—specifically protecting vulnerable pedestrians and two-wheeler riders—by evaluating spatial separation, closing velocity, trajectory convergence, and Time-to-Collision (TTC) buffers across time.

AURA combines:
- Computer vision (edge reference pipeline and multimodal frame inspection)
- Object detection and persistent track association
- Trajectory projection and Closest Point of Approach (CPA) convergence analysis
- Proximity and closing-risk evaluation
- Explainable deterministic `0–100` risk scoring
- Persistent SQLite safety-event logging
- Event investigation and operator review workflows
- Pattern, interaction, and context-based hotspot analytics
- Engineering-oriented intervention recommendations
- Optional server-side Gemini natural-language interpretation

---

## 2. Core Capabilities

| Capability | Purpose | Implementation |
| :--- | :--- | :--- |
| **Live Road-Scene Analysis** | Real-time playback of deterministic urban crossing/conflict scenarios plus user-uploaded video frame inspection | `LiveAnalysisPage.tsx`, `riskEngine.ts` |
| **Explainable Risk Scoring** | Transparent `0–100` score decomposed into five additive physical/exposure factors | `assessPairwiseRisk`, `scoreObservedInteraction` |
| **Safety Event Persistence** | Records threshold-crossing or manually saved conflicts with timelines and provenance | `server/db.ts` (`data/aura.db`) |
| **Event Investigation** | Multi-filter table (`Severity`, `Interaction`, `Time`, `Search`), evidence drawer, status workflow, and analyst Q&A | `RiskEventsPage.tsx`, `EventInvestigationContent.tsx` |
| **Safety Intelligence & Hotspots** | Aggregates distributions, peak-risk windows, dominant pairs, and context-level conflict areas from SQLite | `insightsAnalytics.ts`, `InsightsPage.tsx`, `HotspotsPage.tsx` |
| **Methodology & Responsible AI** | Live documentation synchronized with active SQLite thresholds, pipeline boundaries, and PoC limitations | `MethodologyPage.tsx`, `methodologySpec.ts` |
| **Optional AI Briefings** | Translates computed telemetry and SQLite analytics into concise operator summaries with deterministic fallbacks | `server/gemini.ts` |

---

## 3. How AURA Works

```text
Video / Scenario Input
        │
        ▼
Detection & Tracking          (Identify road users and maintain cross-frame IDs)
        │
        ▼
Trajectory Analysis           (Project movement vectors, separation, and closing speed)
        │
        ▼
Deterministic Risk Engine     (Compute 0–100 score, TTC signal, and 5 factor weights)
        │
        ▼
Safety Event (SQLite)         (Persist interactions exceeding configured threshold)
        │
        ▼
Investigation & Insights      (Analyze patterns, hotspots, and engineering interventions)
```

---

## 4. System Architecture

AURA runs as a unified TypeScript full-stack web application alongside an extensible Python edge computer-vision reference pipeline. For detailed component diagrams and data-flow boundaries, see [ARCHITECTURE.md](./ARCHITECTURE.md).

```text
┌──────────────────────────────────┐       REST JSON (/api/*)       ┌────────────────────────────────────┐
│ React + TypeScript Frontend      │ ◄────────────────────────────► │ Node / Express Server (server.ts)  │
│ Overview · Live Analysis         │                                │ Validation · APIs · Static Serving │
│ Risk Events · Insights · Hotspots│                                └──────────┬──────────────┬──────────┘
│ Methodology · Settings           │                                           │              │
└──────────────────────────────────┘                                           ▼              ▼
                                                                    ┌───────────────┐  ┌─────────────────┐
                                                                    │ SQLite (WAL)  │  │ Gemini SDK      │
                                                                    │ data/aura.db  │  │ (Server-side)   │
                                                                    └───────────────┘  └─────────────────┘
```

---

## 5. Risk Intelligence

AURA evaluates pairwise road-user interactions on a **0–100 deterministic scale** governed by configurable SQLite settings (`DEFAULT_RISK_ENGINE_CONFIG`):

| Severity Tier | Score Range (Default PoC) | Operational Meaning |
| :--- | :--- | :--- |
| **LOW** | `0 – 24` | Nominal separation margin along non-conflicting paths |
| **MODERATE** | `25 – 49` | Narrowing separation or early caution warranted in a shared zone |
| **HIGH** | `50 – 74` | Converging trajectories with elevated closing speed |
| **CRITICAL** | `75 – 100` | Tight spatial buffer, active path conflict, and low TTC-style margin |

> **Important Notice:** These are configurable AURA proof-of-concept risk bands and are **not** official road-safety standards, crash probabilities, or validated public-road safety thresholds.

### Implemented Contributing Factors

Every score sums five inspectable components (default max weights total `100` points):

1. **Trajectory Conflict (`+32` max)**: Evaluates future path convergence via Closest Point of Approach (CPA) geometry and projected minimum separation.
2. **Closing Speed (`+24` max)**: Measures radial approach velocity (`m/s`) along the line of sight between two road users.
3. **Relative Proximity (`+20` max)**: Evaluates instantaneous ground separation in meters relative to the configured proximity alert radius (`7.5 m` default).
4. **TTC-Style Signal (`+16` max)**: Activated when paths converge below the configured warning window (`3.5 s` default) using `distance / closingSpeed`.
5. **Vulnerable Road-User Exposure (`+8` max)**: Prioritizes interactions involving pedestrians, two-wheelers, and bicycles (`+8` when both are vulnerable users; `+5` when one is vulnerable).

---

## 6. AI Architecture

AURA enforces a strict architectural boundary between **authoritative risk scoring** and **generative interpretation**:

```text
INPUT TELEMETRY ──► DETERMINISTIC RISK ENGINE ──► AUTHORITATIVE SCORE & TIER (0–100)

SQLITE CONTEXT  ──► SERVER-SIDE GEMINI LAYER  ──► NATURAL-LANGUAGE INTERPRETATION
```

- **Deterministic Intelligence (`src/engine/riskEngine.ts`, `src/utils/insightsAnalytics.ts`)**: Exclusively responsible for calculating risk scores, severity classifications, TTC margins, factor breakdowns, distributions, and hotspot rankings.
- **Gemini (`server/gemini.ts`)**: Used strictly server-side via `@google/genai` (`ai.interactions.create`) for optional:
  - Event safety briefings (`/api/ai/explain-event`)
  - Interactive event Q&A (`/api/ai/ask-event`)
  - Filtered multi-event summaries (`/api/ai/summarize-events`)
  - Executive insights briefs (`/api/ai/insights-brief`)
  - Keyframe detection extraction on user-uploaded video clips (`/api/analyze/frame`, whose observations are still scored deterministically by `scoreObservedInteraction`)
- **Graceful Fallback**: When `GEMINI_API_KEY` is unset or an upstream request fails (`429`/`500`/`503`), core analytics, risk scoring, SQLite persistence, and Insights remain operational using deterministic narrative builders.

---

## 7. Application Workflow & Product Experience

Because AURA ships as a web application without static marketing screenshots in the repository, its core capabilities are organized across seven interactive console surfaces:

1. **Overview**: Opens directly into a live road-analysis preview paired with real-time factor signals, SQLite KPI counts, chronological event activity, recent events, and emerging contexts.
2. **Live Analysis**: Central workspace supporting deterministic scenario playback (`Safe Crossing`, `Moderate Conflict`, `Critical Near-Miss`, `High-Density Mixed Traffic`), overlay toggles (`Trajectories`, `Predicted Path`, `Interaction Zone`), timeline scrubbing, local video upload frame inspection, automatic event capture, and intervention guidance.
3. **Risk Events**: Filterable SQLite event log (`Severity`, `Interaction`, `Time`, `Search`) with exact filtered-set pattern summaries and deletion error alerts.
4. **Event Investigation**: Slide-over drawer and inline inspector displaying the 5-factor breakdown, milestone timeline, scene preview, engineering interventions, provenance metadata, `Recorded | Reviewed | Flagged` workflow status, and analyst Q&A.
5. **Safety Intelligence (`Insights`)**: Executive metrics, severity distribution, chronological/daily trend chart, road-user pair breakdowns, peak-risk windows, low-sample honesty notices, and optional Gemini intelligence brief.
6. **Emerging Hotspots**: Groups recorded events by observed scenario/location context with `hasCoordinates: false` geographic transparency.
7. **Methodology**: Documents the 7-stage pipeline, tracking concept, synchronized Risk Engine thresholds, Responsible AI commitments, PoC limitations, and deployment evolution.

---

## 8. Repository Structure

```text
.
├── server.ts                   # Express API entry point, validation, and dev/prod serving
├── server/
│   ├── db.ts                   # better-sqlite3 WAL setup, schema, PoC seeding, prepared queries
│   └── gemini.ts               # Server-side @google/genai wrapper with retries and typed errors
├── src/
│   ├── App.tsx                 # Top-level state orchestration and section routing
│   ├── engine/
│   │   └── riskEngine.ts       # Deterministic pairwise kinematics, CPA, TTC, and 0–100 scoring
│   ├── data/
│   │   ├── methodologySpec.ts  # Synchronized pipeline, factor, Responsible AI, and roadmap specs
│   │   ├── scenarios.ts        # Multi-actor scenario registry
│   │   └── scenario_*.json     # Deterministic PoC scenario definitions
│   ├── services/
│   │   └── api.ts              # Typed frontend REST client
│   ├── utils/
│   │   ├── eventInvestigation.ts # Filtering, summary counts, and deterministic explanations
│   │   └── insightsAnalytics.ts  # Distribution, timeline, peak-period, and hotspot aggregation
│   ├── types/
│   │   └── aura.ts             # Shared TypeScript interfaces
│   └── components/             # Landing page, Console shell, and all 7 console views
├── cv_pipeline/
│   ├── README.md               # Edge CV pipeline overview
│   └── detector_pipeline.py    # Reference Python + OpenCV + YOLO/ByteTrack implementation
├── tests/                      # 25 automated Node/tsx unit & integration tests
├── data/                       # Runtime SQLite database location (git-ignored)
├── ARCHITECTURE.md             # Technical architecture and Mermaid data-flow diagrams
├── LICENSE                     # MIT License
└── .env.example                # Environment variable template
```

---

## 9. Technology Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Recharts 3, Lucide React
- **Backend**: Node.js (`>= 22.14.0`), Express 4, `tsx` (development), `dotenv`
- **Database**: SQLite via `better-sqlite3` (WAL mode)
- **AI SDK**: `@google/genai` (`gemini-4-hydrogen`, server-side only)
- **Edge CV Reference**: Python, OpenCV, Ultralytics YOLO / ByteTrack (`cv_pipeline/`)
- **Testing**: `node:test` + `tsx` + `react-dom/server`

---

## 10. Data and Persistence

- **Storage Engine**: Local SQLite database stored at `data/aura.db` (`WAL` journal mode enabled).
- **Tables**:
  - `risk_events`: Stores event code (`EVT-2027-XXXX`), ISO timestamp, scenario metadata, `data_origin` (`DEMO_SCENARIO` or `UPLOADED_VIDEO`), road-user pair & track IDs, `risk_level`, `risk_score`, `ttc_seconds`, `proximity_label`, `trajectory_conflict`, JSON-serialized `factor_breakdown_json`, `timeline_json`, `recommended_interventions_json`, optional `ai_explanation`, and workflow `status` (`Recorded | Reviewed | Flagged`).
  - `risk_settings`: Single-row configuration (`id = 1`) holding active weights, tier thresholds, TTC thresholds, and proximity alert radius.
- **Initial Seeding**: On first startup when `risk_events` is empty, `server/db.ts` seeds five clearly labeled `DEMO_SCENARIO` records and default PoC threshold settings so inspection views work immediately without fabricating production telemetry.

---

## 11. API / Backend Architecture

| Method & Route | Description |
| :--- | :--- |
| `GET /api/health` | Returns operational status, SQLite readiness, and server `aiConfigured` boolean |
| `GET /api/events` | Lists up to 200 persisted events with optional `level` and `search` query filters |
| `GET /api/events/:id` | Retrieves a single event by positive integer ID |
| `POST /api/events` | Validates, sanitizes, and persists a new safety event (`201 Created`) |
| `PATCH /api/events/:id/status` | Updates workflow status (`Recorded`, `Reviewed`, `Flagged`) |
| `DELETE /api/events/:id` | Deletes an event by positive integer ID |
| `GET /api/settings` | Returns active `RiskEngineConfig` from SQLite |
| `PUT /api/settings` | Validates ordering (`moderateMin < highMin < criticalMin <= 95`) and persists thresholds |
| `GET /api/insights/summary` | Computes deterministic summary, distribution, timeline, pairs, peak periods, hotspots, and recommendations |
| `POST /api/analyze/frame` | Inspects a base64 JPEG/PNG video keyframe (`< 4.5 MB` cleaned base64) and runs deterministic risk scoring |
| `POST /api/ai/explain-event` | Generates and persists a 2-paragraph Gemini briefing for a SQLite event |
| `POST /api/ai/ask-event` | Answers bounded analyst questions grounded in a SQLite event's evidence |
| `POST /api/ai/summarize-events` | Summarizes exact SQLite events matching validated `eventIds` (up to 200 IDs, max 25 analyzed) |
| `POST /api/ai/insights-brief` | Produces a 3-part structured narrative brief from computed SQLite analytics |

---

## 12. Security

AURA is structured as a **single-operator proof-of-concept console** with the following implemented controls:

- **Server-Side Secrets Only**: `GEMINI_API_KEY` is read exclusively in Node.js (`server.ts`, `server/gemini.ts`); `@google/genai` and `VITE_*` secrets never enter the browser bundle.
- **Parameterized SQLite Queries**: All reads and writes in `server/db.ts` use `better-sqlite3` prepared statements (`?` and named `@param` bindings) with schema `CHECK` constraints.
- **Input & Payload Validation**: Request bodies are bounded (`6 MB` JSON limit), malformed JSON returns clean `400` responses, strings are stripped of control characters and length-capped, status transitions use allowlists, event IDs and `eventIds` arrays are validated as positive integers, and uploaded frame payloads enforce `image/jpeg|png` and base64 length limits.
- **Safe Output & Headers**: React renders AI outputs as plain text (zero `dangerouslySetInnerHTML` or dynamic code execution), and Express sets `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.
- **Current Auth Boundary**: User authentication, RBAC, and API rate limiting are not implemented in this single-operator PoC and are planned for multi-operator deployment.

---

## 13. Responsible AI and Limitations

- **Human-in-the-Loop Decision Support**: Designed to help road-safety teams prioritize physical field reviews and engineering interventions—never for automated ticketing or enforcement.
- **No Crash Prediction Claim**: Risk scores (`0–100`) reflect deterministic heuristic severity of proximity and converging trajectories, not statistical crash probabilities.
- **Provenance & Honesty Under Sparse Data**: Every event tags `DEMO_SCENARIO` vs. `UPLOADED_VIDEO`. Insights with `< 3` timestamped events withhold peak-period claims, `< 6` events show a `LIMITED SAMPLE` banner, and single-event sets suppress percentages.
- **Privacy-Aware Design**: Assigns ephemeral track labels (`PED-17`, `2W-24`) without facial recognition, license-plate reading, or biometric tracking; Gemini calls set `store: false`.
- **Explicit PoC Limitations**:
  - No geographic latitude/longitude GPS coordinates (`hasCoordinates: false`).
  - No traffic-volume exposure denominators (e.g., risk per 1,000 crossings).
  - No multi-camera identity handoff across intersections.
  - Camera homography calibration is required for exact physical speed measurements on field feeds.
  - Uploaded clip inspection operates on user-selected keyframes rather than continuous in-browser multi-object tracking.

---

## 14. Testing and Verification

Verified repository engineering baseline:

- **Automated Test Suite (`25 / 25` passing)** via `npx tsx --test tests/*.test.ts`:
  - `tests/riskEngine.test.ts` (5 tests): Tier classification, `Safe Crossing` stability, `Moderate Interaction` isolation, `Critical Near-Miss` `LOW → MODERATE → HIGH → CRITICAL → LOW` escalation, and additive factor breakdown integrity.
  - `tests/eventsInvestigation.test.ts` (6 tests): SQLite persistence/status lifecycle, multi-criteria filtering, SSR investigation rendering, empty state, Gemini `503` fallback, and factor arithmetic integrity.
  - `tests/insightsAnalytics.test.ts` (10 tests): Empty/single-event guards, tier counts, interaction averages, timeline grouping, `< 6` limited-sample behavior, hotspot `hasCoordinates: false`, timestamp resilience, recommendations, and Gemini brief fallback.
  - `tests/methodology.test.ts` (4 tests): Synchronization with `RiskEngineConfig`, 1:1 `RiskFactorBreakdown` key alignment, pipeline/roadmap constraints, and Responsible AI provenance rendering.
- **TypeScript Check**: `npm run lint` (`tsc --noEmit`) passes with `0` errors.
- **Production Build & Runtime Verification**: `npm run build` compiles clean production bundles (`dist/`) with zero `/@vite/client` references, zero Vite HMR activation under `NODE_ENV=production`, and zero client-exposed API secrets.

---

## 15. Local Development

### Prerequisites

- **Node.js**: `>= 22.14.0`
- **npm**: `>= 10.x`

### Setup & Run

```bash
# 1. Install dependencies
npm install

# 2. Create local environment file from template
cp .env.example .env

# 3. Start full-stack development server (Express API + Vite middleware on port 3000)
npm run dev
```

Available scripts defined in `package.json`:

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts `tsx server.ts` with Express APIs and Vite dev middleware |
| `npm run lint` | Runs `tsc --noEmit` static TypeScript verification |
| `npm run build` | Compiles production client assets into `dist/` via `vite build` |
| `npm start` | Starts `node server.ts` (serves `dist/` statically when `NODE_ENV=production`) |
| `npm run clean` | Removes `dist/` and `server.js` artifacts |
| `npx tsx --test tests/*.test.ts` | Executes all 25 unit and integration tests |

---

## 16. Production Architecture

```text
React / Vite Build (dist/) ──► Node / Express (server.ts) ──► Static Frontend + /api/* ──► SQLite (data/aura.db)
                                                                      │
                                                                      └──► Optional Server-Side Gemini
```

Build and run in production mode:

```bash
npm run build
NODE_ENV=production npm start
```

When `NODE_ENV=production` and `dist/` is present, `server.ts` mounts `express.static(distPath)` and serves `dist/index.html` directly—Vite middleware and HMR WebSockets are not started.

---

## 17. Configuration

Configure environment variables in `.env` (see `.env.example`):

```env
GEMINI_API_KEY="your_key_here"
APP_URL="http://localhost:3000"
```

- `GEMINI_API_KEY`: Server-side API key for optional Gemini safety explanations, Q&A, insights briefs, and uploaded video frame inspection. Never commit real keys or expose them with a `VITE_` prefix.
- `APP_URL`: Base URL where the application is hosted.

---

## 18. Future Evolution

Capabilities documented below represent planned engineering stages beyond the current proof of concept:

- Fixed-camera homography calibration using site ground-control points
- GPS-referenced intersections for true spatial hotspot mapping
- Traffic-volume exposure normalization alongside raw event counts
- Continuous edge deployment of `cv_pipeline/detector_pipeline.py` (OpenCV + YOLO + ByteTrack)
- Multi-camera cross-junction track association
- Field calibration and empirical validation of TTC and proximity thresholds
- Multi-user authentication, role-based access control, and API rate limiting
- High-throughput time-series event ingestion pipelines

---

## 19. License

This project is licensed under the **MIT License** — see [LICENSE](./LICENSE) for details.
