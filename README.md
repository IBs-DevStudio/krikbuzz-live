# Krikbuzz Live

A real-time live cricket match centre with AI: ball-by-ball feed, WebSocket fan-out,
predictions, fan chat and "Ask the match". Built for the India AI Open Round 2 challenge.

- **Live URL:** https://krikbuzz-live-f6dh.onrender.com (Day 1 evening)_
- **Repo:** https://github.com/IBs-DevStudio/krikbuzz-live

## Architecture

```
Client (mobile-first web)  ──HTTP──▶  Express API  ──▶  Postgres (Neon)
                           ◀──WS───   WebSocket hub ◀──  Ball simulator ("demo" match)
                                       └──▶ LLM (commentary, Q&A, moderation)
```

Only the API, database and simulator exist so far. The hub, client and AI parts are on the plan below.

## Stack

Node.js, Express, TypeScript, Prisma 6, Postgres (Neon), JWT auth (HS256), `ws` for WebSockets.

## Requirements coverage

| Area | Status |
|---|---|
| M1 Auth and roles | Done: signup/login, `fan` and `admin` enforced on the server |
| M2 Live feed | In progress: sequenced balls stored and served; scoreboard next |
| M3 Realtime and reconnect replay | Planned (Day 2) |
| M4 Predictions and leaderboard | Planned |
| M5 Fan chat, rate limit, moderation | Planned |
| M6 AI commentary and "Ask the match" | Planned |
| M7 Product quality (UI, states, a11y) | Planned |
| G1 Redis pub/sub, 2 instances | Stretch |
| G2 AI innings summary | Stretch |
| Bonus (PWA, push, voice) | Stretch |

## API (implemented)

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/api/health` | none | `{ "status": "ok" }` |
| POST | `/api/auth/signup` | none | `{email, password, name}` → `{token, user}`; always creates a `fan` |
| POST | `/api/auth/login` | none | `{email, password}` → `{token, user}` |
| GET | `/api/matches` | none | list of matches |
| GET | `/api/matches/:id/balls?since=<seq>` | none | `{ balls: [...] }`, every ball after `seq`, ascending |
| POST | `/api/matches/:id/simulate` | admin | generates one ball; `403` for fans, `401` without a token |

Auth uses `Authorization: Bearer <token>`.

## Design decisions

- **Sequenced balls.** Every delivery has an increasing integer `seq` per match, enforced by a
  unique `(matchId, seq)` constraint. This is the basis for reconnect replay (`since=<seq>`).
- **Legal balls only.** Wides and no-balls are stored with `legal: false` and don't advance the
  over or ball count; each over is 6 legal balls.
- **Always-live demo match.** The simulator drives match `demo` at one ball every 2.5 s
  (fixed-rate timing, so database latency doesn't stretch the interval). Innings alternate and
  loop forever via a `round` counter, while `seq` keeps increasing so replay never breaks.
- **Restart-safe simulator.** Its state is rebuilt from the database on startup, so a restart
  or redeploy continues the match instead of resetting it.
- **No seq collisions.** All ball creation is serialized per process; the DB constraint is the
  backstop.
- **Roles on the server.** Signup never accepts a role. The admin is seeded from environment
  variables, and `/simulate` is guarded by admin middleware.
- **Passwords and tokens.** bcrypt-hashed passwords; HS256 JWTs pinned to one algorithm with
  expiry.

## Run locally

```bash
cd server
npm install
cp .env.example .env      # fill in the values
npx prisma migrate dev
npm run dev               # API on http://localhost:3001
```

Environment variables (see `server/.env.example`): `DATABASE_URL` (Postgres, pooled),
`JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, optional `PORT`.

## Quick check

```bash
curl http://localhost:3001/api/health
curl "http://localhost:3001/api/matches/demo/balls?since=0"
```

## Walkthrough notes (filled in as features land)

- **How a reconnecting fan gets missed balls:** _Day 2_
- **How the AI is stopped from inventing stats:** _Day 4_
- **What breaks first at 100,000 fans:** _Day 5_

## Roadmap

- [x] Day 1: API, auth and roles, ball simulator, balls endpoint
- [ ] Day 2: WebSocket hub, reconnect replay, scoreboard, first UI
- [ ] Day 3: Predictions, leaderboard, fan chat and rate limit
- [ ] Day 4: AI commentary, "Ask the match", moderation
- [ ] Day 5: Tests, UI states and accessibility, load test with 50 clients
- [ ] Day 6: Final docs and submission
