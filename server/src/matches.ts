import { Router } from "express";
import { prisma } from "./db";
import { requireAdmin, requireAuth } from "./auth";
import { simulateBall } from "./simulator";

export const matchesRouter = Router();

matchesRouter.get("/", async (_req, res) => {
  res.json(await prisma.match.findMany({ orderBy: { id: "asc" } }));
});

matchesRouter.get("/:id/balls", async (req, res) => {
  const since = req.query.since === undefined ? 0 : Number(req.query.since);
  if (!Number.isInteger(since) || since < 0)
    return res.status(400).json({ error: "since must be a non-negative integer" });
  const balls = await prisma.ball.findMany({
    where: { matchId: req.params.id, seq: { gt: since } },
    orderBy: { seq: "asc" },
  });
  res.json({ balls });
});

matchesRouter.get("/:id/innings-summary", async (req, res) => {
  const matchId = String(req.params.id ?? "").trim();
  const round = Number(req.query.round);
  const innings = Number(req.query.innings);

  if (
    !matchId ||
    !Number.isInteger(round) ||
    round < 1 ||
    (innings !== 1 && innings !== 2)
  ) {
    return res
      .status(400)
      .json({ error: "round (>= 1) and innings (1 or 2) are required" });
  }

  const row = await prisma.inningsSummary.findUnique({
    where: { matchId_round_innings: { matchId, round, innings } },
  });

  if (!row) {
    return res.status(404).json({ error: "Innings summary not found" });
  }

  return res.json({
    matchId: row.matchId,
    round: row.round,
    innings: row.innings,
    summary: row.summary,
    highlights: row.highlights,
    source: row.source,
    status: row.status,
    updatedAt: row.updatedAt.toISOString(),
  });
});

matchesRouter.post("/:id/simulate", requireAuth, requireAdmin, async (req, res) => {
  if (process.env.ENABLE_SIMULATOR === "false") {
    return res.status(409).json({ error: "Simulation disabled on this instance" });
  }
  if (!(await prisma.match.findUnique({ where: { id: String(req.params.id) } })))
    return res.status(404).json({ error: "match not found" });
  res.json({ ball: await simulateBall(String(req.params.id)) });
});
