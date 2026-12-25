import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, fetchLeaderboard, submitPrediction } from "../lib/api";
import { loadPicks, makePickKey, savePicks } from "../lib/storage";
import { CardCornerSeam } from "./CricketGraphics";
import type { LiveScore } from "../hooks/useMatchLive";
import type {
  AuthUser,
  BallEvent,
  LeaderboardEntry,
  PredictionBucket,
} from "../types";

type PredictTabProps = {
  matchId: string;
  score: LiveScore | null;
  balls?: BallEvent[];
  token: string | null;
  user: AuthUser | null;
  completedOverCount: number;
  onRequireAuth: () => void;
  onAuthExpired: () => void;
  asPanel?: boolean;
};

function BucketIcon({ value }: { value: PredictionBucket }) {
  if (value === "0-5") {
    return (
      <svg className="bucket-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      </svg>
    );
  }
  if (value === "6-10") {
    return (
      <svg className="bucket-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="4" />
      </svg>
    );
  }
  return (
    <svg className="bucket-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
    </svg>
  );
}

function MedalIcon({ rank }: { rank: number }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2l2.4 5.2 5.6.8-4 4 .9 5.6-4.9-2.6-4.9 2.6.9-5.6-4-4 5.6-.8L12 2z" />
      <text
        x="12"
        y="14"
        textAnchor="middle"
        fontSize="8"
        fontWeight="800"
        fill="#FFFFFF"
      >
        {rank}
      </text>
    </svg>
  );
}

const BUCKETS: { value: PredictionBucket; label: string; hint: string }[] = [
  { value: "0-5", label: "0–5", hint: "Quiet over" },
  { value: "6-10", label: "6–10", hint: "Par over" },
  { value: "11+", label: "11+", hint: "Big over" },
];

export function PredictTab({
  matchId,
  score,
  balls = [],
  token,
  user,
  completedOverCount,
  onRequireAuth,
  onAuthExpired,
  asPanel = true,
}: PredictTabProps) {
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "warn" | "error";
    text: string;
  } | null>(null);
  const [savedPicks, setSavedPicks] = useState(() => loadPicks());

  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [lbLoading, setLbLoading] = useState(true);
  const [lbError, setLbError] = useState<string | null>(null);
  const prevRanksRef = useRef<Map<string, number>>(new Map());
  const [rankMoves, setRankMoves] = useState<Map<string, number>>(new Map());

  const loadLb = useCallback(
    async (signal?: AbortSignal) => {
      setLbLoading(true);
      setLbError(null);
      try {
        const rows = await fetchLeaderboard(matchId, signal);
        const nextMoves = new Map<string, number>();
        const nextRanks = new Map<string, number>();
        rows.forEach((r, i) => {
          const key = String(r.userId ?? r.name);
          nextRanks.set(key, i + 1);
          const prev = prevRanksRef.current.get(key);
          if (prev !== undefined && prev !== i + 1) {
            nextMoves.set(key, prev - (i + 1)); // positive = moved up
          }
        });
        if (prevRanksRef.current.size > 0) {
          setRankMoves(nextMoves);
        }
        prevRanksRef.current = nextRanks;
        setLeaderboard(rows);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setLbError(
          err instanceof Error ? err.message : "Could not load leaderboard.",
        );
      } finally {
        setLbLoading(false);
      }
    },
    [matchId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadLb(controller.signal);
    return () => controller.abort();
  }, [loadLb, completedOverCount]);

  const next = score?.nextPrediction ?? null;
  const pickKey = next ? makePickKey(next.round ?? score?.round, next.innings, next.over) : "";
  const existingPick = pickKey ? savedPicks[pickKey] : undefined;

  const legalLeftInCurrentOver = score ? Math.max(0, 6 - (score.legal % 6)) : null;

  const prevResult = useMemo(() => {
    if (balls.length === 0) return null;
    const overMap = new Map<
      string,
      { round: number; innings: number; over: number; runs: number; legal: number; maxSeq: number }
    >();
    for (const b of balls) {
      const k = `${b.round}-${b.innings}-${b.over}`;
      let entry = overMap.get(k);
      if (!entry) {
        entry = { round: b.round, innings: b.innings, over: b.over, runs: 0, legal: 0, maxSeq: b.seq };
        overMap.set(k, entry);
      }
      entry.runs += b.runs + b.extraRuns;
      if (b.legal) entry.legal += 1;
      if (b.seq > entry.maxSeq) entry.maxSeq = b.seq;
    }

    const completed = [...overMap.values()]
      .filter((o) => o.legal >= 6)
      .sort((a, b) => b.maxSeq - a.maxSeq);

    for (const o of completed) {
      const prevKey = makePickKey(o.round, o.innings, o.over);
      const pick = savedPicks[prevKey];
      if (!pick) continue;
      const actualBucket: PredictionBucket = o.runs <= 5 ? "0-5" : o.runs <= 10 ? "6-10" : "11+";
      const order: PredictionBucket[] = ["0-5", "6-10", "11+"];
      const diff = Math.abs(order.indexOf(pick) - order.indexOf(actualBucket));
      const pts = diff === 0 ? 10 : diff === 1 ? 3 : 0;
      return { round: o.round, innings: o.innings, over: o.over + 1, runs: o.runs, pick, pts };
    }
    return null;
  }, [balls, savedPicks]);

  const myLbSummary = useMemo(() => {
    if (!user) return null;
    const idx = leaderboard.findIndex(
      (e) => (e.userId !== undefined && e.userId === user.id) || e.name === user.name,
    );
    if (idx < 0) return null;
    return { rank: idx + 1, points: leaderboard[idx].points };
  }, [leaderboard, user]);

  useEffect(() => {
    setFeedback(null);
    setSelectedBucket(null);
  }, [pickKey]);

  const handleSubmit = async () => {
    if (!next || !selectedBucket) return;
    if (!token || !user) {
      onRequireAuth();
      return;
    }

    setSubmitting(true);
    setFeedback(null);
    try {
      await submitPrediction(matchId, token, {
        innings: next.innings,
        over: next.over,
        bucket: selectedBucket,
      });
      const updated = { ...savedPicks, [pickKey]: selectedBucket };
      setSavedPicks(updated);
      savePicks(updated);
      setFeedback({
        kind: "success",
        text: `Locked in ${selectedBucket} runs for Over ${next.over + 1}.`,
      });
      void loadLb();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          onAuthExpired();
          setFeedback({
            kind: "error",
            text: "Your session expired. Please log in again to predict.",
          });
        } else if (err.status === 409) {
          setFeedback({
            kind: "warn",
            text: err.message || "That over is already locked or you already predicted it.",
          });
        } else {
          setFeedback({ kind: "error", text: err.message });
        }
      } else {
        setFeedback({
          kind: "error",
          text: "Could not submit your prediction. Please try again.",
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id={asPanel ? "panel-predict" : undefined}
      role={asPanel ? "tabpanel" : undefined}
      aria-labelledby={asPanel ? "tab-predict" : undefined}
      aria-label={asPanel ? undefined : "Predictions and leaderboard"}
      className="tab-panel"
    >
      {/* Prediction card */}
      <div className="card predict-card card-decorated">
        <CardCornerSeam tone="accent" />
        <div className="card-header-row">
          <div>
            <h2 className="card-title">Predict next over</h2>
            <p className="card-subtitle">
              {next
                ? `Innings ${next.innings} · Over ${next.over + 1} (runs scored)`
                : "Waiting for next open over"}
            </p>
          </div>
          {existingPick && (
            <span className="picked-pill">Picked {existingPick}</span>
          )}
        </div>

        <div className="predict-scoring-pills" aria-label="Prediction scoring">
          <span className="ps-pill ps-pill--exact">
            Exact <strong>+10 pts</strong>
          </span>
          <span className="ps-pill ps-pill--adj">
            Adjacent <strong>+3 pts</strong>
          </span>
          <span className="ps-pill ps-pill--miss">
            Miss <strong>0 pts</strong>
          </span>
        </div>

        {legalLeftInCurrentOver !== null && next && (
          <div className="predict-window-pill">
            <span className="predict-window-dot" aria-hidden="true" />
            <span>
              {legalLeftInCurrentOver === 6
                ? `Open for Over ${next.over + 1}`
                : `${legalLeftInCurrentOver} legal ${legalLeftInCurrentOver === 1 ? "ball" : "balls"} left before Over ${next.over + 1} locks`}
            </span>
          </div>
        )}

        {prevResult && (
          <div
            key={`prev-res-${prevResult.round}-${prevResult.innings}-${prevResult.over}-${prevResult.pts}`}
            className={`predict-prev-result ${prevResult.pts > 0 ? "is-hit" : "is-miss"} ${prevResult.pts === 10 ? "is-exact" : ""}`}
            role="status"
          >
            {prevResult.pts > 0 && (
              <div className="predict-pop-particles" aria-hidden="true">
                <span className="predict-pop-dot" style={{ "--tx": "-44px", "--ty": "-26px", "--c": "#16a34a" } as React.CSSProperties} />
                <span className="predict-pop-dot" style={{ "--tx": "-24px", "--ty": "-34px", "--c": "#f59e0b" } as React.CSSProperties} />
                <span className="predict-pop-dot" style={{ "--tx": "0px", "--ty": "-36px", "--c": "#35209a" } as React.CSSProperties} />
                <span className="predict-pop-dot" style={{ "--tx": "26px", "--ty": "-32px", "--c": "#10b981" } as React.CSSProperties} />
                <span className="predict-pop-dot" style={{ "--tx": "46px", "--ty": "-24px", "--c": "#eab308" } as React.CSSProperties} />
                <span className="predict-pop-dot" style={{ "--tx": "-38px", "--ty": "22px", "--c": "#22c55e" } as React.CSSProperties} />
                <span className="predict-pop-dot" style={{ "--tx": "38px", "--ty": "24px", "--c": "#6366f1" } as React.CSSProperties} />
                <span className="predict-pop-dot" style={{ "--tx": "10px", "--ty": "28px", "--c": "#f59e0b" } as React.CSSProperties} />
              </div>
            )}
            <div className="predict-prev-left">
              <span className="predict-prev-icon" aria-hidden="true">
                {prevResult.pts > 0 ? (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M18 2H6v7a6 6 0 0 0 12 0V2Z" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" />
                    <line x1="15" y1="9" x2="9" y2="15" />
                    <line x1="9" y1="9" x2="15" y2="15" />
                  </svg>
                )}
              </span>
              <div className="predict-prev-copy">
                <strong>
                  {prevResult.pts === 10
                    ? "Exact hit! Nice call!"
                    : prevResult.pts === 3
                      ? "Close pick! Points earned!"
                      : `Not this time — try Over ${next ? next.over + 1 : prevResult.over + 1}!`}
                </strong>
                <span>
                  Over {prevResult.over} ({prevResult.runs} runs) · Picked {prevResult.pick}
                </span>
              </div>
            </div>
            <span className="predict-prev-pts">
              {prevResult.pts > 0 ? `+${prevResult.pts} pts` : "0 pts"}
            </span>
          </div>
        )}

        {!user ? (
          <div className="auth-prompt-box">
            <p className="auth-prompt-text">
              Log in or create an account to lock in your prediction before the over begins.
            </p>
            <button type="button" className="btn-primary" onClick={onRequireAuth}>
              Log in to predict
            </button>
          </div>
        ) : !next ? (
          <div className="empty-inline">Waiting for live match state…</div>
        ) : (
          <>
            <div
              className="bucket-grid"
              role="radiogroup"
              aria-label="Predicted runs in the next over"
            >
              {BUCKETS.map((bucket) => {
                const isLocked = existingPick === bucket.value;
                const isSelected = selectedBucket === bucket.value;
                return (
                  <button
                    key={bucket.value}
                    type="button"
                    role="radio"
                    aria-checked={isSelected || isLocked}
                    disabled={submitting || Boolean(existingPick)}
                    className={`bucket-btn ${isLocked ? "is-locked" : isSelected ? "is-selected" : ""}`}
                    onClick={() => setSelectedBucket(bucket.value)}
                  >
                    <BucketIcon value={bucket.value} />
                    <span className="bucket-range">
                      {bucket.label}
                      {isLocked && (
                        <svg className="bucket-check" width="15" height="15" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                          <path d="M4.5 10.5l3.5 3.5 7.5-8" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      )}
                    </span>
                    <span className="bucket-hint">
                      {isLocked ? "Locked" : bucket.hint}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              className="btn-primary btn-full"
              disabled={!selectedBucket || submitting || Boolean(existingPick)}
              onClick={() => void handleSubmit()}
            >
              {existingPick
                ? `Prediction submitted (${existingPick})`
                : submitting
                  ? "Submitting…"
                  : `Lock in Over ${next.over + 1}`}
            </button>
          </>
        )}

        {feedback && (
          <div
            className={`inline-feedback feedback-${feedback.kind}`}
            role={feedback.kind === "error" ? "alert" : "status"}
          >
            {feedback.text}
          </div>
        )}
      </div>

      {/* Leaderboard table */}
      <div className="card table-card">
        <div className="card-header-row">
          <div>
            <h2 className="card-title">Leaderboard</h2>
            <p className="card-subtitle">
              {myLbSummary
                ? `Your rank #${myLbSummary.rank} · ${myLbSummary.points} pts`
                : "Scored after each completed over"}
            </p>
          </div>
          <div className="lb-header-actions">
            <span className={`lb-live-badge ${lbLoading ? "is-syncing" : ""}`} role="status" aria-live="polite">
              <span className="lb-live-dot" aria-hidden="true" />
              Live
            </span>
            <button
              type="button"
              className="btn-ghost-sm"
              onClick={() => void loadLb()}
              disabled={lbLoading}
              aria-label="Refresh leaderboard"
            >
              Refresh
            </button>
          </div>
        </div>

        {lbError ? (
          <div className="empty-inline error-inline">
            <span>{lbError}</span>
            <button type="button" className="btn-ghost-sm" onClick={() => void loadLb()}>
              Retry
            </button>
          </div>
        ) : lbLoading && leaderboard.length === 0 ? (
          <div className="skeleton-list" aria-busy="true" aria-label="Loading leaderboard">
            <div className="skeleton-line" />
            <div className="skeleton-line" />
            <div className="skeleton-line" />
          </div>
        ) : leaderboard.length === 0 ? (
          <div className="empty-inline">
            No scored predictions yet. Be the first on the board after the next over!
          </div>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col" className="col-rank">
                    #
                  </th>
                  <th scope="col" className="col-name">
                    Player
                  </th>
                  <th scope="col" className="col-num">
                    Played
                  </th>
                  <th scope="col" className="col-num">
                    Pts
                  </th>
                </tr>
              </thead>
              <tbody>
                {leaderboard.map((entry, idx) => {
                  const isMe =
                    user &&
                    ((entry.userId !== undefined && entry.userId === user.id) ||
                      entry.name === user.name);
                  const rowKey = String(entry.userId ?? entry.name);
                  const move = rankMoves.get(rowKey) ?? 0;
                  const medalClass =
                    idx === 0
                      ? "rank-gold"
                      : idx === 1
                        ? "rank-silver"
                        : idx === 2
                          ? "rank-bronze"
                          : "";
                  return (
                    <tr
                      key={`${rowKey}-${idx}`}
                      className={isMe ? "row-active" : ""}
                    >
                      <td className="col-rank">
                        <span className={`rank-badge ${medalClass}`}>
                          {idx < 3 ? <MedalIcon rank={idx + 1} /> : idx + 1}
                        </span>
                      </td>
                      <td className="col-name">
                        <span className="player-name">
                          {entry.name}
                          {isMe ? <span className="you-tag">You</span> : null}
                          {move !== 0 && (
                            <span
                              className={`rank-move ${move > 0 ? "is-up" : "is-down"}`}
                              aria-label={move > 0 ? `Up ${move}` : `Down ${Math.abs(move)}`}
                            >
                              {move > 0 ? `▲${move}` : `▼${Math.abs(move)}`}
                            </span>
                          )}
                        </span>
                      </td>
                      <td className="col-num">{entry.played}</td>
                      <td className="col-num cell-strong">{entry.points}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
