import { Router } from "express";
import type { RequestHandler, Response } from "express";

import { prisma } from "./db";

import {
  requireAuth,
  requireAdmin,
} from "./auth";

import type { AuthedRequest } from "./auth";
import type { ChatMessage } from "@prisma/client";

import { broadcast } from "./hub";

import {
  moderate,
  checkRate,
  addStrike,
} from "./chatRules";

import { moderateWithAI } from "./chatModeration";

export const chatRouter = Router();

// Shared route handler

type ChatHandler = (
  req: AuthedRequest,
  res: Response,
  matchId: string
) => Promise<void>;

function chatHandler(
  handler: ChatHandler
): RequestHandler {
  return (req, res, next) => {
    const matchId = req.params.id;

    if (
      typeof matchId !== "string" ||
      !matchId.trim()
    ) {
      res.status(400).json({
        error: "Invalid match ID.",
      });
      return;
    }

    void handler(req, res, matchId).catch(next);
  };
}

// Public message format

function toDto(message: ChatMessage) {
  return {
    id: message.id,
    userId: message.userId,
    userName: message.userName,
    text: message.text,
    createdAt: message.createdAt.toISOString(),
  };
}

// Check whether the user is muted

async function activeMute(
  userId: number,
  matchId: string
) {
  return prisma.chatMute.findFirst({
    where: {
      userId,
      matchId,
      until: {
        gt: new Date(),
      },
    },

    orderBy: {
      until: "desc",
    },
  });
}

// ------------------------------------
// GET CHAT HISTORY
// ------------------------------------

chatRouter.get(
  "/api/matches/:id/chat",

  chatHandler(async (req, res, matchId) => {
    const rawSince = req.query.since;

    if (
      rawSince !== undefined &&
      (
        typeof rawSince !== "string" ||
        !/^\d+$/.test(rawSince)
      )
    ) {
      res.status(400).json({
        error: "Invalid message cursor.",
      });
      return;
    }

    const since = Number(rawSince ?? 0);

    if (
      !Number.isSafeInteger(since) ||
      since < 0 ||
      since > 2147483647
    ) {
      res.status(400).json({
        error: "Invalid message cursor.",
      });
      return;
    }

    const rows = await prisma.chatMessage.findMany({
      where: {
        matchId,
        status: "visible",

        id: {
          gt: since,
        },
      },

      orderBy: {
        id: since > 0 ? "asc" : "desc",
      },

      take: 50,
    });

    const messages =
      since > 0 ? rows : rows.reverse();

    res.json(messages.map(toDto));
  })
);

// ------------------------------------
// SEND MESSAGE
// ------------------------------------

chatRouter.post(
  "/api/matches/:id/chat",

  requireAuth,

  chatHandler(async (req, res, matchId) => {
    const userId = req.user?.id;

    if (!userId) {
      res.status(401).json({
        error: "Please sign in to chat.",
      });
      return;
    }

    // Rate limiting

    const rate = checkRate(userId);

    if (!rate.ok) {
      res.set(
        "Retry-After",
        String(rate.retryAfter)
      );

      res.status(429).json({
        error: "You're sending messages too quickly.",
        retryAfter: rate.retryAfter,
      });

      return;
    }

    // Fetch user, match and mute status

    const [user, match, mute] = await Promise.all([
      prisma.user.findUnique({
        where: {
          id: userId,
        },

        select: {
          id: true,
          name: true,
        },
      }),

      prisma.match.findUnique({
        where: {
          id: matchId,
        },

        select: {
          id: true,
        },
      }),

      activeMute(userId, matchId),
    ]);

    if (!user) {
      res.status(401).json({
        error: "User account not found.",
      });
      return;
    }

    if (!match) {
      res.status(404).json({
        error: "Match not found.",
      });
      return;
    }

    // Check mute

    if (mute) {
      const minutes = Math.max(
        1,
        Math.ceil(
          (mute.until.getTime() - Date.now()) /
            60000
        )
      );

      res.status(403).json({
        error: `You are muted for ${minutes} minute(s).`,
        mutedUntil: mute.until,
      });

      return;
    }

    // Local validation

    const result = moderate(req.body?.text);

    if (!result.ok) {
      res.status(422).json({
        error: result.reason,
      });
      return;
    }

    // AI moderation

    const moderation = await moderateWithAI(
      result.text
    );

    if (moderation === "unavailable") {
      res.status(503).json({
        error:
          "Chat moderation is temporarily unavailable. Please try again.",
      });

      return;
    }

    // Reject abusive messages

    if (moderation === "abusive") {
      const shouldMute = addStrike(userId);

      if (shouldMute) {
        await prisma.chatMute.create({
          data: {
            userId,
            matchId,

            until: new Date(
              Date.now() + 5 * 60_000
            ),

            reason: "Repeated abusive messages",
          },
        });
      }

      res.status(422).json({
        error: shouldMute
          ? "Message blocked. You have been muted for 5 minutes."
          : "Please keep the conversation respectful.",

        moderated: true,
      });

      return;
    }

    // Recheck mute after AI processing

    if (await activeMute(userId, matchId)) {
      res.status(403).json({
        error: "You are currently muted.",
      });
      return;
    }

    // Store approved message

    const saved = await prisma.chatMessage.create({
      data: {
        matchId,
        userId: user.id,
        userName: user.name,
        text: result.text,
      },
    });

    const message = toDto(saved);

    // Real-time delivery

    broadcast(matchId, {
      type: "chat",
      message,
    });

    res.status(201).json(message);
  })
);

// ------------------------------------
// ADMIN — HIDE MESSAGE
// ------------------------------------

chatRouter.post(
  "/api/matches/:id/chat/:msgId/hide",

  requireAuth,
  requireAdmin,

  chatHandler(async (req, res, matchId) => {
    const rawId = req.params.msgId;

    if (
      typeof rawId !== "string" ||
      !/^\d+$/.test(rawId)
    ) {
      res.status(400).json({
        error: "Invalid message ID.",
      });
      return;
    }

    const messageId = Number(rawId);

    if (
      !Number.isSafeInteger(messageId) ||
      messageId <= 0 ||
      messageId > 2147483647
    ) {
      res.status(400).json({
        error: "Invalid message ID.",
      });
      return;
    }

    const updated = await prisma.chatMessage.updateMany({
      where: {
        id: messageId,
        matchId,
        status: "visible",
      },

      data: {
        status: "hidden",
      },
    });

    if (!updated.count) {
      res.status(404).json({
        error: "Message not found.",
      });
      return;
    }

    broadcast(matchId, {
      type: "chat_removed",
      id: messageId,
    });

    res.json({
      ok: true,
      message: "Message removed.",
    });
  })
);

// ------------------------------------
// ADMIN — MUTE USER
// ------------------------------------

chatRouter.post(
  "/api/matches/:id/chat/mute",

  requireAuth,
  requireAdmin,

  chatHandler(async (req, res, matchId) => {
    const userId = Number(req.body?.userId);
    const minutes = Number(req.body?.minutes ?? 10);

    if (
      !Number.isSafeInteger(userId) ||
      userId <= 0 ||
      userId > 2147483647
    ) {
      res.status(400).json({
        error: "Invalid user ID.",
      });
      return;
    }

    if (
      !Number.isInteger(minutes) ||
      minutes < 1 ||
      minutes > 1440
    ) {
      res.status(400).json({
        error: "Mute duration must be 1–1440 minutes.",
      });
      return;
    }

    const [user, match] = await Promise.all([
      prisma.user.findUnique({
        where: {
          id: userId,
        },

        select: {
          id: true,
          role: true,
        },
      }),

      prisma.match.findUnique({
        where: {
          id: matchId,
        },

        select: {
          id: true,
        },
      }),
    ]);

    if (!user || !match) {
      res.status(404).json({
        error: "User or match not found.",
      });
      return;
    }

    if (user.role === "admin") {
      res.status(403).json({
        error: "Administrators cannot be muted.",
      });
      return;
    }

    const mute = await prisma.chatMute.create({
      data: {
        userId,
        matchId,

        until: new Date(
          Date.now() + minutes * 60_000
        ),

        reason: "Admin moderation",
      },
    });

    res.status(201).json({
      ok: true,
      until: mute.until,
    });
  })
);