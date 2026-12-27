# Krikbuzz Live — Real-Time Cricket Match Centre with AI

A production-grade, full-stack cricket match centre built with **React + Vite + Tailwind CSS**, **Node.js + Express + native WebSockets (`ws`)**, **MySQL 8 / TiDB Cloud**, optional **Redis Pub/Sub**, and **grounded AI** (Google Gemini / Groq with deterministic fallbacks).

---

## Highlights & Engineering Focus

- **Safe WebSocket Replay → Live Handoff (`/ws?matchId=demo&since=X`)** — Attaches connecting clients in `REPLAYING` state with an in-memory buffer *before* querying MySQL for missed balls, then drains and deduplicates synchronously before atomically flipping to `LIVE`. Zero skipped balls, zero duplicates, even when new deliveries commit mid-replay.
- **Row-Locked Sequence Safety** — Every delivery commits inside a MySQL InnoDB transaction using `SELECT ... FOR UPDATE` on `matches.last_seq` plus `UNIQUE(match_id, seq)` and deadlock retry, preventing sequence collisions across concurrent simulator processes.
- **Accurate Cricket Rules Engine** — Dedicated pure service (`scoreCalculator.js`) covering legal balls, wides/no-balls (non-legal + extras), byes/leg-byes (legal, not charged to bowler), strike rotation, end-of-over swap, wickets, base-6 overs notation (`10.4`), run rate, target & required run rate, innings transitions, and match completion.
- **Transactional Over Predictions & Leaderboard** — Pre-over locking (locks as soon as the first delivery—including a wide/no-ball—is bowled), unique `(user_id, match_id, innings, over_number)` constraint, and idempotent `scored_at IS NULL` transactional scoring (`10` exact / `3` adjacent / `0` miss).
- **AI-Moderated Fan Chat** — Server-side sliding-window rate limiter (`5 msgs / 10s / user` → HTTP `429`) and pre-persistence moderation (`HTTP 422` for abusive/harmful/spam content — never saved or broadcast).
- **Grounded AI Features (Zero Hallucinations)** — Asynchronous non-blocking ball commentary (never delays persistence or broadcast), SQL-backed `Ask the Match` Q&A passing only verified database aggregates to the LLM, and safe deterministic fallbacks when API keys are unavailable.
- **Premium Broadcast Dark-Mode UI** — Responsive dark-navy & pitch-emerald sports experience with tabular-nums live scoreboards, WebSocket `seq` telemetry badge, mobile tab navigation, desktop multi-column dashboard, over-by-over Manhattan chart, and an Admin Control Console with custom delivery injection.

---

## System Architecture

```mermaid
flowchart TB
  subgraph Client["React + Vite + Tailwind Frontend (Vercel)"]
    UI["Home / Login / Signup / Match Centre / Admin"]
    WSHook["useMatchStream (lastSeq dedupe + exp backoff)"]
    API["Axios REST Client (JWT)"]
  end

  subgraph Server["Node.js + Express + ws Backend (Render)"]
    REST["REST Controllers & Zod Validation"]
    MW["Auth, RBAC, Rate Limiter, Error Handler"]
    Engine["Cricket Engine + Row-Locked Sequence TX"]
    Sim["Continuous Demo Simulator (>= 1 ball / 3s)"]
    WSHub["Native WebSocket Hub (/ws) + Replay/Live State Machine"]
    Pred["Transactional Prediction & Leaderboard Service"]
    Chat["Chat Service + Moderation Guard"]
    AI["AI Service (Gemini / Groq + Grounded Fallbacks)"]
    Broker["Event Broker (Memory / Optional Redis Pub/Sub)"]
  end

  subgraph Data["Persistence & External"]
    DB[("MySQL 8 / TiDB Cloud")]
    Redis[("Redis Pub/Sub (G1 Optional)")]
    LLM["Google Gemini / Groq API"]
  end

  UI --> API --> MW --> REST
  UI --> WSHook <--> WSHub
  REST --> Engine & Pred & Chat & AI & Sim
  Sim --> Engine
  Engine --> DB
  Pred --> DB
  Chat --> DB
  Chat --> AI
  Engine & Pred & Chat & AI --> Broker
  Broker <--> Redis
  Broker --> WSHub
  WSHub --> DB
  AI <--> LLM
```

---

## Project Structure

```text
krikbuzz-live/
├── client/                        # React + Vite + Tailwind CSS frontend
│   ├── src/
│   │   ├── components/            # ScoreboardHero, CommentaryFeed, PredictionPanel,
│   │   │                          # LeaderboardPanel, ChatPanel, AskMatchPanel, ScorecardPanel
│   │   ├── context/               # AuthContext, ToastContext
│   │   ├── hooks/                 # useMatchStream (WS replay + exp backoff)
│   │   ├── layouts/               # MainLayout
│   │   ├── pages/                 # HomePage, LoginPage, SignupPage, MatchCentrePage, AdminDashboardPage
│   │   ├── services/              # api.js (Axios + WS URL builder)
│   │   └── utils/                 # format.js
│   └── vercel.json
├── server/                        # Node.js + Express + ws + MySQL backend
│   ├── src/
│   │   ├── config/                # env.js, db.js, redis.js (EventBroker)
│   │   ├── controllers/           # authController.js, matchController.js
│   │   ├── database/              # schema.sql, initDb.js, seed.js
│   │   ├── middleware/            # auth.js (JWT + RBAC), rateLimit.js, errorHandler.js
│   │   ├── routes/                # authRoutes.js, matchRoutes.js, adminRoutes.js
│   │   ├── services/              # scoreCalculator.js, authService.js, matchService.js,
│   │   │                          # predictionService.js, chatService.js, aiService.js
│   │   ├── simulator/             # matchSimulator.js
│   │   ├── utils/                 # AppError.js, logger.js
│   │   ├── websocket/             # wsHub.js (safe replay → live handoff)
│   │   ├── app.js
│   │   └── index.js
│   ├── scripts/
│   │   └── loadTest.js            # 50-client native WebSocket load & latency test
│   ├── tests/
│   │   ├── unit/                  # scoreCalculator, aiAndModeration, wsReplayHandoff, rateLimiter
│   │   └── integration/           # Full-stack API, RBAC, DB, WS replay & chat tests
│   └── Dockerfile
├── docker-compose.yml             # One-command local MySQL 8 + Redis + API
├── render.yaml                    # Render deployment blueprint
├── .env.example
└── README.md
```

---

## Database Setup

The backend automatically initializes the schema (`schema.sql`) and idempotently seeds the `demo` match, both 11-player squads, the admin account, and a demo fan account on startup — **no manual database editing required**.

You can also run them explicitly:
```bash
npm run db:init    # Create database & tables
npm run db:seed    # Seed demo match, players, env-configured admin & demo fan
npm run db:setup   # Both
```

### Key Tables & Constraints
- `users` (`UNIQUE(email)`, bcrypt password hash, `role ENUM('fan','admin')`)
- `matches` (`id` PK e.g. `demo`, row-locked `last_seq`, score snapshot, innings/target state)
- `players` (`UNIQUE(match_id, team_name, name)`)
- `balls` (`UNIQUE(match_id, seq)`, `INDEX(match_id, innings, over_number)`, commentary source)
- `predictions` (`UNIQUE(user_id, match_id, innings, over_number)`, `scored_at` idempotency guard)
- `chats` (`INDEX(match_id, created_at)`)

---

## Local Development Setup

### 1. Configure Environment Variables
Copy `.env.example` to `server/.env` (and configure `MYSQL_PASSWORD` or `DATABASE_URL`):
```bash
cp .env.example server/.env
```

> **Note:** On Windows PowerShell if `npm.ps1` is blocked by execution policy, use `npm.cmd` (or `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`).

### 2. Install Dependencies
```bash
npm install --prefix server
npm install --prefix client
```

### 3. Start Database & Backend (Option A: Local MySQL 8)
```bash
npm --prefix server run dev
```

### Or Option B: Docker Compose (MySQL 8 + Redis + Backend)
```bash
docker compose up --build
```

### 4. Start Frontend
```bash
npm --prefix client run dev
```
Open `http://localhost:5173`. The backend runs on `http://localhost:5000` with Vite proxying `/api` and `/ws`.

### Demo Credentials (Environment-Configured)
Accounts are seeded from `server/.env` (never hardcoded in public signup):
- **Admin:** `ADMIN_EMAIL` / `ADMIN_PASSWORD` (defaults in `.env.example`: `admin@krikbuzz.live` / `Admin@123`)
- **Fan:** `DEMO_FAN_EMAIL` / `DEMO_FAN_PASSWORD` (defaults in `.env.example`: `fan@krikbuzz.live` / `Fan@123`)

> Always override passwords and `JWT_SECRET` in production deployments!

---

## REST API & WebSocket Contract

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | `{ status: "ok", timestamp, db, simulator, broker, aiProvider }` |
| `POST` | `/api/auth/signup` | Public | Register fan account (always forces `role: "fan"`). Returns `{ token, user }`. |
| `POST` | `/api/auth/login` | Public | Authenticate user. Returns `{ token, user }`. |
| `GET` | `/api/auth/me` | Bearer | Returns authenticated user profile. |
| `GET` | `/api/matches` | Public | Returns `{ matches: [...] }` with live score & simulator state. |
| `GET` | `/api/matches/:id` | Public | Full match details, batting/bowling scorecards, recent balls, squads. |
| `GET` | `/api/matches/:id/balls?since=<seq>` | Public | Returns `{ balls: [...] }` strictly with `seq > since`, ascending. |
| `GET` | `/api/matches/:id/leaderboard` | Public | Ranked leaderboard `{ leaderboard: [...] }`. |
| `GET` | `/api/matches/:id/predictions/me` | Bearer | Current user's predictions for the match. |
| `POST` | `/api/matches/:id/predictions` | Bearer | `{ innings, over, bucket: "0-5"\|"6-10"\|"11+" }`. `409` if duplicate/locked. |
| `GET` | `/api/matches/:id/chat` | Public | Recent persisted fan chat messages. |
| `POST` | `/api/matches/:id/chat` | Bearer | `{ text }`. `201` saved+broadcast, `422` moderated, `429` rate limit (5/10s). |
| `POST` | `/api/matches/:id/ask` | Optional | `{ question }` → `{ answer, source, provider, groundedFacts }`. |
| `POST` | `/api/matches/:id/simulate` | **Admin** | Steps a delivery by default, or `{ action: "start"\|"stop"\|"step"\|"reset", delivery? }`. |
| `GET` | `/api/admin/stats` | **Admin** | System, WebSocket, simulator, broker, and DB row telemetry. |

### Native WebSocket Stream
`WS /ws?matchId=demo&since=10`

Ball event payload:
```json
{
  "type": "ball",
  "seq": 11,
  "matchId": "demo",
  "innings": 1,
  "over": 5,
  "ball": 2,
  "runs": 4,
  "wickets": 0,
  "isLegal": true,
  "score": {
    "runs": 42,
    "wickets": 1,
    "overs": "5.2",
    "runRate": 7.88
  },
  "commentary": "Cracking boundary! R. Sharma drives M. Siraj for FOUR runs."
}
```
*Convention:* `over` is 0-based matching the `score.overs` integer prefix from the spec example (`over: 5, ball: 2, overs: "5.2"`).

Additional event types: `replay_complete`, `commentary_update`, `chat`, `leaderboard_update`, `match_status`.

---

## Testing & 50-Client WebSocket Load Test

```bash
# Unit tests (no MySQL required)
npm --prefix server run test:unit

# Full test suite (unit + integration against configured MySQL)
npm --prefix server test

# 50-client concurrent WebSocket load & latency test (requires running backend)
npm --prefix server run loadtest
```

The load test connects 50 native WebSocket clients simultaneously, drives deliveries through the live admin simulate API, verifies **100% delivery rate**, **zero duplicates**, and **strict ascending sequence order**, and reports `p50` / `p95` / `p99` / `max` latency.

---

## Cloud Deployment (Free-Tier Friendly)

1. **Database — TiDB Cloud Serverless (MySQL-compatible):**
   - Create a free Serverless cluster, copy the connection string into `DATABASE_URL` and set `MYSQL_SSL=true`.
2. **Backend — Render:**
   - Connect this repository and deploy using `render.yaml` (or create a Web Service with Root Directory `server`, Build `npm install --omit=dev`, Start `node src/index.js`).
   - Set `DATABASE_URL`, `CORS_ORIGINS` (your Vercel URL), `ADMIN_PASSWORD`, `DEMO_FAN_PASSWORD`, and optional `GEMINI_API_KEY` / `GROQ_API_KEY` / `REDIS_URL`.
3. **Frontend — Vercel:**
   - Import the repo with Root Directory `client` (Framework: Vite).
   - Set environment variables:
     - `VITE_API_URL=https://<your-render-service>.onrender.com/api`
     - `VITE_WS_URL=wss://<your-render-service>.onrender.com/ws`
   - `client/vercel.json` handles SPA rewrites and security headers.

---

## Checklist Status

- [x] **M1** — Setup, MySQL schema/init/seed, bcrypt + JWT Auth & RBAC (`fan`/`admin`), `/api/health`
- [x] **M2** — Accurate cricket engine, atomic sequence locking, continuous `demo` simulator (≥1 ball/3s), admin `/simulate`
- [x] **M3** — Native WebSocket `/ws?matchId=demo&since=X`, safe `REPLAYING → LIVE` handoff, client dedupe & exponential backoff
- [x] **M4** — Over predictions (`0-5`, `6-10`, `11+`), pre-over lock, idempotent transactional scoring (`10/3/0`), live leaderboard
- [x] **M5** — Fan chat, sliding-window rate limit (`5/10s` → `429`), pre-save moderation (`422`), real-time broadcast
- [x] **M6** — Async non-blocking AI commentary, SQL-grounded `Ask the Match`, AI moderation + deterministic fallbacks
- [x] **M7** — Responsive dark-navy/emerald React UI, automated tests, 50-client WS load test, README, `.env.example`
- [x] **G1** — Optional Redis Pub/Sub multi-instance event broker (`REDIS_URL`)
- [x] **G2** — Docker Compose, `vercel.json`, `render.yaml`, TiDB SSL, manual ball injector, over-by-over Manhattan chart

---


## Public Live Demo

- **Frontend:** https://krikbuzz-live-ten-pi.vercel.app
- **Backend API:** https://krikbuzz-live-s8u4.onrender.com
- **Health Check:** https://krikbuzz-live-s8u4.onrender.com/api/health

The frontend is deployed on Vercel, the backend on Render, and the database uses TiDB Cloud.

### Test Login Credentials

The following demo accounts are available for evaluation.

| Role | Email | Password |
|---|---|---|
| Admin | YOUR_ADMIN_EMAIL | YOUR_ADMIN_PASSWORD |
| Fan | YOUR_FAN_EMAIL | YOUR_FAN_PASSWORD |

**Admin access:** Admin dashboard, user management, chat management and match controls.

**Fan access:** Live scoreboard, ball-by-ball commentary, predictions, leaderboard, fan chat and Ask the Match.

These are dedicated evaluation accounts. Please do not use them for personal data or other purposes.