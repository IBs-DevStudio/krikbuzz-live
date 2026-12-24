# Krikbuzz Live

A real-time cricket match centre with AI: ball-by-ball feed, WebSocket fan-out, predictions
and "Ask the match". Built for the India AI Open Round 2 challenge.

- **Web app:** https://krikbuzz-live-1-v6f6.onrender.com/
- **API:** https://krikbuzz-live-f6dh.onrender.com (health: `/api/health`)
- **Repo:** https://github.com/IBs-DevStudio/krikbuzz-live

The API runs on a free instance, so the first request after idle time can take about a minute.

## Test login

| Role | Email | Password |
|---|---|---|
| Fan | `demo.fan@example.com` | `Demo@0438` |

You can also sign up as a new fan. Admin credentials are not published.

## Feature status

| Requirement | Status |
|---|---|
| M1 Auth and roles | Done: `fan` and `admin` enforced on the server |
| M2 Live feed | Done: sequenced balls, scoreboard counts legal balls only |
| M3 Realtime and replay | Done: tested with 50 clients |
| M4 Predictions and leaderboard | Done |
| M5 Fan chat, rate limit, moderation | In progress |
| M6 AI commentary and "Ask the match" | Done, with the limits below |
| M7 Product quality | Mobile-first UI with loading, empty and error states |
| G1 Redis scaling, G2 innings summary, bonuses | Not built |

## Build log

| Day | Work |
|---|---|
| 22 Dec | API setup, auth, ball simulator, balls endpoint, deploy |
| 23 Dec | WebSocket replay, 50-client test, scoreboard, predictions, leaderboard, web client |
| 24 Dec | UI upgrades, match stats and squads, AI commentary, "Ask the match", fixes |

## Architecture

```
React web client ──HTTP──▶ Express API ──▶ Postgres (Neon)
                 ◀──WS──── WebSocket hub ◀── Ball simulator (match "demo")
                                  Groq LLM ──▶ commentary, question classification
```

**Stack:** React, TypeScript, Vite, Node.js, Express, Prisma 6, Postgres, `ws`, JWT (HS256), Groq.

## Setup

```bash
git clone https://github.com/IBs-DevStudio/krikbuzz-live
cd krikbuzz-live/server
npm install
cp .env.example .env      # fill in the values
npx prisma migrate dev
npm run dev               # http://localhost:3001

cd ../client
npm install
cp .env.example .env      # VITE_API_URL=http://localhost:3001
npm run dev               # http://localhost:5173
```

| Server variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `JWT_SECRET` | Long random string |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Seeded admin account |
| `GROQ_API_KEY` | LLM access |
| `GROQ_MODEL`, `AI_DAILY_LIMIT`, `PORT` | Optional |

## API

| Method | Path | Auth |
|---|---|---|
| GET | `/api/health` | none |
| POST | `/api/auth/signup`, `/api/auth/login` | none |
| GET | `/api/matches` | none |
| GET | `/api/matches/:id/balls?since=<seq>` | none |
| GET | `/api/matches/:id/state` | none |
| GET | `/api/matches/:id/leaderboard` | none |
| POST | `/api/matches/:id/predictions` | token |
| POST | `/api/matches/:id/ask` | token, 5 per 30 s |
| POST | `/api/matches/:id/simulate` | admin |
| WS | `/ws?matchId=<id>&since=<seq>` | none |

## Walkthrough notes

**Missed balls:** every ball has an increasing `seq`. The client reconnects with its last `seq`.
The hub adds it to the live room, buffers new balls while loading missed ones from the database,
sends those in order, then flushes the buffer, skipping duplicates.

**No invented stats:** for "Ask the match" the model only picks the question type. Code
calculates every number from stored balls and refuses unsupported questions (current round
only). Commentary gets only the ball's facts, and lines failing grounding checks are dropped.
These checks cannot catch every phrase.

**100,000 fans:** the single Node process breaks first, since it holds every socket. Next step:
several WebSocket servers fed by Redis pub/sub, one running the simulator, plus caching.

## Known limits

- Balls get a template line at once. AI lines are batched, written only while someone is
  watching, and capped by the daily quota.
- One server instance. Rate limits and AI counters reset on restart.
- Unit tests for scoring and the scoreboard are not written yet.

## Tests

```bash
.\scripts\smoke.ps1                               # live API checks (PowerShell)
cd server && node scripts/test-ws.mjs <API_URL>   # 50 clients and reconnect
```

## AI usage log

| Tool | Used for |
|---|---|
| Claude | Planning, backend code, debugging |
| Antigravity | Web UI and parts of the backend |
| Groq (in the product) | Commentary and classifying questions |

I ran, tested and deployed the application.