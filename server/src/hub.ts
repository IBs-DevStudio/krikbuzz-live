import { Server } from "http";
import { WebSocket, WebSocketServer } from "ws";
import { Ball } from "@prisma/client";
import { prisma } from "./db";
import { bus } from "./simulator";
import {
  INSTANCE_ID,
  hasRemoteViewers,
  publishHubEvent,
  subscribeHubEvents,
  updateLocalViewerPresence,
  type HubEventType,
} from "./redis";

type Client = {
  ws: WebSocket;
  lastSeq: number;
  pending: { seq: number; msg: string }[] | null; // non-null while replaying
  alive: boolean;
};

const MAX_SEEN_EVENT_IDS = 2000;
const seenEventIds = new Set<string>();
const seenEventOrder: string[] = [];

function markEventSeen(eventId: string): boolean {
  if (seenEventIds.has(eventId)) return false;
  seenEventIds.add(eventId);
  seenEventOrder.push(eventId);
  if (seenEventOrder.length > MAX_SEEN_EVENT_IDS) {
    const oldest = seenEventOrder.shift();
    if (oldest) seenEventIds.delete(oldest);
  }
  return true;
}

const rooms = new Map<string, Set<Client>>();
const encode = (b: Ball) => JSON.stringify({ type: "ball", ...b });

export function hasViewers(matchId: string): boolean {
  const localCount = rooms.get(matchId)?.size ?? 0;
  return localCount > 0 || hasRemoteViewers(matchId);
}

function broadcastLocal(matchId: string, payload: unknown) {
  const data = JSON.stringify(payload);
  for (const c of rooms.get(matchId) ?? []) {
    if (c.ws.readyState === WebSocket.OPEN && c.ws.bufferedAmount <= 1_000_000) {
      c.ws.send(data);
    }
  }
}

function deliverBallLocal(matchId: string, seq: number, msg: string) {
  const room = rooms.get(matchId);
  if (!room) return;
  for (const c of room) {
    if (c.pending) c.pending.push({ seq, msg });
    else send(c, seq, msg);
  }
}

function inferHubEventType(payload: unknown): HubEventType {
  if (payload && typeof payload === "object" && "type" in payload) {
    const t = (payload as { type?: unknown }).type;
    if (
      t === "ball" ||
      t === "commentary" ||
      t === "chat" ||
      t === "chat_removed" ||
      t === "innings_summary" ||
      t === "prediction"
    ) {
      return t;
    }
  }
  return "prediction";
}

export function broadcast(matchId: string, payload: unknown) {
  broadcastLocal(matchId, payload);

  if (payload && typeof payload === "object") {
    publishHubEvent(
      matchId,
      inferHubEventType(payload),
      payload as Record<string, unknown>
    );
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

  // Local bus events -> local clients + Redis Pub/Sub
  bus.on("ball", (ball: Ball) => {
    const payload = { type: "ball" as const, ...ball };
    const msg = JSON.stringify(payload);
    deliverBallLocal(ball.matchId, ball.seq, msg);
    publishHubEvent(
      ball.matchId,
      "ball",
      payload as unknown as Record<string, unknown>
    );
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
    }
  );

  bus.on("innings_summary", (payload: { matchId: string }) => {
    broadcast(payload.matchId, {
      type: "innings_summary",
      ...payload,
    });
  });

  // Remote Redis Pub/Sub events -> local WebSocket clients ONLY (never re-emit to bus or Redis)
  subscribeHubEvents((env) => {
    if (env.originInstanceId === INSTANCE_ID) return;
    if (!markEventSeen(env.eventId)) return;

    if (env.type === "ball") {
      const seq = Number(env.payload.seq);
      if (!Number.isInteger(seq)) return;
      deliverBallLocal(env.matchId, seq, JSON.stringify(env.payload));
      return;
    }

    broadcastLocal(env.matchId, env.payload);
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
    const c: Client = {
      ws,
      lastSeq: since ?? 0,
      pending: since === null ? null : [],
      alive: true,
    };
    const room = rooms.get(matchId) ?? new Set<Client>();
    rooms.set(matchId, room.add(c));
    updateLocalViewerPresence(matchId, room.size);

    ws.on("close", () => {
      room.delete(c);
      updateLocalViewerPresence(matchId, room.size);
    });
    ws.on("pong", () => {
      c.alive = true;
    });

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

  // Periodic presence refresh + dead connection cleanup
  setInterval(() => {
    for (const [matchId, room] of rooms.entries()) {
      for (const c of room) {
        if (!c.alive) {
          c.ws.terminate();
          continue;
        }
        c.alive = false;
        c.ws.ping();
      }
      if (room.size > 0) {
        updateLocalViewerPresence(matchId, room.size);
      }
    }
  }, 15_000);
}
