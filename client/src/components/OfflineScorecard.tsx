import { ScorecardTab } from "./ScorecardTab";

import type {
  OfflineScoreData,
} from "../lib/offlineScore";

import "./OfflineScorecard.css";

type OfflineScorecardProps = {
  data: OfflineScoreData | null;
};

export function OfflineScorecard({
  data,
}: OfflineScorecardProps) {
  if (!data) {
    return (
      <div className="offline-page">
        <div className="offline-container">
          <div className="offline-empty">
            <h2>You're offline</h2>

            <p>
              Connect to the internet and open a live match
              to save your first scorecard.
            </p>

            <button onClick={() => window.location.reload()}>
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  const {
    teamA,
    teamB,
    score,
    balls,
    updatedAt,
    initialReplaySeq,
  } = data;

  const battingTeam =
    score.innings === 1 ? teamA : teamB;

  const lastUpdated = new Date(
    updatedAt
  ).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  return (
    <div className="offline-page">
      <header className="offline-navbar">
        <div className="offline-brand">
          <img
            src="/cricket-logo.webp"
            alt=""
            width="32"
            height="32"
            decoding="async"
          />

          <strong>KRIKBUZZ</strong>
        </div>

        <span className="offline-badge">
          Offline
        </span>
      </header>

      <main className="offline-container">
        <div
          className="offline-banner"
          role="status"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M2 2l20 20" />
            <path d="M8.5 16.5a5 5 0 0 1 7 0" />
            <path d="M5 13a10 10 0 0 1 8-3" />
            <path d="M2 9a15 15 0 0 1 7-4" />
            <path d="M12 4a15 15 0 0 1 10 5" />
            <path d="M12 20h.01" />
          </svg>

          <div>
            <strong>You're offline</strong>

            <p>
              Showing your last saved scorecard.
              Live updates will resume when connected.
            </p>
          </div>
        </div>

        <section className="offline-hero">
          <span className="offline-round">
            Round {score.round} · Innings {score.innings}
          </span>

          <h2>{teamA} vs {teamB}</h2>

          <p className="offline-team">
            {battingTeam}
          </p>

          <div className="offline-score">
            {score.runs}/{score.wickets}
          </div>

          <div className="offline-stats">
            <span>{score.overs} Overs</span>

            <span>CRR {score.runRate.toFixed(2)}</span>
          </div>
        </section>

        <div className="offline-update">
          Last updated · {lastUpdated}
        </div>

        {/* Reusing your existing scorecard */}
        <ScorecardTab
          balls={balls}
          score={score}
          teamA={teamA}
          teamB={teamB}
          initialReplaySeq={initialReplaySeq}
          asPanel={false}
        />

        <p className="offline-footer">
          Predictions and Ask AI require an internet connection.
        </p>
      </main>
    </div>
  );
}