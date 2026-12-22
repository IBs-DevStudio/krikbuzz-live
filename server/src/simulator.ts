import { EventEmitter } from "events";
import { Ball } from "@prisma/client";
import { prisma } from "./db";

// Tomorrow's WebSocket hub subscribes to this
export const bus = new EventEmitter();
bus.setMaxListeners(0);

const MAX_LEGAL = 5 * 6; // 5-over innings keeps the demo moving
const BATTERS = ["A. Rao", "S. Kulkarni", "R. Mehta", "V. Nair", "K. Iyer", "D. Patil",
  "M. Shah", "T. Reddy", "P. Joshi", "N. Gupta", "H. Singh"];
const BOWLERS = ["J. Khan", "L. Menon", "B. Das", "C. Verma", "G. Pillai"];

type State = {
  seq: number; round: number; innings: number; legal: number;
  wickets: number; striker: number; nonStriker: number;
};
const states = new Map<string, State>();

function pick<T>(items: [T, number][]): T {
  let r = Math.random() * items.reduce((a, [, w]) => a + w, 0);
  for (const [v, w] of items) if ((r -= w) < 0) return v;
  return items[0][0];
}

// Rebuild state from the DB so a server restart continues where it stopped
async function loadState(matchId: string): Promise<State> {
  const cached = states.get(matchId);
  if (cached) return cached;
  const last = await prisma.ball.findFirst({ where: { matchId }, orderBy: { seq: "desc" } });
  let s: State;
  if (!last) {
    s = { seq: 0, round: 1, innings: 1, legal: 0, wickets: 0, striker: 0, nonStriker: 1 };
  } else {
    const where = { matchId, round: last.round, innings: last.innings };
    const legal = await prisma.ball.count({ where: { ...where, legal: true } });
    const wickets = await prisma.ball.count({ where: { ...where, wicket: true } });
    s = { seq: last.seq, round: last.round, innings: last.innings, legal, wickets,
          striker: wickets, nonStriker: wickets + 1 };
  }
  states.set(matchId, s);
  return s;
}

async function doBall(matchId: string): Promise<Ball> {
  const s = await loadState(matchId);

  if (s.legal >= MAX_LEGAL || s.wickets >= 10) {
    if (s.innings === 1) s.innings = 2;
    else { s.innings = 1; s.round += 1; }
    Object.assign(s, { legal: 0, wickets: 0, striker: 0, nonStriker: 1 });
  }

  const extra = pick<string | null>([[null, 92], ["wide", 5], ["noball", 3]]);
  const legal = extra === null;
  const wicket = legal && pick<boolean>([[false, 94], [true, 6]]);
  const runs = wicket || extra === "wide"
    ? 0
    : pick<number>([[0, 30], [1, 35], [2, 10], [3, 2], [4, 15], [6, 8]]);
  const over = Math.floor(s.legal / 6);

  const created = await prisma.ball.create({
    data: {
      matchId, seq: s.seq + 1, round: s.round, innings: s.innings, over,
      ball: legal ? (s.legal % 6) + 1 : s.legal % 6,
      legal, runs, extra, extraRuns: extra ? 1 : 0, wicket,
      batter: BATTERS[s.striker], bowler: BOWLERS[over % BOWLERS.length],
    },
  });

  // update in-memory state only after the DB write succeeded
  s.seq += 1;
  if (legal) s.legal += 1;
  if (wicket) { s.wickets += 1; s.striker = Math.max(s.striker, s.nonStriker) + 1; }
  else if (runs % 2 === 1) [s.striker, s.nonStriker] = [s.nonStriker, s.striker];
  if (legal && s.legal % 6 === 0) [s.striker, s.nonStriker] = [s.nonStriker, s.striker];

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
