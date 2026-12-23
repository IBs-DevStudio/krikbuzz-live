// Usage: node scripts/test-ws.mjs https://your-app.onrender.com
import WebSocket from "ws";

const base = (process.argv[2] ?? "http://localhost:3001").replace(/\/$/, "");
const wsBase = base.replace(/^http/, "ws");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const { balls } = await (await fetch(`${base}/api/matches/demo/balls?since=0`)).json();
const start = balls.at(-1)?.seq ?? 0;

const arrivals = new Map(); // seq -> arrival times across clients

function connect(since, record) {
  const client = { seqs: [], errors: 0 };
  client.ws = new WebSocket(`${wsBase}/ws?matchId=demo&since=${since}`);
  client.ws.on("error", (e) => { client.errors++; console.log("error:", e.message); });
  client.ws.on("message", (data) => {
    const m = JSON.parse(data);
    if (m.type !== "ball") return;
    client.seqs.push(m.seq);
    if (record) {
      if (!arrivals.has(m.seq)) arrivals.set(m.seq, []);
      arrivals.get(m.seq).push(Date.now());
    }
  });
  return client;
}

// true if seqs run since+1, since+2, ... with no gaps or repeats
const contiguous = (seqs, since) => seqs.length > 0 && seqs.every((s, i) => s === since + i + 1);

console.log(`Connecting 50 clients from seq ${start}...`);
const clients = Array.from({ length: 50 }, () => connect(start, true));
await sleep(30_000);

const good = clients.filter((c) => !c.errors && contiguous(c.seqs, start)).length;
const full = [...arrivals.values()].filter((t) => t.length === 50);
// skip the first few, which may have been replayed while clients were still connecting
const spread = Math.max(0, ...full.slice(3).map((t) => Math.max(...t) - Math.min(...t)));
console.log(`Clients with every ball in order: ${good}/50`);
console.log(`Balls that reached all 50: ${full.length}; worst gap between first and last client: ${spread} ms`);

// Reconnect: drop one client, stay away, come back with the last seq
const last = clients[0].seqs.at(-1) ?? start;
clients.forEach((c) => c.ws.close());
console.log(`Offline for 10s after seq ${last}...`);
await sleep(10_000);
const back = connect(last, false);
await sleep(8_000);
const replayOk = contiguous(back.seqs, last) && back.seqs.length >= 5;
console.log(`Reconnect received ${back.seqs.length} balls, no gaps or repeats: ${replayOk}`);
back.ws.close();

const pass = good === 50 && full.length > 3 && spread < 1000 && replayOk;
console.log(pass ? "PASS" : "FAIL");
process.exit(pass ? 0 : 1);