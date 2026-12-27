import { Server } from "http";
import { WebSocket, WebSocketServer } from "ws";
import { Ball } from "@prisma/client";
import { prisma } from "./db";
import { bus } from "./simulator";

type Client = {
  ws: WebSocket;
  lastSeq: number;
  pending: { seq: number; msg: string }[] | null; // non-null while replaying
  alive: boolean;
};

const rooms = new Map<string, Set<Client>>();
const encode = (b: Ball) => JSON.stringify({ type: "ball", ...b });

export function hasViewers(matchId: string): boolean {
  return (rooms.get(matchId)?.size ?? 0) > 0;
}

export function broadcast(matchId: string, payload: unknown) {
  const data = JSON.stringify(payload);
  for (const c of rooms.get(matchId) ?? []) {
    if (c.ws.readyState === WebSocket.OPEN && c.ws.bufferedAmount <= 1_000_000) {
      c.ws.send(data);
    }
  }
}

function send(c: Client, seq: number, msg: string) {
  if (seq <= c.lastSeq || c.ws.readyState !== WebSocket.OPEN) return; // no duplicates
  if (c.ws.bufferedAmount > 1_000_000) return c.ws.terminate(); // too slow: reconnect and replay
  c.ws.send(msg);
  c.lastSeq = seq;
}

export function attachHub(server: Server) {
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 1024 });

  bus.on("ball", (ball: Ball) => {
    const room = rooms.get(ball.matchId);
    if (!room) return;
    const msg = encode(ball); // serialize once for everyone
    for (const c of room) {
      if (c.pending) c.pending.push({ seq: ball.seq, msg });
      else send(c, ball.seq, msg);
    }
  });

  bus.on(
    "commentary",
    ({
      matchId,
      seq,
      commentary,
      commentarySource,
    }: {
      matchId: string;
      seq: number;
      commentary: string;
      commentarySource?: "template" | "ai";
    }) => {
      broadcast(matchId, {
        type: "commentary",
        matchId,
        seq,
        commentary,
        commentarySource: commentarySource ?? "ai",
      });
    },
  );

  bus.on("innings_summary", (payload: { matchId: string }) => {
    broadcast(payload.matchId, {
      type: "innings_summary",
      ...payload,
    });
  });

  wss.on("connection", async (ws, req) => {
    ws.on("error", () => ws.terminate());

    const q = new URL(req.url ?? "", "http://localhost").searchParams;
    const matchId = q.get("matchId");
    const raw = q.get("since");
    const since = raw === null ? null : Number(raw);
    if (!matchId || (since !== null && (!Number.isInteger(since) || since < 0)))
      return ws.close(1008, "bad matchId or since");

    // Join the room BEFORE querying, so a ball created mid-replay is buffered, not lost
    const c: Client = { ws, lastSeq: since ?? 0, pending: since === null ? null : [], alive: true };
    const room = rooms.get(matchId) ?? new Set<Client>();
    rooms.set(matchId, room.add(c));
    ws.on("close", () => room.delete(c));
    ws.on("pong", () => { c.alive = true; });

    if (since === null) return; // no since = live only

    try {
      const missed = await prisma.ball.findMany({
        where: { matchId, seq: { gt: since } },
        orderBy: { seq: "asc" },
      });
      for (const b of missed) send(c, b.seq, encode(b));
      for (const p of c.pending ?? []) send(c, p.seq, p.msg);
      c.pending = null; // live from here
    } catch (err) {
      console.error("replay failed", err);
      ws.close(1011, "replay failed");
    }
  });

  // drop dead connections
  setInterval(() => {
    for (const room of rooms.values())
      for (const c of room) {
        if (!c.alive) { c.ws.terminate(); continue; }
        c.alive = false;
        c.ws.ping();
      }
  }, 30_000);
}