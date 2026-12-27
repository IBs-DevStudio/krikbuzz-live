import { canTryGroq, groqFallback, GROQ_FALLBACK_MODEL } from "./groqFallback";
import type { EventEmitter } from "events";
import type { Ball } from "@prisma/client";
import { prisma } from "./db";
import { geminiGenerateContent } from "./gemini";

export const MAX_INNINGS_LEGAL = 5 * 6;
const STALE_PENDING_MS = 45_000;
const GEMINI_SUMMARY_TIMEOUT_MS = 12_000;

const DEFAULT_PRIMARY_MODEL = "gemini-3.5-flash-lite";
const DEFAULT_FALLBACK_MODEL = "gemini-3.1-flash-lite";

export type InningsHighlight = {
  title: string;
  text: string;
};

export type VerifiedFact = {
  id: string;
  title: string;
  text: string;
};

export type InningsSummaryPayload = {
  matchId: string;
  round: number;
  innings: number;
  summary: string;
  highlights: InningsHighlight[];
  source: "ai" | "template";
  status: "pending" | "ready" | "failed";
  updatedAt: string;
};

export type BatterStat = {
  name: string;
  runs: number;
  balls: number;
};

export type BowlerStat = {
  name: string;
  wickets: number;
  runsConceded: number;
};

export type VerifiedInningsStats = {
  matchId: string;
  round: number;
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  fours: number;
  sixes: number;
  topBatter: BatterStat | null;
  bestBowler: BowlerStat | null;
  batterStats: BatterStat[];
  bowlerStats: BowlerStat[];
  highestOver: { overNumber: number; runs: number } | null;
  keyWickets: { batter: string; bowler: string; overLabel: string; runsAtFall: number }[];
  target: number | null;
  result: string | null;
  marginValue: number | null;
  marginType: "wickets" | "runs" | "tie" | null;
  batters: string[];
  bowlers: string[];
};

type BallLike = Pick<
  Ball,
  | "seq"
  | "round"
  | "innings"
  | "over"
  | "ball"
  | "legal"
  | "runs"
  | "extra"
  | "extraRuns"
  | "wicket"
  | "batter"
  | "bowler"
>;

export function isInningsComplete(params: {
  innings: number;
  legalBalls: number;
  wickets: number;
  totalRuns: number;
  target: number | null;
}): boolean {
  if (params.legalBalls >= MAX_INNINGS_LEGAL || params.wickets >= 10) {
    return true;
  }
  if (
    params.innings === 2 &&
    params.target !== null &&
    params.totalRuns >= params.target
  ) {
    return true;
  }
  return false;
}

export function computeVerifiedInningsStats(params: {
  matchId: string;
  round: number;
  innings: number;
  teamA: string;
  teamB: string;
  balls: BallLike[];
  firstInningsRuns: number | null;
}): VerifiedInningsStats {
  const { matchId, round, innings, teamA, teamB, balls, firstInningsRuns } = params;
  const sorted = [...balls].sort((a, b) => a.seq - b.seq);

  const battingTeam = innings === 1 ? teamA : teamB;
  const bowlingTeam = innings === 1 ? teamB : teamA;

  let totalRuns = 0;
  let wickets = 0;
  let legalBalls = 0;
  let fours = 0;
  let sixes = 0;

  const batterMap = new Map<string, { runs: number; balls: number }>();
  const bowlerMap = new Map<string, { wickets: number; runsConceded: number }>();
  const overRunsMap = new Map<number, number>();
  const keyWickets: VerifiedInningsStats["keyWickets"] = [];

  for (const b of sorted) {
    totalRuns += b.runs + b.extraRuns;
    if (b.legal) legalBalls += 1;
    if (b.extra !== "wide") {
      if (b.runs === 4) fours += 1;
      if (b.runs === 6) sixes += 1;
    }

    const bat = batterMap.get(b.batter) ?? { runs: 0, balls: 0 };
    bat.runs += b.runs;
    if (b.extra !== "wide") bat.balls += 1;
    batterMap.set(b.batter, bat);

    const bowl = bowlerMap.get(b.bowler) ?? { wickets: 0, runsConceded: 0 };
    bowl.runsConceded += b.runs + b.extraRuns;
    if (b.wicket) bowl.wickets += 1;
    bowlerMap.set(b.bowler, bowl);

    overRunsMap.set(b.over, (overRunsMap.get(b.over) ?? 0) + b.runs + b.extraRuns);

    if (b.wicket) {
      wickets += 1;
      keyWickets.push({
        batter: b.batter,
        bowler: b.bowler,
        overLabel: `${b.over}.${b.ball}`,
        runsAtFall: totalRuns,
      });
    }
  }

  const batterStats: BatterStat[] = [...batterMap.entries()]
    .map(([name, stat]) => ({ name, runs: stat.runs, balls: stat.balls }))
    .sort((a, b) => (b.runs !== a.runs ? b.runs - a.runs : a.balls - b.balls));

  const bowlerStats: BowlerStat[] = [...bowlerMap.entries()]
    .map(([name, stat]) => ({
      name,
      wickets: stat.wickets,
      runsConceded: stat.runsConceded,
    }))
    .sort((a, b) =>
      b.wickets !== a.wickets ? b.wickets - a.wickets : a.runsConceded - b.runsConceded
    );

  const topBatter = batterStats[0] ?? null;
  const bestBowler = bowlerStats[0] ?? null;

  let highestOver: VerifiedInningsStats["highestOver"] = null;
  for (const [overIdx, runs] of overRunsMap.entries()) {
    if (!highestOver || runs > highestOver.runs) {
      highestOver = { overNumber: overIdx + 1, runs };
    }
  }

  const target =
    innings === 2 && firstInningsRuns !== null ? firstInningsRuns + 1 : null;

  let result: string | null = null;
  let marginValue: number | null = null;
  let marginType: "wickets" | "runs" | "tie" | null = null;

  if (innings === 2 && target !== null) {
    if (totalRuns >= target) {
      const wktsLeft = Math.max(1, 10 - wickets);
      marginValue = wktsLeft;
      marginType = "wickets";
      result = `${battingTeam} chased ${target} with ${wktsLeft} wicket${wktsLeft === 1 ? "" : "s"} remaining`;
    } else if (totalRuns === target - 1) {
      marginValue = 0;
      marginType = "tie";
      result = `Match tied at ${totalRuns}`;
    } else {
      const margin = target - 1 - totalRuns;
      marginValue = margin;
      marginType = "runs";
      result = `${bowlingTeam} won by ${margin} run${margin === 1 ? "" : "s"}`;
    }
  }

  return {
    matchId,
    round,
    innings,
    battingTeam,
    bowlingTeam,
    totalRuns,
    wickets,
    legalBalls,
    overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
    fours,
    sixes,
    topBatter,
    bestBowler,
    batterStats,
    bowlerStats,
    highestOver,
    keyWickets,
    target,
    result,
    marginValue,
    marginType,
    batters: batterStats.map((b) => b.name),
    bowlers: bowlerStats.map((b) => b.name),
  };
}

export function buildVerifiedFactCatalog(
  stats: VerifiedInningsStats
): VerifiedFact[] {
  const facts: VerifiedFact[] = [];

  if (stats.topBatter) {
    facts.push({
      id: "standout_batter",
      title: "Standout batter",
      text: `${stats.topBatter.name} scored ${stats.topBatter.runs} runs from ${stats.topBatter.balls} balls.`,
    });
  } else {
    facts.push({
      id: "innings_total",
      title: "Innings total",
      text: `${stats.battingTeam} posted ${stats.totalRuns}/${stats.wickets} across ${stats.overs} overs.`,
    });
  }

  if (stats.highestOver) {
    facts.push({
      id: "biggest_over",
      title: "Biggest over",
      text: `Over ${stats.highestOver.overNumber} produced ${stats.highestOver.runs} runs (${stats.fours} fours, ${stats.sixes} sixes overall).`,
    });
  } else {
    facts.push({
      id: "boundary_count",
      title: "Boundary count",
      text: `${stats.battingTeam} struck ${stats.fours} fours and ${stats.sixes} sixes.`,
    });
  }

  if (stats.result) {
    facts.push({
      id: "match_outcome",
      title: "Match outcome",
      text: `${stats.result}.`,
    });
  }

  if (stats.wickets > 0 && stats.bestBowler) {
    facts.push({
      id: "key_bowler",
      title: "Key bowler",
      text: `${stats.bestBowler.name} took ${stats.bestBowler.wickets} wicket${stats.bestBowler.wickets === 1 ? "" : "s"} for ${stats.bestBowler.runsConceded} runs.`,
    });
  } else if (stats.wickets === 0) {
    facts.push({
      id: "wicketless_stand",
      title: "Wicketless stand",
      text: `${stats.battingTeam} completed the innings without losing a wicket.`,
    });
  }

  if (stats.batterStats.length > 1) {
    const second = stats.batterStats[1];
    facts.push({
      id: "supporting_batter",
      title: "Supporting batter",
      text: `${second.name} added ${second.runs} runs from ${second.balls} balls.`,
    });
  }

  facts.push({
    id: "boundary_summary",
    title: "Boundary tally",
    text: `${stats.battingTeam} hit ${stats.fours} fours and ${stats.sixes} sixes in ${stats.overs} overs.`,
  });

  return facts;
}

export function buildDeterministicInningsSummary(stats: VerifiedInningsStats): {
  summary: string;
  highlights: InningsHighlight[];
} {
  const scoreLine = `${stats.battingTeam} finished on ${stats.totalRuns}/${stats.wickets} in ${stats.overs} overs against ${stats.bowlingTeam}.`;
  const secondSentence = stats.result
    ? `${stats.result}.`
    : stats.topBatter
      ? `${stats.topBatter.name} led the innings with ${stats.topBatter.runs} runs off ${stats.topBatter.balls} balls.`
      : `The innings featured ${stats.fours} fours and ${stats.sixes} sixes.`;

  const catalog = buildVerifiedFactCatalog(stats);
  return {
    summary: `${scoreLine} ${secondSentence}`.trim(),
    highlights: catalog.slice(0, 3).map(({ title, text }) => ({ title, text })),
  };
}

const SUMMARY_SYSTEM_PROMPT = `You write concise, engaging cricket innings summaries for Krikbuzz Live.
Use ONLY the verified JSON statistics and verified facts provided.
Return:
1. "summary": 2 to 3 short sentences using only verified facts and exact player stats.
2. "highlightIds": an array of EXACTLY 3 distinct fact "id" values selected from the provided "facts" array.

Strict accuracy rules:
- Never invent player names, numbers, milestones (like fifty/century/hat-trick), dismissal methods (like bowled, caught, lbw, stumped, run out), shot types, or fielding positions.
- Never attribute one player's runs, balls, or wickets to another player.
- If wickets is 0, clearly reflect a wicketless innings and do not invent dismissals.
- Use only numbers present in the verified statistics.`;

const SUMMARY_SCHEMA = {
  type: "OBJECT",
  properties: {
    summary: { type: "STRING" },
    highlightIds: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
  },
  required: ["summary", "highlightIds"],
};

const INVENTED_SUMMARY_RE =
  /\b(bowled|caught|lbw|stumped|run out|cover|square|mid-on|mid-off|fine leg|yorker|bouncer|full toss|crowd|fifty|century|hundred|hat-?trick|mph|kph|kmph)\b/i;

function buildTeamAndMatchNumbers(stats: VerifiedInningsStats): Set<string> {
  const nums = new Set<string>([
    String(stats.round),
    String(stats.innings),
    String(stats.totalRuns),
    String(stats.wickets),
    String(stats.legalBalls),
    String(stats.fours),
    String(stats.sixes),
    String(stats.fours + stats.sixes),
    ...stats.overs.split("."),
  ]);

  if (stats.highestOver) {
    nums.add(String(stats.highestOver.overNumber));
    nums.add(String(stats.highestOver.runs));
  }
  if (stats.target !== null) {
    nums.add(String(stats.target));
  }
  if (stats.marginValue !== null) {
    nums.add(String(stats.marginValue));
  }

  return nums;
}

function buildAllAllowedNumbers(stats: VerifiedInningsStats): Set<string> {
  const nums = buildTeamAndMatchNumbers(stats);
  for (const b of stats.batterStats) {
    nums.add(String(b.runs));
    nums.add(String(b.balls));
  }
  for (const bw of stats.bowlerStats) {
    nums.add(String(bw.wickets));
    nums.add(String(bw.runsConceded));
  }
  for (const w of stats.keyWickets) {
    nums.add(String(w.runsAtFall));
    for (const part of w.overLabel.split(".")) nums.add(part);
  }
  return nums;
}

function validateSummaryParagraph(
  summary: string,
  stats: VerifiedInningsStats
): boolean {
  if (!summary || summary.length > 420) return false;
  if (INVENTED_SUMMARY_RE.test(summary)) return false;

  const allowedAll = buildAllAllowedNumbers(stats);
  const allNumbers = summary.match(/\d+/g) ?? [];
  if (!allNumbers.every((n) => allowedAll.has(n))) {
    return false;
  }

  // Reject invented player names
  const knownPlayers = new Set([...stats.batters, ...stats.bowlers]);
  const mentionedAnywhere = summary.match(/\b[A-Z]\.\s+[A-Z][a-z]+\b/g) ?? [];
  for (const name of mentionedAnywhere) {
    if (!knownPlayers.has(name)) return false;
  }

  // Validate innings/result claims
  if (stats.innings === 1 && /\b(chased|target|won by|tied)\b/i.test(summary)) {
    return false;
  }
  if (stats.innings === 2 && stats.target !== null) {
    const targetMatch = /\btarget(?:\s+of)?\s+(\d+)\b/i.exec(summary);
    if (targetMatch && Number(targetMatch[1]) !== stats.target) return false;

    const chasedMatch = /\bchased\s+(\d+)\b/i.exec(summary);
    if (chasedMatch && Number(chasedMatch[1]) !== stats.target) return false;

    const wonRunsMatch = /\bwon by\s+(\d+)\s+runs?\b/i.exec(summary);
    if (
      wonRunsMatch &&
      (stats.marginType !== "runs" || Number(wonRunsMatch[1]) !== stats.marginValue)
    ) {
      return false;
    }

    const wonWktsMatch = /\bwon by\s+(\d+)\s+wickets?\b/i.exec(summary);
    if (
      wonWktsMatch &&
      (stats.marginType !== "wickets" || Number(wonWktsMatch[1]) !== stats.marginValue)
    ) {
      return false;
    }
  }

  if (stats.wickets === 0 && /\b(took|claimed|dismissed|wickets? fell|lost \d+ wickets?)\b/i.test(summary)) {
    // Allow "without losing a wicket" or "0 wickets", reject claims of wickets taken/lost
    if (!/\b(without losing|no wickets?|0 wickets?|wicketless)\b/i.test(summary)) {
      return false;
    }
  }

  // Per-sentence player-to-number attribution check
  const teamNums = buildTeamAndMatchNumbers(stats);
  const batterByName = new Map(stats.batterStats.map((b) => [b.name, b]));
  const bowlerByName = new Map(stats.bowlerStats.map((b) => [b.name, b]));

  // Split on sentence boundaries without breaking initials (e.g. "A. Rao") or overs ("5.0")
  const sentences = summary.split(/(?<!\b[A-Z])\.\s+|(?<=[!?])\s+/);
  for (const sentence of sentences) {
    const playersInSentence = sentence.match(/\b[A-Z]\.\s+[A-Z][a-z]+\b/g) ?? [];
    if (playersInSentence.length === 0) continue;

    // Check direct claims before combining numbers from several players.
    for (const claim of sentence.matchAll(/\b([A-Z]\.\s+[A-Z][a-z]+)\s+(?:scored|made|hit|contributed|took|claimed|picked up|conceded)\s+(\d+)\s+(runs?|wickets?)\b/gi)) {
      const [, name, count, unit] = claim;
      const expected = /^wicket/i.test(unit)
        ? bowlerByName.get(name)?.wickets
        : /conceded/i.test(claim[0])
          ? bowlerByName.get(name)?.runsConceded
          : batterByName.get(name)?.runs;
      if (Number(count) !== expected) return false;
    }
    const playerAllowed = new Set<string>(teamNums);
    for (const p of playersInSentence) {
      const bat = batterByName.get(p);
      if (bat) {
        playerAllowed.add(String(bat.runs));
        playerAllowed.add(String(bat.balls));
      }
      const bowl = bowlerByName.get(p);
      if (bowl) {
        playerAllowed.add(String(bowl.wickets));
        playerAllowed.add(String(bowl.runsConceded));
      }
    }

    // If a single player is mentioned in this sentence, reject any number belonging to another player
    // that isn't a valid number for this player or team/match context.
    const sentenceNums = sentence.match(/\d+/g) ?? [];
    for (const n of sentenceNums) {
      if (!playerAllowed.has(n)) {
        return false;
      }
    }

    // Also check explicit "X runs" / "X wickets" attribution when a single batter/bowler is named
    if (playersInSentence.length === 1) {
      const onlyPlayer = playersInSentence[0];
      const bat = batterByName.get(onlyPlayer);
      const bowl = bowlerByName.get(onlyPlayer);

      const runsClaim = /\b(\d+)\s+runs?\b/i.exec(sentence);
      if (runsClaim && bat && !bowl) {
        const claimed = Number(runsClaim[1]);
        const validRuns = new Set([bat.runs, stats.totalRuns]);
        if (stats.highestOver) validRuns.add(stats.highestOver.runs);
        if (stats.marginType === "runs" && stats.marginValue !== null) {
          validRuns.add(stats.marginValue);
        }
        if (!validRuns.has(claimed)) return false;
      }

      const wktsClaim = /\b(\d+)\s+wickets?\b/i.exec(sentence);
      if (wktsClaim && bowl && !bat) {
        const claimed = Number(wktsClaim[1]);
        if (claimed !== bowl.wickets) return false;
      }
    }
  }

  return true;
}

export function validateAiInningsSummary(
  rawText: string,
  stats: VerifiedInningsStats,
  catalog: VerifiedFact[] = buildVerifiedFactCatalog(stats)
): { summary: string; highlights: InningsHighlight[] } | null {
  try {
    let parsed: unknown = JSON.parse(rawText);
    if (Array.isArray(parsed)) {
      if (parsed.length === 1 && parsed[0] && typeof parsed[0] === "object") {
        parsed = parsed[0];
      } else {
        return null;
      }
    }

    if (!parsed || typeof parsed !== "object") return null;
    const obj = parsed as { summary?: unknown; highlightIds?: unknown };

    if (typeof obj.summary !== "string") return null;
    const summary = obj.summary.trim();
    if (!validateSummaryParagraph(summary, stats)) {
      return null;
    }

    if (!Array.isArray(obj.highlightIds) || obj.highlightIds.length !== 3) {
      return null;
    }

    const factById = new Map(catalog.map((f) => [f.id, f]));
    const seenIds = new Set<string>();
    const highlights: InningsHighlight[] = [];

    for (const rawId of obj.highlightIds) {
      if (typeof rawId !== "string") return null;
      const fact = factById.get(rawId);
      if (!fact || seenIds.has(fact.id)) return null;
      seenIds.add(fact.id);
      highlights.push({ title: fact.title, text: fact.text });
    }

    return { summary, highlights };
  } catch {
    return null;
  }
}

export async function generateInningsSummaryWithFallback(
  stats: VerifiedInningsStats,
  hasAudience: () => boolean = () => true
): Promise<{
  summary: string;
  highlights: InningsHighlight[];
  source: "ai" | "template";
  model: string;
}> {
  const primaryModel =
    process.env.GEMINI_SUMMARY_MODEL?.trim() || process.env.GEMINI_COMMENTARY_MODEL?.trim() || DEFAULT_PRIMARY_MODEL;
  const fallbackModel =
    process.env.GEMINI_SUMMARY_FALLBACK_MODEL?.trim() || process.env.GEMINI_COMMENTARY_FALLBACK_MODEL?.trim() ||
    DEFAULT_FALLBACK_MODEL;

  const models =
    fallbackModel && fallbackModel !== primaryModel
      ? [primaryModel, fallbackModel]
      : [primaryModel];

  const catalog = buildVerifiedFactCatalog(stats);

  const payload = JSON.stringify({
    round: stats.round,
    innings: stats.innings,
    battingTeam: stats.battingTeam,
    bowlingTeam: stats.bowlingTeam,
    score: `${stats.totalRuns}/${stats.wickets}`,
    totalRuns: stats.totalRuns,
    wickets: stats.wickets,
    overs: stats.overs,
    legalBalls: stats.legalBalls,
    fours: stats.fours,
    sixes: stats.sixes,
    topBatter: stats.topBatter,
    bestBowler: stats.bestBowler,
    highestOver: stats.highestOver,
    target: stats.target,
    result: stats.result,
    facts: catalog,
  });

  let lastModel = "none";
  for (const model of models) {
    if (!hasAudience()) break;
    lastModel = model;
    const res = await geminiGenerateContent({
      model,
      systemPrompt: SUMMARY_SYSTEM_PROMPT,
      userContent: payload,
      temperature: 0.2,
      maxOutputTokens: 600,
      responseSchema: SUMMARY_SCHEMA,
      timeoutMs: GEMINI_SUMMARY_TIMEOUT_MS,
    });

    if (!res.ok) {
      if (res.reason === "auth" || res.reason === "config") {
        break;
      }
      continue;
    }

    const validated = validateAiInningsSummary(res.text, stats, catalog);
    if (validated) {
      return {
        ...validated,
        source: "ai",
        model: res.model,
      };
    }
  }

  if (hasAudience() && canTryGroq("summary")) {
    lastModel = GROQ_FALLBACK_MODEL;
    const raw = await groqFallback("summary", SUMMARY_SYSTEM_PROMPT, payload);
    const validated = raw && validateAiInningsSummary(raw, stats, catalog);
    if (validated) return { ...validated, source: "ai", model: lastModel };
  }

  return {
    ...buildDeterministicInningsSummary(stats),
    source: "template",
    model: lastModel,
  };
}

export function startInningsSummary(bus: EventEmitter, hasViewers: (matchId: string) => boolean) {
  const inFlight = new Set<string>();

  async function processCompletedInnings(
    matchId: string,
    round: number,
    innings: number
  ) {
    const key = `${matchId}:${round}:${innings}`;
    if (inFlight.has(key)) return;
    inFlight.add(key);

    const start = Date.now();
    try {
      const existing = await prisma.inningsSummary.findUnique({
        where: { matchId_round_innings: { matchId, round, innings } },
      });

      if (existing) {
        if (existing.status === "ready") return;
        if (
          existing.status === "pending" &&
          Date.now() - existing.updatedAt.getTime() < STALE_PENDING_MS
        ) {
          return;
        }
        const claimed = await prisma.inningsSummary.updateMany({
          where: {
            matchId,
            round,
            innings,
            status: existing.status,
            updatedAt: existing.updatedAt,
          },
          data: { status: "pending" },
        });
        if (claimed.count === 0) return;
      } else {
        try {
          await prisma.inningsSummary.create({
            data: {
              matchId,
              round,
              innings,
              summary: "",
              highlights: [],
              source: "template",
              status: "pending",
            },
          });
        } catch {
          return;
        }
      }

      bus.emit("innings_summary", {
        matchId,
        round,
        innings,
        summary: "",
        highlights: [],
        source: "template",
        status: "pending",
        updatedAt: new Date().toISOString(),
      } satisfies InningsSummaryPayload);

      const [match, balls, inn1Balls] = await Promise.all([
        prisma.match.findUnique({
          where: { id: matchId },
          select: { teamA: true, teamB: true },
        }),
        prisma.ball.findMany({
          where: { matchId, round, innings },
          orderBy: { seq: "asc" },
        }),
        innings === 2
          ? prisma.ball.findMany({
              where: { matchId, round, innings: 1 },
              select: { runs: true, extraRuns: true },
            })
          : Promise.resolve([]),
      ]);

      const firstInningsRuns =
        innings === 2
          ? inn1Balls.reduce((sum, b) => sum + b.runs + b.extraRuns, 0)
          : null;

      const stats = computeVerifiedInningsStats({
        matchId,
        round,
        innings,
        teamA: match?.teamA ?? "Team A",
        teamB: match?.teamB ?? "Team B",
        balls,
        firstInningsRuns,
      });

      // Keep the saved recap available even for an unwatched innings.
      const generated = await generateInningsSummaryWithFallback(stats, () => hasViewers(matchId));

      // Guard: never overwrite an existing successful AI summary
      const saved = await prisma.inningsSummary.updateMany({
        where: {
          matchId,
          round,
          innings,
          NOT: { status: "ready", source: "ai" },
        },
        data: {
          summary: generated.summary,
          highlights: generated.highlights,
          source: generated.source,
          status: "ready",
        },
      });

      if (saved.count > 0) {
        const payload: InningsSummaryPayload = {
          matchId,
          round,
          innings,
          summary: generated.summary,
          highlights: generated.highlights,
          source: generated.source,
          status: "ready",
          updatedAt: new Date().toISOString(),
        };
        bus.emit("innings_summary", payload);
        console.info("[innings-summary]", {
          matchId,
          round,
          innings,
          source: generated.source,
          model: generated.model,
          ...(generated.model === "none" ? { reason: "no_viewers" } : {}),
          durationMs: Date.now() - start,
        });
      }
    } catch (err) {
      console.error("[innings-summary] Failed", {
        matchId,
        round,
        innings,
        durationMs: Date.now() - start,
        error: err instanceof Error ? err.message : "Unknown error",
      });
    } finally {
      inFlight.delete(key);
    }
  }

  bus.on("ball", (ball: Ball) => {
    void (async () => {
      try {
        const balls = await prisma.ball.findMany({
          where: {
            matchId: ball.matchId,
            round: ball.round,
            innings: ball.innings,
          },
          select: { legal: true, wicket: true, runs: true, extraRuns: true },
        });

        let legalBalls = 0;
        let wickets = 0;
        let totalRuns = 0;
        for (const b of balls) {
          if (b.legal) legalBalls += 1;
          if (b.wicket) wickets += 1;
          totalRuns += b.runs + b.extraRuns;
        }

        let target: number | null = null;
        if (ball.innings === 2) {
          const inn1 = await prisma.ball.findMany({
            where: { matchId: ball.matchId, round: ball.round, innings: 1 },
            select: { runs: true, extraRuns: true },
          });
          if (inn1.length > 0) {
            target =
              inn1.reduce((sum, b) => sum + b.runs + b.extraRuns, 0) + 1;
          }
        }

        if (
          isInningsComplete({
            innings: ball.innings,
            legalBalls,
            wickets,
            totalRuns,
            target,
          })
        ) {
          await processCompletedInnings(ball.matchId, ball.round, ball.innings);
        }
      } catch (err) {
        console.error(
          "[innings-summary] Completion check failed",
          err instanceof Error ? err.message : "Unknown error"
        );
      }
    })();
  });
}
