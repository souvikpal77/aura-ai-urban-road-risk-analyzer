# AURA System Architecture

AURA (**AI Urban Road-risk Analyzer**) is engineered around a strict separation between **deterministic kinematic risk scoring** and **optional natural-language AI interpretation**. This ensures every safety score, severity tier, and timeline milestone is reproducible and explainable, even when external AI services are unavailable.

---

## 1. End-to-End Architecture Diagrams

### Core Road-Risk Intelligence Pipeline (Authoritative Path)

```mermaid
flowchart TB
    A[Video / Scenario Input] --> B[Detection]
    B --> C[Tracking]
    C --> D[Trajectory Analysis]
    D --> E[Deterministic Risk Engine]
    E --> F[Safety Event]
    F --> G[SQLite Persistence]
    G --> H[Investigation / Insights / Hotspots]
    H --> I[Intervention Insight]
```

### Optional AI Interpretation Path (Advisory Only)

```mermaid
flowchart LR
    C[Application Context<br/>SQLite Events & Aggregated Analytics] --> G[Server-side Gemini<br/>@google/genai Interactions API]
    G --> O[Interpretation / Summary / Briefing]
    O --> H[Human Operator]
    C -. Graceful Fallback when AI Unavailable .-> D[Deterministic Telemetry Briefs]
    D --> H
```

---

## 2. Layer Responsibilities

### Frontend (`src/`)

Built with **React 19, TypeScript, Tailwind CSS v4, Recharts, and Lucide Icons**:

- **Landing & Vision Hero (`src/components/LandingPage.tsx`, `AuraVisionHeroPanel.tsx`)**: Introduces proactive trajectory risk detection with a real-time vector preview of detection brackets, tracking trails, lookahead paths, and TTC margin.
- **Safety Console Shell (`src/components/ConsoleShell.tsx`)**: Responsive workspace navigation (desktop fixed sidebar + accessible modal mobile drawer) connecting all operational modules.
- **Overview (`src/components/OverviewPage.tsx`)**: Live scenario analysis preview paired with SQLite-backed summary KPIs, chronological activity chart, recent events, and emerging contexts.
- **Live Analysis (`src/components/LiveAnalysisPage.tsx`)**: Supports deterministic multi-actor demonstration scenarios and user-uploaded road video clips (`MP4`/`WebM`/`MOV`) with keyframe capture, live 0–100 radial gauge, contributing-factor breakdown, playback timeline, reduced-motion awareness, and SQLite event recording.
- **Risk Events & Investigation (`src/components/RiskEventsPage.tsx`, `EventDetailDrawer.tsx`, `EventInvestigationContent.tsx`)**: Multi-criteria filtering (`Severity`, `Interaction`, `Time`, `Search`), operator workflow states (`Recorded`, `Reviewed`, `Flagged`), exact filtered-set summarization, factor evidence integrity view, provenance metadata, and analyst Q&A.
- **Safety Intelligence & Emerging Hotspots (`src/components/InsightsPage.tsx`, `HotspotsPage.tsx`)**: Deterministic aggregation from SQLite (`src/utils/insightsAnalytics.ts`) with low-sample safeguards (`< 3` timestamped events withhold peak-period claims; `< 6` events surface a `LIMITED SAMPLE` notice; single events suppress percentages) and context-only hotspot grouping (`hasCoordinates: false`).
- **Methodology & Settings (`src/components/MethodologyPage.tsx`, `SettingsPage.tsx`)**: Live documentation synchronized with active SQLite `RiskEngineConfig` thresholds and configurable dark/light workspace appearance.

### Backend (`server.ts`, `server/`)

Built with **Node.js, Express, and `better-sqlite3`**:

- **API & Validation (`server.ts`)**: Exposes `/api/health`, `/api/events`, `/api/events/:id`, `/api/events/:id/status`, `/api/settings`, `/api/insights/summary`, `/api/analyze/frame`, and `/api/ai/*` routes with schema sanitization, integer/allowlist validation, 6 MB JSON body caps, and security headers (`X-Content-Type-Options: nosniff`, `Referrer-Policy`).
- **Persistence (`server/db.ts`)**: Manages `data/aura.db` in WAL mode with parameterized prepared statements, `CHECK` constraints, additive schema migration, and automatic PoC seed initialization when the database is empty.
- **Production Static Serving (`server.ts`)**: When `NODE_ENV=production` and `dist/` exists, Express serves the prebuilt Vite SPA directly with no Vite middleware, no `/@vite/client`, and no HMR WebSocket server.

### Deterministic Risk Engine (`src/engine/riskEngine.ts`)

Responsible for authoritative risk evaluation:

- Piecewise-linear scenario actor interpolation and lookahead velocity projection (`sampleScenarioActorsAtTime`).
- Pairwise frame evaluation (`evaluateSceneFrame`, `assessPairwiseRisk`) computing ground separation in meters, radial closing speed (`m/s`), Closest Point of Approach (CPA) convergence (`minFutureDistance <= 2.6m` within `0 < tClosest <= 4.5s`), and TTC-style margin (`distance / closingSpeed`).
- Server-reused scoring (`scoreObservedInteraction`) converting uploaded video frame observations into deterministic scores using active SQLite thresholds (`DEFAULT_RISK_ENGINE_CONFIG` or customized `Settings`).
- Additive five-factor breakdown (`trajectoryConflict`, `closingSpeed`, `proximity`, `ttcSignal`, `vulnerableUserWeight`) summed and clamped to `0–100`, mapped to `LOW | MODERATE | HIGH | CRITICAL`.
- Rule-based infrastructure intervention recommendations (`buildInterventions`).

### Computer Vision Architecture (`cv_pipeline/` vs. Browser Execution)

AURA distinguishes clearly between its **edge reference architecture** and **hosted web proof-of-concept execution**:

| Capability | Edge Reference (`cv_pipeline/detector_pipeline.py`) | Browser & Server Web PoC |
| :--- | :--- | :--- |
| **Ingestion** | OpenCV (`cv2.VideoCapture`) on RTSP/MP4 streams | Predefined scenario telemetry + browser `<video>` HTML5 canvas frame capture |
| **Detection & Tracking** | YOLO-compatible detector + ByteTrack multi-object tracking | Deterministic scenario tracks (`PED-17`, `2W-24`) + server-side Gemini multimodal frame inspection (`/api/analyze/frame`) |
| **Ground-Plane Calibration** | Camera homography matrix mapping pixels to meters | Scenario-level `pixels_per_meter` scale or frame-estimated spacing in uploaded clips |
| **Risk Scoring** | `compute_ttc_and_conflict` mirroring `riskEngine.ts` | `src/engine/riskEngine.ts` (`assessPairwiseRisk` & `scoreObservedInteraction`) |

> Note: Running `cv_pipeline/detector_pipeline.py` in a standalone edge deployment requires external Python packages (`opencv-python`, `ultralytics`) not bundled in the Node/React web runtime.

### AI Layer (`server/gemini.ts`)

- Executes strictly on the server via `@google/genai` (`ai.interactions.create`, model `gemini-4-hydrogen`) using `process.env.GEMINI_API_KEY`.
- **Does not** set risk scores, severity classifications, or thresholds.
- Operates on structured telemetry or analytics JSON treated explicitly as untrusted data inside `system_instruction` boundaries (`explainRiskEventWithGemini`, `answerEventQuestionWithGemini`, `summarizeEventsWithGemini`, `generateInsightsBriefWithGemini`).
- Validates HTTP/API errors via exponential backoff (`withRetry` on `429`, `500`, `503`) and typed `GeminiServiceError` responses, triggering deterministic template/analytics fallbacks across the UI whenever unavailable.

---

## 3. Production Runtime Topology

```text
React / Vite Static Build (dist/)
        │
        ▼
Node.js / Express Server (server.ts, NODE_ENV=production)
   ├── Static SPA Assets (dist/index.html + dist/assets/*)
   ├── REST & Analytics APIs (/api/events, /api/settings, /api/insights/summary)
   ├── SQLite Persistence (data/aura.db via better-sqlite3 WAL)
   └── Optional Server-Side Gemini Layer (server/gemini.ts)
```
