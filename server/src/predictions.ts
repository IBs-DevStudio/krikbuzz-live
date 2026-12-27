import { Response, Router } from "express";
import { isInningsComplete } from "./inningsSummary";
import { prisma } from "./db";
import { AuthedRequest, requireAuth } from "./auth";

export const predictionsRouter = Router();

const BUCKETS = ["0-5", "6-10", "11+"];
const LAST_OVER = 4; // 5-over innings, overs numbered 0-4 like the ball data

const lastBall = (matchId: string) =>
  prisma.ball.findFirst({ where: { matchId }, orderBy: { seq: "desc" } });

async function chaseTarget(matchId: string, round: number) {
  const { _sum } = await prisma.ball.aggregate({
    where: { matchId, round, innings: 1 },
    _sum: { runs: true, extraRuns: true },
  });
  return (_sum.runs ?? 0) + (_sum.extraRuns ?? 0) + 1;
}

async function inningsState(matchId: string, last: Awaited<ReturnType<typeof lastBall>>) {
  if (!last) return { runs: 0, wickets: 0, legal: 0, target: null, complete: false };
  const [balls, target] = await Promise.all([
    prisma.ball.findMany({
      where: { matchId, round: last.round, innings: last.innings, seq: { lte: last.seq } },
      select: { runs: true, extraRuns: true, wicket: true, legal: true },
    }),
    last.innings === 2 ? chaseTarget(matchId, last.round) : null,
  ]);
  const runs = balls.reduce((sum, b) => sum + b.runs + b.extraRuns, 0);
  const wickets = balls.filter(b => b.wicket).length;
  const legal = balls.filter(b => b.legal).length;
  const complete = isInningsComplete({
    innings: last.innings, legalBalls: legal, wickets, totalRuns: runs, target,
  });
  return { runs, wickets, legal, target, complete };
}

function nextOver(last: { round: number; innings: number; over: number } | null, complete: boolean) {
  if (!last) return { round: 1, innings: 1, over: 0 };
  if (!complete && last.over < LAST_OVER) return { round: last.round, innings: last.innings, over: last.over + 1 };
  if (last.innings === 1) return { round: last.round, innings: 2, over: 0 };
  return { round: last.round + 1, innings: 1, over: 0 };
}

const fail = (res: Response, e: unknown) => {
  console.error(e);
  res.status(500).json({ error: "internal server error" });
};

predictionsRouter.get("/:id/state", async (req, res) => {
  try {
    const matchId = req.params.id;
    const match = await prisma.match.findUnique({ where: { id: matchId } });
    if (!match) return res.status(404).json({ error: "match not found" });
    const last = await lastBall(matchId);
    const { runs, wickets, legal, target, complete } = await inningsState(matchId, last);
    res.json({
      matchId, teamA: match.teamA, teamB: match.teamB,
      round: last?.round ?? 1, innings: last?.innings ?? 1,
      runs, wickets,
      overs: `${Math.floor(legal / 6)}.${legal % 6}`,
      runRate: legal ? Number(((runs * 6) / legal).toFixed(2)) : 0,
      lastSeq: last?.seq ?? 0,
      target, nextPrediction: nextOver(last, complete),
    });
  } catch (e) { fail(res, e); }
});

predictionsRouter.post("/:id/predictions", requireAuth, async (req: AuthedRequest, res) => {
  try {
    const matchId = String(req.params.id);
    const { innings, over, bucket } = req.body ?? {};
    const pick = BUCKETS.indexOf(bucket);
    if (![1, 2].includes(innings) || !Number.isInteger(over) || over < 0 || over > LAST_OVER || pick < 0)
      return res.status(400).json({ error: "need innings 1-2, over 0-4, bucket 0-5, 6-10 or 11+" });
    if (!(await prisma.match.findUnique({ where: { id: matchId } })))
      return res.status(404).json({ error: "match not found" });

    const last = await lastBall(matchId);
    const { complete } = await inningsState(matchId, last);
    const next = nextOver(last, complete);
    if (innings !== next.innings || over !== next.over)
      return res.status(409).json({ error: "that over is locked or not open yet", open: next });

    const prediction = await prisma.prediction.create({
      data: { userId: req.user!.id, matchId, round: next.round, innings, over, bucket: pick },
    });
    res.status(201).json({ prediction: { ...prediction, bucket } });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002")
      return res.status(409).json({ error: "you already predicted this over" });
    fail(res, e);
  }
});

// Scored on read: only finished overs, only picks made before the over's first ball
predictionsRouter.get("/:id/leaderboard", async (req, res) => {
  try {
    const leaderboard = await prisma.$queryRaw`
      WITH overs AS (
        SELECT round, innings, "over",
               CASE WHEN SUM(runs + "extraRuns") <= 5 THEN 0
                    WHEN SUM(runs + "extraRuns") <= 10 THEN 1 ELSE 2 END AS actual,
               MIN("createdAt") AS started
        FROM "Ball" WHERE "matchId" = ${req.params.id}
        GROUP BY round, innings, "over"
        HAVING COUNT(*) FILTER (WHERE legal) = 6
      )
      SELECT u.id AS "userId", u.name,
             SUM(CASE ABS(p.bucket - o.actual) WHEN 0 THEN 10 WHEN 1 THEN 3 ELSE 0 END)::int AS points,
             COUNT(*)::int AS played
      FROM "Prediction" p
      JOIN overs o ON o.round = p.round AND o.innings = p.innings AND o."over" = p."over"
      JOIN "User" u ON u.id = p."userId"
      WHERE p."matchId" = ${req.params.id} AND p."createdAt" < o.started
      GROUP BY u.id, u.name
      ORDER BY points DESC, played ASC, u.id ASC
      LIMIT 50`;
    res.json({ leaderboard });
  } catch (e) { fail(res, e); }
});