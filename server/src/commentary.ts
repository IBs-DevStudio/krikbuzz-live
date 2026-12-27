import { canTryGroq, groqFallback, GROQ_FALLBACK_MODEL } from "./groqFallback";
import type { EventEmitter } from "events";
import type { Ball } from "@prisma/client";
import { prisma } from "./db";
import { geminiGenerateContent } from "./gemini";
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
  legal?: boolean;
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

// Selective AI commentary: wickets, legal fours, and legal sixes only
export function isEligibleForAiCommentary(b: Facts): boolean {
  if (b.wicket) return true;
  const isLegal = b.legal ?? b.extra === null;
  return isLegal && b.extra === null && (b.runs === 4 || b.runs === 6);
}

const BATCH = 2;
const MAX_BATCH_WAIT_MS = 1000;
const GAP_MS = 4000;
const POLL_MS = 250;
const RPM_LIMIT = 15;
const RPM_WINDOW_MS = 60_000;
const DEFAULT_GEMINI_DAILY_LIMIT = 400;
const RATE_LIMIT_COOLDOWN_MS = 60_000;
const AUTH_ERROR_COOLDOWN_MS = 300_000;
const GEMINI_TIMEOUT_MS = 12_000;

const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_GEMINI_FALLBACK_MODEL = "gemini-3.1-flash-lite";

export function resolveCommentaryDailyLimit(): number {
  const geminiEnv = Number(process.env.GEMINI_COMMENTARY_DAILY_LIMIT);
  if (Number.isFinite(geminiEnv) && geminiEnv > 0) {
    return Math.min(DEFAULT_GEMINI_DAILY_LIMIT, Math.floor(geminiEnv));
  }

  const aiEnv = Number(process.env.AI_DAILY_LIMIT);
  if (Number.isFinite(aiEnv) && aiEnv > 0) {
    return Math.min(DEFAULT_GEMINI_DAILY_LIMIT, Math.floor(aiEnv));
  }

  return DEFAULT_GEMINI_DAILY_LIMIT;
}

const SYSTEM = `You write natural, energetic, professional cricket commentary.
For each delivery, write ONE short sentence under 16 words using the exact batter and bowler names and only the given result.
Vary sentence structure and opening phrases across the batch. Never repeat the same opening or pattern like "<Bowler> delivers..." across consecutive balls.

Style examples:
- FOUR: "V. Nair finds the boundary against C. Verma!" or "Four runs for V. Nair off C. Verma!"
- SIX: "V. Nair takes six off C. Verma!" or "A maximum for V. Nair against C. Verma!"
- WICKET: "C. Verma strikes! R. Mehta departs." or "Breakthrough for C. Verma as R. Mehta falls!"

Strict accuracy rules:
- Never invent shot types, shot directions, dismissal methods, fielding positions, crowd reactions, pitch details, delivery speed, or match milestones.
- Never invent previous delivery context or use phrases like "back-to-back", "another", or "consecutive".
- A wide or no-ball extra goes to the team, not the batter.
- The batter hits and scores the runs; the bowler bowls and takes wickets. Never write that a bowler hits or scores.
- Never describe a wicket as a dot ball or no run.
- Never use the words bowled, long, point, or free.

Reply as JSON: {"lines":[{"seq":1,"text":"..."}]}`;

const COMMENTARY_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    lines: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          seq: { type: "INTEGER" },
          text: { type: "STRING" },
        },
        required: ["seq", "text"],
      },
    },
  },
  required: ["lines"],
};

const INVENTED =
  /\b(leg|off side|cover|mid|square|point|fine|long|straight|fielders?|crowd|drives?|pulls?|cuts?|sweeps?|lofts?|edge[sd]?|bowled|caught|lbw|stumped|run out|yorker|bouncer|full toss|free|back-to-back|consecutive|another|hat-?trick|milestone|fifty|century|hundred|kph|kmph|mph)\b/i;

const WICKET_DOT_RE = /\b(dot\s*ball|no\s*run|zero\s*runs?)\b/i;

export function getGroundingFailureReason(
  text: string,
  b: Facts
): string | null {
  if (b.wicket && WICKET_DOT_RE.test(text)) {
    return "wicket_described_as_dot";
  }
  if (text.length > 160) {
    return "exceeds_160_chars";
  }
  const inventedMatch = INVENTED.exec(text);
  if (inventedMatch) {
    return `invented_term:${inventedMatch[0]}`;
  }
  const bowler = b.bowler.replace(/\./g, "\\.");
  const reversed = new RegExp(`${bowler}\\s+(hits|scores|smashes)`, "i");
  if (reversed.test(text)) {
    return "reversed_bowler_action";
  }
  const allowed = [b.runs, b.extraRuns, b.runs + b.extraRuns].map(String);
  const badNum = (text.match(/\d+/g) ?? []).find((n) => !allowed.includes(n));
  if (badNum !== undefined) {
    return `unverified_number:${badNum}`;
  }
  return null;
}

// Reject invented details, wicket-as-dot descriptions, and numbers not in that ball's data
export function grounded(text: string, b: Facts) {
  return getGroundingFailureReason(text, b) === null;
}

export function parseCommentaryLines(
  content: string,
  allowedSeqs?: Set<number>
): { seq: number; text: string }[] | null {
  try {
    let parsed: unknown = JSON.parse(content);

    // Defensively unwrap single-element array wrapping the expected object
    if (Array.isArray(parsed)) {
      if (parsed.length === 1 && parsed[0] && typeof parsed[0] === "object") {
        parsed = parsed[0];
      } else {
        return null;
      }
    }

    if (
      !parsed ||
      typeof parsed !== "object" ||
      !("lines" in parsed) ||
      !Array.isArray((parsed as { lines?: unknown }).lines)
    ) {
      return null;
    }

    const rawLines = (parsed as { lines: unknown[] }).lines;
    const seen = new Set<number>();
    const valid: { seq: number; text: string }[] = [];

    for (const item of rawLines) {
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
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  const openRouterModel = resolveOpenRouterModel(process.env.OPENROUTER_MODEL);

  const primaryGeminiModel =
    process.env.GEMINI_COMMENTARY_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const fallbackGeminiModel =
    process.env.GEMINI_COMMENTARY_FALLBACK_MODEL?.trim() ||
    DEFAULT_GEMINI_FALLBACK_MODEL;

  const hasGemini = Boolean(geminiKey);
  const hasOpenRouter =
    Boolean(openRouterKey) && isAllowedFreeModel(openRouterModel);

  if (!hasGemini && !hasOpenRouter) {
    console.warn(
      "Neither GEMINI_API_KEY nor valid OPENROUTER_API_KEY set: template commentary only"
    );
    return;
  }

  const MAX_QUEUE_AGE_MS = 30_000;
  const dailyLimit = resolveCommentaryDailyLimit();
  let queue: { ball: Ball; enqueuedAt: number }[] = [];
  let firstQueuedAt = 0;
  let busy = false;
  let nextAt = 0;
  const modelCooldownUntil = new Map<string, number>();
  let used = 0;
  let day = "";
  let requestTimestamps: number[] = [];

  function hasRpmCapacity(now: number): boolean {
    requestTimestamps = requestTimestamps.filter((ts) => now - ts < RPM_WINDOW_MS);
    return requestTimestamps.length < RPM_LIMIT;
  }

  function isModelCoolingDown(modelName: string, now: number): boolean {
    return now < (modelCooldownUntil.get(modelName) ?? 0);
  }

  bus.on("ball", (b: Ball) => {
    if (!hasViewers(b.matchId) || !isEligibleForAiCommentary(b)) return;
    const now = Date.now();
    // Drop stale balls from previous rounds/innings to prevent stale queue accumulation
    queue = queue.filter(
      (item) =>
        item.ball.round === b.round &&
        item.ball.innings === b.innings &&
        now - item.enqueuedAt <= MAX_QUEUE_AGE_MS
    );
    if (queue.length === 0) {
      firstQueuedAt = now;
    }
    const entry = { ball: b, enqueuedAt: now };
    if (b.wicket) {
      // Prioritize wickets at the front of the queue and trigger immediate flush
      queue = [entry, ...queue].slice(0, BATCH * 2);
      queueMicrotask(() => {
        void flush();
      });
    } else {
      queue = [...queue, entry].slice(-BATCH * 2);
    }
  });

  async function flush() {
    const today = new Date().toISOString().slice(0, 10);
    if (today !== day) {
      day = today;
      used = 0;
    }

    const now = Date.now();
    // Prune expired entries before checking batch readiness
    queue = queue.filter((item) => now - item.enqueuedAt <= MAX_QUEUE_AGE_MS);
    firstQueuedAt = queue.length > 0 ? queue[0].enqueuedAt : 0;

    const candidateModels = hasGemini
      ? fallbackGeminiModel && fallbackGeminiModel !== primaryGeminiModel
        ? [primaryGeminiModel, fallbackGeminiModel]
        : [primaryGeminiModel]
      : [openRouterModel];

    const availableModels = candidateModels.filter(
      (m) => !isModelCoolingDown(m, now)
    );

    const hasWicket = queue.some((item) => item.ball.wicket);
    const batchReady =
      hasWicket ||
      queue.length >= BATCH ||
      (queue.length > 0 && now - firstQueuedAt >= MAX_BATCH_WAIT_MS);

    const summaryReserve = dailyLimit > 20 ? 10 : 0;
    if (
      busy ||
      !batchReady ||
      (availableModels.length === 0 && !(hasGemini && hasWicket && canTryGroq("commentary"))) ||
      (!hasWicket && now < nextAt) ||
      !hasRpmCapacity(now) ||
      used >= dailyLimit - summaryReserve
    ) {
      return;
    }

    const batchEntries = queue.splice(0, BATCH);
    firstQueuedAt = queue.length > 0 ? queue[0].enqueuedAt : 0;
    const batch = batchEntries.map((item) => item.ball);
    const batchSeqs = new Set(batch.map((b) => b.seq));
    const seqList = batch.map((b) => b.seq);
    const flushStart = Date.now();
    const queueWaitMs = Math.max(
      0,
      ...batchEntries.map((item) => flushStart - item.enqueuedAt)
    );
    const oldestCreatedAt = Math.min(
      ...batch.map((b) => b.createdAt.getTime())
    );
    let geminiRequestDurationMs = 0;

    busy = true;
    nextAt = Date.now() + GAP_MS;

    const payload = JSON.stringify(
      batch.map(({ seq, bowler, batter, runs, extra, extraRuns, wicket }) => ({
        seq,
        bowler,
        batter,
        runs,
        extra,
        extraRuns,
        wicket,
      }))
    );

    let providerUsed: "gemini" | "groq" | "openrouter" = hasGemini
      ? "gemini"
      : "openrouter";
    let modelUsed = availableModels[0];
    let providerErrorReason: string | null = null;
    let validationRejectionReason: string | null = null;
    let lines: { seq: number; text: string }[] | null = null;

    try {
      if (hasGemini) {
        for (const candidateModel of availableModels) {
          const reqNow = Date.now();
          if (used >= dailyLimit || !hasRpmCapacity(reqNow)) break;
          used += 1;
          requestTimestamps.push(reqNow);
          modelUsed = candidateModel;

          const res = await geminiGenerateContent({
            model: candidateModel,
            systemPrompt: SYSTEM,
            userContent: payload,
            temperature: 0.2,
            maxOutputTokens: 1000,
            responseSchema: COMMENTARY_RESPONSE_SCHEMA,
            timeoutMs: GEMINI_TIMEOUT_MS,
          });
          geminiRequestDurationMs += res.durationMs;

          if (!res.ok) {
            providerErrorReason = res.reason;
            if (res.reason === "rate_limited") {
              const waitMs = Math.max(
                RATE_LIMIT_COOLDOWN_MS,
                res.retryAfterMs ?? RATE_LIMIT_COOLDOWN_MS
              );
              modelCooldownUntil.set(candidateModel, Date.now() + waitMs);
              // Try fallback model independently if available
              continue;
            }
            if (res.reason === "auth" || res.reason === "config") {
              modelCooldownUntil.set(
                candidateModel,
                Date.now() + AUTH_ERROR_COOLDOWN_MS
              );
              break;
            }
            continue;
          }

          const parsed = parseCommentaryLines(res.text, batchSeqs);
          if (parsed) {
            lines = parsed;
            providerErrorReason = null;
            break;
          }
          validationRejectionReason = "invalid_json_or_empty_lines";
        }
      } else if (hasOpenRouter && used < dailyLimit && hasRpmCapacity(Date.now())) {
        used += 1;
        requestTimestamps.push(Date.now());
        providerUsed = "openrouter";
        modelUsed = openRouterModel;

        const reqStart = Date.now();
        const res = await requestOpenRouter({
          tag: "commentary",
          model: openRouterModel,
          systemPrompt: SYSTEM,
          userContent: payload,
          maxTokens: 1000,
          temperature: 0.2,
          responseFormat: { type: "json_object" },
          validateContent: (content) =>
            parseCommentaryLines(content, batchSeqs) !== null,
          maxAttempts: 1,
          timeoutMs: GEMINI_TIMEOUT_MS,
        });
        geminiRequestDurationMs += Date.now() - reqStart;

        if (res.ok) {
          lines = parseCommentaryLines(res.content, batchSeqs);
          modelUsed = res.model;
        } else {
          providerErrorReason = res.reason;
          if (res.reason === "rate_limited") {
            const waitMs = Math.max(
              RATE_LIMIT_COOLDOWN_MS,
              (res.retryAfterSeconds ?? 60) * 1000
            );
            modelCooldownUntil.set(openRouterModel, Date.now() + waitMs);
          } else if (res.reason === "auth" || res.reason === "config") {
            modelCooldownUntil.set(
              openRouterModel,
              Date.now() + AUTH_ERROR_COOLDOWN_MS
            );
          }
        }
      }

      if (hasGemini && !lines && batch.some(b => b.wicket) && canTryGroq("commentary")) {
        const started = Date.now();
        providerUsed = "groq";
        modelUsed = GROQ_FALLBACK_MODEL;
        const raw = await groqFallback("commentary", SYSTEM, payload);
        geminiRequestDurationMs += Date.now() - started;
        lines = raw ? parseCommentaryLines(raw, batchSeqs) : null;
        providerErrorReason = raw ? null : "groq_unavailable";
        validationRejectionReason = raw && !lines ? "invalid_json_or_empty_lines" : null;
      }

      const remainingBudget = Math.max(0, dailyLimit - used);

      if (!lines) {
        console.warn("[commentary]", {
          seqs: seqList,
          provider: providerUsed,
          model: modelUsed,
          feature: "commentary",
          queueWaitMs,
          requestDurationMs: geminiRequestDurationMs,
          totalLatencyMs: Date.now() - oldestCreatedAt,
          durationMs: Date.now() - flushStart,
          success: false,
          providerErrorReason,
          validationRejectionReason,
          acceptedLines: 0,
          broadcastUpdates: 0,
          remainingBudget,
        });
        return;
      }

      let acceptedLines = 0;
      let broadcastUpdates = 0;
      const rejectedReasons: string[] = [];

      for (const line of lines) {
        const b = batch.find((x) => x.seq === line.seq);
        if (!b) {
          rejectedReasons.push(`seq_${line.seq}:not_in_batch`);
          continue;
        }
        const reason = getGroundingFailureReason(line.text, b);
        if (reason) {
          rejectedReasons.push(`seq_${line.seq}:${reason}`);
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

      console.info("[commentary]", {
        seqs: seqList,
        provider: providerUsed,
        model: modelUsed,
        feature: "commentary",
        queueWaitMs,
        requestDurationMs: geminiRequestDurationMs,
        totalLatencyMs: Date.now() - oldestCreatedAt,
        durationMs: Date.now() - flushStart,
        success: true,
        acceptedLines,
        rejectedReasons: rejectedReasons.length > 0 ? rejectedReasons : undefined,
        broadcastUpdates,
        remainingBudget,
      });
    } catch (err) {
      console.error("[commentary]", {
        provider: providerUsed,
        model: modelUsed,
        feature: "commentary",
        durationMs: Date.now() - flushStart,
        success: false,
        error: err instanceof Error ? err.message : "Unknown error",
        remainingBudget: Math.max(0, dailyLimit - used),
      });
    } finally {
      busy = false;
    }
  }

  setInterval(flush, POLL_MS);
}
