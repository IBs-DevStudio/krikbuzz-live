import "dotenv/config"; // must stay the first import
import http from "http";
import express, { NextFunction, Request, Response } from "express";
import cors from "cors";
import { authRouter } from "./auth";
import { matchesRouter } from "./matches";
import { bootstrap } from "./bootstrap";
import { startSimulator } from "./simulator";
import { attachHub } from "./hub";
import { predictionsRouter } from "./predictions";

const app = express();
app.use(cors());
app.use(express.json());

app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.use("/api/auth", authRouter);
app.use("/api/matches", matchesRouter);
app.use("/api/matches", predictionsRouter);
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "internal server error" });
});

const server = http.createServer(app); // the WebSocket hub attaches to this tomorrow
attachHub(server);

async function main() {
  await bootstrap();
  startSimulator("demo", 2500);
  const port = Number(process.env.PORT ?? 3001);
  server.listen(port, () => console.log(`API on :${port}`));
}
main().catch((e) => { console.error(e); process.exit(1); });

