# Architecture

## Diagram

```
React web client ──HTTP──▶ Express API ──▶ Postgres (Neon)
  (PWA + service worker)        │  └──▶ Groq / Gemini / OpenRouter (classify, commentary, summaries, moderation)
                                ▼
  ◀──────── WebSocket ─── WebSocket hub ◀── Ball simulator (match "demo")
                                ▲
                        Redis pub/sub (links hubs on several instances)

  (service worker) ◀── Web Push (VAPID) ◀── Express API (on each wicket)
```

- **Client:** React + Vite PWA. Caches the app shell and the last scorecard for offline use. Voice questions use the browser's Web Speech API.
- **API:** Express with JWT auth (roles `fan` and `admin`), per-route rate limits and Prisma.
- **Realtime:** a WebSocket hub per match. Clients reconnect with their last ball `seq`. Chat has its own message id, independent of `seq`.
- **Redis:** optional. When `REDIS_URL` is set, hubs publish events to a shared channel so several server instances can serve the same match.
- **AI:** Groq classifies "Ask the match" questions. Commentary and summaries use Gemini first, then Groq as a fallback, then a factual template. Chat moderation uses local rules, then Gemini, then OpenRouter, and fails closed (HTTP 503). The server calculates every number from stored balls.
- **Push:** the service worker receives Web Push messages and shows wicket notifications, even when the match tab is in the background. A custom chime plays only when the Match Centre is focused.
- **Alerts API:** `/api/push/*` endpoints store and remove browser push subscriptions. Sending uses the `web-push` library with VAPID keys.

## Data model

Eight Prisma models on Postgres (Neon).

### User

| Field | Type | Notes |
|---|---|---|
| id | Int, autoincrement | primary key |
| email | String | unique |
| name | String | |
| passwordHash | String | hashed, never returned by the API |
| role | String, default `"fan"` | `fan` or `admin`, enforced in server middleware |
| createdAt | DateTime | |

### Match

| Field | Type | Notes |
|---|---|---|
| id | String | primary key (the demo match uses `"demo"`) |
| teamA, teamB | String | |
| status | String, default `"live"` | |
| balls | Ball[] | one match has many balls |

### Ball

One row per delivery. This is the source of truth for the scoreboard, stats, "Ask the match", wicket alerts and innings summaries.

| Field | Type | Notes |
|---|---|---|
| id | Int, autoincrement | primary key |
| matchId | String | foreign key to Match |
| seq | Int | increasing sequence number within a match |
| round, innings, over, ball | Int | position in the match (`round` defaults to 1) |
| legal | Boolean | the scoreboard counts legal balls only |
| runs | Int | runs off the bat |
| extra, extraRuns | String?, Int | type and runs of an extra (wide, no-ball and so on) |
| wicket | Boolean | |
| batter, bowler | String | |
| commentary | String? | template line first, AI line added later |
| commentarySource | String, default `"template"` | where the line came from, used to mark AI lines in the feed |
| createdAt | DateTime | |

- `@@unique([matchId, seq])` makes `seq` unique per match, so a ball can never be stored twice and replay is ordered.
- `@@index([matchId, round, innings])` speeds up scoreboard, over and summary queries.

### Prediction

One pick per user for each over.

| Field | Type | Notes |
|---|---|---|
| id | Int, autoincrement | primary key |
| userId | Int | the user who predicted |
| matchId | String | |
| round, innings, over | Int | the over being predicted |
| bucket | Int | the chosen run range (the card shows 0–5, 6–10 and 11+) |
| createdAt | DateTime | |

- `@@unique([userId, matchId, round, innings, over])` allows one prediction per user per over.
- Points are not stored. They are calculated from the over's actual runs when the over completes: exact bucket 10 points, adjacent 3, otherwise 0.

### PushSubscription

One row per browser that enabled Wicket Alerts.

| Field | Type | Notes |
|---|---|---|
| id | Int, autoincrement | primary key |
| userId | Int | the user who enabled alerts, indexed |
| endpoint | String | push service URL, unique per browser |
| p256dh, auth | String | browser keys used to encrypt the payload |
| createdAt, updatedAt | DateTime | `updatedAt` is refreshed automatically |

- `endpoint` is unique, so subscribing twice from the same browser does not create duplicates.
- Rows are deleted when the user disables alerts, or when the push service answers 404 or 410 (subscription expired).

### ChatMessage

One row per approved message. Only messages that pass moderation are stored.

| Field | Type | Notes |
|---|---|---|
| id | Int, autoincrement | primary key, also the cursor for "messages after id N" |
| matchId, userId | String, Int | |
| userName | String | copied at write time, so history needs no join |
| text | String | up to 200 characters |
| status | String, default `"visible"` | `visible` or `hidden`; admins hide a message by changing it |
| createdAt | DateTime | |

- `@@index([matchId, id])` makes "messages after id N for this match" a fast range query.

### ChatMute

| Field | Type | Notes |
|---|---|---|
| id | Int, autoincrement | primary key |
| userId, matchId | Int, String | who is muted, and where |
| until | DateTime | the mute is active while this is in the future |
| reason | String? | for example an admin mute |
| createdAt | DateTime | |

- `@@index([userId, matchId])` lets the send route check for an active mute cheaply.

### InningsSummary

One saved summary per completed innings.

| Field | Type | Notes |
|---|---|---|
| id | Int, autoincrement | primary key |
| matchId, round, innings | String, Int, Int | which innings this describes |
| summary | String | the prose shown on the card |
| highlights | Json, default `[]` | the key moment cards, built from computed facts |
| source | String, default `"template"` | which provider wrote the prose |
| status | String, default `"pending"` | generation state |
| createdAt, updatedAt | DateTime | |

- `@@unique([matchId, round, innings])` guarantees one row per innings, so a refresh reads the saved row and never calls a model again.

### Relations

```
Match 1 ──── * Ball              (foreign key Ball.matchId, enforced by the database)
User  1 ──── * Prediction        (by userId, not a database foreign key)
Match 1 ──── * Prediction        (by matchId, not a database foreign key)
User  1 ──── * PushSubscription  (by userId, not a database foreign key)
User  1 ──── * ChatMessage       (by userId, not a database foreign key)
User  1 ──── * ChatMute          (by userId, not a database foreign key)
Match 1 ──── * InningsSummary    (by matchId, not a database foreign key)
```

Only `Ball` has an enforced foreign key. The API validates the other ids.

## Data flow

1. **Live feed.** The simulator writes a `Ball` with the next `seq`, then broadcasts it over WebSocket.
2. **Reconnect.** The client sends its last `seq`. The hub adds it to the live room, buffers new balls while it loads missed ones from the database, sends those in order, then flushes the buffer and skips duplicates.
3. **Predictions.** A fan locks in a bucket before the over starts. When the over completes, the leaderboard scores each pick against the actual runs.
4. **Ask the match.** The model only picks the question type. Code calculates the answer from stored balls and refuses unsupported questions.
5. **Commentary.** Each ball gets a template line immediately. While someone is watching, wickets and legal fours and sixes are queued for AI commentary, wickets first. The provider order is Gemini (two models), then Groq, then the template. A generated line is checked against the delivery's facts before it replaces the template, and a failed check keeps the template.
6. **Wicket alerts.** When a wicket ball is stored, the server calculates the score and overs from stored balls up to that `seq`, loads all push subscriptions, and sends a VAPID-signed Web Push in batches of 20. The service worker shows the notification. Subscriptions that return 404 or 410 are removed.
7. **Fan chat.** The API checks authentication, any active mute, the rate limit (5 messages per 10 seconds, HTTP 429), then moderation (local rules, Gemini, OpenRouter). A blocked message returns HTTP 422. If every moderator is unavailable the server returns HTTP 503, nothing is stored, and the client keeps the draft. An approved message is saved and broadcast. Hiding a message sends a removal event to connected clients.
8. **Innings summaries.** An innings ends after 30 legal deliveries, ten wickets or a successful chase. The server computes the facts, the AI writes only the short paragraph, the server checks it, and the three highlights are rendered from fact ids. A template covers invalid or unavailable model output. The result is saved once, and generation only happens while someone is watching.
9. **Redis.** The originating hub sends events to its local sockets and publishes them to the shared channel (`krikbuzz:hub:events`). Other hubs ignore their own events and recent duplicate ids, and deliver remote events to their local sockets without running the simulator or sending wicket notifications again.

## Trade-offs

| Decision | Why | Cost |
|---|---|---|
| One simulator, several WebSocket hubs joined by Redis | Events reach clients on any instance | Operators must designate one writer. Pub/sub is fire-and-forget, so a missed event relies on `seq` replay. The live deploy runs one instance, and the two-instance test was local. |
| `seq` plus database replay for missed balls | Ordered delivery with no duplicates | Extra database reads on reconnect |
| `@@unique([matchId, seq])` | The database rejects duplicate balls | A failed insert must be handled by the writer |
| Code computes stats, the AI only classifies or writes prose | No invented numbers | Fewer question types are supported. AI wording can still be imperfect, so the cards are the reference. |
| Template first, AI lines batched | Controls cost and latency | Early lines are plainer |
| AI provider chain with daily budgets (Gemini, Groq, template) | Features keep working when a free quota returns 429 | More configuration. Groq's small quota is kept for "Ask the match". |
| Summaries saved once and generated only while someone is watching | A refresh never calls a model again, and an idle site spends no quota | A stale row stays unless regenerated on purpose |
| Chat moderation fails closed (HTTP 503) | Unmoderated text never reaches other fans | Chat is unavailable while every moderator is down. Messages are also sent to third-party AI services. |
| Hidden messages are kept with `status = "hidden"` | Moderation is reversible and auditable | The table only grows |
| Points computed at read time, not stored | One source of truth, no rescoring jobs | Leaderboard queries do more work as data grows |
| Every table except `Ball` has no foreign keys to `User` or `Match` | Simpler schema and faster writes | The database does not stop orphaned rows. The API validates ids instead. |
| `role` and `status` are plain Strings, not enums | Easy to change | A typo is not caught by the database. The server checks it. |
| In-memory rate limits and AI counters | No extra infrastructure | Reset on restart and not shared across instances |
| Web Push with VAPID instead of notifying over the WebSocket | Alerts arrive when the tab is in the background or closed | Needs VAPID keys, subscription storage and browser or OS support. iOS needs a Home Screen app. |
| Send pushes in batches of 20 | Limits concurrent outgoing requests | Large audiences take longer to reach |
| No global cooldown on wicket alerts, and every subscriber gets every wicket | Every wicket is announced, and one demo match needs no filter | Quick wickets send several notifications. A multi-match product needs a match filter. |
| Free Render instance and free-tier AI quotas | No cost | A cold start of about a minute, and AI lines return to templates when a daily quota runs out |

## Scaling

Redis pub/sub lets several WebSocket servers share one match. The next limits are the single simulator instance, database reads when many clients reconnect at once (a short cache of recent balls would absorb them), and the free-tier AI quotas.