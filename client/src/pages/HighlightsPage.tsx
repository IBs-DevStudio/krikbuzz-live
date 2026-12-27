import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { AskSparkleIcon } from "../components/CricketGraphics";
import { HighlightCard } from "../components/HighlightCard";
import { MatchNavbar } from "../components/MatchNavbar";
import { fetchInningsSummary } from "../lib/api";
import { computeScorecard, formatOvers, formatRunRate, getInitials } from "../lib/cricket";
import type { LiveScore } from "../hooks/useMatchLive";
import type {
  AuthUser,
  BallEvent,
  ConnectionStatus,
  InningsSummaryData,
} from "../types";
import "./HighlightsPage.css";

const MAX_INNINGS_LEGAL = 30;

function GeminiStarsIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="hlGeminiStarGrad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7C5CFF" />
          <stop offset="55%" stopColor="#4B31C9" />
          <stop offset="100%" stopColor="#0EA5E9" />
        </linearGradient>
      </defs>
      <path
        d="M11 2.5C11.4 7.1 13.9 9.6 18.5 10C13.9 10.4 11.4 12.9 11 17.5C10.6 12.9 8.1 10.4 3.5 10C8.1 9.6 10.6 7.1 11 2.5Z"
        fill="url(#hlGeminiStarGrad)"
      />
      <path
        d="M18.5 14.5C18.7 16.5 19.7 17.5 21.7 17.7C19.7 17.9 18.7 18.9 18.5 20.9C18.3 18.9 17.3 17.9 15.3 17.7C17.3 17.5 18.3 16.5 18.5 14.5Z"
        fill="#6D4AFF"
      />
      <circle cx="18.2" cy="5.2" r="1.15" fill="#38BDF8" />
    </svg>
  );
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function renderHighlightedSummary(
  text: string,
  players: string[],
  teams: string[],
): ReactNode {
  const escapedPlayers = players.filter(Boolean).map(escapeRegExp);
  const escapedTeams = teams.filter(Boolean).map(escapeRegExp);

  const parts: string[] = [
    ...escapedTeams,
    ...escapedPlayers,
    "\\b\\d+\\/\\d+\\b",
    "\\b\\d+\\.\\d+\\s+overs?\\b",
    "\\bOver\\s+\\d+\\b",
    "\\b\\d+\\s+(?:runs?|balls?|wickets?|fours?|sixes?)\\b",
  ];

  const regex = new RegExp(`(${parts.join("|")})`, "g");
  const playerSet = new Set(players);
  const teamSet = new Set(teams);

  return text.split(regex).map((chunk, i) => {
    if (!chunk) return null;
    if (teamSet.has(chunk)) {
      return (
        <mark key={i} className="hl-em hl-em--team">
          {chunk}
        </mark>
      );
    }
    if (playerSet.has(chunk)) {
      return (
        <mark key={i} className="hl-em hl-em--player">
          {chunk}
        </mark>
      );
    }
    if (
      /^(?:\d+\/\d+|\d+\.\d+\s+overs?|Over\s+\d+|\d+\s+(?:runs?|balls?|wickets?|fours?|sixes?))$/i.test(
        chunk,
      )
    ) {
      return (
        <mark key={i} className="hl-em hl-em--stat">
          {chunk}
        </mark>
      );
    }
    return chunk;
  });
}

type HighlightsPageProps = {
  matchId: string;
  loading: boolean;
  error: string | null;
  retry: () => void;
  teamA: string;
  teamB: string;
  score: LiveScore | null;
  balls: BallEvent[];
  status: ConnectionStatus;
  initialReplaySeq: number;
  inningsSummaries: Record<string, InningsSummaryData>;
  onSummaryLoaded: (summary: InningsSummaryData) => void;
  initialRound?: number;
  initialInnings?: 1 | 2;
  onSelectionChange: (round: number, innings: 1 | 2) => void;
  onGoHome: () => void;
  onBackToMatch: (tab?: "feed" | "scorecard") => void;
  user: AuthUser | null;
  token: string | null;
  onOpenLogin: () => void;
  onLogout: () => void;
};

type CompletedInningsRecord = {
  round: number;
  innings: 1 | 2;
  runs: number;
  wickets: number;
  overs: string;
  legalBalls: number;
};

function hasCompleteInningsHistory(
  balls: BallEvent[],
  round: number,
  innings: 1 | 2,
): CompletedInningsRecord | null {
  const innBalls = balls
    .filter((b) => b.round === round && b.innings === innings)
    .sort((a, b) => a.seq - b.seq);

  if (innBalls.length === 0) return null;

  // Ensure we did not truncate the start of this innings in the replay window
  if (innBalls[0].over !== 0 || innBalls[0].ball !== 1) {
    return null;
  }

  let legal = 0;
  let wickets = 0;
  let runs = 0;
  for (const b of innBalls) {
    if (b.legal) legal += 1;
    if (b.wicket) wickets += 1;
    runs += b.runs + b.extraRuns;
  }

  let finished = legal >= MAX_INNINGS_LEGAL || wickets >= 10;

  if (!finished && innings === 2) {
    const inn1Balls = balls.filter((b) => b.round === round && b.innings === 1);
    if (inn1Balls.length > 0 && inn1Balls[0].over === 0 && inn1Balls[0].ball === 1) {
      const target =
        inn1Balls.reduce((sum, b) => sum + b.runs + b.extraRuns, 0) + 1;
      if (runs >= target) finished = true;
    }
  }

  if (!finished) {
    finished = balls.some(
      (b) => b.round > round || (b.round === round && b.innings > innings),
    );
  }

  if (!finished) return null;

  return {
    round,
    innings,
    runs,
    wickets,
    overs: formatOvers(legal),
    legalBalls: legal,
  };
}

export function HighlightsPage({
  matchId,
  loading,
  error,
  retry,
  teamA,
  teamB,
  score,
  balls,
  status,
  initialReplaySeq: _initialReplaySeq,
  inningsSummaries,
  onSummaryLoaded,
  initialRound,
  initialInnings,
  onSelectionChange,
  onGoHome,
  onBackToMatch,
  user,
  token,
  onOpenLogin,
  onLogout,
}: HighlightsPageProps) {
  const [fetchLoading, setFetchLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [retryFetchKey, setRetryFetchKey] = useState(0);
  const [aiPopKey, setAiPopKey] = useState(0);
  const [roundMenuOpen, setRoundMenuOpen] = useState(false);
  const roundMenuRef = useRef<HTMLDivElement | null>(null);
  const prevSourceRef = useRef<string | null>(null);

  useEffect(() => {
    if (!roundMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (roundMenuRef.current && !roundMenuRef.current.contains(e.target as Node)) {
        setRoundMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRoundMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [roundMenuOpen]);

  // Discover all verified completed innings from the loaded ball history
  const completedRecords = useMemo(() => {
    const rounds = Array.from(new Set(balls.map((b) => b.round))).sort((a, b) => b - a);
    const list: CompletedInningsRecord[] = [];
    for (const r of rounds) {
      const inn2 = hasCompleteInningsHistory(balls, r, 2);
      if (inn2) list.push(inn2);
      const inn1 = hasCompleteInningsHistory(balls, r, 1);
      if (inn1) list.push(inn1);
    }
    return list;
  }, [balls]);

  const availableRounds = useMemo(() => {
    const set = new Set<number>();
    for (const rec of completedRecords) set.add(rec.round);
    if (initialRound && initialRound >= 1 && inningsSummaries[`${initialRound}-${initialInnings ?? 1}`]) {
      set.add(initialRound);
    }
    return [...set].sort((a, b) => b - a);
  }, [completedRecords, initialRound, initialInnings, inningsSummaries]);

  const latestCompleted = completedRecords[0] ?? null;

  const [selectedRound, setSelectedRound] = useState<number>(
    initialRound ?? latestCompleted?.round ?? score?.round ?? 1,
  );
  const [selectedInnings, setSelectedInnings] = useState<1 | 2>(
    initialInnings ?? latestCompleted?.innings ?? 1,
  );

  // Sync default selection once initial completed records arrive if no explicit deep link
  const didAutoSelectRef = useRef(Boolean(initialRound && initialInnings));
  useEffect(() => {
    if (didAutoSelectRef.current) return;
    if (latestCompleted) {
      setSelectedRound(latestCompleted.round);
      setSelectedInnings(latestCompleted.innings);
      didAutoSelectRef.current = true;
    }
  }, [latestCompleted]);

  // Keep state synced if URL props change via browser back/forward
  useEffect(() => {
    if (initialRound !== undefined) setSelectedRound(initialRound);
    if (initialInnings !== undefined) setSelectedInnings(initialInnings);
  }, [initialRound, initialInnings]);

  const handleSelectRound = (nextRound: number) => {
    const hasInn2 = completedRecords.some(
      (r) => r.round === nextRound && r.innings === 2,
    );
    const nextInnings: 1 | 2 =
      selectedInnings === 2 && hasInn2 ? 2 : 1;
    setSelectedRound(nextRound);
    setSelectedInnings(nextInnings);
    onSelectionChange(nextRound, nextInnings);
  };

  const handleSelectInnings = (nextInnings: 1 | 2) => {
    setSelectedInnings(nextInnings);
    onSelectionChange(selectedRound, nextInnings);
  };

  const summaryKey = `${selectedRound}-${selectedInnings}`;
  const summaryData = inningsSummaries[summaryKey] ?? null;

  const isSelectedInningsComplete = useMemo(
    () => hasCompleteInningsHistory(balls, selectedRound, selectedInnings) !== null,
    [balls, selectedRound, selectedInnings],
  );
  const isSelectedInningsInProgress =
    score !== null &&
    score.round === selectedRound &&
    score.innings === selectedInnings &&
    !isSelectedInningsComplete;

  // Hydrate persisted summary (read-only) when completed and missing or pending
  useEffect(() => {
    if (!selectedRound || isSelectedInningsInProgress) return;
    if (summaryData && summaryData.status === "ready") return;

    const controller = new AbortController();
    let active = true;
    setFetchLoading(true);
    setFetchError(null);

    fetchInningsSummary(matchId, selectedRound, selectedInnings, controller.signal)
      .then((res) => {
        if (!active || controller.signal.aborted) return;
        if (res) onSummaryLoaded(res);
      })
      .catch((err) => {
        if (!active || controller.signal.aborted) return;
        setFetchError(
          err instanceof Error ? err.message : "Could not load innings highlights.",
        );
      })
      .finally(() => {
        if (active && !controller.signal.aborted) {
          setFetchLoading(false);
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [matchId, selectedRound, selectedInnings, isSelectedInningsInProgress, summaryData?.status, retryFetchKey, onSummaryLoaded]);

  // Trigger subtle sparkle pop when AI summary arrives live
  useEffect(() => {
    if (
      summaryData?.status === "ready" &&
      summaryData.source === "ai" &&
      prevSourceRef.current !== `${summaryKey}:ai`
    ) {
      prevSourceRef.current = `${summaryKey}:ai`;
      setAiPopKey((k) => k + 1);
    }
  }, [summaryData?.status, summaryData?.source, summaryKey]);

  const roundInn1 = useMemo(
    () => completedRecords.find((r) => r.round === selectedRound && r.innings === 1) ?? null,
    [completedRecords, selectedRound],
  );
  const roundInn2 = useMemo(
    () => completedRecords.find((r) => r.round === selectedRound && r.innings === 2) ?? null,
    [completedRecords, selectedRound],
  );

  // Verified active innings 2 score (only when viewing the active round during live play)
  const liveInn2Card = useMemo(() => {
    if (roundInn2) return null;
    if (!score || score.round !== selectedRound || score.innings !== 2) return null;
    const card = computeScorecard(balls, selectedRound, 2);
    if (card.ballCount === 0) return null;
    return {
      runs: card.totalRuns,
      wickets: card.totalWickets,
      overs: formatOvers(card.totalLegal),
    };
  }, [roundInn2, score, selectedRound, balls]);

  const heroResultText = useMemo(() => {
    if (roundInn1 && roundInn2) {
      if (roundInn2.runs >= roundInn1.runs + 1) {
        const wktsLeft = Math.max(1, 10 - roundInn2.wickets);
        return `${teamB || "Team B"} won by ${wktsLeft} wicket${wktsLeft === 1 ? "" : "s"}`;
      }
      if (roundInn2.runs === roundInn1.runs) {
        return `Match tied at ${roundInn1.runs}`;
      }
      const margin = roundInn1.runs - roundInn2.runs;
      return `${teamA || "Team A"} won by ${margin} run${margin === 1 ? "" : "s"}`;
    }
    if (roundInn1) {
      return `Target ${roundInn1.runs + 1} for ${teamB || "Team B"}`;
    }
    return null;
  }, [roundInn1, roundInn2, teamA, teamB]);

  const activeRecapScore =
    selectedInnings === 1 ? roundInn1 : roundInn2;
  const isAi = summaryData?.source === "ai";
  const hasInn2Completed = Boolean(roundInn2) || Boolean(inningsSummaries[`${selectedRound}-2`]);

  // Deterministic innings stats & scorecard from stored balls for selected round/innings
  const selectedBalls = useMemo(
    () =>
      balls
        .filter((b) => b.round === selectedRound && b.innings === selectedInnings)
        .sort((a, b) => a.seq - b.seq),
    [balls, selectedRound, selectedInnings],
  );

  const selectedScorecard = useMemo(
    () => computeScorecard(balls, selectedRound, selectedInnings),
    [balls, selectedRound, selectedInnings],
  );

  // Task 1: Verify batters belong to batting team and bowlers belong to fielding team
  const battingRoster = useMemo(
    () => new Set(selectedBalls.map((b) => b.batter)),
    [selectedBalls],
  );
  const fieldingRoster = useMemo(
    () => new Set(selectedBalls.map((b) => b.bowler)),
    [selectedBalls],
  );

  const topBatters = useMemo(
    () =>
      selectedScorecard.batters
        .filter((b) => battingRoster.has(b.batter) && !fieldingRoster.has(b.batter))
        .slice()
        .sort((a, b) => (b.runs !== a.runs ? b.runs - a.runs : a.balls - b.balls)),
    [selectedScorecard.batters, battingRoster, fieldingRoster],
  );

  const topBowlers = useMemo(
    () =>
      selectedScorecard.bowlers
        .filter((bw) => fieldingRoster.has(bw.bowler) && !battingRoster.has(bw.bowler))
        .slice()
        .sort((a, b) =>
          b.wickets !== a.wickets ? b.wickets - a.wickets : a.runs - b.runs,
        ),
    [selectedScorecard.bowlers, fieldingRoster, battingRoster],
  );

  // Task 3 & 4: Stat strip & over-by-over runs bar chart from stored balls
  const inningsStats = useMemo(() => {
    let boundaries = 0;
    let fours = 0;
    let sixes = 0;
    let dotBalls = 0;
    const overMap = new Map<number, { runs: number; wickets: number; boundaries: number }>();

    for (const b of selectedBalls) {
      if (b.extra !== "wide") {
        if (b.runs === 4) {
          boundaries += 1;
          fours += 1;
        } else if (b.runs === 6) {
          boundaries += 1;
          sixes += 1;
        }
      }
      if (b.legal && b.runs === 0 && !b.wicket) {
        dotBalls += 1;
      }
      const ov = overMap.get(b.over) ?? { runs: 0, wickets: 0, boundaries: 0 };
      ov.runs += b.runs + b.extraRuns;
      if (b.wicket) ov.wickets += 1;
      if (b.extra !== "wide" && (b.runs === 4 || b.runs === 6)) ov.boundaries += 1;
      overMap.set(b.over, ov);
    }

    const overBars = [...overMap.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([overIdx, val]) => ({
        overNumber: overIdx + 1,
        runs: val.runs,
        wickets: val.wickets,
        boundaries: val.boundaries,
      }));

    return {
      runRate: formatRunRate(selectedScorecard.totalRuns, selectedScorecard.totalLegal),
      boundaries,
      fours,
      sixes,
      extras: selectedScorecard.extras.total,
      dotBalls,
      wickets: selectedScorecard.totalWickets,
      overBars,
      maxOverRuns: Math.max(1, ...overBars.map((o) => o.runs)),
    };
  }, [selectedBalls, selectedScorecard]);

  // Task 2: Computed key moment from stored balls (replaces "Match outcome" card)
  const computedKeyMoment = useMemo(() => {
    if (selectedBalls.length === 0) return null;

    if (selectedInnings === 2) {
      let runningTotal = 0;
      let wktCount = 0;
      let chaseWicket: {
        bowler: string;
        batter: string;
        overLabel: string;
        scoreAtFall: string;
      } | null = null;
      for (const b of selectedBalls) {
        runningTotal += b.runs + b.extraRuns;
        if (b.wicket) {
          wktCount += 1;
          chaseWicket = {
            bowler: b.bowler,
            batter: b.batter,
            overLabel: `${b.over}.${b.ball}`,
            scoreAtFall: `${runningTotal}/${wktCount}`,
          };
        }
      }
      if (chaseWicket) {
        return {
          title: "Key Chase Wicket",
          text: `${chaseWicket.bowler} dismissed ${chaseWicket.batter} at ${chaseWicket.overLabel} (${chaseWicket.scoreAtFall}).`,
        };
      }
    }

    const lastOver = inningsStats.overBars[inningsStats.overBars.length - 1];
    if (lastOver && lastOver.overNumber >= 5) {
      return {
        title: "Final-Over Climax",
        text: `Over ${lastOver.overNumber} yielded ${lastOver.runs} runs (${lastOver.wickets} wicket${lastOver.wickets === 1 ? "" : "s"}).`,
      };
    }

    let bestOver = inningsStats.overBars[0] ?? null;
    for (const ov of inningsStats.overBars) {
      if (!bestOver || ov.runs > bestOver.runs) {
        bestOver = ov;
      }
    }
    if (bestOver) {
      return {
        title: "Best Over",
        text: `Over ${bestOver.overNumber} produced ${bestOver.runs} runs (${bestOver.boundaries} boundary${bestOver.boundaries === 1 ? "" : "ies"}).`,
      };
    }
    return null;
  }, [selectedBalls, selectedInnings, inningsStats.overBars]);

  // Keep 3 highlight cards; replace "Match outcome" with deterministic key moment
  const displayHighlights = useMemo(() => {
    if (!summaryData?.highlights) return [];
    return summaryData.highlights.slice(0, 3).map((hl) => {
      if (hl.title.toLowerCase().includes("outcome") && computedKeyMoment) {
        return computedKeyMoment;
      }
      return hl;
    });
  }, [summaryData?.highlights, computedKeyMoment]);

  const retryLoad = useCallback(() => {
    setRetryFetchKey((k) => k + 1);
    if (error) retry();
  }, [error, retry]);

  return (
    <div className="hl-shell">
      <MatchNavbar
        token={token}
        roundLabel={`Round ${selectedRound}`}
        status={status}
        user={user}
        balls={balls}
        score={score}
        teamA={teamA}
        teamB={teamB}
        askOpen={false}
        activeRoute="highlights"
        onOpenMatch={() => onBackToMatch("feed")}
        onOpenHighlights={() => undefined}
        onToggleAsk={() => onBackToMatch("feed")}
        onOpenLogin={onOpenLogin}
        onLogout={onLogout}
        onGoHome={onGoHome}
      />

      <main className="hl-main">
        {/* Stadium Hero */}
        <section className="hl-hero" aria-label="Match Highlights overview">
          <div className="hl-hero-top">
            <span className="hl-hero-spacer" aria-hidden="true" />
            <span className="hl-hero-eyebrow">
              <GeminiStarsIcon size={14} />
              <span>AI-Powered Match Recap</span>
            </span>

            <div className="hl-hero-meta-pills">
              <span className="hl-hero-pill">Round {selectedRound}</span>
              <span className="hl-hero-pill">
                <span className="hl-status-dot" aria-hidden="true" />
                <span>{roundInn2 ? "Completed" : status === "live" ? "Live" : "Recap"}</span>
              </span>
            </div>
          </div>

          <h1 className="hl-hero-heading">Match Highlights</h1>
          <p className="hl-hero-tagline">
            “Instant AI match recaps &amp; three key moments, grounded in every verified delivery.”
          </p>

          <div className="hl-hero-scoreboard">
            <div className="hl-team-side">
              <span className="hl-team-badge hl-team-badge--a" aria-hidden="true">
                {getInitials(teamA || "Team A")}
              </span>
              <div className="hl-team-col">
                <span className="hl-team-name">{teamA || "Team A"}</span>
                <span className="hl-team-score">
                  {roundInn1 ? `${roundInn1.runs}/${roundInn1.wickets}` : "—"}
                </span>
                <span className="hl-team-overs">
                  {roundInn1 ? `${roundInn1.overs} overs` : "Innings 1"}
                </span>
              </div>
            </div>

            <span className="hl-vs-badge" aria-hidden="true">VS</span>

            <div className="hl-team-side hl-team-side--right">
              <span className="hl-team-badge hl-team-badge--b" aria-hidden="true">
                {getInitials(teamB || "Team B")}
              </span>
              <div className="hl-team-col">
                <span className="hl-team-name">{teamB || "Team B"}</span>
                <span className="hl-team-score">
                  {roundInn2
                    ? `${roundInn2.runs}/${roundInn2.wickets}`
                    : liveInn2Card
                      ? `${liveInn2Card.runs}/${liveInn2Card.wickets}`
                      : "Yet to bat"}
                </span>
                <span className="hl-team-overs">
                  {roundInn2
                    ? `${roundInn2.overs} overs`
                    : liveInn2Card
                      ? `${liveInn2Card.overs} overs (Live)`
                      : "Innings 2"}
                </span>
              </div>
            </div>
          </div>

          {heroResultText && <p className="hl-hero-result">{heroResultText}</p>}
        </section>

        {/* Round & Innings Controls */}
        {(availableRounds.length > 0 || summaryData) && (
          <div className="hl-controls">
            <div
              className="side-switcher hl-innings-switcher"
              role="tablist"
              aria-label="Select innings"
              style={
                {
                  "--side-count": 2,
                  "--side-idx": selectedInnings === 1 ? 0 : 1,
                } as CSSProperties
              }
            >
              <span className="side-switcher-thumb" aria-hidden="true" />
              <button
                type="button"
                role="tab"
                aria-selected={selectedInnings === 1}
                className={`side-switcher-btn ${selectedInnings === 1 ? "is-active" : ""}`}
                onClick={() => handleSelectInnings(1)}
              >
                <span className="side-switcher-label">Innings 1</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={selectedInnings === 2}
                disabled={!hasInn2Completed}
                className={`side-switcher-btn ${selectedInnings === 2 ? "is-active" : ""}`}
                onClick={() => handleSelectInnings(2)}
              >
                <span className="side-switcher-label">Innings 2</span>
              </button>
            </div>

            {availableRounds.length > 0 && (
              <div className="hl-round-select-wrap" ref={roundMenuRef}>
                <span className="hl-round-label" id="hl-round-label">
                  Round
                </span>
                <div className="hl-round-dropdown">
                  <button
                    type="button"
                    className={`hl-round-trigger ${roundMenuOpen ? "is-open" : ""}`}
                    aria-labelledby="hl-round-label"
                    aria-haspopup="listbox"
                    aria-expanded={roundMenuOpen}
                    onClick={() => setRoundMenuOpen((o) => !o)}
                  >
                    <span>Round {selectedRound}</span>
                    <svg
                      className={`hl-round-chevron ${roundMenuOpen ? "is-open" : ""}`}
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>

                  {roundMenuOpen && (
                    <ul
                      className="hl-round-menu"
                      role="listbox"
                      aria-label="Completed rounds"
                    >
                      {availableRounds.map((r) => {
                        const active = r === selectedRound;
                        return (
                          <li key={r} role="option" aria-selected={active}>
                            <button
                              type="button"
                              className={`hl-round-option ${active ? "is-active" : ""}`}
                              onClick={() => {
                                handleSelectRound(r);
                                setRoundMenuOpen(false);
                              }}
                            >
                              <span>Round {r}</span>
                              {active && (
                                <svg
                                  width="14"
                                  height="14"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2.4"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  aria-hidden="true"
                                >
                                  <polyline points="20 6 9 17 4 12" />
                                </svg>
                              )}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Main Content States */}
        {(loading || fetchLoading) && !summaryData ? (
          <>
            <div className="hl-skeleton hl-skeleton--summary" aria-busy="true" />
            <div className="hl-moments-grid">
              <div className="hl-skeleton hl-skeleton--card" />
              <div className="hl-skeleton hl-skeleton--card" />
              <div className="hl-skeleton hl-skeleton--card" />
            </div>
          </>
        ) : fetchError || error ? (
          <div className="hl-state-card" role="alert">
            <h2 className="hl-state-title">Could not load highlights</h2>
            <p className="hl-state-copy">{fetchError ?? error}</p>
            <button
              type="button"
              className="hl-action-btn hl-action-btn--primary"
              onClick={retryLoad}
            >
              Retry
            </button>
          </div>
        ) : isSelectedInningsInProgress && !summaryData ? (
          <div className="hl-state-card" role="status" aria-live="polite">
            <span className="hl-summary-sparkle" aria-hidden="true">
              <GeminiStarsIcon size={18} />
            </span>
            <h2 className="hl-state-title">Innings in progress</h2>
            <p className="hl-state-copy">
              Round {selectedRound} · Innings {selectedInnings} is currently underway. Highlights will appear once the innings ends.
            </p>
          </div>
        ) : summaryData?.status === "pending" ? (
          <div className="hl-state-card" role="status" aria-live="polite">
            <span className="hl-summary-sparkle is-pop" aria-hidden="true">
              <AskSparkleIcon size={18} />
            </span>
            <h2 className="hl-state-title">Preparing your innings highlights...</h2>
            <p className="hl-state-copy">
              Reviewing verified deliveries for Round {selectedRound} · Innings {selectedInnings}.
            </p>
          </div>
        ) : !summaryData ? (
          <div className="hl-state-card">
            <span className="hl-summary-sparkle" aria-hidden="true">
              <AskSparkleIcon size={18} />
            </span>
            <h2 className="hl-state-title">Highlights will appear when the innings ends.</h2>
            <p className="hl-state-copy">
              Follow the live ball-by-ball feed while the current innings is underway.
            </p>
            <button
              type="button"
              className="hl-action-btn hl-action-btn--primary"
              onClick={() => onBackToMatch("feed")}
            >
              Watch Live Match
            </button>
          </div>
        ) : (
          <>
            {/* Editorial Summary Section */}
            <section
              key={summaryKey}
              className="hl-summary-section"
              aria-label={isAi ? "AI Innings Summary" : "Innings Summary"}
            >
              <div className="hl-summary-head">
                <div className="hl-summary-title-group">
                  <span
                    key={aiPopKey}
                    className={`hl-summary-sparkle ${isAi ? "is-pop" : ""}`}
                    aria-hidden="true"
                  >
                    <GeminiStarsIcon size={20} />
                  </span>
                  <h2 className="hl-summary-title">
                    {isAi ? "AI Innings Summary" : "Innings Summary"}
                  </h2>
                  {isAi && (
                    <span className="hl-gemini-badge">
                      <GeminiStarsIcon size={12} />
                      <span>AI</span>
                    </span>
                  )}
                </div>

                {activeRecapScore && (
                  <span className="hl-summary-score">
                    {selectedInnings === 1 ? teamA : teamB} ·{" "}
                    {activeRecapScore.runs}/{activeRecapScore.wickets} ({activeRecapScore.overs} ov)
                  </span>
                )}
              </div>

              <p className="hl-summary-body">
                {renderHighlightedSummary(
                  summaryData.summary,
                  [...battingRoster, ...fieldingRoster],
                  [teamA, teamB].filter(Boolean),
                )}
              </p>

              {computedKeyMoment && (
                <p className="hl-summary-turning-point">
                  <strong>Turning point:</strong> {computedKeyMoment.text}
                </p>
              )}

              {isAi && (
                <p className="hl-summary-grounding">
                  Written by AI from match data. Numbers are checked against stored balls.
                </p>
              )}

              {/* Task 3: Stat strip from stored balls */}
              {selectedBalls.length > 0 && (
                <dl className="hl-stat-strip" aria-label="Innings key statistics">
                  <div className="hl-stat-cell">
                    <dt className="hl-stat-label">Run Rate</dt>
                    <dd className="hl-stat-value">{inningsStats.runRate}</dd>
                  </div>
                  <div className="hl-stat-cell">
                    <dt className="hl-stat-label">Boundaries</dt>
                    <dd className="hl-stat-value">
                      {inningsStats.boundaries}
                      <span className="hl-stat-sub">
                        ({inningsStats.fours}×4, {inningsStats.sixes}×6)
                      </span>
                    </dd>
                  </div>
                  <div className="hl-stat-cell">
                    <dt className="hl-stat-label">Extras</dt>
                    <dd className="hl-stat-value">{inningsStats.extras}</dd>
                  </div>
                  <div className="hl-stat-cell">
                    <dt className="hl-stat-label">Dot Balls</dt>
                    <dd className="hl-stat-value">{inningsStats.dotBalls}</dd>
                  </div>
                  <div className="hl-stat-cell">
                    <dt className="hl-stat-label">Wickets</dt>
                    <dd className="hl-stat-value">{inningsStats.wickets}</dd>
                  </div>
                </dl>
              )}
            </section>

            {/* Three Key Moments */}
            <section className="hl-moments-section" aria-label="Three Key Moments">
              <h2 className="hl-moments-heading">Three Key Moments</h2>
              <div className="hl-moments-grid">
                {displayHighlights.map((hl, idx) => (
                  <HighlightCard key={`${hl.title}-${idx}`} highlight={hl} index={idx} />
                ))}
              </div>
            </section>

            {/* Task 4 & 5: Over-by-over bar chart + Top performers */}
            {selectedBalls.length > 0 && (
              <div className="hl-analytics-grid">
                {inningsStats.overBars.length > 0 && (
                  <section
                    className="hl-panel-card"
                    aria-label="Over-by-over runs breakdown"
                  >
                    <div className="hl-panel-head">
                      <h2 className="hl-panel-title">Over-by-Over Runs</h2>
                      <span className="hl-chart-legend">
                        <span className="hl-chart-legend-dot" aria-hidden="true" />
                        <span>Red = wicket over</span>
                      </span>
                    </div>
                    <div
                      className="hl-bar-chart"
                      role="img"
                      aria-label={`Over-by-over runs: ${inningsStats.overBars
                        .map(
                          (o) =>
                            `Over ${o.overNumber}: ${o.runs} runs${o.wickets ? `, ${o.wickets} wicket${o.wickets === 1 ? "" : "s"}` : ""}`,
                        )
                        .join("; ")}`}
                    >
                      {inningsStats.overBars.map((ov) => {
                        const pct = Math.max(
                          8,
                          Math.round((ov.runs / inningsStats.maxOverRuns) * 100),
                        );
                        const barLabel = `Over ${ov.overNumber}: ${ov.runs} run${ov.runs === 1 ? "" : "s"}${ov.wickets > 0 ? `, ${ov.wickets} wicket${ov.wickets === 1 ? "" : "s"}` : ""}`;
                        return (
                          <div
                            key={ov.overNumber}
                            className="hl-bar-col"
                            aria-label={barLabel}
                            title={barLabel}
                          >
                            <span className="hl-bar-val">
                              {ov.runs}
                              {ov.wickets > 0 && (
                                <span className="hl-bar-wkt" title={`${ov.wickets} wicket`}>
                                  ·{ov.wickets}W
                                </span>
                              )}
                            </span>
                            <div className="hl-bar-track">
                              <div
                                className={`hl-bar-fill ${ov.wickets > 0 ? "has-wkt" : ""}`}
                                style={{ height: `${pct}%` }}
                              />
                            </div>
                            <span className="hl-bar-ov">Ov {ov.overNumber}</span>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {(topBatters.length > 0 || topBowlers.length > 0) && (
                  <section className="hl-panel-card" aria-label="Top Performers">
                    <h2 className="hl-panel-title">Top Performers</h2>
                    <div className="hl-perf-cols">
                      {topBatters.length > 0 && (
                        <div className="hl-perf-group">
                          <h3 className="hl-perf-sub">Batting ({selectedInnings === 1 ? teamA : teamB})</h3>
                          <ul className="hl-perf-list">
                            {topBatters.map((b) => (
                              <li key={b.batter} className="hl-perf-row">
                                <span className="hl-perf-name">{b.batter}</span>
                                <span className="hl-perf-stat">
                                  <strong>{b.runs}</strong> ({b.balls})
                                </span>
                              </li>
                            ))}
                            <li className="hl-perf-row hl-perf-row--extras">
                              <span className="hl-perf-name">Extras</span>
                              <span className="hl-perf-stat">
                                <strong>{selectedScorecard.extras.total}</strong>
                                {selectedScorecard.extras.total > 0 &&
                                  ` (${selectedScorecard.extras.wides}wd, ${selectedScorecard.extras.noballs}nb)`}
                              </span>
                            </li>
                          </ul>
                        </div>
                      )}
                      {topBowlers.length > 0 && (
                        <div className="hl-perf-group">
                          <h3 className="hl-perf-sub">Bowling ({selectedInnings === 1 ? teamB : teamA})</h3>
                          <ul className="hl-perf-list">
                            {topBowlers.map((bw) => (
                              <li key={bw.bowler} className="hl-perf-row">
                                <span className="hl-perf-name">{bw.bowler}</span>
                                <span className="hl-perf-stat">
                                  <strong>{bw.wickets}-{bw.runs}</strong> ({bw.overs})
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </section>
                )}
              </div>
            )}
          </>
        )}

      </main>
    </div>
  );
}
