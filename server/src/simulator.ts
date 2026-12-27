import { EventEmitter } from "events";
import { Ball } from "@prisma/client";
import { prisma } from "./db";
import { templateLine } from "./commentary";
import { isInningsComplete } from "./inningsSummary";

// The WebSocket hub subscribes to this
export const bus = new EventEmitter();
bus.setMaxListeners(0);

const MAX_LEGAL = 5 * 6; // 5-over innings keeps the demo moving
const BATTERS = ["A. Rao", "S. Kulkarni", "R. Mehta", "V. Nair", "K. Iyer", "D. Patil",
  "M. Shah", "T. Reddy", "P. Joshi", "N. Gupta", "H. Singh"];
const BOWLERS = ["J. Khan", "L. Menon", "B. Das", "C. Verma", "G. Pillai"];

type State = {
  seq: number; round: number; innings: number; legal: number;
  wickets: number; runs: number; target: number | null;
  striker: number; nonStriker: number;
};
const states = new Map<string, State>();

function pick<T>(items: [T, number][]): T {
  let r = Math.random() * items.reduce((a, [, w]) => a + w, 0);
  for (const [v, w] of items) if ((r -= w) < 0) return v;
  return items[0][0];
}

// One set of rules for who is at the crease, used by live play AND the restart rebuild
function advance(
  s: Pick<State, "legal" | "wickets" | "runs" | "striker" | "nonStriker">,
  b: { legal: boolean; runs: number; extraRuns?: number; wicket: boolean },
) {
  s.runs += b.runs + (b.extraRuns ?? 0);
  if (b.legal) s.legal += 1;
  if (b.wicket) {
    s.wickets += 1;
    s.striker = Math.max(s.striker, s.nonStriker) + 1; // next batter in
  } else if (b.runs % 2 === 1) {
    [s.striker, s.nonStriker] = [s.nonStriker, s.striker]; // odd runs swap ends
  }
  if (b.legal && s.legal % 6 === 0) {
    [s.striker, s.nonStriker] = [s.nonStriker, s.striker]; // end of over swaps ends
  }
}

// Rebuild state by replaying the current innings, so a restart continues exactly
async function loadState(matchId: string): Promise<State> {
  const cached = states.get(matchId);
  if (cached) return cached;
  const last = await prisma.ball.findFirst({ where: { matchId }, orderBy: { seq: "desc" } });
  const s: State = {
    seq: 0, round: 1, innings: 1, legal: 0, wickets: 0, runs: 0, target: null, striker: 0, nonStriker: 1,
  };
  if (last) {
    s.seq = last.seq;
    s.round = last.round;
    s.innings = last.innings;
    const [balls, inn1Balls] = await Promise.all([
      prisma.ball.findMany({
        where: { matchId, round: last.round, innings: last.innings },
        orderBy: { seq: "asc" },
      }),
      last.innings === 2
        ? prisma.ball.findMany({
            where: { matchId, round: last.round, innings: 1 },
            select: { runs: true, extraRuns: true },
          })
        : Promise.resolve([]),
    ]);
    if (last.innings === 2 && inn1Balls.length > 0) {
      s.target = inn1Balls.reduce((sum, b) => sum + b.runs + b.extraRuns, 0) + 1;
    }
    for (const b of balls) advance(s, b);
  }
  states.set(matchId, s);
  return s;
}

async function doBall(matchId: string): Promise<Ball> {
  const s = await loadState(matchId);

  if (
    isInningsComplete({
      innings: s.innings,
      legalBalls: s.legal,
      wickets: s.wickets,
      totalRuns: s.runs,
      target: s.target,
    })
  ) {
    if (s.innings === 1) {
      s.innings = 2;
      s.target = s.runs + 1;
    } else {
      s.innings = 1;
      s.round += 1;
      s.target = null;
    }
    Object.assign(s, { legal: 0, wickets: 0, runs: 0, striker: 0, nonStriker: 1 });
  }

  const extra = pick<string | null>([[null, 92], ["wide", 5], ["noball", 3]]);
  const legal = extra === null;
  const wicket = legal && pick<boolean>([[false, 94], [true, 6]]);
  const runs = wicket || extra === "wide"
    ? 0
    : pick<number>([[0, 30], [1, 35], [2, 10], [3, 2], [4, 15], [6, 8]]);
  const over = Math.floor(s.legal / 6);
  const ballNo = (s.legal % 6) + 1;
  const extraRuns = extra ? 1 : 0;
  const batter = BATTERS[s.striker]; // who faced this ball
  const bowler = BOWLERS[over % BOWLERS.length];
  const commentary = templateLine({ batter, bowler, runs, extra, extraRuns, wicket });
  const created = await prisma.ball.create({
    data: {
      matchId, seq: s.seq + 1, round: s.round, innings: s.innings, over,
      ball: ballNo, legal, runs, extra, extraRuns, wicket,
      batter,
      bowler,
      commentary,
      commentarySource: "template",
    },
  });

  // Move the state on only after the ball is saved
  advance(s, { legal, runs, extraRuns, wicket });
  s.seq += 1;

  bus.emit("ball", created);
  return created;
}

// Serialize all ball creation per process so seq can never collide
let chain: Promise<unknown> = Promise.resolve();
export function simulateBall(matchId: string): Promise<Ball> {
  const run = chain.then(() => doBall(matchId));
  chain = run.catch(() => undefined);
  return run;
}

export function startSimulator(matchId = "demo", intervalMs = 2500) {
  const tick = async () => {
    const started = Date.now();
    try { await simulateBall(matchId); }
    catch (err) { console.error("simulator error", err); }
    finally {
      // fixed rate: wait only what's left of the interval
      setTimeout(tick, Math.max(0, intervalMs - (Date.now() - started)));
    }
  };
  tick();
}