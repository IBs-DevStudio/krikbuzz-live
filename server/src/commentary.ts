import type { EventEmitter } from "events";
import type { Ball } from "@prisma/client";
import { prisma } from "./db";
import {
  isAllowedFreeModel,
  requestOpenRouter,
  resolveOpenRouterModel,
} from "./openrouter";

type Facts = {
  bowler: string;
  batter: string;
  runs: number;
  extra: string | null;
  extraRuns: number;
  wicket: boolean;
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

const BATCH = 4;
const GAP_MS = 7000; // stays under 10 requests a minute
const DAILY_LIMIT = Number(process.env.AI_DAILY_LIMIT ?? 90);
const RATE_LIMIT_COOLDOWN_MS = 60_000;
const AUTH_ERROR_COOLDOWN_MS = 300_000;

const SYSTEM = `You write cricket commentary. For each ball write ONE short sentence under 16 words.
State only the bowler, batter and result given. Never mention shot type, direction, field, fielders,
crowd, pitch, delivery style or emotions. A wide or no-ball extra goes to the team, not the batter.
The batter hits and scores the runs; the bowler only bowls. Never write that a bowler hits or scores.
Never use the words bowled, long, point or free.
Reply as JSON: {"lines":[{"seq":1,"text":"..."}]}`;

const INVENTED = /\b(leg|off side|cover|mid|square|point|fine|long|straight|fielders?|crowd|drives?|pulls?|cuts?|sweeps?|lofts?|edge[sd]?|bowled|caught|lbw|stumped|run out|yorker|bouncer|full toss|free)\b/i;

// Reject invented details, and any number that is not in that ball's data
export function grounded(text: string, b: Facts) {
  const allowed = [b.runs, b.extraRuns, b.runs + b.extraRuns].map(String);
  const bowler = b.bowler.replace(/\./g, "\\.");
  const reversed = new RegExp(`${bowler}\\s+(hits|scores|smashes)`, "i");
  return (
    text.length <= 160 &&
    !INVENTED.test(text) &&
    !reversed.test(text) &&
    (text.match(/\d+/g) ?? []).every((n) => allowed.includes(n))
  );
}

export function parseCommentaryLines(
  content: string,
  allowedSeqs?: Set<number>
): { seq: number; text: string }[] | null {
  try {
    const parsed = JSON.parse(content) as { lines?: unknown };
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.lines)) {
      return null;
    }

    const seen = new Set<number>();
    const valid: { seq: number; text: string }[] = [];

    for (const item of parsed.lines) {
      if (
        !item ||
        typeof item !== "object" ||
        typeof (item as { seq?: unknown }).seq !== "number" ||
        typeof (item as { text?: unknown }).text !== "string"
      ) {
        continue;
      }

      const { seq, text } = item as { seq: number; text: string };
      if (!Number.isInteger(seq) || seen.has(seq)) continue;
      if (allowedSeqs && !allowedSeqs.has(seq)) continue;

      seen.add(seq);
      valid.push({ seq, text });
    }

    return valid.length > 0 ? valid : null;
  } catch {
    return null;
  }
}

export function startCommentary(
  bus: EventEmitter,
  hasViewers: (matchId: string) => boolean
) {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  const model = resolveOpenRouterModel(process.env.OPENROUTER_MODEL);

  if (!key) {
    console.warn("OPENROUTER_API_KEY not set: template commentary only");
    return;
  }

  if (!isAllowedFreeModel(model)) {
    console.warn(
      `Invalid free OpenRouter model "${model}": template commentary only`
    );
    return;
  }

  let queue: Ball[] = [];
  let busy = false;
  let nextAt = 0;
  let used = 0;
  let day = "";

  bus.on("ball", (b: Ball) => {
    if (hasViewers(b.matchId)) queue = [...queue, b].slice(-BATCH * 2);
  });

  async function flush() {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== day) {
      day = today;
      used = 0;
    }
    if (
      busy ||
      queue.length < BATCH ||
      Date.now() < nextAt ||
      used >= DAILY_LIMIT
    ) {
      return;
    }

    const batch = queue.splice(0, BATCH);
    const batchSeqs = new Set(batch.map((b) => b.seq));
    const flushStart = Date.now();
    busy = true;
    used += 1;
    nextAt = Date.now() + GAP_MS;

    try {
      const result = await requestOpenRouter({
        tag: "commentary",
        model,
        systemPrompt: SYSTEM,
        userContent: JSON.stringify(
          batch.map(({ seq, bowler, batter, runs, extra, extraRuns, wicket }) => ({
            seq,
            bowler,
            batter,
            runs,
            extra,
            extraRuns,
            wicket,
          }))
        ),
        maxTokens: 1000,
        temperature: 0.2,
        responseFormat: { type: "json_object" },
        validateContent: (content) =>
          parseCommentaryLines(content, batchSeqs) !== null,
        maxAttempts: 2,
        timeoutMs: 20_000,
        totalBudgetMs: 40_000,
      });

      if (!result.ok) {
        console.warn("[commentary] Batch failed", {
          batchSize: batch.length,
          selectedModel: result.model,
          reason: result.reason,
          attempts: result.attempts,
          durationMs: Date.now() - flushStart,
          generatedLines: 0,
          acceptedLines: 0,
          rejectedLines: 0,
          broadcastUpdates: 0,
        });
        if (result.reason === "rate_limited") {
          const waitMs = Math.max(
            RATE_LIMIT_COOLDOWN_MS,
            (result.retryAfterSeconds ?? 60) * 1000
          );
          nextAt = Math.max(nextAt, Date.now() + waitMs);
        } else if (result.reason === "auth" || result.reason === "config") {
          nextAt = Math.max(nextAt, Date.now() + AUTH_ERROR_COOLDOWN_MS);
        }
        return;
      }

      const lines = parseCommentaryLines(result.content, batchSeqs);
      if (!lines) return;

      let acceptedLines = 0;
      let rejectedLines = 0;
      let broadcastUpdates = 0;

      for (const line of lines) {
        const b = batch.find((x) => x.seq === line.seq);
        if (!b || !grounded(line.text, b)) {
          rejectedLines += 1;
          continue;
        }
        acceptedLines += 1;
        await prisma.ball.update({
          where: { matchId_seq: { matchId: b.matchId, seq: b.seq } },
          data: { commentary: line.text, commentarySource: "ai" },
        });
        bus.emit("commentary", {
          matchId: b.matchId,
          seq: b.seq,
          commentary: line.text,
          commentarySource: "ai" as const,
        });
        broadcastUpdates += 1;
      }

      console.info("[commentary] Batch processed", {
        batchSize: batch.length,
        selectedModel: result.model,
        durationMs: Date.now() - flushStart,
        generatedLines: lines.length,
        acceptedLines,
        rejectedLines,
        broadcastUpdates,
      });
    } catch (err) {
      console.error("commentary failed", (err as Error).message);
    } finally {
      busy = false;
    }
  }

  setInterval(flush, 2000);
}
