import { useEffect, useState } from "react";

import {
  loadOfflineScore,
  saveOfflineScore,
} from "../lib/offlineScore";

import type { LiveScore } from "./useMatchLive";
import type { BallEvent } from "../types";

type OfflineScoreProps = {
  matchId: string;
  teamA: string;
  teamB: string;
  score: LiveScore | null;
  balls: BallEvent[];
  lastSeq: number;
  initialReplaySeq: number;
  status: "connecting" | "live" | "reconnecting";
};

export function useOfflineScore({
  matchId,
  teamA,
  teamB,
  score,
  balls,
  lastSeq,
  initialReplaySeq,
  status,
}: OfflineScoreProps) {
  const [isOffline, setIsOffline] = useState(
    () => !navigator.onLine
  );

  const [cachedScore, setCachedScore] = useState(
    () => loadOfflineScore(matchId)
  );

  useEffect(() => {
    function handleOffline() {
      setCachedScore(loadOfflineScore(matchId));
      setIsOffline(true);
    }

    function handleOnline() {
      setIsOffline(false);
    }

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, [matchId]);

  useEffect(() => {
    if (
      isOffline ||
      status !== "live" ||
      !score ||
      !teamA ||
      !teamB ||
      balls.length === 0 ||
      lastSeq <= 0
    ) {
      return;
    }

    const latestBall = balls[balls.length - 1];

    if (
      latestBall.seq !== lastSeq ||
      latestBall.round !== score.round ||
      latestBall.innings !== score.innings
    ) {
      return;
    }

    // Avoid saving an incomplete replay as a complete innings.
    const inningsBalls = balls.filter(
      (ball) =>
        ball.round === score.round &&
        ball.innings === score.innings
    );

    const legalBalls = inningsBalls.filter(
      (ball) => ball.legal
    ).length;

    const totalRuns = inningsBalls.reduce(
      (sum, ball) => sum + ball.runs + ball.extraRuns,
      0
    );

    const wickets = inningsBalls.filter(
      (ball) => ball.wicket
    ).length;

    if (
      legalBalls !== score.legal ||
      totalRuns !== score.runs ||
      wickets !== score.wickets
    ) {
      return;
    }

    const snapshot = {
      matchId,
      teamA,
      teamB,
      score,
      balls: balls.slice(-240),
      lastSeq,
      initialReplaySeq,
      updatedAt: Date.now(),
    };

    saveOfflineScore(snapshot);

    setCachedScore(snapshot);
  }, [
    matchId,
    teamA,
    teamB,
    score,
    balls,
    lastSeq,
    initialReplaySeq,
    status,
    isOffline,
  ]);

  return {
    isOffline,
    cachedScore,
  };
}