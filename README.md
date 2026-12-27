# Krikbuzz Live

A real-time cricket match centre built for the India AI Open Round 2 challenge: live ball-by-ball
feed, fan chat, predictions, "Ask the match", AI innings summaries, voice input, an offline PWA
and wicket push notifications.

I designed the system, wrote the integration and tests, debugged it and deployed it. I used AI tools
for roughly 40% of the work (first drafts and suggestions that I reviewed and tested), and about 60%
is my own design, integration, debugging, testing and deployment. Details are in the
[AI usage log](#ai-usage-log).

- **Web app:** https://krikbuzz-live-1-v6f6.onrender.com/
- **API:** https://krikbuzz-live-f6dh.onrender.com (health: `/api/health`)
- **Repo:** https://github.com/IBs-DevStudio/krikbuzz-live
- **Docs:** [ARCHITECTURE.md](ARCHITECTURE.md) has the diagram, data model and trade-offs.

The API runs on a free Render instance, so the first request after idle time can take about a minute.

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
| M3 Realtime and replay | Done: 50 clients, plus reconnect with replay after 10 s offline |
| M4 Predictions and leaderboard | Done: over-by-over picks, exact/adjacent scoring, result banner |
| M5 Fan chat, rate limit, moderation | Done: 5 messages per 10 s (HTTP 429), AI moderation (HTTP 422), admin hide and mute |
| M6 AI commentary and "Ask the match" | Done: answers are calculated from stored balls, never generated |
| M7 Product quality | Mobile-first UI with loading, empty and error states |
| G1 Redis scaling | Done: pub/sub fan-out, verified across two local instances. The live deploy runs one instance with Redis on. |
| G2 Innings summary | Done: summary, turning point, stat strip, key moments, over chart, top performers |
| Bonus: PWA | Installable, offline scorecard from cache |
| Bonus: voice | Speak a question, edit the text, submit |
| Bonus: wicket push | Opt-in Web Push (VAPID), works with the tab in the background |

## Screenshots

| Offline mode (PWA) | Background wicket notification |
|---|---|
| <img src="docs/screenshots/pwa-offline.png" alt="Offline scorecard with banner" width="260" /> | <img src="docs/screenshots/wicket-notification.png" alt="Background wicket notification" width="360" /> |

## Bugs I found and fixed

| Bug | What I discovered | Resolution |
|---|---|---|
| AI commentary disappearing | "Generating commentary…" vanished without showing any commentary | Instant match commentary first, AI enhancement afterwards |
| Gemini quota exhaustion | Both Flash Lite models returned 429 although the app's own budget remained | Groq fallback and quota management |
| Redis sync | Instance A received deliveries while instance B received none | Corrected the Redis configuration and verified cross-instance delivery |
| Invalid Redis URL | Redis failed to start because of a trailing quotation mark | Corrected the environment variable |
| Lost UI changes | My updated UI was missing from `main` | Recovered it from `chore/summary-polish` and merged it |
| Duplicate server | Backend crashed with `EADDRINUSE` on port 3002 | Stopped the extra running instances |
| Wasted AI quota | Summaries used quota with no viewers | Summaries are generated only when someone is watching |
| Degraded summaries | Incognito testing showed template summaries when Gemini failed | Added a second AI provider |
| Batter and bowler swapped | Generated commentary named the wrong players | Grounding checks against the delivery data, and a smoke test |
| Cold-start leaderboard error | First load failed while the free API woke up | Documented, and the Retry button recovers it |

## What I verified myself

- 50 concurrent WebSocket clients received every ball in order (slowest about 200 ms behind).
- Reconnect after 10 s offline replayed 7 missed balls with no gaps or repeats.
- Redis synchronisation across two backend instances.
- Gemini failure recovery, using simulated HTTP 429 responses.
- Groq commentary and innings summary generation.
- Production authentication and authorization checks (smoke script, including chat and admin routes).

## Design decisions

- **Replay:** every ball has an increasing `seq`. A reconnecting client sends its last `seq`, the hub
  buffers live balls while loading missed ones from the database, then flushes and skips duplicates.
  Chat has its own message id, independent of the ball sequence.
- **No invented stats:** AI only classifies a question or writes prose. Code calculates every number
  in "Ask the match" and in the innings summary, and refuses unsupported questions.
- **Fail closed chat:** if every moderator is down, the server returns HTTP 503 and the message is not posted.
- **Fallbacks:** every AI feature ends in a factual template, because free-tier quotas run out.
- **100,000 fans:** the single process holding every socket breaks first. Redis fan-out addresses that.
  The next limits are the single simulator, reconnect storms on the database, and AI quotas.

## AI providers and fallbacks

| Feature | Order | If everything fails |
|---|---|---|
| Commentary | Gemini 3.5 Flash Lite, Gemini 3.1 Flash Lite, Groq (wickets, within its budget) | Template line stays |
| Innings summary | Gemini, then Groq | Template summary is saved and marked as one |
| Chat moderation | Local rules, Gemini Decision 2, OpenRouter | HTTP 503, draft is kept |
| Question type for "Ask" | Groq | Error returned, no number is invented |

Daily budgets (`AI_DAILY_LIMIT`, `GEMINI_COMMENTARY_DAILY_LIMIT`) stop the app before the provider does.
AI is only requested while someone is watching. Providers are retried automatically when their quota returns.

## Tech stack

React, TypeScript, Vite, PWA (Workbox) · Node.js, Express, `ws`, Redis pub/sub · PostgreSQL (Neon), Prisma 6 ·
JWT (HS256) · Web Push (VAPID) · Groq, Gemini, OpenRouter · Render, Neon.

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

Generate push keys with `npx web-push generate-vapid-keys` inside `server/`. Never commit real keys.

| Server variable | Purpose |
|---|---|
| `DATABASE_URL`, `JWT_SECRET` | Database and token signing |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Seeded admin account |
| `GROQ_API_KEY`, `GROQ_MODEL` | "Ask the match" classification, commentary and summary fallback |
| `GROQ_CRICKET_FALLBACK` | `true` lets Groq cover wickets and summaries when Gemini is unavailable |
| `GEMINI_API_KEY` | Commentary, moderation, summaries |
| `GEMINI_MODERATION_MODEL`, `GEMINI_COMMENTARY_MODEL`, `GEMINI_COMMENTARY_FALLBACK_MODEL` | Model names |
| `GEMINI_COMMENTARY_DAILY_LIMIT`, `AI_DAILY_LIMIT` | Internal daily budgets |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODERATION_MODEL` | Optional moderation fallback |
| `REDIS_URL` | Optional. Enables fan-out between instances. Run the simulator on one instance only. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push |
| `PORT` | Optional |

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
| GET | `/api/matches/:id/chat?since=<messageId>` | none |
| POST | `/api/matches/:id/chat` | token, 5 per 10 s |
| POST | `/api/matches/:id/chat/:msgId/hide` | admin |
| POST | `/api/matches/:id/chat/mute` | admin |
| POST | `/api/matches/:id/simulate` | admin |
| GET | `/api/push/public-key` | none |
| POST | `/api/push/subscribe`, `/unsubscribe`, `/status` | token |
| POST | `/api/push/test` | token, 1 per 10 s |
| WS | `/ws?matchId=<id>&since=<seq>` | none |

## Tests

```bash
.\scripts\smoke.ps1                               # live API checks (PowerShell)
cd server && node scripts/test-ws.mjs <API_URL>   # 50 clients and reconnect
```

## Known limits

- AI uses free-tier daily quotas. When they run out, the feed shows template lines and summaries use a template.
- If moderation is unavailable, chat returns HTTP 503 and the draft is kept.
- Chat text is sent to third-party AI services for moderation, so do not post private information.
- AI wording can be imperfect. The figures in cards and charts are calculated by code and are the reference.
- One live server instance. Rate limits and AI counters reset on restart. Multi-instance Redis was tested locally only.
- Wicket alerts go to every subscriber, with no cooldown, and need notification permission. iOS needs a Home Screen app.
- Speech recognition is limited in Firefox and may use browser-managed online services.
- Offline mode shows the last cached scorecard only. Live updates, chat, predictions and "Ask" need a connection.
- The demo simulator draws player names from a shared pool, so a name can appear for both teams.
- Unit tests for scoring are not written. `styles.css` is one large file that still needs splitting by feature.
- On the free Render instance, the first request after idle time can fail until the API wakes up.

## Build log

| Day | Work |
|---|---|
| 22 Dec | API, auth, ball simulator, deploy |
| 23 Dec | WebSocket replay, 50-client test, scoreboard, predictions, leaderboard, web client |
| 24 Dec | UI, stats and squads, AI commentary, "Ask the match" |
| 25 Dec | PWA offline scorecard, voice input, Web Push notifications, prediction redesign |
| 26 Dec | Fan Chat with moderation and admin controls, chase details, WebP assets |
| 27 Dec | Innings summaries, Redis fan-out, provider fallbacks and budgets, final tests and docs |

## AI usage log

I estimate about 40% of the work was AI-assisted and about 60% was mine.

| Tool | Helped with | What I did |
|---|---|---|
| Claude | Planning, debugging help, documentation drafts | Chose what to build, corrected drafts, ran everything locally |
| ChatGPT | Web Push and service worker setup, provider fallback ideas | Tested push on the deployed site, set the quota budgets |
| Antigravity | First drafts of parts of the UI and server code | Reviewed diffs, rejected unrelated changes, tested each screen |
| Groq, Gemini, OpenRouter (in the product) | Classification, commentary, summaries, moderation | Code validates output, failures fall back to templates |

**Where I did not use AI:** scoring, the scoreboard, auth and roles, rate limits, and every number in
"Ask the match" and the innings summary are computed by code.

**Where I overruled AI advice:** AI suggested Gemma 4 for its higher quota, but my tests showed repeated timeouts and 503 errors. I chose Groq as the fallback instead.

I integrated, tested and deployed the application.