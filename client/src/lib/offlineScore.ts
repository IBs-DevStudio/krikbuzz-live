import type { LiveScore } from "../hooks/useMatchLive";
import type { BallEvent } from "../types";

const STORAGE_KEY = "krikbuzz_offline_score_v1";

export type OfflineScoreData = {
  matchId: string;
  teamA: string;
  teamB: string;
  score: LiveScore;
  balls: BallEvent[];
  initialReplaySeq: number;
  lastSeq: number;
  updatedAt: number;
};

export function saveOfflineScore(
  data: OfflineScoreData
): void {
  try {
    const previous = loadOfflineScore(data.matchId);

    if (previous && previous.lastSeq >= data.lastSeq) {
      return;
    }

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(data)
    );
  } catch (error) {
    console.warn("Unable to save offline scorecard", error);
  }
}

export function loadOfflineScore(
  matchId: string
): OfflineScoreData | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);

    if (!stored) return null;

    const data = JSON.parse(stored) as OfflineScoreData;

    if (
      data.matchId !== matchId ||
      !data.score ||
      !Array.isArray(data.balls) ||
      !Number.isFinite(data.lastSeq) ||
      !Number.isFinite(data.updatedAt)
    ) {
      return null;
    }

    return data;
  } catch {
    return null;
  }
}