import type { EventEmitter } from "events";
import type { Ball } from "@prisma/client";
import { prisma } from "./db";

type Facts = {
  bowler: string; batter: string; runs: number;
  extra: string | null; extraRuns: number; wicket: boolean;
};

// Instant line built only from the ball data
export function templateLine(b: Facts) {
  const who = `${b.bowler} to ${b.batter}`;
  if (b.wicket) return `${who}: OUT!`;
  if (b.extra === "wide") return `${who}: wide, one extra run.`;
  if (b.extra === "noball") return `${who}: no-ball, ${b.runs} off the bat plus one extra.`;
  if (b.runs === 0) return `${who}: no run.`;
  if (b.runs === 4) return `${who}: FOUR!`;
  if (b.runs === 6) return `${who}: SIX!`;
  return `${who}: ${b.runs} ${b.runs === 1 ? "run" : "runs"}.`;
}

const BATCH = 8;
const GAP_MS = 7000; // stays under 10 requests a minute
const DAILY_LIMIT = Number(process.env.AI_DAILY_LIMIT ?? 90);
const MODEL = process.env.GROQ_MODEL ?? "openai/gpt-oss-20b";

const SYSTEM = `You write cricket commentary. For each ball write ONE short sentence under 16 words.
State only the bowler, batter and result given. Never mention shot type, direction, field, fielders,
crowd, pitch, delivery style or emotions. A wide or no-ball extra goes to the team, not the batter.
The batter hits and scores the runs; the bowler only bowls. Never write that a bowler hits or scores.
Never use the words bowled, long, point or free.
Reply as JSON: {"lines":[{"seq":1,"text":"..."}]}`;

const INVENTED = /\b(leg|off side|cover|mid|square|point|fine|long|straight|fielders?|crowd|drives?|pulls?|cuts?|sweeps?|lofts?|edge[sd]?|bowled|caught|lbw|stumped|run out|yorker|bouncer|full toss|free)\b/i;

// Reject invented details, and any number that is not in that ball's data
function grounded(text: string, b: Ball) {
  const allowed = [b.runs, b.extraRuns, b.runs + b.extraRuns].map(String);
  const bowler = b.bowler.replace(/\./g, "\\.");
  const reversed = new RegExp(`${bowler}\\s+(hits|scores|smashes)`, "i");
  return text.length <= 160 && !INVENTED.test(text) && !reversed.test(text) &&
    (text.match(/\d+/g) ?? []).every((n) => allowed.includes(n));
}
export function startCommentary(bus: EventEmitter, hasViewers: (matchId: string) => boolean) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return console.warn("GROQ_API_KEY not set: template commentary only");

  let queue: Ball[] = [];
  let busy = false, nextAt = 0, used = 0, day = "";

  bus.on("ball", (b: Ball) => {
    if (hasViewers(b.matchId)) queue = [...queue, b].slice(-BATCH * 2);
  });

  async function flush() {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== day) { day = today; used = 0; }
    if (busy || queue.length < BATCH || Date.now() < nextAt || used >= DAILY_LIMIT) return;

    const batch = queue.splice(0, BATCH);
    busy = true;
    used += 1;
    nextAt = Date.now() + GAP_MS;
    try {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          model: MODEL,
          reasoning_effort: "low",
          max_completion_tokens: 1500,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: SYSTEM },
            {
              role: "user",
              content: JSON.stringify(batch.map(({ seq, bowler, batter, runs, extra, wicket }) =>
                ({ seq, bowler, batter, runs, extra, wicket }))),
            },
          ],
        }),
      });
      if (!res.ok) {
        if (res.status === 429) nextAt = Date.now() + 60_000;
        throw new Error(`Groq ${res.status}: ${(await res.text()).slice(0, 200)}`);
      }
      const data = (await res.json()) as { choices: { message: { content: string } }[] };
      const { lines } = JSON.parse(data.choices[0].message.content) as {
        lines: { seq: number; text: string }[];
      };

      for (const line of lines) {
        const b = batch.find((x) => x.seq === line.seq);
        if (!b || typeof line.text !== "string" || !grounded(line.text, b)) continue;
        await prisma.ball.update({
          where: { matchId_seq: { matchId: b.matchId, seq: b.seq } },
          data: { commentary: line.text },
        });
        bus.emit("commentary", { matchId: b.matchId, seq: b.seq, commentary: line.text });
      }
    } catch (err) {
      console.error("commentary failed", (err as Error).message);
    } finally {
      busy = false;
    }
  }

  setInterval(flush, 2000);
}