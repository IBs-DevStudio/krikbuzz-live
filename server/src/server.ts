import "dotenv/config"; // must stay the first import
import http from "http";
import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import { authRouter } from "./auth";
import { matchesRouter } from "./matches";
import { bootstrap } from "./bootstrap";
import { startSimulator, bus } from "./simulator";
import { attachHub, hasViewers } from "./hub";
import { closeRedis, initRedis, INSTANCE_ID } from "./redis";
import { predictionsRouter } from "./predictions";
import { askRouter } from "./ask";
import { startCommentary } from "./commentary";
import { startInningsSummary } from "./inningsSummary";
import { pushRouter, notifyWicket } from "./push";
import { chatRouter } from "./chatRoutes";
import type { Ball } from "@prisma/client";

const app = express();
app.use(cors());
app.use(express.json({ limit: "10kb" }));

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.use("/api/auth", authRouter);
app.use("/api/matches", matchesRouter);
app.use("/api/matches", predictionsRouter);
app.use("/api/matches", askRouter);
app.use("/api/push", pushRouter);
app.use(chatRouter);
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "internal server error" });
});

const server = http.createServer(app); // the WebSocket hub attaches to this tomorrow
initRedis();
attachHub(server);
startCommentary(bus, hasViewers);
startInningsSummary(bus);
bus.on("ball", (ball: Ball) => {
  if (!ball.wicket) return;

  void notifyWicket(ball).catch((error) => {
    console.error(
      "Wicket notification failed:",
      error instanceof Error
        ? error.message
        : "Unknown error"
    );
  });
});

async function main() {
  await bootstrap();
  if (process.env.ENABLE_SIMULATOR !== "false") {
  startSimulator("demo", 2500);
}
  const port = Number(process.env.PORT ?? 3001);
  server.listen(port, () =>
    console.log(`API on :${port} (instance=${INSTANCE_ID})`)
  );

  const shutdown = async () => {
    await closeRedis();
    server.close(() => process.exit(0));
  };
  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());
}
main().catch((e) => { console.error(e); process.exit(1); });

