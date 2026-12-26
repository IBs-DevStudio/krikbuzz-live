const MAX_LEN = 200;

// Keep this list short and edit it. Words are matched after normalising.
const BLOCKED = ["fuck", "shit", "bitch", "asshole", "bastard", "cunt", "dick"];

const LEET: Record<string, string> = {
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s",
};

export function cleanText(raw: string): string {
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, " ") // control characters
    .replace(/\s+/g, " ")
    .trim();
}

function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[01345 7@$]/g, (c) => LEET[c] ?? "")
    .replace(/[^a-z]/g, "")
    .replace(/(.)\1{2,}/g, "$1$1"); // collapse long runs
}

export type ModResult = { ok: true; text: string } | { ok: false; reason: string };

export function moderate(raw: unknown): ModResult {
  if (typeof raw !== "string") return { ok: false, reason: "Message must be text" };
  const text = cleanText(raw);
  if (!text) return { ok: false, reason: "Message is empty" };
  if (text.length > MAX_LEN) return { ok: false, reason: `Keep it under ${MAX_LEN} characters` };

  if (/(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|in|me|ly|xyz)\b)/i.test(text)) {
    return { ok: false, reason: "Links are not allowed in chat" };
  }

  const letters = text.replace(/[^a-z]/gi, "");
  if (letters.length >= 10 && letters === letters.toUpperCase()) {
    return { ok: false, reason: "Please don't shout" };
  }
  if (/(.)\1{7,}/.test(text)) {
    return { ok: false, reason: "Too many repeated characters" };
  }

  const flat = normalise(text);
  if (BLOCKED.some((w) => flat.includes(w))) {
    return { ok: false, reason: "That message breaks the chat rules" };
  }
  return { ok: true, text };
}

// ---- in-memory rate limit and strikes (reset on restart) ----
const sends = new Map<number, number[]>();
const strikes = new Map<number, number[]>();

export function checkRate(
  userId: number,
  now = Date.now()
) {
  const WINDOW_MS = 10_000;
  const MAX_MESSAGES = 5;

  const recent = (sends.get(userId) ?? []).filter(
    (time) => now - time < WINDOW_MS
  );

  if (recent.length >= MAX_MESSAGES) {
    const retryAfter = Math.max(
      1,
      Math.ceil(
        (WINDOW_MS - (now - recent[0])) / 1000
      )
    );

    return {
      ok: false as const,
      retryAfter,
    };
  }

  recent.push(now);
  sends.set(userId, recent);

  return {
    ok: true as const,
  };
}

/** Records a rejected message. Returns true when the user should be auto-muted. */
export function addStrike(userId: number, now = Date.now()): boolean {
  const recent = (strikes.get(userId) ?? []).filter((t) => now - t < 5 * 60_000);
  recent.push(now);
  strikes.set(userId, recent);
  if (recent.length >= 3) {
    strikes.delete(userId);
    return true;
  }
  return false;
}