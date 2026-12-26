import { useEffect, useMemo, useRef, useState } from "react";
import { getBallCommentary, getBallVisual } from "../lib/cricket";
import { AskSparkleIcon, FlashEventIcon } from "./CricketGraphics";
import type { BallEvent, FlashEvent } from "../types";
import "./FeedTab.css";

type FeedTabProps = {
  balls: BallEvent[];
  latestBallSeq: number | null;
  flash: FlashEvent | null;
  asPanel?: boolean;
};

type OverGroup = {
  key: string;
  round: number;
  innings: number;
  over: number;
  bowler: string;
  runs: number;
  wickets: number;
  completedNow: boolean;
  balls: BallEvent[];
};

export function FeedTab({ balls, latestBallSeq, flash, asPanel = true }: FeedTabProps) {
  const [collapsedOvers, setCollapsedOvers] = useState<Record<string, boolean>>({});
  const [showJumpBtn, setShowJumpBtn] = useState(false);
  const [justEnhancedSeqs, setJustEnhancedSeqs] = useState<Set<number>>(new Set());
  const [pendingAiDelivery, setPendingAiDelivery] = useState<{
    seq: number;
    round: number;
    innings: number;
  } | null>(null);
  const feedTopRef = useRef<HTMLDivElement | null>(null);
  const prevLatestRef = useRef<number | null>(latestBallSeq);
  const prevSourceMapRef = useRef<Map<number, "template" | "ai">>(new Map());
  const initializedSourcesRef = useRef(false);
  const enhanceTimersRef = useRef<number[]>([]);
  const pendingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      for (const id of enhanceTimersRef.current) {
        window.clearTimeout(id);
      }
      enhanceTimersRef.current = [];
      if (pendingTimerRef.current !== null) {
        window.clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (balls.length === 0) return;

    if (!initializedSourcesRef.current) {
      for (const b of balls) {
        prevSourceMapRef.current.set(
          b.seq,
          b.commentarySource === "ai" ? "ai" : "template",
        );
      }
      initializedSourcesRef.current = true;
      return;
    }

    const latest = balls[balls.length - 1];
    const newlyEnhanced: number[] = [];
    let newPendingEligible: { seq: number; round: number; innings: number } | null = null;

    for (const b of balls) {
      const nextSource: "template" | "ai" =
        b.commentarySource === "ai" ? "ai" : "template";
      const prevSource = prevSourceMapRef.current.get(b.seq);
      if (prevSource === undefined) {
        const isEligible =
          b.wicket || (b.legal && b.extra === null && (b.runs === 4 || b.runs === 6));
        if (
          isEligible &&
          nextSource !== "ai" &&
          b.round === latest.round &&
          b.innings === latest.innings
        ) {
          newPendingEligible = { seq: b.seq, round: b.round, innings: b.innings };
        }
      } else if (prevSource === "template" && nextSource === "ai") {
        newlyEnhanced.push(b.seq);
      }
      prevSourceMapRef.current.set(b.seq, nextSource);
    }

    if (newPendingEligible) {
      setPendingAiDelivery(newPendingEligible);
      if (pendingTimerRef.current !== null) {
        window.clearTimeout(pendingTimerRef.current);
      }
      pendingTimerRef.current = window.setTimeout(() => {
        setPendingAiDelivery(null);
        pendingTimerRef.current = null;
      }, 15_000);
    } else if (pendingAiDelivery) {
      const tracked = balls.find((b) => b.seq === pendingAiDelivery.seq);
      const roundChanged =
        pendingAiDelivery.round !== latest.round ||
        pendingAiDelivery.innings !== latest.innings;
      if (roundChanged || tracked?.commentarySource === "ai") {
        setPendingAiDelivery(null);
        if (pendingTimerRef.current !== null) {
          window.clearTimeout(pendingTimerRef.current);
          pendingTimerRef.current = null;
        }
      }
    }

    if (newlyEnhanced.length > 0) {
      setJustEnhancedSeqs((prev) => {
        const next = new Set(prev);
        for (const seq of newlyEnhanced) next.add(seq);
        return next;
      });
      const timerId = window.setTimeout(() => {
        setJustEnhancedSeqs((prev) => {
          const next = new Set(prev);
          for (const seq of newlyEnhanced) next.delete(seq);
          return next;
        });
      }, 450);
      enhanceTimersRef.current.push(timerId);
    }
  }, [balls]);

  const hasAiCommentary = useMemo(
    () => balls.some((b) => b.commentarySource === "ai"),
    [balls],
  );

  const latestBallInFeed = balls.length > 0 ? balls[balls.length - 1] : null;
  const currentRound = latestBallInFeed?.round;
  const currentInnings = latestBallInFeed?.innings;

  const latestAiBall = useMemo(() => {
    if (currentRound === undefined || currentInnings === undefined) return null;
    for (let i = balls.length - 1; i >= 0; i--) {
      const b = balls[i];
      if (
        b.round === currentRound &&
        b.innings === currentInnings &&
        b.commentarySource === "ai" &&
        b.commentary?.trim()
      ) {
        return b;
      }
    }
    return null;
  }, [balls, currentRound, currentInnings]);

  const showPendingAi =
    pendingAiDelivery !== null &&
    pendingAiDelivery.round === currentRound &&
    pendingAiDelivery.innings === currentInnings;

  useEffect(() => {
    const onScroll = () => {
      if (!feedTopRef.current) return;
      const top = feedTopRef.current.getBoundingClientRect().top;
      if (top >= 40) setShowJumpBtn(false);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (latestBallSeq === null || latestBallSeq === prevLatestRef.current) return;
    prevLatestRef.current = latestBallSeq;
    if (!feedTopRef.current) return;
    const top = feedTopRef.current.getBoundingClientRect().top;
    if (top < -120) {
      setShowJumpBtn(true);
    }
  }, [latestBallSeq]);

  const jumpToLatest = () => {
    setShowJumpBtn(false);
    if (!feedTopRef.current) return;
    const navH =
      (document.querySelector(".mc-navbar")?.getBoundingClientRect().height ?? 0) +
      (document.querySelector(".compact-sticky-bar")?.getBoundingClientRect().height ?? 0);
    const y = Math.max(0, feedTopRef.current.getBoundingClientRect().top + window.scrollY - navH - 12);
    window.scrollTo({ top: y, behavior: "smooth" });
  };

  const toggleOver = (key: string) => {
    setCollapsedOvers((prev) => ({ ...prev, [key]: !prev[key] }));
  };
  const groups = useMemo<OverGroup[]>(() => {
    const map = new Map<string, OverGroup>();
    const descending = [...balls].sort((a, b) => b.seq - a.seq);

    for (const ball of descending) {
      const key = `${ball.round}-${ball.innings}-${ball.over}`;
      let g = map.get(key);
      if (!g) {
        g = {
          key,
          round: ball.round,
          innings: ball.innings,
          over: ball.over,
          bowler: ball.bowler,
          runs: 0,
          wickets: 0,
          completedNow: false,
          balls: [],
        };
        map.set(key, g);
      }
      g.balls.push(ball);
      g.runs += ball.runs + ball.extraRuns;
      if (ball.wicket) g.wickets += 1;
      if (ball.seq === latestBallSeq && ball.legal && ball.ball === 6) {
        g.completedNow = true;
      }
    }

    return [...map.values()];
  }, [balls, latestBallSeq]);

  const latestBall = useMemo(() => {
    if (latestBallSeq === null) return null;
    return balls.find((b) => b.seq === latestBallSeq) ?? null;
  }, [balls, latestBallSeq]);

  return (
    <section
      id={asPanel ? "panel-feed" : undefined}
      role={asPanel ? "tabpanel" : undefined}
      aria-labelledby={asPanel ? "tab-feed" : undefined}
      aria-label={asPanel ? undefined : "Live ball-by-ball feed"}
      className="tab-panel"
    >
      {/* Screen-reader live feed announcement region */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {latestBall
          ? `Over ${latestBall.over + 1}.${latestBall.ball}: ${getBallCommentary(latestBall)}`
          : ""}
      </div>

      {flash && (
        <div
          key={flash.id}
          className={`event-flash flash-${flash.kind}`}
          role="status"
          aria-live="assertive"
        >
          <FlashEventIcon kind={flash.kind} />
          <span className="event-flash-badge">{flash.label}</span>
          <span className="event-flash-detail">{flash.detail}</span>
        </div>
      )}

      {asPanel && balls.length > 0 && (
        <div className="feed-header-bar feed-header-bar--mobile">
          <div className="feed-header-left">
            <h2 className="section-heading">Live Ball-by-Ball</h2>
          </div>
          <div className="feed-header-right">
            {hasAiCommentary && (
              <span
                className="feed-ai-pill"
                title="AI commentary generated from verified match data."
                aria-label="AI commentary generated from verified match data."
              >
                <AskSparkleIcon size={12} />
                <span className="feed-ai-pill-full">AI Enhanced</span>
                <span className="feed-ai-pill-short">AI</span>
              </span>
            )}
            <span className="feed-header-pill">
              <span className="feed-header-dot" aria-hidden="true" />
              {balls.length} {balls.length === 1 ? "ball" : "balls"}
            </span>
          </div>
        </div>
      )}

      {(latestAiBall || showPendingAi) && (
        <div
          className="latest-ai-strip"
          role="region"
          aria-label="Latest AI commentary"
        >
          <div className="latest-ai-strip-head">
            <span className="latest-ai-strip-badge">
              <AskSparkleIcon size={12} />
              <span>AI Spotlight</span>
            </span>
            {showPendingAi ? (
              <span className="latest-ai-pending" role="status">
                <span className="latest-ai-sparkle-pulse" aria-hidden="true">
                  <AskSparkleIcon size={11} />
                </span>
                <span>Generating commentary...</span>
              </span>
            ) : latestAiBall ? (
              <span className="latest-ai-strip-meta">
                {latestAiBall.over}.{latestAiBall.ball} · Inn {latestAiBall.innings}
              </span>
            ) : null}
          </div>
          {latestAiBall && (
            <p className="latest-ai-strip-text">{latestAiBall.commentary}</p>
          )}
        </div>
      )}

      {groups.length === 0 ? (
        <div className="card empty-card">
          <div className="empty-anim-wrap" aria-hidden="true">
            <svg width="58" height="44" viewBox="0 0 58 44" fill="none">
              <rect x="6" y="34" width="46" height="4" rx="2" fill="#ECEBF2" />
              <rect x="20" y="10" width="3" height="26" rx="1.5" fill="#C6C2DC" />
              <rect x="27.5" y="10" width="3" height="26" rx="1.5" fill="#C6C2DC" />
              <rect x="35" y="10" width="3" height="26" rx="1.5" fill="#C6C2DC" />
              <circle className="empty-ball-pulse" cx="46" cy="20" r="6" fill="#35209A" />
              <path
                className="empty-ball-pulse"
                d="M42.5 16.5L49.5 23.5"
                stroke="#FFFFFF"
                strokeWidth="1.2"
                strokeDasharray="1.8 1.8"
              />
            </svg>
          </div>
          <div className="empty-title">No balls yet — the match is about to begin</div>
          <p className="empty-copy">
            Deliveries will slide in here live as soon as the first ball is bowled.
          </p>
        </div>
      ) : (
        <div className="feed-stack" ref={feedTopRef}>
          {showJumpBtn && (
            <button
              type="button"
              className="feed-jump-btn"
              onClick={jumpToLatest}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 19V5M5 12l7-7 7 7" />
              </svg>
              <span>New ball · Jump to latest</span>
            </button>
          )}
          {groups.map((group, groupIdx) => {
            const teamClass = group.innings === 1 ? "over-team-a" : "over-team-b";
            const isCollapsed = groupIdx > 0 && Boolean(collapsedOvers[group.key]);
            return (
              <div key={group.key} className={`card over-card ${teamClass}`}>
                <button
                  type="button"
                  key={group.completedNow ? `${group.key}-done` : group.key}
                  className={`over-card-header over-card-header-btn ${group.completedNow ? "over-header-complete" : ""}`}
                  aria-expanded={!isCollapsed}
                  disabled={groupIdx === 0}
                  onClick={() => toggleOver(group.key)}
                >
                  <div className="over-card-title">
                    <span className={`over-pill ${teamClass}`}>Over {group.over + 1}</span>
                    <span className="over-card-meta">
                      Rd {group.round} · Inn {group.innings} · {group.bowler}
                    </span>
                  </div>
                  <div className="over-summary-chips">
                    <span className="summary-chip chip-runs">
                      {group.runs} run{group.runs === 1 ? "" : "s"}
                    </span>
                    {group.wickets > 0 && (
                      <span className="summary-chip chip-wkt">
                        {group.wickets} wkt
                      </span>
                    )}
                    {groupIdx > 0 && (
                      <svg
                        className={`over-chevron ${isCollapsed ? "is-collapsed" : ""}`}
                        width="14"
                        height="14"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <polyline points="6 9 12 15 18 9" />
                      </svg>
                    )}
                  </div>
                </button>

                {!isCollapsed && (
                  <ul className="ball-list">
                  {group.balls.map((ball) => {
                    const visual = getBallVisual(ball);
                    const isLatest = ball.seq === latestBallSeq;
                    const rowHighlight = isLatest
                      ? visual.kind === "wicket"
                        ? "row-flash-wicket"
                        : visual.kind === "six"
                          ? "row-flash-six"
                          : visual.kind === "four"
                            ? "row-flash-four"
                            : "row-slide-in"
                      : "";

                    const badgeAnim = isLatest
                      ? visual.kind === "wicket"
                        ? "ball-burst-wicket"
                        : visual.kind === "six"
                          ? "ball-burst-six"
                          : visual.kind === "four"
                            ? "ball-glow-pop"
                            : ""
                      : "";

                    const isAi = ball.commentarySource === "ai";
                    const isAiEntering = isAi && justEnhancedSeqs.has(ball.seq);

                    return (
                      <li
                        key={ball.seq}
                        className={`ball-row ${isAi ? "ball-row--ai" : ""} ${isAiEntering ? "ball-row--ai-entering" : ""} ${rowHighlight}`}
                      >
                        <div className="ball-row-left">
                          <span className="ball-over-num">
                            {ball.over}.{ball.ball}
                          </span>
                          <span
                            className={`ball-badge ball-${visual.kind} ${badgeAnim}`}
                            aria-label={visual.ariaLabel}
                          >
                            {visual.label}
                          </span>
                        </div>
                        <div className="ball-row-body">
                          <div className="ball-commentary-wrap">
                            <p
                              className={`ball-commentary ${isAiEntering ? "ball-commentary--ai-fade" : ""}`}
                            >
                              {getBallCommentary(ball)}
                            </p>
                            {isAi && (
                              <span
                                className={`ball-ai-badge ${isAiEntering ? "ball-ai-badge--pop" : ""}`}
                                title="AI commentary generated from verified match data."
                                aria-label="AI commentary generated from verified match data."
                              >
                                <AskSparkleIcon size={11} />
                                <span>AI</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
