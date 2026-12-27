import type {
  AuthResponse,
  InningsSummaryData,
  LeaderboardEntry,
  MatchState,
  PredictionBucket,
} from "../types";

const RAW_BASE = (import.meta.env.VITE_API_URL as string | undefined) ?? "https://krikbuzz-live-f6dh.onrender.com";
export const API_BASE = RAW_BASE.trim().replace(/\/+$/, "");

export function buildWsUrl(matchId: string, since: number): string {
  const base = API_BASE.replace(/^http/i, (m) => (m.toLowerCase() === "https" ? "wss" : "ws"));
  const params = new URLSearchParams({
    matchId,
    since: String(Math.max(0, Math.floor(since))),
  });
  return `${base}/ws?${params.toString()}`;
}

export class ApiError extends Error {
  status: number;
  payload: Record<string, unknown> | null;

  constructor(message: string, status: number, payload: Record<string, unknown> | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError("Could not reach the server. Check your connection and try again.", 0);
  }

  let data: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const obj = data && typeof data === "object" ? (data as Record<string, unknown>) : null;
    const message =
      typeof obj?.error === "string" && obj.error.trim()
        ? obj.error
        : `Request failed (${res.status})`;
    throw new ApiError(message, res.status, obj);
  }

  return data as T;
}

export function fetchMatchState(matchId = "demo", signal?: AbortSignal): Promise<MatchState> {
  return request<MatchState>(`/api/matches/${encodeURIComponent(matchId)}/state`, { signal });
}

export async function fetchLeaderboard(
  matchId = "demo",
  signal?: AbortSignal,
): Promise<LeaderboardEntry[]> {
  const res = await request<{ leaderboard: LeaderboardEntry[] }>(
    `/api/matches/${encodeURIComponent(matchId)}/leaderboard`,
    { signal },
  );
  return Array.isArray(res.leaderboard) ? res.leaderboard : [];
}

export function signup(payload: {
  email: string;
  password: string;
  name: string;
}): Promise<AuthResponse> {
  return request<AuthResponse>("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function login(payload: { email: string; password: string }): Promise<AuthResponse> {
  return request<AuthResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function submitPrediction(
  matchId: string,
  token: string,
  payload: { innings: number; over: number; bucket: PredictionBucket },
): Promise<{ prediction: { innings: number; over: number; bucket: PredictionBucket; round?: number } }> {
  return request(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(payload),
  });
}

export function askMatch(
  matchId: string,
  token: string,
  question: string,
): Promise<{ answer: string }> {
  return request<{ answer: string }>(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ question }),
  });
}

export async function fetchInningsSummary(
  matchId: string,
  round: number,
  innings: number,
  signal?: AbortSignal,
): Promise<InningsSummaryData | null> {
  try {
    const params = new URLSearchParams({
      round: String(round),
      innings: String(innings),
    });
    return await request<InningsSummaryData>(
      `/api/matches/${encodeURIComponent(matchId)}/innings-summary?${params.toString()}`,
      { signal },
    );
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
}
