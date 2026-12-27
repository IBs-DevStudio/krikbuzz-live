const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter, once } = require("node:events");
const { prisma } = require("../src/db.ts");
const { startInningsSummary } = require("../src/inningsSummary.ts");

test("only watched innings use providers and completed recaps are reused", async () => {
  process.env.GEMINI_API_KEY = process.env.GROQ_API_KEY = "test";
  process.env.GROQ_CRICKET_FALLBACK = "true";
  const deliveries = Array.from({ length: 30 }, (_, i) => ({
    matchId: "demo", round: 1, innings: 1, seq: i + 1, over: Math.floor(i / 6),
    ball: i % 6 + 1, legal: true, runs: 0, extra: null, extraRuns: 0,
    wicket: false, batter: "A. Rao", bowler: "J. Khan",
  }));
  let row, watching = false, calls = 0;
  const bus = new EventEmitter();
  prisma.ball.findMany = async () => deliveries;
  prisma.match.findUnique = async () => ({ teamA: "A", teamB: "B" });
  prisma.inningsSummary.findUnique = async () => row;
  prisma.inningsSummary.create = async ({ data }) => { row = data; };
  prisma.inningsSummary.updateMany = async ({ data }) => {
    row = { ...row, ...data };
    return { count: 1 };
  };
  global.fetch = async () => {
    calls++;
    watching = false;
    return Response.json({ error: {} }, { status: 429 });
  };
  startInningsSummary(bus, id => id === "demo" && watching);
  async function finish() {
    const done = once(bus, "ready", { signal: AbortSignal.timeout(2000) });
    bus.emit("ball", deliveries.at(-1));
    await done;
    assert.equal(row.highlights.length, 3);
    assert.equal(row.source, "template");
  }
  bus.on("innings_summary", msg => { if (msg.status === "ready") bus.emit("ready"); });
  await finish();
  assert.equal(calls, 0);
  watching = true;
  bus.emit("ball", deliveries.at(-1));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 0);
  row = undefined;
  await finish();
  assert.equal(calls, 1, "stop retrying after the last viewer leaves");
});
