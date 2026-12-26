# Architecture

## Diagram

```
React web client ──HTTP──▶ Express API ──▶ Postgres (Neon)
  (PWA + service worker)  ◀──WS──── WebSocket hub ◀── Ball simulator (match "demo")
                                  Groq LLM ──▶ commentary, question classification
  (service worker) ◀── Web Push (VAPID) ◀── Express API (on each wicket)
```

- **Client:** React + Vite PWA. Caches the app shell and the last scorecard for offline use. Voice questions use the browser's Web Speech API.
- **API:** Express with JWT auth (roles `fan` and `admin`), rate limiting and Prisma.
- **Realtime:** a WebSocket hub per match. Clients reconnect with their last `seq`.
- **AI:** Groq classifies questions and writes commentary. Code computes every number.
- **Push:** the service worker receives Web Push messages and shows wicket notifications, even when the match tab is in the background. A custom chime plays only when the Match Centre is focused.
- **Alerts API:** `/api/push/*` endpoints store and remove browser push subscriptions. Sending uses the `web-push` library with VAPID keys.

## Data model

Five Prisma models on Postgres (Neon).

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

One row per delivery. This is the source of truth for the scoreboard, stats, "Ask the match" and wicket alerts.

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
| createdAt | DateTime | |

Indexes and constraints:

- `@@unique([matchId, seq])` makes `seq` unique per match, so a ball can never be stored twice and replay is ordered.
- `@@index([matchId, round, innings])` speeds up scoreboard and over queries.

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
| userId | Int | the logged-in user who enabled alerts, indexed |
| endpoint | String | push service URL, unique per browser |
| p256dh, auth | String | browser keys used to encrypt the payload |
| createdAt, updatedAt | DateTime | `updatedAt` is refreshed automatically |

- `endpoint` is unique, so subscribing twice from the same browser does not create duplicates.
- `@@index([userId])` makes it fast to find a user's subscriptions.
- Rows are deleted when the user disables alerts, or when the push service answers 404 or 410 (subscription expired).

### Relations

```
Match 1 ──── * Ball              (foreign key Ball.matchId, enforced)
User  1 ──── * Prediction        (by userId, not a database foreign key)
Match 1 ──── * Prediction        (by matchId, not a database foreign key)
User  1 ──── * PushSubscription  (by userId, not a database foreign key)
```

## Data flow

1. **Live feed.** The simulator writes a `Ball` with the next `seq`, then broadcasts it over WebSocket.
2. **Reconnect.** The client sends its last `seq`. The hub adds it to the live room, buffers new balls while it loads missed ones from the database, sends those in order, then flushes the buffer and skips duplicates.
3. **Predictions.** A fan locks in a bucket before the over starts. When the over completes, the leaderboard scores each pick against the actual runs.
4. **Ask the match.** The model only picks the question type. Code calculates the answer from stored balls and refuses unsupported questions.
5. **Commentary.** Each ball gets a template line immediately. AI lines are written in batches only while someone is watching, within the daily quota.
6. **Wicket alerts.** When a wicket ball is stored, the server calculates the score and overs from stored balls up to that `seq`, loads all push subscriptions, and sends a VAPID-signed Web Push in batches of 20. The service worker shows the notification. Subscriptions that return 404 or 410 are removed.

## Trade-offs

| Decision | Why | Cost |
|---|---|---|
| Single Node process holds all sockets | Simple and enough for the demo | Breaks first at 100,000 fans. Next step is several WebSocket servers fed by Redis pub/sub, with one running the simulator. |
| `seq` plus database replay for missed balls | Ordered delivery with no duplicates | Extra database reads on reconnect |
| `@@unique([matchId, seq])` | The database rejects duplicate balls | A failed insert must be handled by the writer |
| Code computes stats, the LLM only classifies | No invented numbers | Fewer question types are supported |
| Template commentary first, AI lines batched | Controls cost and latency | Early lines are plainer |
| Points computed at read time, not stored | One source of truth, no rescoring jobs | Leaderboard queries do more work as data grows |
| `Prediction` and `PushSubscription` have no foreign keys to `User` or `Match` | Simpler schema and faster writes | The database does not stop orphaned rows. The API validates ids instead. |
| `role` is a plain String, not an enum | Easy to change | A typo in the value is not caught by the database. The server checks it. |
| In-memory rate limits and AI counters | No extra infrastructure | Reset on restart and not shared across instances |
| Free Render instance | No cost | Cold start of about a minute after idle time |
| Web Push with VAPID instead of notifying over the WebSocket | Alerts arrive when the tab is in the background or closed | Needs VAPID keys, subscription storage, and browser or OS support. iOS needs a Home Screen app. |
| Send pushes in batches of 20 | Limits concurrent outgoing requests | Large audiences take longer to reach |
| No global cooldown on wicket alerts | Every wicket is announced | Several wickets in quick succession send several notifications |
| Subscriptions stored in Postgres | Survive server restarts | A table to clean up as subscriptions expire |