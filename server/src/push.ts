import { Router } from "express";
import * as webpush from "web-push";
import type { Ball } from "@prisma/client";

import { prisma } from "./db";
import { requireAuth } from "./auth";
import type { AuthedRequest } from "./auth";

export const pushRouter = Router();

const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
const subject = process.env.VAPID_SUBJECT?.trim();

let pushEnabled = false;
console.log("VAPID DEBUG", {
  publicLength: publicKey?.length,
  decodedPublic: publicKey
    ? Buffer.from(publicKey, "base64url").length
    : 0,
  privateLength: privateKey?.length,
  decodedPrivate: privateKey
    ? Buffer.from(privateKey, "base64url").length
    : 0,
});

if (publicKey && privateKey && subject) {
  try {
    webpush.setVapidDetails(
      subject,
      publicKey,
      privateKey
    );

    pushEnabled = true;

    console.log("Web Push notifications enabled");
  } catch (error) {
    console.error(
      "VAPID initialization failed:",
      error instanceof Error ? error.message : "Unknown error"
    );
  }
} else {
  console.warn("Missing VAPID environment variables");
}

// Restrict subscriptions to supported push providers.

function validEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port
    ) {
      return false;
    }

    const host = url.hostname.toLowerCase();

    return (
      host === "fcm.googleapis.com" ||
      host === "updates.push.services.mozilla.com" ||
      host === "push.services.mozilla.com" ||
      host === "web.push.apple.com" ||
      host.endsWith(".push.apple.com") ||
      host.endsWith(".notify.windows.com")
    );
  } catch {
    return false;
  }
}

function validKey(
  value: unknown,
  expectedLength: number
): value is string {
  if (
    typeof value !== "string" ||
    value.length > 150 ||
    !/^[A-Za-z0-9_-]+={0,2}$/.test(value)
  ) {
    return false;
  }

  return (
    Buffer.from(value, "base64url").length ===
    expectedLength
  );
}

// Public VAPID key

pushRouter.get("/public-key", (_req, res) => {
  if (!pushEnabled) {
    res.status(503).json({
      error: "Push notifications are unavailable.",
    });
    return;
  }

  res.json({ publicKey });
});

// Subscribe a logged-in user

pushRouter.post(
  "/subscribe",
  requireAuth,
  async (req: AuthedRequest, res) => {
    if (!pushEnabled) {
      res.status(503).json({
        error: "Push notifications are unavailable.",
      });
      return;
    }

    const { endpoint, keys } = req.body ?? {};

    if (
      typeof endpoint !== "string" ||
      endpoint.length > 4096 ||
      !validEndpoint(endpoint) ||
      !validKey(keys?.p256dh, 65) ||
      !validKey(keys?.auth, 16)
    ) {
      res.status(400).json({
        error: "Invalid push subscription.",
      });
      return;
    }

    await prisma.pushSubscription.upsert({
      where: { endpoint },

      update: {
        userId: req.user!.id,
        p256dh: keys.p256dh,
        auth: keys.auth,
      },

      create: {
        userId: req.user!.id,
        endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
      },
    });

    res.json({
      success: true,
      message: "Wicket alerts enabled.",
    });
  }
);

// Verify whether this browser is subscribed

pushRouter.post(
  "/status",
  requireAuth,
  async (req: AuthedRequest, res) => {
    const endpoint = req.body?.endpoint;

    if (typeof endpoint !== "string") {
      res.status(400).json({ enabled: false });
      return;
    }

    const subscription =
      await prisma.pushSubscription.findFirst({
        where: {
          userId: req.user!.id,
          endpoint,
        },
      });

    res.json({
      enabled: Boolean(subscription),
    });
  }
);

// Unsubscribe

pushRouter.post(
  "/unsubscribe",
  requireAuth,
  async (req: AuthedRequest, res) => {
    const endpoint = req.body?.endpoint;

    if (typeof endpoint !== "string") {
      res.status(400).json({
        error: "Missing endpoint.",
      });
      return;
    }

    await prisma.pushSubscription.deleteMany({
      where: {
        userId: req.user!.id,
        endpoint,
      },
    });

    res.json({
      success: true,
      message: "Wicket alerts disabled.",
    });
  }
);

// Notification payload

type NotificationPayload = {
  title: string;
  body: string;
  tag: string;
  url: string;
};

type StoredSubscription = {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
};

// Send notification to one browser

async function sendPush(
  subscription: StoredSubscription,
  payload: NotificationPayload
): Promise<boolean> {
  try {
    if (!validEndpoint(subscription.endpoint)) {
      return false;
    }

    await webpush.sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.p256dh,
          auth: subscription.auth,
        },
      },
      JSON.stringify(payload),
      {
        TTL: 60,
        urgency: "high",
        timeout: 10000,
      }
    );

    return true;
  } catch (error) {
    const statusCode = (
      error as { statusCode?: number }
    ).statusCode;

    if (statusCode === 404 || statusCode === 410) {
      await prisma.pushSubscription.deleteMany({
        where: { id: subscription.id },
      });
    }

    console.error("Push delivery failed:", statusCode);

    return false;
  }
}

// Test notification rate limit

const lastTest = new Map<number, number>();

pushRouter.post(
  "/test",
  requireAuth,
  async (req: AuthedRequest, res) => {
    if (!pushEnabled) {
      res.status(503).json({
        error: "Push notifications unavailable.",
      });
      return;
    }

    const userId = req.user!.id;
    const now = Date.now();

    if (now - (lastTest.get(userId) ?? 0) < 10000) {
      res.status(429).json({
        error: "Wait 10 seconds before testing again.",
      });
      return;
    }

    const endpoint = req.body?.endpoint;

    if (typeof endpoint !== "string") {
      res.status(400).json({
        error: "Missing endpoint.",
      });
      return;
    }

    lastTest.set(userId, now);

    const subscription =
      await prisma.pushSubscription.findFirst({
        where: { userId, endpoint },
      });

    if (!subscription) {
      res.status(404).json({
        error: "Enable notifications first.",
      });
      return;
    }

    const success = await sendPush(subscription, {
      title: "🏏 Krikbuzz Live",
      body: "Wicket alerts are ready!",
      tag: `test-${now}`,
      url: "/match",
    });

    res.status(success ? 200 : 502).json({
      success,
    });
  }
);

// Actual wicket notifications

export async function notifyWicket(
  ball: Ball
): Promise<void> {
  if (
    !pushEnabled ||
    !ball.wicket ||
    ball.matchId !== "demo"
  ) {
    return;
  }

  const subscriptions =
    await prisma.pushSubscription.findMany();

  if (!subscriptions.length) return;

  const [match, balls] = await Promise.all([
    prisma.match.findUnique({
      where: { id: ball.matchId },
    }),

    prisma.ball.findMany({
      where: {
        matchId: ball.matchId,
        round: ball.round,
        innings: ball.innings,
        seq: { lte: ball.seq },
      },

      select: {
        runs: true,
        extraRuns: true,
        wicket: true,
        legal: true,
      },
    }),
  ]);

  const runs = balls.reduce(
    (sum, b) => sum + b.runs + b.extraRuns,
    0
  );

  const wickets = balls.filter(
    (b) => b.wicket
  ).length;

  const legalBalls = balls.filter(
    (b) => b.legal
  ).length;

  const overs =
    `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;

  const battingTeam =
    ball.innings === 1
      ? match?.teamA
      : match?.teamB;

  const payload: NotificationPayload = {
    title: "🔴 WICKET! • Krikbuzz Live",

    body:
      `${ball.batter} dismissed by ${ball.bowler}!\n` +
      `${battingTeam ?? "Batting team"} ` +
      `${runs}/${wickets} (${overs} ov)`,

    tag: `wicket-${ball.matchId}-${ball.seq}`,

    url: "/match",
  };

  // Limit simultaneous outgoing requests.

  for (let i = 0; i < subscriptions.length; i += 20) {
    const batch = subscriptions.slice(i, i + 20);

    await Promise.allSettled(
      batch.map((subscription) =>
        sendPush(subscription, payload)
      )
    );
  }

  console.log(
    `Wicket push processed for ball ${ball.seq}`
  );
}