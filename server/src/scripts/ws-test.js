const WebSocket = require("ws");
const base = "wss://krikbuzz-live-f6dh.onrender.com/ws?matchId=demo";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function client(since) {
  const seqs = [], at = new Map();
  const ws = new WebSocket(`${base}&since=${since}`);
  ws.on("message", (d) => {
    const m = JSON.parse(d);
    if (m.type === "ball") { seqs.push(m.seq); at.set(m.seq, Date.now()); }
  });
  ws.on("error", (e) => console.log(e.message));
  return { ws, seqs, at };
}
const inOrder = (s, from) => s.length > 0 && s.every((v, i) => v === from + i + 1);

(async () => {
  const a = client(0); await wait(10000); a.ws.close();
  const last = a.seqs.at(-1);
  console.log("first connect in order:", inOrder(a.seqs, 0));

  await wait(8000); // offline
  const b = client(last); await wait(6000); b.ws.close();
  console.log("reconnect, nothing missed:", inOrder(b.seqs, last));

  const many = Array.from({ length: 50 }, () => client(b.seqs.at(-1)));
  await wait(12000);
  const common = many[0].seqs.filter((s) => many.every((c) => c.at.has(s)));
  const spread = Math.max(...common.map((s) => {
    const t = many.map((c) => c.at.get(s));
    return Math.max(...t) - Math.min(...t);
  }));
  console.log(`50 clients: ${common.length} shared balls, worst spread ${spread} ms`);
  many.forEach((c) => c.ws.close());
})();