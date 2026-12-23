import { useCallback, useEffect, useState } from "react";
import { ApiError, fetchLeaderboard, submitPrediction } from "../lib/api";
import { loadPicks, makePickKey, savePicks } from "../lib/storage";
import { CardCornerSeam } from "./CricketGraphics";
import type { LiveScore } from "../hooks/useMatchLive";
import type {
  AuthUser,
  LeaderboardEntry,
  PredictionBucket,
} from "../types";

type PredictTabProps = {
  matchId: string;
  score: LiveScore | null;
  token: string | null;
  user: AuthUser | null;
  completedOverCount: number;
  onRequireAuth: () => void;
  onAuthExpired: () => void;
  asPanel?: boolean;
};

const BUCKETS: { value: PredictionBucket; label: string; hint: string }[] = [
  { value: "0-5", label: "0–5", hint: "Quiet over" },
  { value: "6-10", label: "6–10", hint: "Par over" },
  { value: "11+", label: "11+", hint: "Big over" },
];

export function PredictTab({
  matchId,
  score,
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

  const loadLb = useCallback(
    async (signal?: AbortSignal) => {
      setLbLoading(true);
      setLbError(null);
      try {
        const rows = await fetchLeaderboard(matchId, signal);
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

        <p className="predict-scoring">
          Exact pick: <strong>10 pts</strong> · Adjacent: <strong>3 pts</strong>
        </p>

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
            <p className="card-subtitle">Scored after each completed over</p>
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
                  return (
                    <tr
                      key={`${entry.userId ?? entry.name}-${idx}`}
                      className={isMe ? "row-active" : ""}
                    >
                      <td className="col-rank">
                        <span className={`rank-badge ${idx < 3 ? `rank-top` : ""}`}>
                          {idx + 1}
                        </span>
                      </td>
                      <td className="col-name">
                        <span className="player-name">
                          {entry.name}
                          {isMe ? <span className="you-tag">You</span> : null}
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
