# AURA — AI Urban Road-risk Analyzer

> **Don't wait for the crash. Detect the danger.**

AURA is a proactive road-safety intelligence proof of concept built for the **Road Safety Innovation Challenge and Hackathon 2027**. Instead of reacting after crashes happen, AURA analyzes road-scene interactions to detect converging trajectories, shrinking Time-to-Collision (TTC) margins, and recurring conflict hotspots—with a primary focus on protecting **two-wheeler riders and pedestrians**.

---

## 1. Project Overview

AURA is a **decision-support and safety intelligence platform** for traffic authorities, municipal road-safety teams, smart-city operators, and researchers. It is **not** an automated enforcement system.

Core workflow:

`VIDEO → DETECTION → TRACKING → TRAJECTORY → RISK ENGINE → SAFETY EVENT → INTERVENTION INSIGHT`

### Key Capabilities

- **Demo Mode & Video Frame Inspection**: Runs deterministic multi-object urban scenarios (`Safe Crossing`, `Moderate Conflict`, `Critical Near-Miss`, `High-Density Mixed Traffic`) at 60 fps and supports user-uploaded traffic video clips with server-side Gemini multimodal frame inspection.
- **Deterministic Risk Engine**: Computes a transparent `0–100` risk score decomposed into trajectory conflict, closing speed, spatial proximity, TTC-style buffer, and vulnerable road-user exposure.
- **Persistent Safety Event Log**: Stores recorded events, timelines, and configurable thresholds in SQLite (`data/aura.db`).
- **Hotspot & Pattern Intelligence**: Ranks conflict corridors and visualizes peak hours, severity distributions, and road-user pair risks.
- **AI Safety Briefings (Gemini)**: Uses the server-side `@google/genai` Interactions API (`gemini-4-hydrogen`) strictly to translate deterministic risk-engine telemetry into readable explanations and engineering intervention summaries.

---

## 2. Architecture

- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 + Recharts + Lucide Icons (`src/`).
- **Backend**: Express + TypeScript (`server.ts`, `server/db.ts`, `server/gemini.ts`) serving validated `/api/*` endpoints and Vite/static assets on port `3000`.
- **Database**: SQLite (`better-sqlite3` with WAL mode and parameterized queries) in `data/aura.db`.
- **Edge Computer-Vision Reference**: Python + OpenCV + YOLO/ByteTrack reference module in `cv_pipeline/detector_pipeline.py` matching the web console's telemetry schema.

---

## 3. Agentic Threat Modeling & Security Controls

### Threat Summary Table

| Threat Zone | Identified Risks | Implemented Countermeasures |
| :--- | :--- | :--- |
| **Input Surfaces** | Oversized or malformed payloads on `/api/events`, `/api/settings`, `/api/analyze/frame`; invalid image MIME types or malicious strings. | Strict TypeScript schema validation (`validateCreateEventPayload`, `validateSettingsPayload`), control-character sanitization, bounded string lengths, 6 MB JSON body limit, and `400 Bad Request` responses on invalid payloads. |
| **Planning & Reasoning** | Prompt injection embedded in event descriptions or analyst Q&A inputs attempting to override AI instructions or fabricate metrics. | Server-side `system_instruction` frames event JSON and analyst queries strictly as untrusted data; Gemini is constrained to explain only supplied deterministic telemetry. |
| **Tool Execution** | Model errors, rate limits (`429`), or unverified parameters causing crashes or silent fallbacks. | Exponential backoff retry on recoverable statuses (`429`, `500`, `503`), typed `GeminiServiceError` propagation, and clean HTTP error messages without exposing stack traces. |
| **Memory & State** | SQL injection, `undefined` database writes, or uncleaned partial persistence. | Parameterized `better-sqlite3` prepared statements (`?` and named `@param` bindings), strict `CHECK` constraints, and explicit sanitization before writes. |
| **Inter-System Communication** | `GEMINI_API_KEY` leakage to client bundle, insecure headers, or untrusted proxy behavior. | All `@google/genai` SDK calls execute strictly server-side (`server/gemini.ts`); `X-Content-Type-Options: nosniff` and `Referrer-Policy` headers enforced; `.env` secrets excluded from version control. |

---

## 4. Prerequisites & Local Setup

- **Node.js**: `>= 22.14.0`
- **npm**: `>= 10.x`
- **Gemini API Key**: Required for server-side AI safety briefings, event Q&A, pattern summaries, and uploaded video frame inspection.

### Installation & Run

```bash
npm install
cp .env.example .env
# Set GEMINI_API_KEY in .env (or configure via AI Studio Secrets panel)
npm run dev
```

Open `http://localhost:3000`.

### Production Build & Start

```bash
npm run build
NODE_ENV=production npm start
```

---

## 5. Environment Variables & Secret Manager

Required variables (see `.env.example`):

- `GEMINI_API_KEY`: Server-side Gemini API credential (never expose to client).
- `APP_URL`: Hosted application URL.

### Google Cloud Secret Manager Setup

```bash
gcloud secrets create GEMINI_API_KEY \
  --replication-policy="automatic"

echo -n "YOUR_API_KEY" | \
  gcloud secrets versions add GEMINI_API_KEY \
  --data-file=-

gcloud secrets add-iam-policy-binding GEMINI_API_KEY \
  --member="serviceAccount:YOUR_PROJECT_NUMBER-compute@developer.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"
```

---

## 6. Cloud Run Deployment

```bash
gcloud run deploy aura-road-risk-analyzer \
  --source . \
  --region=asia-southeast1 \
  --set-secrets="GEMINI_API_KEY=GEMINI_API_KEY:latest" \
  --allow-unauthenticated
```

Apply the required challenge verification label:

```bash
gcloud run services update aura-road-risk-analyzer \
  --update-labels=dev-tutorial=cloud-run-ai-challenge \
  --region=asia-southeast1
```

---

## 7. Testing & Verification

### Automated Unit Tests

Run the deterministic risk engine test suite:

```bash
node --test tests/riskEngine.test.ts
```

Run TypeScript type-checking and production build verification:

```bash
npm run lint
npm run build
```

### Manual End-to-End Walkthrough

1. Open `/` and verify the landing hero and live trajectory preview canvas render cleanly.
2. Click **Launch Safety Console** to enter Overview and verify KPI counts load from `/api/events`.
3. Open **Live Analysis**, select **Scenario 03 (Critical Near-Miss)**, play the scene, observe `PED-17` and `2W-24` trajectory conflict and `CRITICAL` escalation, and click **Record Peak Event**.
4. Open **Risk Events**, filter by **Critical**, click the newly recorded event, and click **Generate Safety Briefing** + submit `"Why was this event classified as critical?"` in **Ask AURA**.
5. Switch to **Hotspots**, **Insights**, **Methodology**, and **Settings** (update a threshold, save, and verify persistence across reload).

---

## 8. Responsible AI & PoC Limitations

- **Illustrative Data Separation**: Built-in scenarios (`scenario_safe.json`, `scenario_moderate.json`, `scenario_critical.json`, `scenario_mixed.json`) are clearly marked **DEMO SCENARIO / Illustrative PoC Data** and do not represent official accident statistics.
- **Evaluation Status**: Field camera detection benchmarks are marked **Awaiting evaluation** until tested on site-calibrated municipal feeds.
- **Operational Scope**: AURA does not guarantee collision prediction, exact physical speed without camera calibration, or uniform performance under severe weather/occlusion. All interventions are advisory for human road-safety teams.
