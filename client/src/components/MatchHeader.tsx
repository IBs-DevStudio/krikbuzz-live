import { useMemo, useRef } from "react";
import type { KeyboardEvent } from "react";
import { getBallVisual, getInitials, getThisOverBalls } from "../lib/cricket";
import { BrandEmblem } from "./CricketGraphics";
import type { LiveScore } from "../hooks/useMatchLive";
import type { AuthUser, BallEvent, ConnectionStatus, FlashEvent, TabId } from "../types";

type MatchHeaderProps = {
  teamA: string;
  teamB: string;
  score: LiveScore | null;
  balls: BallEvent[];
  status: ConnectionStatus;
  scoreTick: number;
  latestBallSeq: number | null;
  flash: FlashEvent | null;
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  mobileScoreSubTab?: "stats" | "squads";
  onMobileScoreSubTabChange?: (sub: "stats" | "squads") => void;
  showTabs: boolean;
  user: AuthUser | null;
  onOpenAuth: () => void;
  onGoHome?: () => void;
};

const TABS: { id: TabId; label: string }[] = [
  { id: "feed", label: "Feed" },
  { id: "scorecard", label: "Scorecard" },
  { id: "predict", label: "Predict" },
  { id: "ask", label: "Ask" },
];

const MAX_INNINGS_LEGAL = 30; // 5-over innings

function MomentumSparkline({
  overRuns,
  accent,
}: {
  overRuns: { over: number; runs: number }[];
  accent: string;
}) {
  if (overRuns.length === 0) return null;

  const width = 148;
  const height = 38;
  const padX = 12;
  const padY = 7;
  const maxVal = Math.max(12, ...overRuns.map((d) => d.runs));
  const stepX =
    overRuns.length === 1 ? 0 : (width - padX * 2) / (overRuns.length - 1);

  const pts = overRuns.map((d, i) => ({
    ...d,
    x: overRuns.length === 1 ? width / 2 : padX + i * stepX,
    y: padY + (1 - d.runs / maxVal) * (height - padY * 2),
  }));

  const linePath = pts
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  const areaPath =
    pts.length > 1
      ? `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${height - padY} L ${pts[0].x.toFixed(1)} ${height - padY} Z`
      : "";

  return (
    <div className="sparkline-box" aria-label={`Momentum: ${overRuns.map((d) => `Over ${d.over + 1}: ${d.runs} runs`).join(", ")}`}>
      <span className="sparkline-label">Momentum</span>
      <svg
        className="sparkline-svg"
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        fill="none"
        role="img"
        aria-hidden="true"
      >
        {areaPath && <path d={areaPath} fill={accent} fillOpacity="0.18" />}
        {pts.length > 1 && (
          <path
            d={linePath}
            stroke={accent}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {pts.map((p) => (
          <g key={p.over}>
            <circle cx={p.x} cy={p.y} r="3.2" fill={accent} stroke="#111" strokeWidth="0.9" />
            <title>Over {p.over + 1}: {p.runs} runs</title>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function MatchHeader({
  teamA,
  teamB,
  score,
  balls,
  status,
  scoreTick,
  latestBallSeq,
  flash,
  activeTab,
  onTabChange,
  mobileScoreSubTab = "stats",
  onMobileScoreSubTabChange,
  showTabs,
  user,
  onOpenAuth,
  onGoHome,
}: MatchHeaderProps) {
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let nextIndex: number | null = null;
    if (e.key === "ArrowRight") nextIndex = (index + 1) % TABS.length;
    else if (e.key === "ArrowLeft") nextIndex = (index - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") nextIndex = 0;
    else if (e.key === "End") nextIndex = TABS.length - 1;

    if (nextIndex !== null) {
      e.preventDefault();
      const target = TABS[nextIndex];
      onTabChange(target.id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  const thisOver = score
    ? getThisOverBalls(balls, score.round, score.innings)
    : { overIndex: null, balls: [] };

  // Runs per over for last 5 overs of the current innings (momentum sparkline)
  const overRuns = useMemo(() => {
    if (!score) return [];
    const map = new Map<number, number>();
    for (const b of balls) {
      if (b.round === score.round && b.innings === score.innings) {
        map.set(b.over, (map.get(b.over) ?? 0) + b.runs + b.extraRuns);
      }
    }
    return [...map.entries()]
      .sort((a, b) => a[0] - b[0])
      .slice(-5)
      .map(([over, runs]) => ({ over, runs }));
  }, [balls, score]);

  // Chase math (innings 2 only) strictly derived when complete Inn 1 data exists
  const chaseLine = useMemo(() => {
    if (!score || score.innings !== 2) return null;
    const inn1 = balls
      .filter((b) => b.round === score.round && b.innings === 1)
      .sort((a, b) => a.seq - b.seq);
    if (inn1.length === 0) return null;
    if (inn1[0].over !== 0 || inn1[0].ball !== 1) return null;
    const legal1 = inn1.filter((b) => b.legal).length;
    const wkts1 = inn1.filter((b) => b.wicket).length;
    if (legal1 < MAX_INNINGS_LEGAL && wkts1 < 10) return null;
    const inn1Runs = inn1.reduce((n, b) => n + b.runs + b.extraRuns, 0);
    const target = inn1Runs + 1;
    const need = target - score.runs;
    const ballsLeft = Math.max(0, MAX_INNINGS_LEGAL - score.legal);
    if (need <= 0) return `Target ${target} · Reached!`;
    if (ballsLeft <= 0) return `Target ${target} · Innings complete`;
    return `Need ${need} off ${ballsLeft} · Target ${target}`;
  }, [balls, score]);

  const statusLabel =
    status === "live" ? "Live" : status === "connecting" ? "Connecting" : "Reconnecting";

  const isBattingA = score ? score.innings === 1 : true;
  const isBattingB = score ? score.innings === 2 : false;
  const battingAccent = isBattingA ? "#5EF29E" : "#B79CFF";

  const cardFlashClass =
    flash?.kind === "wicket"
      ? isBattingA
        ? "score-card-flash-wicket-a"
        : "score-card-flash-wicket-b"
      : flash?.kind === "six"
        ? "score-card-flash-six"
        : flash?.kind === "four"
          ? "score-card-flash-four"
          : "";

  const authButton = (
    <button
      type="button"
      className="auth-chip-btn"
      onClick={onOpenAuth}
      aria-label={user ? `Account: ${user.name}` : "Log in or sign up"}
    >
      {user ? (
        <>
          <span className="auth-chip-avatar" aria-hidden="true">
            {getInitials(user.name)}
          </span>
          <span className="auth-chip-text">{user.name.split(" ")[0]}</span>
        </>
      ) : (
        <span className="auth-chip-text">Log in</span>
      )}
    </button>
  );

  const handleBottomNav = (target: "stats" | "squads" | "feed" | "predict" | "ask") => {
    if (target === "stats") {
      onMobileScoreSubTabChange?.("stats");
      onTabChange("scorecard");
    } else if (target === "squads") {
      onMobileScoreSubTabChange?.("squads");
      onTabChange("scorecard");
    } else {
      onTabChange(target);
    }
    const el = document.querySelector(".main-content");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <>
      {/* Full match header in normal flow (scrolls away cleanly on phones) */}
      <header id="match-top" className="hero-shell">
        <div className="hero-card-outer">
          <div
            key={flash ? `flash-${flash.id}` : "steady"}
            className={`purple-match-card ${cardFlashClass}`}
          >
            {/* Top row: Live badge | Centered Title & Round | Log in */}
            <div className="pmc-top-row">
              <div className="pmc-top-left">
                <span
                  className={`status-pill status-${status}`}
                  role="status"
                  aria-live="polite"
                >
                  <span className="status-dot" aria-hidden="true" />
                  {statusLabel}
                </span>
              </div>

              <div className="pmc-title-center">
                {onGoHome ? (
                  <a
                    href="/"
                    className="pmc-brand-link"
                    onClick={(e) => {
                      e.preventDefault();
                      onGoHome();
                    }}
                    aria-label="Back to Krikbuzz home"
                  >
                    <BrandEmblem />
                  </a>
                ) : (
                  <div className="pmc-brand-line">
                    <BrandEmblem />
                  </div>
                )}
                {score && (
                  <span className="pmc-subtitle">
                    Round {score.round} · Innings {score.innings}
                  </span>
                )}
              </div>

              <div className="pmc-top-right">{authButton}</div>
            </div>

            {/* Symmetrical scoreboard row with hero numeric hierarchy */}
            <div className="scoreboard-row">
              <div className={`team-col team-col-a ${isBattingA ? "is-batting" : "is-bowling"}`}>
                <div
                  className={`team-circle team-a-circle ${isBattingA ? "is-batting" : ""}`}
                  aria-hidden="true"
                >
                  {getInitials(teamA || "Team A")}
                </div>
                <div className="team-text-wrap">
                  <span className="team-name">{teamA || "—"}</span>
                  <span className={`team-role ${isBattingA ? "role-batting role-batting-a" : ""}`}>
                    {isBattingA ? (
                      <>
                        <span className="role-dot dot-a" aria-hidden="true" />
                        Batting
                      </>
                    ) : (
                      "Bowling"
                    )}
                  </span>
                </div>
              </div>

              <div className="score-center" aria-label="Current match score">
                {score ? (
                  <>
                    <div
                      key={`score-${scoreTick}`}
                      className={`score-main score-hero ${scoreTick > 0 ? "score-tick" : ""}`}
                    >
                      <span className="score-runs">{score.runs}</span>
                      <span className="score-sep">/</span>
                      <span className="score-wkts">{score.wickets}</span>
                    </div>
                    <div className="score-pill-meta">
                      <span>{score.overs} ov</span>
                      <span className="meta-dot" aria-hidden="true">
                        ·
                      </span>
                      <span>CRR {score.runRate.toFixed(2)}</span>
                    </div>
                    {chaseLine && (
                      <div className="chase-math-pill">{chaseLine}</div>
                    )}
                  </>
                ) : (
                  <div className="score-main score-placeholder">—/—</div>
                )}
              </div>

              <div className={`team-col team-col-b ${isBattingB ? "is-batting" : "is-bowling"}`}>
                <div
                  className={`team-circle team-b-circle ${isBattingB ? "is-batting" : ""}`}
                  aria-hidden="true"
                >
                  {getInitials(teamB || "Team B")}
                </div>
                <div className="team-text-wrap">
                  <span className="team-name">{teamB || "—"}</span>
                  <span className={`team-role ${isBattingB ? "role-batting role-batting-b" : ""}`}>
                    {isBattingB ? (
                      <>
                        <span className="role-dot dot-b" aria-hidden="true" />
                        Batting
                      </>
                    ) : (
                      "Bowling"
                    )}
                  </span>
                </div>
              </div>
            </div>

            {/* Wrapping This Over strip + inline Momentum Sparkline */}
            <div className="this-over-row" aria-label="This over deliveries and momentum">
              <div className="this-over-group">
                <span className="this-over-label">
                  {thisOver.overIndex !== null ? `Over ${thisOver.overIndex + 1}` : "This over"}
                </span>
                <div className="this-over-balls">
                  {thisOver.balls.length === 0 ? (
                    <span className="this-over-empty">Waiting for delivery</span>
                  ) : (
                    thisOver.balls.map((ball) => {
                      const visual = getBallVisual(ball);
                      const isLatest = ball.seq === latestBallSeq;
                      const animClass = isLatest
                        ? visual.kind === "wicket"
                          ? "ball-burst-wicket"
                          : visual.kind === "six"
                            ? "ball-burst-six"
                            : visual.kind === "four"
                              ? "ball-glow-pop"
                              : "ball-pop"
                        : "";
                      return (
                        <span
                          key={ball.seq}
                          className={`ball-circle ball-${visual.kind} ${animClass}`}
                          aria-label={visual.ariaLabel}
                          title={`Over ${ball.over + 1}.${ball.ball}: ${visual.ariaLabel}`}
                        >
                          {visual.label}
                        </span>
                      );
                    })
                  )}
                </div>
              </div>

              {overRuns.length > 0 && (
                <MomentumSparkline overRuns={overRuns} accent={battingAccent} />
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Small screens: compact pinned score bar while scrolling */}
      {showTabs && (
        <div className="mobile-sticky-nav">
          <div className="mobile-sticky-inner">
            <div className="compact-score-bar" aria-label="Compact live score">
              <div className="compact-score-left">
                <span className={`compact-live-dot dot-${status}`} aria-hidden="true" />
                <span className="compact-matchup">
                  {getInitials(teamA || "A")} v {getInitials(teamB || "B")}
                </span>
              </div>
              {score ? (
                <div className="compact-score-center">
                  <strong className="compact-runs">
                    {score.runs}/{score.wickets}
                  </strong>
                  <span className="compact-overs">({score.overs} ov)</span>
                </div>
              ) : (
                <span className="compact-overs">—/—</span>
              )}
              <div className="compact-score-right">
                <span className="compact-status-text">{statusLabel}</span>
              </div>
            </div>

            <nav className="pill-tabs-bar" role="tablist" aria-label="Match sections">
              {TABS.map((tab, index) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    ref={(el) => {
                      tabRefs.current[index] = el;
                    }}
                    id={`tab-${tab.id}`}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-controls={`panel-${tab.id}`}
                    tabIndex={isActive ? 0 : -1}
                    className={`pill-tab-btn ${isActive ? "is-active" : ""}`}
                    onClick={() => onTabChange(tab.id)}
                    onKeyDown={(e) => handleTabKeyDown(e, index)}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* Mobile sticky bottom navigation bar (scroll/section switching only) */}
      {showTabs && (
        <nav className="mobile-bottom-bar" aria-label="Quick navigation">
          <button
            type="button"
            className={`mb-btn ${activeTab === "scorecard" && mobileScoreSubTab !== "squads" ? "is-active" : ""}`}
            onClick={() => handleBottomNav("stats")}
            aria-current={activeTab === "scorecard" && mobileScoreSubTab !== "squads" ? "page" : undefined}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 20V10" />
              <path d="M12 20V4" />
              <path d="M6 20v-6" />
            </svg>
            <span>Stats</span>
          </button>
          <button
            type="button"
            className={`mb-btn ${activeTab === "scorecard" && mobileScoreSubTab === "squads" ? "is-active" : ""}`}
            onClick={() => handleBottomNav("squads")}
            aria-current={activeTab === "scorecard" && mobileScoreSubTab === "squads" ? "page" : undefined}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="3.5" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.5a3.5 3.5 0 0 1 0 6.8" />
            </svg>
            <span>Squad Info</span>
          </button>
          <button
            type="button"
            className={`mb-btn ${activeTab === "feed" ? "is-active" : ""}`}
            onClick={() => handleBottomNav("feed")}
            aria-current={activeTab === "feed" ? "page" : undefined}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <span>Feed</span>
          </button>
          <button
            type="button"
            className={`mb-btn ${activeTab === "predict" ? "is-active" : ""}`}
            onClick={() => handleBottomNav("predict")}
            aria-current={activeTab === "predict" ? "page" : undefined}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M12 3l2.4 5.2L20 9l-4 4 .9 5.6L12 15.8 7.1 18.6 8 13 4 9l5.6-.8L12 3z"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            </svg>
            <span>Predict</span>
          </button>
          <button
            type="button"
            className={`mb-btn ${activeTab === "ask" ? "is-active" : ""}`}
            onClick={() => handleBottomNav("ask")}
            aria-current={activeTab === "ask" ? "page" : undefined}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
            </svg>
            <span>Ask</span>
          </button>
        </nav>
      )}
    </>
  );
}
