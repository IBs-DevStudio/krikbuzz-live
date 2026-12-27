import { randomUUID } from "crypto";
import Redis from "ioredis";

export const INSTANCE_ID = randomUUID().slice(0, 8);

export type HubEventType =
  | "ball"
  | "commentary"
  | "chat"
  | "chat_removed"
  | "innings_summary"
  | "prediction";

export type HubEnvelope = {
  eventId: string;
  originInstanceId: string;
  matchId: string;
  type: HubEventType;
  payload: Record<string, unknown>;
};

const CHANNEL_PREFIX =
  process.env.REDIS_CHANNEL_PREFIX?.trim() || "krikbuzz";
const HUB_CHANNEL = `${CHANNEL_PREFIX}:hub:events`;
const VIEWER_TTL_SECONDS = 35;
const VIEWER_SYNC_INTERVAL_MS = 5000;

let pubClient: Redis | null = null;
let subClient: Redis | null = null;
let pubReady = false;
let subReady = false;
let shuttingDown = false;
let viewerSyncTimer: NodeJS.Timeout | null = null;

const watchedMatches = new Set<string>();
const remoteViewerExpiry = new Map<string, number>();
const eventHandlers = new Set<(env: HubEnvelope) => void>();

export function isRedisEnabled(): boolean {
  return Boolean(process.env.REDIS_URL?.trim());
}

export function isRedisReady(): boolean {
  return Boolean(pubClient && subClient && pubReady && subReady);
}

function redisErrorCode(error: unknown): string {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return typeof code === "string" && /^[A-Z0-9_]{1,32}$/.test(code) ? code : "REDIS_ERROR";
}

function createRedisClient(url: string, role: "pub" | "sub"): Redis {
  const useTls = url.startsWith("rediss://");
  let client: Redis;
  try {
    const parsed = new URL(url);
    if (!["redis:", "rediss:"].includes(parsed.protocol) || !parsed.hostname) {
      throw new Error();
    }
    client = new Redis(url, {
      tls: useTls ? {} : undefined,
      maxRetriesPerRequest: null,
      retryStrategy: (times) => shuttingDown ? null : Math.min(5000, times * 250),
    });
  } catch {
    // URL parser errors can include the entire connection string.
    throw new Error("Redis setup failed. Check REDIS_URL and the connection options.");
  }

  client.on("ready", () => {
    if (role === "pub") pubReady = true;
    else subReady = true;
    console.info("[redis]", {
      instanceId: INSTANCE_ID,
      role,
      status: "ready",
    });
  });

  client.on("reconnecting", () => {
    if (role === "pub") pubReady = false;
    else subReady = false;
    console.warn("[redis]", {
      instanceId: INSTANCE_ID,
      role,
      status: "reconnecting",
    });
  });

  client.on("close", () => {
    if (role === "pub") pubReady = false;
    else subReady = false;
    if (!shuttingDown) {
      console.warn("[redis]", {
        instanceId: INSTANCE_ID,
        role,
        status: "close",
      });
    }
  });

  client.on("error", (err) => {
    console.error("[redis]", {
      instanceId: INSTANCE_ID,
      role,
      status: "error",
      code: redisErrorCode(err),
    });
  });

  return client;
}

async function syncRemoteViewers() {
  if (!pubClient || !pubReady || watchedMatches.size === 0) return;

  for (const matchId of watchedMatches) {
    try {
      const pattern = `${CHANNEL_PREFIX}:viewers:${matchId}:*`;
      const keys = await pubClient.keys(pattern);
      const selfKey = `${CHANNEL_PREFIX}:viewers:${matchId}:${INSTANCE_ID}`;
      const hasRemote = keys.some((k) => k !== selfKey);
      if (hasRemote) remoteViewerExpiry.set(matchId, Date.now() + VIEWER_TTL_SECONDS * 1000);
      else remoteViewerExpiry.delete(matchId);
    } catch {
      // Keep last known remote viewer status on transient error
    }
  }
}

export function initRedis(): void {
  const url = process.env.REDIS_URL?.trim();
  if (!url) {
    console.info("[redis] REDIS_URL not set: running in single-instance mode", {
      instanceId: INSTANCE_ID,
    });
    return;
  }

  if (pubClient || subClient) return;
  shuttingDown = false;

  pubClient = createRedisClient(url, "pub");
  subClient = createRedisClient(url, "sub");

  subClient.subscribe(HUB_CHANNEL, (err) => {
    if (err) {
      console.error("[redis] Subscribe failed", {
        instanceId: INSTANCE_ID,
        channel: HUB_CHANNEL,
        code: redisErrorCode(err),
      });
    } else {
      console.info("[redis] Subscribed", {
        instanceId: INSTANCE_ID,
        channel: HUB_CHANNEL,
      });
    }
  });

  subClient.on("message", (channel, raw) => {
    if (channel !== HUB_CHANNEL) return;
    try {
      const parsed = JSON.parse(raw) as HubEnvelope;
      if (
        !parsed ||
        typeof parsed.eventId !== "string" ||
        typeof parsed.originInstanceId !== "string" ||
        typeof parsed.matchId !== "string" ||
        typeof parsed.type !== "string" ||
        !parsed.payload ||
        typeof parsed.payload !== "object"
      ) {
        return;
      }
      for (const handler of eventHandlers) {
        handler(parsed);
      }
    } catch {
      // Ignore malformed pub/sub message
    }
  });

  viewerSyncTimer = setInterval(() => {
    void syncRemoteViewers();
  }, VIEWER_SYNC_INTERVAL_MS);
  viewerSyncTimer.unref?.();
}

export function subscribeHubEvents(
  handler: (env: HubEnvelope) => void
): () => void {
  eventHandlers.add(handler);
  return () => {
    eventHandlers.delete(handler);
  };
}

export function publishHubEvent(
  matchId: string,
  type: HubEventType,
  payload: Record<string, unknown>
): boolean {
  if (!pubClient || !pubReady) {
    if (isRedisEnabled()) {
      console.warn("[redis] Publish skipped (client not ready)", {
        instanceId: INSTANCE_ID,
        matchId,
        type,
      });
    }
    return false;
  }

  const envelope: HubEnvelope = {
    eventId: randomUUID(),
    originInstanceId: INSTANCE_ID,
    matchId,
    type,
    payload,
  };

  void pubClient.publish(HUB_CHANNEL, JSON.stringify(envelope)).catch((err) => {
    console.error("[redis] Publish failed", {
      instanceId: INSTANCE_ID,
      matchId,
      type,
      code: redisErrorCode(err),
    });
  });

  return true;
}

export function updateLocalViewerPresence(
  matchId: string,
  localCount: number
): void {
  watchedMatches.add(matchId);
  if (!pubClient || !pubReady) return;

  const key = `${CHANNEL_PREFIX}:viewers:${matchId}:${INSTANCE_ID}`;
  if (localCount > 0) {
    void pubClient
      .set(key, String(localCount), "EX", VIEWER_TTL_SECONDS)
      .catch(() => undefined);
  } else {
    void pubClient.del(key).catch(() => undefined);
  }
}

export function hasRemoteViewers(matchId: string): boolean {
  watchedMatches.add(matchId);
  return (remoteViewerExpiry.get(matchId) ?? 0) > Date.now();
}

export async function closeRedis(): Promise<void> {
  shuttingDown = true;
  if (viewerSyncTimer) {
    clearInterval(viewerSyncTimer);
    viewerSyncTimer = null;
  }

  const clients = [pubClient, subClient].filter(Boolean) as Redis[];
  pubClient = null;
  subClient = null;
  pubReady = false;
  subReady = false;

  await Promise.all(
    clients.map(async (c) => {
      try {
        await c.quit();
      } catch {
        c.disconnect();
      }
    })
  );
}
