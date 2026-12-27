import { useEffect, useMemo } from "react";
import { fetchInningsSummary } from "../lib/api";
import { computeScorecard, formatOvers } from "../lib/cricket";
import { AskSparkleIcon } from "./CricketGraphics";
import type { BallEvent, InningsSummaryData } from "../types";
import "./InningsSummary.css";

const MAX_INNINGS_LEGAL = 30;

type InningsSummaryProps = {
  matchId: string;
  balls: BallEvent[];
  selectedRound: number;
  selectedInnings: number;
  teamA: string;
  teamB: string;
  inningsSummaries: Record<string, InningsSummaryData>;
  onSummaryLoaded: (summary: InningsSummaryData) => void;
};

function HighlightIcon({ index }: { index: number }) {
  if (index === 0) {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 2l2.4 5.2L20 8l-4 3.9.9 5.6L12 14.8 7.1 17.5 8 11.9 4 8l5.6-.8L12 2z" />
      </svg>
    );
  }
  if (index === 1) {
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 20V10" />
        <path d="M12 20V4" />
        <path d="M6 20v-6" />
      </svg>
    );
  }
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v4l2.5 2.5" />
    </svg>
  );
}

function isInningsFinishedFromBalls(
  balls: BallEvent[],
  round: number,
  innings: number,
): boolean {
  const innBalls = balls.filter((b) => b.round === round && b.innings === innings);
  if (innBalls.length === 0) return false;

  let legal = 0;
  let wickets = 0;
  let runs = 0;
  for (const b of innBalls) {
    if (b.legal) legal += 1;
    if (b.wicket) wickets += 1;
    runs += b.runs + b.extraRuns;
  }

  if (legal >= MAX_INNINGS_LEGAL || wickets >= 10) return true;

  if (innings === 2) {
    const inn1Balls = balls.filter((b) => b.round === round && b.innings === 1);
    if (inn1Balls.length > 0) {
      const target =
        inn1Balls.reduce((sum, b) => sum + b.runs + b.extraRuns, 0) + 1;
      if (runs >= target) return true;
    }
  }

  // Also finished if a later ball in the next innings/round exists
  return balls.some(
    (b) => b.round > round || (b.round === round && b.innings > innings),
  );
}

export function InningsSummary({
  matchId,
  balls,
  selectedRound,
  selectedInnings,
  teamA,
  teamB,
  inningsSummaries,
  onSummaryLoaded,
}: InningsSummaryProps) {
  // Determine which completed innings summary to display:
  // - If the selected innings is complete (or already has a summary), show it.
  // - Otherwise during active innings 2, show the completed 1st innings summary for this round.
  const target = useMemo(() => {
    const selectedKey = `${selectedRound}-${selectedInnings}`;
    const selectedComplete = isInningsFinishedFromBalls(
      balls,
      selectedRound,
      selectedInnings,
    );
    if (selectedComplete || inningsSummaries[selectedKey]) {
      return { round: selectedRound, innings: selectedInnings };
    }
    if (selectedInnings === 2) {
      const inn1Key = `${selectedRound}-1`;
      const inn1Complete = isInningsFinishedFromBalls(balls, selectedRound, 1);
      if (inn1Complete || inningsSummaries[inn1Key]) {
        return { round: selectedRound, innings: 1 };
      }
    }
    return null;
  }, [balls, selectedRound, selectedInnings, inningsSummaries]);

  const targetKey = target ? `${target.round}-${target.innings}` : null;
  const data = targetKey ? inningsSummaries[targetKey] ?? null : null;

  // Hydrate persisted summary on refresh, reconnect, or historical innings switch
  useEffect(() => {
    if (!target) return;
    const existing = inningsSummaries[`${target.round}-${target.innings}`];
    if (existing && existing.status === "ready") return;

    const controller = new AbortController();
    fetchInningsSummary(matchId, target.round, target.innings, controller.signal)
      .then((res) => {
        if (res && !controller.signal.aborted) {
          onSummaryLoaded(res);
        }
      })
      .catch(() => {
        // Silent fallback: summary will appear once generated via WS
      });

    return () => controller.abort();
  }, [matchId, target?.round, target?.innings, inningsSummaries, onSummaryLoaded]);

  const scoreInfo = useMemo(() => {
    if (!target) return null;
    const card = computeScorecard(balls, target.round, target.innings);
    const teamName = target.innings === 1 ? teamA : teamB;
    return {
      teamName: teamName || `Innings ${target.innings}`,
      scoreLabel:
        card.ballCount > 0
          ? `${card.totalRuns}/${card.totalWickets} (${formatOvers(card.totalLegal)} ov)`
          : null,
    };
  }, [balls, target, teamA, teamB]);

  if (!target || !data) {
    return null;
  }

  const isAi = data.source === "ai";

  return (
    <section
      className="isum-card"
      aria-label={isAi ? "AI Innings Summary" : "Innings Summary"}
    >
      <div className="isum-head">
        <div className="isum-title-wrap">
          <span className="isum-sparkle-box" aria-hidden="true">
            <AskSparkleIcon size={16} />
          </span>
          <div>
            <h2 className="isum-title">
              {isAi ? "AI Innings Summary" : "Innings Summary"}
            </h2>
            <p className="isum-sub">
              {scoreInfo?.teamName} · Rd {target.round} · Inn {target.innings}
              {!isAi && data.status === "ready" && (
                <>
                  {" · "}
                  <span className="isum-source-pill">Factual summary</span>
                </>
              )}
            </p>
          </div>
        </div>

        {scoreInfo?.scoreLabel && (
          <span className="isum-score-pill">{scoreInfo.scoreLabel}</span>
        )}
      </div>

      {data.status === "pending" ? (
        <div className="isum-pending" role="status" aria-live="polite">
          <span className="isum-pending-dot" aria-hidden="true" />
          <span>Generating innings summary...</span>
        </div>
      ) : (
        <>
          {data.summary && <p className="isum-summary">{data.summary}</p>}

          {Array.isArray(data.highlights) && data.highlights.length > 0 && (
            <ol className="isum-highlights">
              {data.highlights.slice(0, 3).map((hl, idx) => (
                <li key={`${hl.title}-${idx}`} className="isum-hl-row">
                  <span className="isum-hl-num" aria-hidden="true">
                    {idx + 1}
                  </span>
                  <span className="isum-hl-icon">
                    <HighlightIcon index={idx} />
                  </span>
                  <div className="isum-hl-body">
                    <span className="isum-hl-title">{hl.title}</span>
                    <p className="isum-hl-text">{hl.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}
