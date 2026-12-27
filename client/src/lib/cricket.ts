import type { BallEvent, NextPrediction } from "../types";

export const LAST_OVER_INDEX = 4; // 5-over innings (overs 0..4)

export function getInitials(name: string): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

export function parseOversToLegal(overs: string): number {
  const [ovStr, ballStr] = overs.split(".");
  const ov = Number.parseInt(ovStr ?? "0", 10);
  const b = Number.parseInt(ballStr ?? "0", 10);
  if (!Number.isFinite(ov) || !Number.isFinite(b)) return 0;
  return Math.max(0, ov * 6 + b);
}

export function formatOvers(legalBalls: number): string {
  const safe = Math.max(0, legalBalls);
  return `${Math.floor(safe / 6)}.${safe % 6}`;
}

export function formatRunRate(runs: number, legalBalls: number): string {
  if (legalBalls <= 0) return "0.00";
  return ((runs * 6) / legalBalls).toFixed(2);
}

export function nextOverFromBall(ball: Pick<BallEvent, "round" | "innings" | "over">, complete = false): NextPrediction {
  if (!complete && ball.over < LAST_OVER_INDEX) {
    return { round: ball.round, innings: ball.innings, over: ball.over + 1 };
  }
  if (ball.innings === 1) {
    return { round: ball.round, innings: 2, over: 0 };
  }
  return { round: ball.round + 1, innings: 1, over: 0 };
}

export type BallVisualKind = "wicket" | "six" | "four" | "extra" | "dot" | "run";

export function getBallVisual(ball: BallEvent): {
  label: string;
  ariaLabel: string;
  kind: BallVisualKind;
} {
  if (ball.wicket) {
    return {
      label: "W",
      ariaLabel: "Wicket",
      kind: "wicket",
    };
  }
  if (ball.extra === "wide") {
    return {
      label: "Wd",
      ariaLabel: `Wide ball, ${ball.extraRuns} extra run${ball.extraRuns === 1 ? "" : "s"}`,
      kind: "extra",
    };
  }
  if (ball.extra === "noball") {
    const label = ball.runs > 0 ? `${ball.runs}Nb` : "Nb";
    return {
      label,
      ariaLabel: `No ball, ${ball.runs + ball.extraRuns} total runs`,
      kind: "extra",
    };
  }
  if (ball.runs === 6) {
    return { label: "6", ariaLabel: "Six runs", kind: "six" };
  }
  if (ball.runs === 4) {
    return { label: "4", ariaLabel: "Four runs", kind: "four" };
  }
  if (ball.runs === 0) {
    return { label: "0", ariaLabel: "Dot ball, no run", kind: "dot" };
  }
  return {
    label: String(ball.runs),
    ariaLabel: `${ball.runs} run${ball.runs === 1 ? "" : "s"}`,
    kind: "run",
  };
}

export function hasAiLine(ball: BallEvent): boolean {
  return ball.commentarySource === "ai" && Boolean(ball.commentary?.trim());
}

export function hasCurrentInningsAi(balls: BallEvent[]): boolean {
  const latest = balls[balls.length - 1];
  return balls.some(b => b.round === latest.round && b.innings === latest.innings && hasAiLine(b));
}

export function getBallCommentary(ball: BallEvent): string {
  if (ball.commentarySource === "template" && ball.legal && ball.extra == null) {
    const { bowler, batter, runs, wicket, seq } = ball;
    // Stable wording across live updates, refreshes and replay.
    const pick = (...lines: string[]) => lines[seq % lines.length];
    if (wicket) return pick(
      `OUT! ${bowler} dismisses ${batter}.`,
      `Wicket for ${bowler}! ${batter} departs.`,
      `${batter} is out! ${bowler} gets the wicket.`,
    );
    if (runs === 4) return pick(
      `FOUR! ${batter} finds the boundary against ${bowler}.`,
      `${batter} takes four off ${bowler}.`,
      `Four runs for ${batter} off ${bowler}!`,
    );
    if (runs === 6) return pick(
      `SIX! ${batter} clears the ropes off ${bowler}.`,
      `${batter} hits ${bowler} for six!`,
      `Six runs for ${batter} off ${bowler}!`,
    );
    if (runs === 0) return pick(`${bowler} to ${batter}, no run.`, `Dot ball from ${bowler} to ${batter}.`);
    if (runs === 1) return pick(`${batter} takes a single off ${bowler}.`, `${bowler} to ${batter}, one run.`);
    if (runs === 2 || runs === 3) return pick(`${batter} takes ${runs} off ${bowler}.`, `${bowler} to ${batter}, ${runs} runs.`);
  }
  if (typeof ball.commentary === "string" && ball.commentary.trim().length > 0) {
    return ball.commentary.trim();
  }
  const matchup = `${ball.bowler} to ${ball.batter}`;
  if (ball.wicket) {
    return `${matchup} — OUT! Wicket taken.`;
  }
  if (ball.extra === "wide") {
    return `${matchup} — Wide ball (${ball.extraRuns} extra).`;
  }
  if (ball.extra === "noball") {
    return ball.runs > 0
      ? `${matchup} — No ball! ${ball.runs} off the bat + ${ball.extraRuns} extra.`
      : `${matchup} — No ball (${ball.extraRuns} extra).`;
  }
  if (ball.runs === 6) return `${matchup} — SIX! 6 runs.`;
  if (ball.runs === 4) return `${matchup} — FOUR! 4 runs.`;
  if (ball.runs === 0) return `${matchup} — No run.`;
  return `${matchup} — ${ball.runs} run${ball.runs === 1 ? "" : "s"}.`;
}

export function getThisOverBalls(balls: BallEvent[], round: number, innings: number): {
  overIndex: number | null;
  balls: BallEvent[];
} {
  const inningsBalls = balls.filter((b) => b.round === round && b.innings === innings);
  if (inningsBalls.length === 0) return { overIndex: null, balls: [] };
  const latestOver = inningsBalls[inningsBalls.length - 1].over;
  return {
    overIndex: latestOver,
    balls: inningsBalls.filter((b) => b.over === latestOver),
  };
}

export type BatterRow = {
  batter: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  sr: string;
  lastSeq: number;
};

export type BowlerRow = {
  bowler: string;
  legalBalls: number;
  overs: string;
  runs: number;
  wickets: number;
  econ: string;
  order: number;
};

export type InningsScorecard = {
  batters: BatterRow[];
  bowlers: BowlerRow[];
  extras: {
    wides: number;
    noballs: number;
    total: number;
  };
  totalRuns: number;
  totalWickets: number;
  totalLegal: number;
  latestBatter: string | null;
  ballCount: number;
};

export function computeScorecard(balls: BallEvent[], round: number, innings: number): InningsScorecard {
  const list = balls
    .filter((b) => b.round === round && b.innings === innings)
    .sort((a, b) => a.seq - b.seq);

  const batterMap = new Map<string, Omit<BatterRow, "sr">>();
  const bowlerMap = new Map<string, Omit<BowlerRow, "overs" | "econ">>();
  let wides = 0;
  let noballs = 0;
  let totalRuns = 0;
  let totalWickets = 0;
  let totalLegal = 0;
  let bowlerOrder = 0;

  for (const b of list) {
    totalRuns += b.runs + b.extraRuns;
    if (b.wicket) totalWickets += 1;
    if (b.legal) totalLegal += 1;
    if (b.extra === "wide") wides += b.extraRuns;
    if (b.extra === "noball") noballs += b.extraRuns;

    let bat = batterMap.get(b.batter);
    if (!bat) {
      bat = { batter: b.batter, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, lastSeq: b.seq };
      batterMap.set(b.batter, bat);
    }
    bat.lastSeq = b.seq;
    // Wides do not count as a ball faced by the batter; no-balls credit runs off the bat.
    if (b.extra !== "wide") {
      bat.runs += b.runs;
      if (b.legal) bat.balls += 1;
      if (b.runs === 4) bat.fours += 1;
      if (b.runs === 6) bat.sixes += 1;
    }
    if (b.wicket) bat.out = true;

    let bowl = bowlerMap.get(b.bowler);
    if (!bowl) {
      bowl = { bowler: b.bowler, legalBalls: 0, runs: 0, wickets: 0, order: bowlerOrder++ };
      bowlerMap.set(b.bowler, bowl);
    }
    if (b.legal) bowl.legalBalls += 1;
    bowl.runs += b.runs + b.extraRuns;
    if (b.wicket) bowl.wickets += 1;
  }

  const batters: BatterRow[] = [...batterMap.values()].map((r) => ({
    ...r,
    sr: r.balls > 0 ? ((r.runs * 100) / r.balls).toFixed(1) : "0.0",
  }));

  const bowlers: BowlerRow[] = [...bowlerMap.values()]
    .sort((a, b) => a.order - b.order)
    .map((r) => ({
      ...r,
      overs: formatOvers(r.legalBalls),
      econ: r.legalBalls > 0 ? ((r.runs * 6) / r.legalBalls).toFixed(2) : "0.00",
    }));

  const latest = list.length > 0 ? list[list.length - 1] : null;
  return {
    batters,
    bowlers,
    extras: { wides, noballs, total: wides + noballs },
    totalRuns,
    totalWickets,
    totalLegal,
    latestBatter: latest ? latest.batter : null,
    ballCount: list.length,
  };
}
