# Krikbuzz Live

A real-time cricket match centre with AI: ball-by-ball feed, WebSocket fan-out,
predictions and "Ask the match". Built for the India AI Open Round 2 challenge.

- **Web app:** https://krikbuzz-live-1-v6f6.onrender.com/
- **API:** https://krikbuzz-live-f6dh.onrender.com (health: `/api/health`)
- **Repo:** https://github.com/IBs-DevStudio/krikbuzz-live

The API runs on a free instance, so the first request after idle time can take about a minute.

## Architecture

```
React web client ──HTTP──▶ Express API ──▶ Postgres (Neon)
                 ◀──WS──── WebSocket hub ◀── Ball simulator (match "demo")
                                  Groq LLM ──▶ commentary, question classification
```

**Stack:** React, TypeScript, Vite, Node.js, Express, Prisma 6, Postgres, `ws`, JWT (HS256), Groq.

## Requirements coverage

| Area | Status |
|---|---|
| M1 Auth and roles | Done: `fan` and `admin` enforced on the server |
| M2 Live feed | Done: sequenced balls, scoreboard (legal balls only) |
| M3 Realtime and replay | Done: tested with 50 clients |
| M4 Predictions and leaderboard | Done |
| M5 Fan chat and moderation | In progress |
| M6 AI commentary and Ask | Done, with the limits below |
| M7 Product quality | Mobile-first UI with loading, empty and error states |

## API

| Method | Path | Auth |
|---|---|---|
| GET | `/api/health` | none |
| POST | `/api/auth/signup`, `/api/auth/login` | none |
| GET | `/api/matches` | none |
| GET | `/api/matches/:id/balls?since=<seq>` | none |
| GET | `/api/matches/:id/state` | none |
| GET | `/api/matches/:id/leaderboard` | none |
| POST | `/api/matches/:id/predictions` | fan token |
| POST | `/api/matches/:id/ask` | token, 5 per 30 s |
| POST | `/api/matches/:id/simulate` | admin only |
| WS | `/ws?matchId=<id>&since=<seq>` | none |

## How a reconnecting fan gets missed balls

Every ball has an increasing `seq` per match. The client reconnects with the last `seq` it
received. The hub joins it to the live room first, buffers new balls while it loads the missed
ones from the database, sends those in order, then flushes the buffer. Duplicates are skipped
by `seq`.

## How the AI is stopped from inventing stats

- **Ask the match:** the model only picks the type of question. Code calculates every number
  from stored balls, and unsupported questions are refused. It covers the current round.
- **Commentary:** the model receives only the ball's facts. Lines that fail grounding checks
  are dropped. The checks reduce invented detail but cannot catch every phrase.

## Known limits

- Every ball gets a template line immediately. AI lines are batched, written only while someone
  is watching, and capped by the free daily quota (`AI_DAILY_LIMIT`).
- One server instance. Rate limits and AI counters are in memory and reset on restart.

## What breaks first at 100,000 fans

The single Node process: it holds every WebSocket and sends every ball to each one. The next
step is several WebSocket servers fed by Redis pub/sub, with only one running the simulator,
plus caching for the read endpoints.

## Run locally

```bash
cd server
npm install
cp .env.example .env      # fill in the values
npx prisma migrate dev
npm run dev               # http://localhost:3001

cd ../client
npm install
# create .env with VITE_API_URL=http://localhost:3001
npm run dev               # http://localhost:5173
```

Server variables: `DATABASE_URL`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`,
`GROQ_API_KEY`, optional `AI_DAILY_LIMIT`, `GROQ_MODEL`, `PORT`.

## Tests

```bash
.\scripts\smoke.ps1                                   # live API checks (PowerShell)
cd server && node scripts/test-ws.mjs <API_URL>       # 50 clients and reconnect
```

Unit tests for scoring and the scoreboard are not written yet.
