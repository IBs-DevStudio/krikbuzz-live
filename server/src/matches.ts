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

matchesRouter.post("/:id/simulate", requireAuth, requireAdmin, async (req, res) => {
    if (!(await prisma.match.findUnique({ where: { id: String(req.params.id) } })))
    return res.status(404).json({ error: "match not found" });
   res.json({ ball: await simulateBall(String(req.params.id)) });
});
