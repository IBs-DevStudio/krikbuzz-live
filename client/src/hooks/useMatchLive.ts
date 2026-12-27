import { useCallback, useEffect, useRef, useState } from "react";
import { buildWsUrl, fetchMatchState } from "../lib/api";
import {
  formatOvers,
  formatRunRate,
  getBallCommentary,
  nextOverFromBall,
  parseOversToLegal,
} from "../lib/cricket";
import type {
  BallEvent,
  ChatEvent,
  ChatListener,
  ConnectionStatus,
  FlashEvent,
  InningsSummaryData,
  InningsSummaryEvent,
  MatchState,
  NextPrediction,
} from "../types";

const MAX_STORED_BALLS = 240;

export type LiveScore = {
  round: number;
  innings: number;
  runs: number;
  wickets: number;
  legal: number;
  target?: number | null;
  overs: string;
  runRate: number;
  nextPrediction: NextPrediction;
};

type UseMatchLiveResult = {
  loading: boolean;
  error: string | null;
  retry: () => void;
  teamA: string;
  teamB: string;
  score: LiveScore | null;
  balls: BallEvent[];
  lastSeq: number;
  status: ConnectionStatus;
  flash: FlashEvent | null;
  scoreTick: number;
  latestBallSeq: number | null;
  announcement: string;
  completedOverCount: number;
  initialReplaySeq: number;
  subscribeChat: (listener: ChatListener) => () => void;
  chatReconnectKey: number;
  inningsSummaries: Record<string, InningsSummaryData>;
  upsertInningsSummary: (summary: InningsSummaryData) => void;
};

function makeScoreFromState(state: MatchState): LiveScore {
  const legal = parseOversToLegal(state.overs);
  return {
    round: state.round,
    innings: state.innings,
    runs: state.runs,
    target: state.target ?? null,
    wickets: state.wickets,
    legal,
    overs: state.overs,
    runRate: state.runRate,
    nextPrediction: {
      round: state.nextPrediction.round ?? state.round,
      innings: state.nextPrediction.innings,
      over: state.nextPrediction.over,
    },
  };
}

function applyBallToScore(prev: LiveScore, ball: BallEvent): LiveScore {
  // Ignore balls from an earlier innings/round than the active score snapshot
  if (
    ball.round < prev.round ||
    (ball.round === prev.round && ball.innings < prev.innings)
  ) {
    return prev;
  }

  const isNewInnings = ball.round !== prev.round || ball.innings !== prev.innings;
  const baseRuns = isNewInnings ? 0 : prev.runs;
  const baseWickets = isNewInnings ? 0 : prev.wickets;
  const baseLegal = isNewInnings ? 0 : prev.legal;

  const target = isNewInnings
    ? (ball.innings === 2 && prev.round === ball.round ? prev.runs + 1 : null)
    : prev.target;
  const runs = baseRuns + ball.runs + ball.extraRuns;
  const wickets = baseWickets + (ball.wicket ? 1 : 0);
  const legal = baseLegal + (ball.legal ? 1 : 0);

  return {
    round: ball.round,
    innings: ball.innings,
    runs,
    wickets,
    legal,
    overs: formatOvers(legal),
    runRate: Number(formatRunRate(runs, legal)),
    target,
    nextPrediction: nextOverFromBall(ball, wickets >= 10 || (target != null && runs >= target)),
  };
}

export function useMatchLive(matchId = "demo"): UseMatchLiveResult {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [teamA, setTeamA] = useState("");
  const [teamB, setTeamB] = useState("");
  const [score, setScore] = useState<LiveScore | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [lastSeq, setLastSeq] = useState(0);
  const [initialReplaySeq, setInitialReplaySeq] = useState(0);
  const [status, setStatus] = useState<ConnectionStatus>("connecting");
  const [flash, setFlash] = useState<FlashEvent | null>(null);
  const [scoreTick, setScoreTick] = useState(0);
  const [latestBallSeq, setLatestBallSeq] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [completedOverCount, setCompletedOverCount] = useState(0);

  const ballMapRef = useRef<Map<number, BallEvent>>(new Map());
  const pendingCommentaryRef = useRef<
    Map<number, { commentary: string; commentarySource: "template" | "ai" }>
  >(new Map());
  const lastSeqRef = useRef(0);
  const baselineSeqRef = useRef(0);
  const flashTimerRef = useRef<number | null>(null);
  const flashIdRef = useRef(0);
  const hasConnectedOnceRef = useRef(false);
  const chatListeners = useRef(new Set<ChatListener>());
  const [chatReconnectKey, setChatReconnectKey] = useState(0);
  const [inningsSummaries, setInningsSummaries] = useState<
    Record<string, InningsSummaryData>
  >({});

  const upsertInningsSummary = useCallback((incoming: InningsSummaryData) => {
    const key = `${incoming.round}-${incoming.innings}`;
    setInningsSummaries((prev) => {
      const existing = prev[key];
      if (
        existing &&
        existing.status === "ready" &&
        existing.source === "ai" &&
        incoming.source !== "ai"
      ) {
        return prev;
      }
      if (existing && existing.status === "ready" && incoming.status === "pending") {
        return prev;
      }
      return { ...prev, [key]: incoming };
    });
  }, []);

  const subscribeChat = useCallback((listener: ChatListener) => {
    chatListeners.current.add(listener);
    return () => {
      chatListeners.current.delete(listener);
    };
  }, []);

  const retry = useCallback(() => {
    setReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    const controller = new AbortController();
    ballMapRef.current = new Map();
    pendingCommentaryRef.current = new Map();
    hasConnectedOnceRef.current = false;

    setLoading(true);
    setError(null);
    setStatus("connecting");
    setFlash(null);
    setLatestBallSeq(null);

    const clearTimers = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
        flashTimerRef.current = null;
      }
    };

    const triggerFlash = (ball: BallEvent) => {
      let next: Omit<FlashEvent, "id"> | null = null;
      if (ball.wicket) {
        next = {
          kind: "wicket",
          label: "WICKET!",
          detail: `${ball.bowler} dismisses ${ball.batter}`,
        };
      } else if (ball.runs === 6 && ball.extra !== "wide") {
        next = {
          kind: "six",
          label: "SIX!",
          detail: `${ball.batter} clears the rope`,
        };
      } else if (ball.runs === 4 && ball.extra !== "wide") {
        next = {
          kind: "four",
          label: "FOUR!",
          detail: `${ball.batter} finds the boundary`,
        };
      }

      if (!next) return;
      flashIdRef.current += 1;
      setFlash({ ...next, id: flashIdRef.current });
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
      flashTimerRef.current = window.setTimeout(() => {
        setFlash(null);
        flashTimerRef.current = null;
      }, 2400);
    };

    const handleBall = (raw: BallEvent) => {
      if (typeof raw?.seq !== "number") return;

      const existing = ballMapRef.current.get(raw.seq);
      if (existing) {
        // Never allow a stale template snapshot to overwrite genuine AI commentary
        if (
          existing.commentarySource !== "ai" &&
          raw.commentarySource === "ai" &&
          raw.commentary
        ) {
          ballMapRef.current.set(raw.seq, {
            ...existing,
            commentary: raw.commentary,
            commentarySource: "ai",
          });
          setBalls([...ballMapRef.current.values()].sort((a, b) => a.seq - b.seq));
        }
        return;
      }

      const pending = pendingCommentaryRef.current.get(raw.seq);
      const merged: BallEvent =
        pending && raw.commentarySource !== "ai"
          ? {
              ...raw,
              commentary: pending.commentary,
              commentarySource: pending.commentarySource,
            }
          : raw;
      if (pending) {
        pendingCommentaryRef.current.delete(raw.seq);
      }

      ballMapRef.current.set(raw.seq, merged);
      if (ballMapRef.current.size > MAX_STORED_BALLS) {
        const oldestKey = Math.min(...ballMapRef.current.keys());
        ballMapRef.current.delete(oldestKey);
      }

      const sorted = [...ballMapRef.current.values()].sort((a, b) => a.seq - b.seq);
      setBalls(sorted);

      const isLiveBall = raw.seq > baselineSeqRef.current;
      if (raw.seq > lastSeqRef.current) {
        lastSeqRef.current = raw.seq;
        setLastSeq(raw.seq);
      }

      if (isLiveBall) {
        setScore((prev) => (prev ? applyBallToScore(prev, raw) : prev));
        setLatestBallSeq(raw.seq);
        if (raw.runs > 0 || raw.extraRuns > 0 || raw.wicket) {
          setScoreTick((t) => t + 1);
        }
        triggerFlash(raw);
        setAnnouncement(
          `Over ${raw.over + 1}.${raw.ball}: ${getBallCommentary(raw)}`,
        );

        // When the 6th legal delivery of an over lands, signal leaderboard refresh
        if (raw.legal && raw.ball === 6) {
          setCompletedOverCount((c) => c + 1);
        }
      }
    };

    const handleCommentary = (
      seq: number,
      commentary: string,
      commentarySource: "template" | "ai" = "ai",
    ) => {
      const cleaned = commentary.trim();
      if (!cleaned) return;
      const existing = ballMapRef.current.get(seq);
      if (!existing) {
        const prevPending = pendingCommentaryRef.current.get(seq);
        if (prevPending?.commentarySource === "ai" && commentarySource !== "ai") {
          return;
        }
        pendingCommentaryRef.current.set(seq, {
          commentary: cleaned,
          commentarySource,
        });
        return;
      }
      if (existing.commentarySource === "ai" && commentarySource !== "ai") {
        return;
      }
      ballMapRef.current.set(seq, {
        ...existing,
        commentary: cleaned,
        commentarySource,
      });
      const sorted = [...ballMapRef.current.values()].sort((a, b) => a.seq - b.seq);
      setBalls(sorted);
    };

    const connectWs = (sinceSeq: number) => {
      if (cancelled) return;
      setStatus(hasConnectedOnceRef.current ? "reconnecting" : "connecting");

      try {
        ws = new WebSocket(buildWsUrl(matchId, sinceSeq));
      } catch {
        scheduleReconnect();
        return;
      }

      ws.onopen = () => {
        if (cancelled) {
          ws?.close();
          return;
        }
        attempt = 0;
        if (hasConnectedOnceRef.current) {
          setChatReconnectKey((previous) => previous + 1);
        }
        hasConnectedOnceRef.current = true;
        setStatus("live");
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        try {
          const parsed = JSON.parse(String(event.data)) as
            | BallEvent
            | ChatEvent
            | InningsSummaryEvent
            | {
                type: "commentary";
                matchId?: string;
                seq: number;
                commentary: string;
                commentarySource?: "template" | "ai";
              };

          if (!parsed) return;

          if (parsed.type === "innings_summary") {
            if (!parsed.matchId || parsed.matchId === matchId) {
              upsertInningsSummary(parsed);
            }
            return;
          }

          if (parsed.type === "chat" || parsed.type === "chat_removed") {
            chatListeners.current.forEach((listener) => {
              listener(parsed);
            });
            return;
          }

          if (parsed.type === "ball") {
            handleBall(parsed);
            return;
          }

          if (
            parsed.type === "commentary" &&
            typeof parsed.seq === "number" &&
            typeof parsed.commentary === "string"
          ) {
            if (parsed.matchId && parsed.matchId !== matchId) return;
            handleCommentary(
              parsed.seq,
              parsed.commentary,
              parsed.commentarySource === "template" ? "template" : "ai",
            );
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onerror = () => {
        // onclose handles reconnect
      };

      ws.onclose = () => {
        if (cancelled) return;
        setStatus("reconnecting");
        scheduleReconnect();
      };
    };

    const scheduleReconnect = () => {
      if (cancelled || reconnectTimer !== null) return;
      const delay = Math.min(10_000, 1_000 * 2 ** attempt);
      attempt += 1;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        connectWs(lastSeqRef.current);
      }, delay);
    };

    const handleOnline = () => {
      if (cancelled) return;
      if (!ws || ws.readyState === WebSocket.CLOSED) {
        if (reconnectTimer !== null) {
          window.clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        attempt = 0;
        connectWs(lastSeqRef.current);
      }
    };

    const handleOffline = () => {
      if (!cancelled) setStatus("reconnecting");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    fetchMatchState(matchId, controller.signal)
      .then((state) => {
        if (cancelled) return;
        setTeamA(state.teamA);
        setTeamB(state.teamB);
        setScore(makeScoreFromState(state));
        baselineSeqRef.current = state.lastSeq;

        const replaySince = Math.max(0, state.lastSeq - 140);
        setInitialReplaySeq(replaySince);
        lastSeqRef.current = replaySince;
        setLastSeq(replaySince);
        setLoading(false);

        connectWs(replaySince);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setLoading(false);
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load live match state.",
        );
      });

    return () => {
      cancelled = true;
      controller.abort();
      clearTimers();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        ws.close();
      }
    };
  }, [matchId, reloadKey]);

  return {
    loading,
    error,
    retry,
    teamA,
    teamB,
    score,
    balls,
    lastSeq,
    status,
    flash,
    scoreTick,
    latestBallSeq,
    announcement,
    completedOverCount,
    initialReplaySeq,
    subscribeChat,
    chatReconnectKey,
    inningsSummaries,
    upsertInningsSummary,
  };
}
