# Krikbuzz Live

A real-time cricket match centre featuring AI-powered ball-by-ball commentary,
WebSocket-based live updates, Fan Chat, over-by-over predictions, interactive match
questions, AI innings summaries, voice input, offline PWA scorecards and wicket push
notifications.

Built for the India AI Open Round 2 challenge.

- **Web app:** https://krikbuzz-live-1-v6f6.onrender.com/
- **API:** https://krikbuzz-live-f6dh.onrender.com (health: `/api/health`)
- **Repo:** https://github.com/IBs-DevStudio/krikbuzz-live

The API runs on a free instance, so the first request after idle time can take about a minute.

## Screenshots

| Offline mode (PWA) |
|---|
| <img src="docs/screenshots/pwa-offline.png" alt="Krikbuzz offline: cached scorecard with an offline banner" width="280" /> |

The installable PWA keeps working without a network. It shows the last saved scorecard with a
"Last updated" timestamp and an offline banner, and live updates resume on reconnect.

### Background Wicket Notifications

<img src="docs/screenshots/wicket-notification.png"
     alt="Krikbuzz Live background wicket notification showing dismissal and live score"
     width="420" />

A real wicket notification received while another browser tab was active,
demonstrating background Web Push delivery from the deployed application.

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
| M4 Predictions and leaderboard | Done: over-by-over picks, exact/adjacent scoring, result banner after each over |
| M5 Fan chat, rate limit, moderation | Done: live chat per match, 5 messages per user per 10 seconds, AI moderation (HTTP 422) and admin controls |
| M6 AI commentary and "Ask the match" | Done: AI commentary on key deliveries and answers calculated from match data |
| M7 Product quality | Mobile-first UI with loading, empty and error states, glass-style tab bar |
| G2 Innings summary | Done: AI-written summary and three key moments for each completed innings |
| PWA (bonus) | Done: installable, offline scorecard from cache, offline banner |
| Voice in AI chat (bonus) | Done: speak a question, edit the text, then submit |
| Wicket push notifications (bonus) | Done: opt-in Web Push notifications, background delivery and custom foreground wicket chime |
| G1 Redis scaling | Verified with two local WebSocket servers sharing Upstash Redis |

## Fan Chat

Open Chat in the Match Centre on desktop or mobile. Guests can read recent
messages. Signed-in fans can post up to 200 characters and use quick emojis.

- Local rules and AI moderation screen for abuse in English, Hindi and Hinglish.
  Blocked messages return HTTP 422.
- Each user can submit up to five messages in ten seconds. Further attempts
  return HTTP 429 with a retry interval.
- Approved messages are stored in PostgreSQL and sent through the existing match
  WebSocket. On reconnect, the client requests missed messages using the last
  chat message ID, independently of the ball sequence.
- Admins can hide messages and temporarily mute users. Hidden messages disappear
  from the live conversation.

## Match Centre and AI commentary

The scoreboard shows overs played out of five. In the first innings, the projected
score uses the current run rate. During the chase, the same card shows the target,
runs needed, balls remaining and required run rate.

Every delivery gets an immediate text description. While fans are watching, the
server queues wickets and legal fours and sixes for AI commentary, giving wickets
priority. It checks generated lines against the delivery data before saving and
broadcasting them. If a line fails validation, the original description stays visible.

The feed marks AI commentary with a lavender background and an AI badge.
A strip above the feed shows the latest AI line with its delivery number and innings.

## AI Innings Summary

After a round completes, the summary screen shows each innings with:

- A short AI-written summary of the innings (score, overs, top batter and key bowler).
- Three highlights selected from verified facts, such as the top batter, biggest over and result.
- An Innings 1 / Innings 2 switch and a Completed Round selector.
- Shortcuts to the full scorecard, back to the live match, and home.

The figures in the summary come from stored deliveries. The model turns those
facts into prose, and the card is labelled with an AI badge so fans know the
text is AI-written.

## Voice "Ask the match"

- Ask match questions by voice. Speech is converted to **editable text** with the browser's
  Web Speech API, so you can fix the question before sending it to the existing
  `/api/matches/:id/ask` endpoint.
- Handles microphone permission, shows a listening animation, and reports recognition errors.
- Typing always works, including on browsers without speech recognition.
- No extra API key or app-managed speech service is needed.

## Wicket Push Notifications

Fans can receive real-time wicket alerts while following a match or
browsing another website.

### How it works

- Logged-in fans enable Wicket Alerts from the Match Alerts panel.
- The browser requests notification permission.
- Push subscriptions are persisted in PostgreSQL using Prisma.
- When a wicket falls, the backend sends a Web Push notification
  using VAPID authentication.
- A service worker handles incoming background notifications.
- Notifications include the dismissed batter, bowler, batting team,
  current score and overs.
- Users can disable notifications at any time.
- Expired subscriptions are automatically removed when push providers
  return HTTP 404 or 410.

### Notification behaviour

| Application state | Behaviour |
|---|---|
| Match Centre focused and visible | Custom wicket chime |
| Another browser tab active | Background system notification |
| Match tab closed | Web Push delivery on supported platforms |
| Alerts disabled | No subscribed wicket alerts |

### Example notification

> 🔴 **WICKET! • Krikbuzz Live**
>
> S. Kulkarni dismissed by C. Verma!
>
> Pune Panthers 31/1 (3.3 ov)

Background notification delivery was verified on the deployed
application using Google Chrome on Windows.

The implementation uses server-triggered Web Push and does not require
an active match WebSocket connection for background delivery.

## Build log

| Day | Work |
|---|---|
| 22 Dec | API setup, auth, ball simulator, balls endpoint, deploy |
| 23 Dec | WebSocket replay, 50-client test, scoreboard, predictions, leaderboard, web client |
| 24 Dec | UI upgrades, match stats and squads, AI commentary, "Ask the match", fixes |
| 25 Dec | Offline PWA scorecards, voice input in AI chat, glass-style tab navigation, redesigned prediction cards, VAPID-based Web Push notifications, persistent browser subscriptions, custom wicket chime, production notification testing and documentation |
| 26 Dec | Added real-time Fan Chat, multilingual moderation, rate limits and admin controls. Updated account and match views, added projected scores and chase details, highlighted AI commentary and optimized background images for mobile and desktop. Added the AI innings summary with three key moments for completed rounds. |

## Architecture

```
React web client ──HTTP──▶ Express API ──▶ Postgres (Neon)
  (PWA + service worker)  ◀──WS──── WebSocket hub ◀── Ball simulator (match "demo")
                                  Groq ──▶ match question classification
                                  Gemini ──▶ commentary, chat moderation, innings summary
                                  OpenRouter ──▶ fallback moderation
  (service worker) ◀── Web Push (VAPID) ◀── wicket events
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for the data model, data flow and trade-offs.

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, TypeScript, Vite, CSS |
| Backend | Node.js, Express, TypeScript |
| Database | PostgreSQL (Neon), Prisma 6 |
| Real-time communication | WebSockets (`ws`), sequenced event replay |
| Authentication | JWT (HS256), role-based authorization |
| Artificial intelligence | Groq, Gemini Flash Lite, Gemini Decision 2, OpenRouter |
| Voice input | Browser Web Speech API |
| Offline support | Progressive Web App, vite-plugin-pwa, Workbox, Service Worker |
| Push notifications | Web Push API, VAPID, web-push, Notifications API |
| Deployment | Render, Neon |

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
| `GROQ_CRICKET_FALLBACK` | Set to `true` to try GPT-OSS 120B after Gemini fails. Each process allows 15 wicket batches and 70 summaries per UTC day. Counters reset on restart. |
| `GEMINI_SUMMARY_MODEL`, `GEMINI_SUMMARY_FALLBACK_MODEL` | Optional summary overrides. Defaults follow commentary settings. |
| `GROQ_API_KEY` | Question classification for "Ask the match" |
| `GEMINI_API_KEY` | Server-side access to commentary, chat moderation and innings summaries |
| `GEMINI_MODERATION_MODEL` | Chat classifier (default `gemini-decision-2`) |
| `GEMINI_COMMENTARY_MODEL` | Primary commentary model (default `gemini-3.5-flash-lite`) |
| `GEMINI_COMMENTARY_FALLBACK_MODEL` | Backup commentary model (default `gemini-3.1-flash-lite`) |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODERATION_MODEL` | Optional fallback for chat moderation using `openrouter/free` |
| `GROQ_MODEL`, `AI_DAILY_LIMIT`, `PORT` | Optional |
| `VAPID_PUBLIC_KEY` | Public application key for browser push subscriptions |
| `VAPID_PRIVATE_KEY` | Private server-side signing key for Web Push |
| `VAPID_SUBJECT` | Application contact URI, for example `mailto:developer@example.com` |

### Generate VAPID keys

Run the following command inside the server directory.

```bash
npx web-push generate-vapid-keys
```

Add the generated keys to `server/.env`.

```env
VAPID_PUBLIC_KEY=your_generated_public_key
VAPID_PRIVATE_KEY=your_generated_private_key
VAPID_SUBJECT=mailto:developer@example.com
```

Keep the private key exclusively on the server. Never commit real
credentials to the repository.

Push notifications require valid VAPID configuration.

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
| POST | `/api/push/subscribe` | token |
| POST | `/api/push/unsubscribe` | token |
| POST | `/api/push/status` | token |
| POST | `/api/push/test` | token, 1 per 10 s |
| WS | `/ws?matchId=<id>&since=<seq>` | none |

## Walkthrough notes

**Image loading.** The landing page and Match Centre use responsive WebP backgrounds.
Screens narrower than 768px load smaller variants. The stadium preload matches the
viewport, and fallback colours keep the score readable while images load.

**Missed balls:** every ball has an increasing `seq`. The client reconnects with its last `seq`.
The hub adds it to the live room, buffers new balls while loading missed ones from the database,
sends those in order, then flushes the buffer, skipping duplicates.

**No invented stats:** for "Ask the match" the model only picks the question type. Code
calculates every number from stored balls and refuses unsupported questions (current round
only). Commentary gets only the ball's facts, and lines failing grounding checks are dropped.
These checks cannot catch every phrase.

**Innings summary:** code gathers the facts for the innings from stored balls (score,
overs, top batter, best bowler). The model writes the short summary from those facts only,
and the key moment cards show the same figures.

**Offline mode:** the service worker caches the app shell and the last successful match
snapshot. When offline is detected, the cached scorecard replaces the live match interface
with a banner and a "Last updated" time.

**Wicket alerts:** the server processes wicket events and calculates
the score from stored deliveries up to the wicket's sequence number.
Notifications are sent to registered browser subscriptions using
VAPID-authenticated Web Push. Outgoing requests are processed in
batches of 20 to limit concurrent delivery requests. Expired
subscriptions are removed automatically.

The production demo runs one server. For multiple instances, set the same
`REDIS_URL` and `REDIS_CHANNEL_PREFIX` on each server. Set `ENABLE_SIMULATOR=true`
on exactly one instance and `false` on every other instance. Without a Redis URL,
events stay local to the server.

## Known limits

- Balls get a template line at once. AI lines are batched, written only while someone is
  watching, and capped by the daily quota.
- If moderation is unavailable, the server returns HTTP 503 and keeps the message
  out of the conversation. The composer retains the draft for retry.
- Chat messages are sent to third-party AI services for moderation. Free OpenRouter
  models may log prompts, so do not post private information.
- When no viewer is connected at innings end, the server saves a factual recap and three highlights without calling a model. Later visits reuse the saved recap.
- AI-written text can still phrase facts
  imperfectly, so the figures in the key moment cards are the reference.
- One server instance. Rate limits and AI counters reset on restart.
- On the free Render instance, the first load after idle time can fail while the API wakes up
  (for example, the leaderboard may show "Could not reach the server" until you retry).
- Unit tests for scoring and the scoreboard are not written yet.
- Speech recognition support varies by browser and is limited in Firefox. It may need an
  internet connection and may use browser-managed external speech services.
- The microphone is not disabled based on connectivity. When offline mode is detected, the
  offline scorecard replaces the live match interface.
- Offline scorecards show the last successfully cached match snapshot. Live updates, predictions,
  chat and "Ask the match" need a connection.
- Offline access needs at least one successful online visit and an activated service worker.
- The web client's styles live in one large `styles.css` that still needs to be split by feature.
- Wicket alerts require authentication, browser notification permission
  and a supported browser.
- Background delivery depends on browser and operating system support.
- Custom wicket audio plays only when the Match Centre is focused
  and visible. Background alerts use system notification sounds.
- On iOS, Web Push requires a supported Home Screen web app.
- Notification generation pauses when the free backend instance sleeps.
- The current implementation sends notifications for each wicket
  without a global notification cooldown.
- Delivery with the browser completely exited is platform-dependent.
- Redis Pub/Sub carries live events. Reconnecting clients recover missed balls from Postgres.

## Tests

The two-instance test used ports 3001 and 3002 with an isolated Neon database.
Both clients received 10 shared deliveries. The average arrival difference was
96 ms and the maximum was 202 ms. After reconnecting, the second client
recovered deliveries 112 and 113. These measurements are from the local test.

From `server/`, run `node -r tsx/cjs scripts/test-innings.cjs` for the offline
innings checks. With both test servers running, run `node scripts/test-redis-ws.mjs`.

```bash
.\scripts\smoke.ps1                               # live API checks (PowerShell)
cd server && node scripts/test-ws.mjs <API_URL>   # 50 clients and reconnect
```

## AI usage log

| Tool | Used for | How I checked it |
|---|---|---|
| Claude and ChatGPT | Exploring ideas, working through bugs, code review and documentation | Ran every change locally, then the smoke script and the 50-client test |
| Antigravity | Helped implement parts of the frontend and backend | Reviewed diffs, rejected unrelated changes and tested each screen |
| Groq, Gemini, OpenRouter (inside the product) | Question classification, commentary, chat moderation, innings summaries | Code validates the output, failed commentary lines are dropped, and a moderation failure blocks the message |

**Where I did not use AI:** scoring, the scoreboard, auth and roles, rate limits, and every
number in "Ask the match" and the key moment cards are computed by code.

**A case where AI output was wrong:** generated commentary swapped the batter and bowler.
I caught it while testing, fixed it, and added grounding checks against the delivery data.

I integrated, tested and deployed the application.