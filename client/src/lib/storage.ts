import type { AuthResponse, PredictionBucket } from "../types";

const AUTH_KEY = "krikbuzz_auth_v1";
const PICKS_KEY = "krikbuzz_picks_v1";

export function loadAuth(): AuthResponse | null {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthResponse;
    if (!parsed?.token || !parsed?.user?.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveAuth(auth: AuthResponse | null): void {
  try {
    if (!auth) localStorage.removeItem(AUTH_KEY);
    else localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
  } catch {
    // ignore storage quota/privacy errors
  }
}

export type StoredPickMap = Record<string, PredictionBucket>;

export function makePickKey(round: number | undefined, innings: number, over: number): string {
  return `${round ?? "x"}-${innings}-${over}`;
}

export function loadPicks(): StoredPickMap {
  try {
    const raw = localStorage.getItem(PICKS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as StoredPickMap;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function savePicks(picks: StoredPickMap): void {
  try {
    localStorage.setItem(PICKS_KEY, JSON.stringify(picks));
  } catch {
    // ignore
  }
}
