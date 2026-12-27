import assert from "node:assert/strict";
import { WebSocket } from "ws";

const INSTANCE_A = process.env.INSTANCE_A_URL || "http://localhost:3001";
const INSTANCE_B = process.env.INSTANCE_B_URL || "http://localhost:3002";
const MATCH_ID = process.env.TEST_MATCH_ID || "demo";
const TARGET_DELIVERIES = Number(process.env.TARGET_DELIVERIES || 10);
const TIMEOUT_MS = Number(process.env.TEST_TIMEOUT_MS || 60_000);

function toWsUrl(httpUrl, since) {
  const wsBase = httpUrl.replace(/^http/i, (m) =>
    m.toLowerCase() === "https" ? "wss" : "ws"
  );
  return `${wsBase}/ws?matchId=${encodeURIComponent(MATCH_ID)}&since=${since}`;
}

async function fetchState(baseUrl, label) {
  const res = await fetch(`${baseUrl}/api/matches/${MATCH_ID}/state`);
  if (!res.ok) {
    throw new Error(`[${label}] /state failed with HTTP ${res.status}`);
  }
  return res.json();
}

function connectClient(httpUrl, since, label) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(toWsUrl(httpUrl, since));
    const timer = setTimeout(() => {
      ws.terminate();
      reject(new Error(`[${label}] WebSocket connect timeout`));
    }, 8000);

    ws.once("open", () => {
      clearTimeout(timer);
      console.log(`[${label}] Connected to ${httpUrl} (since=${since})`);
      resolve(ws);
    });
    ws.once("error", (err) => {
      clearTimeout(timer);
      reject(new Error(`[${label}] WebSocket error: ${err.message}`));
    });
  });
}

async function main() {
  console.log("=== G1 Two-Instance Redis WebSocket Verification ===");
  console.log(`Instance A: ${INSTANCE_A}`);
  console.log(`Instance B: ${INSTANCE_B}`);

  const [stateA, stateB] = await Promise.all([
    fetchState(INSTANCE_A, "Instance A"),
    fetchState(INSTANCE_B, "Instance B"),
  ]);

  console.log(
    `[State] Instance A lastSeq=${stateA.lastSeq}, Instance B lastSeq=${stateB.lastSeq}`
  );
  const startSeq = Math.max(stateA.lastSeq, stateB.lastSeq);

  const ballsA = new Map();
  const ballsB = new Map();
  const dupA = [];
  const dupB = [];
  const deltas = [];

  const wsA = await connectClient(INSTANCE_A, startSeq, "Instance A");
  const wsB = await connectClient(INSTANCE_B, startSeq, "Instance B");

  const recordBall = (map, dups, label, ball) => {
    if (ball.seq <= startSeq) return;
    if (map.has(ball.seq)) {
      dups.push(ball.seq);
      console.error(`[${label}] Duplicate ball seq=${ball.seq}`);
      return;
    }
    map.set(ball.seq, { ball, receivedAt: Date.now() });
    console.log(
      `[${label}] Ball seq=${ball.seq} (${ball.over}.${ball.ball}) ${ball.bowler} -> ${ball.batter}`
    );

    if (ballsA.has(ball.seq) && ballsB.has(ball.seq)) {
      const tA = ballsA.get(ball.seq).receivedAt;
      const tB = ballsB.get(ball.seq).receivedAt;
      const delta = Math.abs(tB - tA);
      deltas.push(delta);
      console.log(`[Sync] seq=${ball.seq} cross-instance delta=${delta}ms`);
    }
  };

  wsA.on("message", (raw) => {
    const msg = JSON.parse(String(raw));
    if (msg?.type === "ball") recordBall(ballsA, dupA, "Instance A", msg);
  });

  wsB.on("message", (raw) => {
    const msg = JSON.parse(String(raw));
    if (msg?.type === "ball") recordBall(ballsB, dupB, "Instance B", msg);
  });

  // Wait for TARGET_DELIVERIES new balls on both instances
  const deadline = Date.now() + TIMEOUT_MS;
  while (Date.now() < deadline) {
    const commonCount = [...ballsA.keys()].filter((s) => ballsB.has(s)).length;
    if (commonCount >= TARGET_DELIVERIES) break;
    await new Promise((r) => setTimeout(r, 250));
  }

  const commonSeqs = [...ballsA.keys()]
    .filter((s) => ballsB.has(s))
    .sort((a, b) => a - b);

  assert.ok(
    commonSeqs.length >= TARGET_DELIVERIES,
    `Expected >= ${TARGET_DELIVERIES} shared deliveries, got ${commonSeqs.length}`
  );
  assert.equal(dupA.length, 0, `Duplicate deliveries on Instance A: ${dupA.join(",")}`);
  assert.equal(dupB.length, 0, `Duplicate deliveries on Instance B: ${dupB.join(",")}`);

  // Verify contiguous sequence numbers & identical payloads
  for (let i = 0; i < commonSeqs.length; i++) {
    const seq = commonSeqs[i];
    if (i > 0) {
      assert.equal(
        seq,
        commonSeqs[i - 1] + 1,
        `Missing sequence gap between ${commonSeqs[i - 1]} and ${seq}`
      );
    }
    const payloadA = ballsA.get(seq).ball;
    const payloadB = ballsB.get(seq).ball;
    assert.deepEqual(payloadA, payloadB, `Payload mismatch at seq=${seq}`);
  }

  // Test reconnection & replay on Instance B
  const lastSeenB = commonSeqs[commonSeqs.length - 1];
  wsB.close();
  console.log(`[Instance B] Disconnected at seq=${lastSeenB} to test replay...`);

  // Wait for 2 more balls on Instance A while Instance B client is disconnected
  const replayDeadline = Date.now() + 20_000;
  while (Date.now() < replayDeadline) {
    const latestA = Math.max(...ballsA.keys());
    if (latestA >= lastSeenB + 2) break;
    await new Promise((r) => setTimeout(r, 250));
  }

  const replayedSeqs = [];
  const wsB2 = await connectClient(INSTANCE_B, lastSeenB, "Instance B (Replay)");
  wsB2.on("message", (raw) => {
    const msg = JSON.parse(String(raw));
    if (msg?.type === "ball" && msg.seq > lastSeenB) {
      replayedSeqs.push(msg.seq);
    }
  });

  await new Promise((r) => setTimeout(r, 2000));
  wsA.close();
  wsB2.close();

  assert.ok(
    replayedSeqs.includes(lastSeenB + 1) && replayedSeqs.includes(lastSeenB + 2),
    `Expected replay of seq ${lastSeenB + 1} and ${lastSeenB + 2}, got [${replayedSeqs.join(",")}]`
  );
  assert.equal(
    new Set(replayedSeqs).size,
    replayedSeqs.length,
    `Duplicate balls during replay: [${replayedSeqs.join(",")}]`
  );

  const minDelta = Math.min(...deltas);
  const maxDelta = Math.max(...deltas);
  const avgDelta = Math.round(deltas.reduce((a, b) => a + b, 0) / deltas.length);

  console.log("=== VERIFICATION PASSED ===");
  console.log(`Shared live balls verified: ${commonSeqs.length}`);
  console.log(`Cross-instance delta (ms): min=${minDelta}, avg=${avgDelta}, max=${maxDelta}`);
  console.log(`Replay verified on Instance B: [${replayedSeqs.join(", ")}]`);
}

main().catch((err) => {
  console.error("=== VERIFICATION FAILED ===");
  console.error(err);
  process.exit(1);
});
