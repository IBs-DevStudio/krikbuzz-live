import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { fetchLeaderboard } from "../lib/api";
import {
  formatOvers,
  getBallCommentary,
  getBallVisual,
  getInitials,
  getThisOverBalls,
} from "../lib/cricket";
import {
  BrandEmblem,
  FlashEventIcon,
  NavHomeIcon,
  NavLiveFeedIcon,
  NavSparkleIcon,
} from "./CricketGraphics";
import type { LiveScore } from "../hooks/useMatchLive";
import type {
  AuthUser,
  BallEvent,
  ConnectionStatus,
  LeaderboardEntry,
} from "../types";

type LandingPageProps = {
  matchId: string;
  loading: boolean;
  error: string | null;
  retry: () => void;
  teamA: string;
  teamB: string;
  score: LiveScore | null;
  balls: BallEvent[];
  status: ConnectionStatus;
  completedOverCount: number;
  user: AuthUser | null;
  onOpenLogin: () => void;
  onWatchLive: () => void;
  onOpenScorecard: () => void;
  onOpenHighlights: () => void;
  onPlayPredictions: () => void;
};

type CardMode = "score" | "predictions";

function getTimezoneLabel(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const offsetMin = -new Date().getTimezoneOffset();
    const sign = offsetMin >= 0 ? "+" : "-";
    const absH = Math.floor(Math.abs(offsetMin) / 60);
    const absM = Math.abs(offsetMin) % 60;
    return `${tz} (UTC${sign}${String(absH).padStart(2, "0")}:${String(absM).padStart(2, "0")})`;
  } catch {
    return "Local time";
  }
}

function FeatureIcon({ kind }: { kind: "live" | "reconnect" | "predict" }) {
  if (kind === "live") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="4" fill="currentColor" />
        <path
          d="M6.34 17.66a8 8 0 0 1 0-11.32M17.66 6.34a8 8 0 0 1 0 11.32"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (kind === "reconnect") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M21 12a9 9 0 0 1-15.36 6.36L3 16"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M3 12a9 9 0 0 1 15.36-6.36L21 8"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path d="M21 3v5h-5M3 21v-5h5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3l2.4 5.2L20 9l-4 4 .9 5.6L12 15.8 7.1 18.6 8 13 4 9l5.6-.8L12 3z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function LandingPage({
  matchId,
  loading,
  error,
  retry,
  teamA,
  teamB,
  score,
  balls,
  status,
  completedOverCount,
  user,
  onOpenLogin,
  onWatchLive,
  onOpenScorecard,
  onOpenHighlights,
  onPlayPredictions,
}: LandingPageProps) {
  const [cardMode, setCardMode] = useState<CardMode>("score");
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [lbLoading, setLbLoading] = useState(true);
  const [lbError, setLbError] = useState<string | null>(null);
  const toggleRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Motion & UI-only state
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [jsMotion, setJsMotion] = useState(false);
  const [scorePulse, setScorePulse] = useState<{ key: number; kind: "run" | "wicket" } | null>(null);
  const [newBallSeq, setNewBallSeq] = useState<number | null>(null);
  const [tickerPaused, setTickerPaused] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [seenAlertSeq, setSeenAlertSeq] = useState(0);

  const shellRef = useRef<HTMLDivElement | null>(null);
  const alertsWrapRef = useRef<HTMLDivElement | null>(null);
  const burgerRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLElement | null>(null);
  const prevScoreRef = useRef<{ runs: number; wickets: number; round: number; innings: number } | null>(null);
  const prevMaxSeqRef = useRef<number>(0);

  const loadLb = useCallback(
    async (signal?: AbortSignal) => {
      setLbLoading(true);
      setLbError(null);
      try {
        const rows = await fetchLeaderboard(matchId, signal);
        setLeaderboard(rows.slice(0, 5));
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setLbError(err instanceof Error ? err.message : "Could not load leaderboard.");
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

  // Navbar scroll shadow listener
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Mobile hamburger Escape + focus management
  useEffect(() => {
    if (!menuOpen) return;
    const focusTimer = window.setTimeout(() => {
      drawerRef.current?.focus();
    }, 30);
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        burgerRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  // Scroll reveal via IntersectionObserver (reveal once; content stays visible if JS is disabled)
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    setJsMotion(true);
    const targets = [...shell.querySelectorAll<HTMLElement>("[data-reveal]")];
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.1, rootMargin: "0px 0px -28px 0px" },
    );
    for (const el of targets) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Detect live score ticks (run increase = green flash, wicket = red flash)
  useEffect(() => {
    if (!score) return;
    const prev = prevScoreRef.current;
    if (
      prev &&
      prev.round === score.round &&
      prev.innings === score.innings &&
      (prev.runs !== score.runs || prev.wickets !== score.wickets)
    ) {
      const kind = score.wickets > prev.wickets ? "wicket" : "run";
      setScorePulse({ key: Date.now(), kind });
      const timer = window.setTimeout(() => setScorePulse(null), 700);
      prevScoreRef.current = {
        runs: score.runs,
        wickets: score.wickets,
        round: score.round,
        innings: score.innings,
      };
      return () => window.clearTimeout(timer);
    }
    prevScoreRef.current = {
      runs: score.runs,
      wickets: score.wickets,
      round: score.round,
      innings: score.innings,
    };
  }, [score]);

  // Detect newest ball pip arrival in "This over"
  useEffect(() => {
    if (balls.length === 0) return;
    const maxSeq = balls[balls.length - 1].seq;
    if (prevMaxSeqRef.current > 0 && maxSeq > prevMaxSeqRef.current) {
      setNewBallSeq(maxSeq);
    }
    prevMaxSeqRef.current = maxSeq;
  }, [balls]);

  const thisOver = useMemo(() => {
    if (!score) return { overIndex: null, balls: [] as BallEvent[] };
    return getThisOverBalls(balls, score.round, score.innings);
  }, [balls, score]);

  // Real first-innings total for the current round, only when complete from ball 0.1
  const firstInningsTotal = useMemo(() => {
    if (!score || score.innings !== 2) return null;
    const inn1Balls = balls
      .filter((b) => b.round === score.round && b.innings === 1)
      .sort((a, b) => a.seq - b.seq);
    if (inn1Balls.length === 0) return null;
    const first = inn1Balls[0];
    if (first.over !== 0 || first.ball !== 1) return null;
    const runs = inn1Balls.reduce((n, b) => n + b.runs + b.extraRuns, 0);
    const wickets = inn1Balls.filter((b) => b.wicket).length;
    const legal = inn1Balls.filter((b) => b.legal).length;
    return {
      text: `${runs}/${wickets}`,
      overs: formatOvers(legal),
    };
  }, [balls, score]);

  const highlights = useMemo(() => {
    return [...balls]
      .filter((b) => b.wicket || (b.extra !== "wide" && (b.runs === 4 || b.runs === 6)))
      .sort((a, b) => b.seq - a.seq)
      .slice(0, 6);
  }, [balls]);

  const tickerSummary = useMemo(() => {
    if (!score || balls.length === 0) return null;
    const curBalls = balls.filter((b) => b.round === score.round && b.innings === score.innings);
    const source = curBalls.length > 0 ? curBalls : balls;
    const latest = source[source.length - 1];
    if (!latest) return null;

    let batRuns = 0;
    let batBalls = 0;
    let batOut = false;
    let bowlLegal = 0;
    let bowlRuns = 0;
    let bowlWickets = 0;

    for (const b of source) {
      if (b.batter === latest.batter) {
        batRuns += b.runs;
        if (b.extra !== "wide") batBalls += 1;
        if (b.wicket) batOut = true;
      }
      if (b.bowler === latest.bowler) {
        if (b.legal) bowlLegal += 1;
        bowlRuns += b.runs + b.extraRuns;
        if (b.wicket) bowlWickets += 1;
      }
    }

    const bowlOv = `${Math.floor(bowlLegal / 6)}.${bowlLegal % 6}`;
    return {
      batterText: `${latest.batter}${batOut ? "" : "*"} ${batRuns}(${batBalls})`,
      bowlerText: `${latest.bowler} ${bowlWickets}/${bowlRuns} (${bowlOv})`,
      lastBallText: `${latest.over}.${latest.ball} · ${getBallCommentary(latest)}`,
    };
  }, [balls, score]);

  const latestAlertSeq = highlights.reduce((m, b) => Math.max(m, b.seq), 0);
  const hasUnreadAlerts = latestAlertSeq > seenAlertSeq && highlights.length > 0;

  useEffect(() => {
    if (!alertsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (alertsWrapRef.current && !alertsWrapRef.current.contains(e.target as Node)) {
        setAlertsOpen(false);
      }
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setAlertsOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [alertsOpen]);

  const statusLabel =
    status === "live" ? "Live" : status === "connecting" ? "Connecting" : "Reconnecting";

  const isBattingA = score ? score.innings === 1 : true;
  const isBattingB = score ? score.innings === 2 : false;

  const teamAScoreLabel = isBattingA && score
    ? `${score.runs}/${score.wickets}`
    : firstInningsTotal?.text ?? null;
  const teamBScoreLabel = isBattingB && score
    ? `${score.runs}/${score.wickets}`
    : score
      ? "Yet to bat"
      : null;

  const handleToggleKey = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const nextIdx = idx === 0 ? 1 : 0;
      setCardMode(nextIdx === 0 ? "score" : "predictions");
      toggleRefs.current[nextIdx]?.focus();
    }
  };

  const scrollToSection = (id: string) => {
    setMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
  };

  const closeMenuAndFocus = () => {
    setMenuOpen(false);
    burgerRef.current?.focus();
  };

  return (
    <div ref={shellRef} className={`lp-shell ${jsMotion ? "lp-js-motion" : ""}`}>
      {/* Sticky editorial top navigation bar */}
      <header className={`lp-nav ${scrolled ? "is-scrolled" : ""}`}>
        <div className="lp-nav-inner">
          <a
            href=""
            className="lp-brand-link"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <BrandEmblem />
            <span className="lp-brand-text">KRIKBUZZ</span>
          </a>

          <nav className="lp-nav-center" aria-label="Primary navigation">
            <a
              href="/"
              className="lp-nav-item is-active"
              onClick={(e) => {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            >
              <NavHomeIcon size={15} />
              <span>Home</span>
            </a>
            <a
              href="/match"
              className="lp-nav-item lp-nav-item--live"
              onClick={(e) => {
                e.preventDefault();
                onWatchLive();
              }}
            >
              <NavLiveFeedIcon size={15} />
              <span>Live Feed</span>
            </a>
            <a
              href="/highlights"
              className="lp-nav-item lp-nav-item--highlights"
              onClick={(e) => {
                e.preventDefault();
                onOpenHighlights();
              }}
            >
              <NavSparkleIcon size={15} />
              <span>AI Highlights</span>
            </a>
          </nav>

          <div className="lp-nav-actions">
            <button
              type="button"
              className="lp-auth-btn"
              onClick={onOpenLogin}
              aria-label={user ? `Account: ${user.name}` : "Log in"}
            >
              {user ? (
                <>
                  <span className="lp-auth-avatar" aria-hidden="true">
                    {getInitials(user.name)}
                  </span>
                  <span className="lp-auth-label">{user.name.split(" ")[0]}</span>
                </>
              ) : (
                <span className="lp-auth-label">Log in</span>
              )}
            </button>

            <div className="pmc-alerts-wrap" ref={alertsWrapRef}>
              <button
                type="button"
                className="mc-bell-btn"
                aria-label={hasUnreadAlerts ? "Match alerts (new)" : "Match alerts"}
                aria-expanded={alertsOpen}
                onClick={() => {
                  setAlertsOpen((o) => !o);
                  if (latestAlertSeq > seenAlertSeq) setSeenAlertSeq(latestAlertSeq);
                }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {hasUnreadAlerts && <span className="mc-bell-dot" aria-hidden="true" />}
              </button>

              {alertsOpen && (
                <div className="pmc-alerts-popover" role="region" aria-label="Match alerts">
                  <div className="pmc-alerts-head">Match Alerts</div>
                  {highlights.length === 0 ? (
                    <p className="pmc-alerts-empty">
                      Milestones, boundaries, and wickets will appear here.
                    </p>
                  ) : (
                    <ul className="pmc-alerts-list">
                      {highlights.map((b) => {
                        const kind = b.wicket ? "wicket" : b.runs === 6 ? "six" : "four";
                        const title = b.wicket
                          ? "Wicket!"
                          : b.runs === 6
                            ? "Maximum SIX!"
                            : "Boundary FOUR!";
                        return (
                          <li key={b.seq} className={`pmc-alert-item pmc-alert-item--${kind}`}>
                            <span className="pmc-alert-dot" aria-hidden="true" />
                            <div className="pmc-alert-copy">
                              <strong>{title}</strong>
                              <span>{getBallCommentary(b)}</span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <span className={`mc-live-pill status-${status}`} role="status" aria-live="polite">
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="2" fill="currentColor" />
                <path d="M16.24 7.76a6 6 0 0 1 0 8.49" />
                <path d="M7.76 16.24a6 6 0 0 1 0-8.49" />
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                <path d="M4.93 19.07a10 10 0 0 1 0-14.14" />
              </svg>
              <span>{status === "live" ? "LIVE" : statusLabel.toUpperCase()}</span>
            </span>

            <button
              ref={burgerRef}
              type="button"
              className={`lp-burger-btn ${menuOpen ? "is-open" : ""}`}
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              aria-controls="lp-mobile-menu"
              onClick={() => setMenuOpen((prev) => !prev)}
            >
              <span className="lp-burger-line line-1" aria-hidden="true" />
              <span className="lp-burger-line line-2" aria-hidden="true" />
              <span className="lp-burger-line line-3" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Mobile dropdown panel (< 768px) */}
        <div
          className={`lp-mobile-overlay ${menuOpen ? "is-open" : ""}`}
          aria-hidden={!menuOpen}
          onClick={closeMenuAndFocus}
        />
        <nav
          ref={drawerRef}
          tabIndex={-1}
          id="lp-mobile-menu"
          className={`lp-mobile-drawer ${menuOpen ? "is-open" : ""}`}
          aria-label="Mobile navigation"
          aria-hidden={!menuOpen}
        >
          <button
            type="button"
            className="lp-mobile-link lp-mobile-link-accent"
            style={{ "--m-i": 0 } as CSSProperties}
            tabIndex={menuOpen ? 0 : -1}
            onClick={() => {
              setMenuOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <NavHomeIcon size={16} />
            <span>Home</span>
          </button>
          <button
            type="button"
            className="lp-mobile-link"
            style={{ "--m-i": 1 } as CSSProperties}
            tabIndex={menuOpen ? 0 : -1}
            onClick={() => {
              setMenuOpen(false);
              onWatchLive();
            }}
          >
            <NavLiveFeedIcon size={16} />
            <span>Live Feed</span>
          </button>
          <button
            type="button"
            className="lp-mobile-link"
            style={{ "--m-i": 2 } as CSSProperties}
            tabIndex={menuOpen ? 0 : -1}
            onClick={() => {
              setMenuOpen(false);
              onOpenHighlights();
            }}
          >
            <NavSparkleIcon size={16} />
            <span>AI Highlights</span>
          </button>
          <button
            type="button"
            className="lp-mobile-link lp-mobile-auth"
            style={{ "--m-i": 3 } as CSSProperties}
            tabIndex={menuOpen ? 0 : -1}
            onClick={() => {
              setMenuOpen(false);
              onOpenLogin();
            }}
          >
            {user ? (
              <>
                <span className="lp-auth-avatar" aria-hidden="true">
                  {getInitials(user.name)}
                </span>
                <span>{user.name}</span>
              </>
            ) : (
              <span>Log in / Sign up</span>
            )}
          </button>
        </nav>
      </header>

      <main className="lp-main">
        {/* Live Match Conveyor Strip */}
        <section id="live-bar" className="lp-gc-band" aria-label="Current live match">
          <div className={`lp-live-strip-link ${tickerPaused ? "is-paused" : ""}`}>
            <div className="lp-live-strip-left">
              <span className={`lp-gc-badge badge-${status}`} role="status" aria-live="polite">
                <span className="lp-ticker-dot" aria-hidden="true" />
                {statusLabel} {score ? `· ${score.overs} OV` : ""}
              </span>
            </div>

            <a
              href="/match"
              className="lp-marquee-link"
              aria-label="Open live match centre"
              onClick={(e) => {
                e.preventDefault();
                onWatchLive();
              }}
            >
              <div className="lp-marquee-viewport">
                {score ? (
                  <div className="lp-conveyor-track">
                    {[0, 1, 2, 3].map((copyIdx) => (
                      <div
                        key={copyIdx}
                        className="lp-conveyor-group"
                        aria-hidden={copyIdx > 0 ? "true" : undefined}
                      >
                        <span className="lp-live-strip-score">
                          <span className={isBattingA ? "is-batting-text" : ""}>{teamA}</span>
                          {teamAScoreLabel && (
                            <strong className="lp-strip-num">{teamAScoreLabel}</strong>
                          )}
                          <span className="lp-strip-vs">vs</span>
                          <span className={isBattingB ? "is-batting-text" : ""}>{teamB}</span>
                          {teamBScoreLabel && (
                            <strong
                              className={
                                isBattingB ? "lp-strip-num" : "lp-strip-yet"
                              }
                            >
                              {teamBScoreLabel}
                            </strong>
                          )}
                        </span>
                        <span className="lp-conveyor-sep" aria-hidden="true">•</span>
                        <span className="lp-conveyor-item">
                          Rd <span className="lp-conveyor-mono">{score.round}</span> · Inn{" "}
                          <span className="lp-conveyor-mono">{score.innings}</span> · CRR{" "}
                          <span className="lp-conveyor-mono">{score.runRate.toFixed(2)}</span>
                        </span>
                        {tickerSummary && (
                          <>
                            <span className="lp-conveyor-sep" aria-hidden="true">•</span>
                            <span className="lp-conveyor-item lp-conveyor-player">
                              <strong>Bat</strong>{" "}
                              <span className="lp-conveyor-mono">{tickerSummary.batterText}</span>
                            </span>
                            <span className="lp-conveyor-sep" aria-hidden="true">•</span>
                            <span className="lp-conveyor-item lp-conveyor-player">
                              <strong>Bowl</strong>{" "}
                              <span className="lp-conveyor-mono">{tickerSummary.bowlerText}</span>
                            </span>
                            <span className="lp-conveyor-sep" aria-hidden="true">•</span>
                            <span className="lp-conveyor-item lp-conveyor-summary">
                              {tickerSummary.lastBallText}
                            </span>
                          </>
                        )}
                        <span className="lp-conveyor-sep" aria-hidden="true">•</span>
                      </div>
                    ))}
                  </div>
                ) : loading ? (
                  <span className="lp-live-strip-score">Loading live match…</span>
                ) : (
                  <span className="lp-live-strip-score">Demo Match</span>
                )}
              </div>
            </a>

            <button
              type="button"
              className="lp-ticker-pause-btn"
              aria-pressed={tickerPaused}
              aria-label={tickerPaused ? "Resume live ticker" : "Pause live ticker"}
              onClick={() => setTickerPaused((p) => !p)}
            >
              {tickerPaused ? (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <polygon points="6 4 20 12 6 20 6 4" />
                </svg>
              ) : (
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <rect x="6" y="4" width="4" height="16" rx="1" />
                  <rect x="14" y="4" width="4" height="16" rx="1" />
                </svg>
              )}
              <span className="lp-ticker-pause-label">
                {tickerPaused ? "Play" : "Pause"}
              </span>
            </button>
          </div>
        </section>

        {/* Full-bleed Hero with staggered entrance + floating red cricket ball */}
        <section className="lp-hero" aria-label="Live match showcase">
          <div className="lp-hero-grid">
            <div className="lp-hero-visual lp-hero-enter-bg">
              <div className="lp-hero-visual-top">
                <span className="lp-live-feed-tag" role="status" aria-live="polite">
                  <span className="lp-ticker-dot" aria-hidden="true" />
                  {statusLabel} Feed · Demo Stadium
                </span>
              </div>

              <div className="lp-hero-stat-strip" aria-label="Match snapshot">
                <div className="lp-hero-stat">
                  <span className="lp-hero-stat-val">
                    {score ? `${score.runs}/${score.wickets}` : "—"}
                  </span>
                  <span className="lp-hero-stat-lbl">Score</span>
                </div>
                <div className="lp-hero-stat">
                  <span className="lp-hero-stat-val">
                    {score ? score.overs : "—"}
                  </span>
                  <span className="lp-hero-stat-lbl">Overs</span>
                </div>
                <div className="lp-hero-stat">
                  <span className="lp-hero-stat-val">
                    {score ? score.runRate.toFixed(2) : "—"}
                  </span>
                  <span className="lp-hero-stat-lbl">Run Rate</span>
                </div>
                <div className="lp-hero-stat">
                  <span className="lp-hero-stat-val">
                    {score ? `Ov ${score.nextPrediction.over + 1}` : "—"}
                  </span>
                  <span className="lp-hero-stat-lbl">Open Pick</span>
                </div>
              </div>
            </div>

            <div className="lp-hero-panel">
              <video
                className="lp-hero-video"
                src="https://res.cloudinary.com/dchmterf0/video/upload/v1798224811/gemini_generated_video_677935c3_o4vbuo.mp4"
                autoPlay
                loop
                muted
                playsInline
                preload="metadata"
                aria-hidden="true"
              />
              <div className="lp-hero-enter-headline">
                <span className="lp-eyebrow lp-eyebrow-glow">
                  {score
                    ? `${statusLabel} · Round ${score.round} · Innings ${score.innings}`
                    : "Live · Cricket Match Centre"}
                </span>
                <h1 className="lp-hero-title">
                  <span className="lp-hero-title-top">Every ball.</span>
                  <span className="lp-hero-title-accent">
                    Live as it{" "}
                    <span className="lp-hero-title-lands">
                      lands.
                      <svg className="lp-hero-title-arc" viewBox="0 0 180 14" fill="none" aria-hidden="true">
                        <defs>
                          <linearGradient id="lpArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                            <stop offset="0%" stopColor="#4ADE80" stopOpacity="0.15" />
                            <stop offset="30%" stopColor="#22D3EE" />
                            <stop offset="68%" stopColor="#FBBF24" />
                            <stop offset="100%" stopColor="#A855F7" stopOpacity="0.2" />
                          </linearGradient>
                        </defs>
                        <path d="M4 11 Q90 2 176 11" stroke="url(#lpArcGrad)" strokeWidth="3.4" strokeLinecap="round" />
                      </svg>
                    </span>
                  </span>
                </h1>
                <p className="lp-hero-copy">
                  Get the <strong className="lp-copy-hl lp-copy-hl--purple">complete live feed</strong>,{" "}
                  <strong className="lp-copy-hl lp-copy-hl--teal">AI match chat</strong>, and{" "}
                  <strong className="lp-copy-hl lp-copy-hl--purple">over predictions</strong> in one
                  fast platform — tap <span className="lp-copy-cta">Watch Live Score</span> to jump in.
                </p>
              </div>

              {score && (
                <div
                  className={`lp-hero-scoreboard lp-hero-enter-score ${scorePulse ? `lp-score-flash-${scorePulse.kind}` : ""
                    }`}
                  aria-label="Current scoreboard"
                >
                  <div className={`lp-hs-row ${isBattingA ? "is-active" : ""}`}>
                    <span className="lp-hs-team">{teamA}</span>
                    {teamAScoreLabel && (
                      <>
                        <span className="lp-hs-hatch" aria-hidden="true" />
                        <span
                          className={`lp-hs-meta ${isBattingA && scorePulse ? `lp-score-tick-${scorePulse.kind}` : ""
                            }`}
                        >
                          {isBattingA && <span className="lp-hs-caret" aria-hidden="true">▸</span>}
                          {teamAScoreLabel}
                        </span>
                      </>
                    )}
                  </div>
                  <div className={`lp-hs-row ${isBattingB ? "is-active" : ""}`}>
                    <span className="lp-hs-team">{teamB}</span>
                    {teamBScoreLabel && (
                      <>
                        <span className="lp-hs-hatch" aria-hidden="true" />
                        <span
                          className={`lp-hs-meta ${isBattingB && scorePulse ? `lp-score-tick-${scorePulse.kind}` : ""
                            }`}
                        >
                          {isBattingB && <span className="lp-hs-caret" aria-hidden="true">▸</span>}
                          {teamBScoreLabel}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              )}

              <div className="lp-hero-ctas lp-hero-enter-ctas">
                <a
                  href="/match"
                  className="lp-btn-accent lp-btn-sheen"
                  onClick={(e) => {
                    e.preventDefault();
                    onWatchLive();
                  }}
                >
                  <span>Watch live score</span>
                  <span className="lp-arrow-slide" aria-hidden="true">→</span>
                </a>
                <button
                  type="button"
                  className="lp-btn-light"
                  onClick={onPlayPredictions}
                >
                  <span>Play predictions</span>
                  <span className="lp-arrow-slide" aria-hidden="true">→</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Content container */}
        <div className="lp-container">
          {/* Live Score Card with toggle: Score | Predictions */}
          <section
            id="snapshot"
            data-reveal="section"
            className="lp-section lp-reveal"
            aria-label="Live score and predictions"
          >
            <div className="lp-section-head">
              <div>
                <h2 className="lp-section-title">Live Match Snapshot</h2>
                <p className="lp-section-sub">Switch between the live score and top predictors</p>
              </div>

              <div className="lp-toggle" role="tablist" aria-label="Snapshot view">
                <button
                  ref={(el) => {
                    toggleRefs.current[0] = el;
                  }}
                  id="lp-tab-score"
                  type="button"
                  role="tab"
                  aria-selected={cardMode === "score"}
                  aria-controls="lp-panel-score"
                  tabIndex={cardMode === "score" ? 0 : -1}
                  className={`lp-toggle-btn ${cardMode === "score" ? "is-active" : ""}`}
                  onClick={() => setCardMode("score")}
                  onKeyDown={(e) => handleToggleKey(e, 0)}
                >
                  Score
                </button>
                <button
                  ref={(el) => {
                    toggleRefs.current[1] = el;
                  }}
                  id="lp-tab-predictions"
                  type="button"
                  role="tab"
                  aria-selected={cardMode === "predictions"}
                  aria-controls="lp-panel-predictions"
                  tabIndex={cardMode === "predictions" ? 0 : -1}
                  className={`lp-toggle-btn ${cardMode === "predictions" ? "is-active" : ""}`}
                  onClick={() => setCardMode("predictions")}
                  onKeyDown={(e) => handleToggleKey(e, 1)}
                >
                  Predictions
                </button>
              </div>
            </div>

            {loading ? (
              <div className="card skeleton-card" aria-busy="true" aria-label="Loading live match">
                <div className="skeleton-line skeleton-wide" />
                <div className="skeleton-line" />
                <div className="skeleton-line skeleton-short" />
              </div>
            ) : error ? (
              <div className="card error-card" role="alert">
                <h3 className="empty-title">Could not load live match</h3>
                <p className="empty-copy">{error}</p>
                <button type="button" className="btn-primary" onClick={retry}>
                  Retry
                </button>
              </div>
            ) : cardMode === "score" ? (
              <div
                id="lp-panel-score"
                role="tabpanel"
                aria-labelledby="lp-tab-score"
                className={`card lp-live-card ${scorePulse ? `lp-live-card-flash-${scorePulse.kind}` : ""
                  }`}
              >
                <div className="lp-live-top">
                  <span className="over-pill">
                    {score ? `Round ${score.round} · Inn ${score.innings}` : "Demo Match"}
                  </span>
                  <span className="lp-live-rate">
                    {score ? `CRR ${score.runRate.toFixed(2)}` : ""}
                  </span>
                </div>

                <div className="lp-score-grid">
                  <div className={`lp-team ${isBattingA ? "is-batting" : ""}`}>
                    <div className={`lp-team-circle ${isBattingA ? "is-batting" : ""}`} aria-hidden="true">
                      {getInitials(teamA || "Team A")}
                    </div>
                    <span className="lp-team-name">{teamA || "—"}</span>
                    {isBattingA ? (
                      <span className="lp-team-tag">Batting</span>
                    ) : firstInningsTotal ? (
                      <span className="lp-team-tag lp-team-total">
                        {firstInningsTotal.text} ({firstInningsTotal.overs})
                      </span>
                    ) : null}
                  </div>

                  <div className="lp-score-mid">
                    <div
                      className={`lp-score-big ${scorePulse ? `lp-score-tick-${scorePulse.kind}` : ""
                        }`}
                    >
                      {score ? `${score.runs}/${score.wickets}` : "—/—"}
                    </div>
                    <div className="lp-score-ov">
                      {score ? `${score.overs} overs` : ""}
                    </div>
                  </div>

                  <div className={`lp-team ${isBattingB ? "is-batting" : ""}`}>
                    <div className={`lp-team-circle ${isBattingB ? "is-batting" : ""}`} aria-hidden="true">
                      {getInitials(teamB || "Team B")}
                    </div>
                    <span className="lp-team-name">{teamB || "—"}</span>
                    {isBattingB ? (
                      <span className="lp-team-tag">Batting</span>
                    ) : score ? (
                      <span className="lp-team-tag lp-team-yet">Yet to bat</span>
                    ) : null}
                  </div>
                </div>

                <div className="lp-this-over">
                  <span className="lp-to-label">
                    {thisOver.overIndex !== null ? `Over ${thisOver.overIndex + 1}` : "This over"}
                  </span>
                  <div className="lp-to-balls">
                    {thisOver.balls.length === 0 ? (
                      <span className="lp-to-empty">Waiting for next delivery</span>
                    ) : (
                      thisOver.balls.map((ball) => {
                        const visual = getBallVisual(ball);
                        const isNew = ball.seq === newBallSeq;
                        const popClass = isNew
                          ? visual.kind === "wicket"
                            ? "lp-pip-wicket"
                            : visual.kind === "four" || visual.kind === "six"
                              ? "lp-pip-boundary"
                              : "lp-pip-pop"
                          : "";
                        return (
                          <span
                            key={ball.seq}
                            className={`ball-circle lp-ball ball-${visual.kind} ${popClass}`}
                            aria-label={visual.ariaLabel}
                          >
                            {visual.label}
                          </span>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="lp-card-footer">
                  <a
                    href="/match"
                    className="lp-inline-link"
                    onClick={(e) => {
                      e.preventDefault();
                      onWatchLive();
                    }}
                  >
                    Open full scorecard &amp; ball-by-ball feed{" "}
                    <span className="lp-arrow-slide" aria-hidden="true">→</span>
                  </a>
                </div>
              </div>
            ) : (
              <div
                id="lp-panel-predictions"
                role="tabpanel"
                aria-labelledby="lp-tab-predictions"
                className="card lp-pred-card"
              >
                <div className="lp-pred-top">
                  <div>
                    <h3 className="card-title">Next open over</h3>
                    <p className="card-subtitle">
                      {score
                        ? `Innings ${score.nextPrediction.innings} · Over ${score.nextPrediction.over + 1} · Pick 0–5, 6–10, or 11+ runs`
                        : "Waiting for next open over"}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn-primary lp-pred-btn"
                    onClick={onPlayPredictions}
                  >
                    {user ? "Predict now" : "Sign up & play"}
                  </button>
                </div>

                <div className="lp-lb-head">
                  <span className="lp-lb-title">Top 5 Leaderboard</span>
                  <button
                    type="button"
                    className="btn-ghost-sm"
                    onClick={() => void loadLb()}
                    disabled={lbLoading}
                  >
                    {lbLoading ? "Updating…" : "Refresh"}
                  </button>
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
                          <th scope="col" className="col-rank">#</th>
                          <th scope="col" className="col-name">Player</th>
                          <th scope="col" className="col-num">Played</th>
                          <th scope="col" className="col-num">Pts</th>
                        </tr>
                      </thead>
                      <tbody>
                        {leaderboard.map((entry, idx) => (
                          <tr key={`${entry.userId ?? entry.name}-${idx}`}>
                            <td className="col-rank">
                              <span className={`rank-badge ${idx < 3 ? "rank-top" : ""}`}>
                                {idx + 1}
                              </span>
                            </td>
                            <td className="col-name">
                              <span className="player-name">{entry.name}</span>
                            </td>
                            <td className="col-num">{entry.played}</td>
                            <td className="col-num cell-strong">{entry.points}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Bento Grid: Built for live cricket */}
          <section
            id="features"
            data-reveal="section"
            className="lp-section lp-reveal"
            aria-labelledby="lp-features-title"
          >
            <div className="lp-section-head">
              <div>
                <h2 id="lp-features-title" className="lp-section-title">Built for live cricket</h2>
                <p className="lp-section-sub">Real-time streaming today, with smart match tools next</p>
              </div>
            </div>

            <div className="lp-bento-grid">
              {/* 1. Live ball-by-ball (Blue-indigo pastel, text top + workflow diagram bottom) */}
              <article
                className="lp-bento-card bento-sky lp-stagger-child"
                style={{ "--stagger-i": 0 } as CSSProperties}
              >
                <div className="lp-bento-copy-center">
                  <h3 className="lp-bento-title">Live ball-by-ball</h3>
                  <p className="lp-bento-copy">
                    Every delivery streams straight in over WebSocket with instant score ticks, boundaries, and wickets.
                  </p>
                  <a
                    href="/match"
                    className="lp-bento-link"
                    onClick={(e) => {
                      e.preventDefault();
                      onWatchLive();
                    }}
                  >
                    Open feed <span className="lp-arrow-slide" aria-hidden="true">→</span>
                  </a>
                </div>

                <div className="lp-bento-art bento-art-bottom" aria-hidden="true">
                  <div className="bento-flow-root">
                    <span className="bento-flow-dot" />
                    <span>Over Stream</span>
                  </div>
                  <svg className="bento-flow-lines" viewBox="0 0 260 24" fill="none">
                    <path d="M130 0 V10 H36 V24" stroke="#6E8EE6" strokeWidth="1.4" />
                    <path d="M130 0 V24" stroke="#6E8EE6" strokeWidth="1.4" />
                    <path d="M130 0 V10 H224 V24" stroke="#6E8EE6" strokeWidth="1.4" />
                  </svg>
                  <div className="bento-flow-cards">
                    <div className="bento-mini-card">
                      <span className="bmc-tag tag-green">● FOUR</span>
                      <span className="bmc-line" />
                      <span className="bmc-line short" />
                    </div>
                    <div className="bento-mini-card is-featured">
                      <span className="bmc-tag tag-accent">● LIVE BALL</span>
                      <span className="bmc-line" />
                      <span className="bmc-line short" />
                    </div>
                    <div className="bento-mini-card">
                      <span className="bmc-tag tag-red">● WICKET</span>
                      <span className="bmc-line" />
                      <span className="bmc-line short" />
                    </div>
                  </div>
                </div>
              </article>

              {/* 2. Reconnect catch-up (Warm sand pastel, visual pips top + text bottom) */}
              <article
                className="lp-bento-card bento-sand lp-stagger-child"
                style={{ "--stagger-i": 1 } as CSSProperties}
              >
                <div className="lp-bento-art bento-art-top" aria-hidden="true">
                  <div className="bento-sync-row">
                    <span className="bento-seq-node">4.1</span>
                    <span className="bento-seq-node">4.2</span>
                    <span className="bento-seq-node is-center">
                      <FeatureIcon kind="reconnect" />
                    </span>
                    <span className="bento-seq-node">4.3</span>
                    <span className="bento-seq-node">4.4</span>
                  </div>
                  <div className="bento-sync-pill">
                    <span>✓ Synced from last seq</span>
                  </div>
                </div>

                <div className="lp-bento-copy-center">
                  <h3 className="lp-bento-title">Reconnect catch-up</h3>
                  <p className="lp-bento-copy">
                    If your connection drops, the app reconnects from the last sequence received so no ball is missed or duplicated.
                  </p>
                </div>
              </article>

              {/* 3. Over predictions (Soft mint green, floating bucket pills top + text bottom) */}
              <article
                className="lp-bento-card bento-mint lp-stagger-child"
                style={{ "--stagger-i": 2 } as CSSProperties}
              >
                <div className="lp-bento-art bento-art-top bento-mint-lanes" aria-hidden="true">
                  <div className="bento-pill-float pill-left">
                    <span className="bpf-dot dot-muted" />
                    <span>0–5 · Quiet over</span>
                  </div>
                  <div className="bento-pill-float pill-right">
                    <span className="bpf-dot dot-green" />
                    <span>11+ · Big over</span>
                  </div>
                  <div className="bento-pill-float pill-center">
                    <span className="bpf-dot dot-purple" />
                    <span>6–10 · +10 pts exact</span>
                  </div>
                </div>

                <div className="lp-bento-copy-center">
                  <h3 className="lp-bento-title">Over predictions</h3>
                  <p className="lp-bento-copy">
                    Pick the run bucket (0–5, 6–10, or 11+) before an over starts and score points on the live leaderboard.
                  </p>
                  <button
                    type="button"
                    className="lp-bento-link lp-bento-link-btn"
                    onClick={onPlayPredictions}
                  >
                    Play predictions <span className="lp-arrow-slide" aria-hidden="true">→</span>
                  </button>
                </div>
              </article>

              {/* 4. AI commentary (Soft rose-lavender, text top + 3 preview cards bottom) */}
              <article
                className="lp-bento-card bento-rose lp-stagger-child"
                style={{ "--stagger-i": 3 } as CSSProperties}
              >
                <div className="lp-bento-copy-center">
                  <h3 className="lp-bento-title">AI commentary</h3>
                  <p className="lp-bento-copy">
                    Rich context-aware delivery summaries and momentum reads generated live.
                  </p>
                </div>

                <div className="lp-bento-art bento-art-bottom" aria-hidden="true">
                  <div className="bento-templates-row">
                    <div className="bento-tpl-card">
                      <span className="btpl-bar bar-rose" />
                      <span className="bmc-line" />
                      <span className="bmc-line short" />
                    </div>
                    <div className="bento-tpl-card is-mid">
                      <span className="btpl-bar bar-purple" />
                      <span className="bmc-line" />
                      <span className="bmc-line" />
                      <span className="bmc-line short" />
                    </div>
                    <div className="bento-tpl-card">
                      <span className="btpl-bar bar-indigo" />
                      <span className="bmc-line" />
                      <span className="bmc-line short" />
                    </div>
                  </div>
                </div>
              </article>

              {/* 5. Ask the match */}
              <article
                className="lp-bento-card bento-teal lp-stagger-child"
                style={{ "--stagger-i": 4 } as CSSProperties}
              >
                <div className="lp-bento-copy-center">
                  <h3 className="lp-bento-title">Ask the match</h3>
                  <p className="lp-bento-copy">
                    Query partnerships, over breakdowns, and turning points in plain English.
                  </p>
                </div>
                <div className="lp-bento-art bento-art-bottom" aria-hidden="true">
                  <div className="bento-chat-preview">
                    <div className="bcp-q">“Who hit the most 4s?”</div>
                    <div className="bcp-a">Live from the current round</div>
                  </div>
                </div>
              </article>

              {/* 6. Fan chat */}
              <article
                className="lp-bento-card bento-lavender lp-stagger-child"
                style={{ "--stagger-i": 5 } as CSSProperties}
              >
                <div className="lp-bento-copy-center">
                  <h3 className="lp-bento-title">Fan chat</h3>
                  <p className="lp-bento-copy">
                    Match-synced reactions with supporters following the same over in real time.
                  </p>
                </div>
                <div className="lp-bento-art bento-art-bottom" aria-hidden="true">
                  <div className="bento-reactions-row">
                    <span className="breact-pill">SIX! +6</span>
                    <span className="breact-pill is-accent">Over 4 live</span>
                    <span className="breact-pill">Wicket!</span>
                  </div>
                </div>
              </article>
            </div>
          </section>

          {/* Match highlights from real balls */}
          <section
            id="highlights"
            data-reveal="section"
            className="lp-section lp-reveal"
            aria-labelledby="lp-highlights-title"
          >
            <div className="lp-section-head">
              <div>
                <h2 id="lp-highlights-title" className="lp-section-title">Match highlights</h2>
                <p className="lp-section-sub">Latest wickets, fours, and sixes from the live stream</p>
              </div>
              <a
                href="/match"
                className="lp-inline-link"
                onClick={(e) => {
                  e.preventDefault();
                  onWatchLive();
                }}
              >
                Full feed <span className="lp-arrow-slide" aria-hidden="true">→</span>
              </a>
            </div>

            {loading ? (
              <div className="lp-hl-grid" aria-busy="true">
                <div className="card skeleton-card"><div className="skeleton-line" /><div className="skeleton-line skeleton-short" /></div>
                <div className="card skeleton-card"><div className="skeleton-line" /><div className="skeleton-line skeleton-short" /></div>
              </div>
            ) : error ? (
              <div className="card empty-card">
                <p className="empty-copy">Highlights will load once the live match connection recovers.</p>
              </div>
            ) : highlights.length === 0 ? (
              <div className="card empty-card">
                <div className="empty-title">Waiting for the first big moment</div>
                <p className="empty-copy">
                  Wickets, fours, and sixes from the live match appear here automatically.
                </p>
              </div>
            ) : (
              <div className="lp-hl-grid">
                {highlights.map((ball, idx) => {
                  const kind: "wicket" | "six" | "four" = ball.wicket
                    ? "wicket"
                    : ball.runs === 6
                      ? "six"
                      : "four";
                  const label = kind === "wicket" ? "W" : kind === "six" ? "Six" : "Four";
                  return (
                    <article
                      key={ball.seq}
                      className={`card lp-hl-card hl-${kind} lp-stagger-child`}
                      style={{ "--stagger-i": idx } as CSSProperties}
                    >
                      <div className="lp-hl-top">
                        <span className={`lp-hl-badge hl-badge-${kind}`}>
                          <FlashEventIcon kind={kind} />
                          {label}
                        </span>
                        <span className="lp-hl-over">
                          Rd {ball.round} · Inn {ball.innings} · {ball.over}.{ball.ball}
                        </span>
                      </div>
                      <p className="lp-hl-text">{getBallCommentary(ball)}</p>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Closing CTA band with slow animated gradient */}
          <section
            data-reveal="section"
            className="lp-cta-band lp-reveal"
            aria-label="Get started"
          >
            <div className="lp-cta-content">
              <h2 className="lp-cta-title">Follow every delivery live.</h2>
              <p className="lp-cta-copy">
                Jump straight into the live match centre with no sign-in needed, or create a free account to compete on over predictions.
              </p>
            </div>
            <div className="lp-cta-actions">
              <a
                href="/match"
                className="lp-btn-accent lp-btn-sheen"
                onClick={(e) => {
                  e.preventDefault();
                  onWatchLive();
                }}
              >
                <span>Watch live score</span>
                <span className="lp-arrow-slide" aria-hidden="true">→</span>
              </a>
              <button
                type="button"
                className="lp-btn-light"
                onClick={onPlayPredictions}
              >
                <span>Play predictions</span>
                <span className="lp-arrow-slide" aria-hidden="true">→</span>
              </button>
            </div>
          </section>
        </div>
      </main>

      {/* Static, calm Multi-column Editorial Footer with left-to-right underline grow */}
      <footer className="lp-footer">
        <div className="lp-footer-inner">
          <div className="lp-footer-top">
            <span className="lp-footer-wordmark">KRIKBUZZ</span>
            <div className="lp-footer-tagline-wrap">
              <span className="lp-footer-tagline">THE HOME OF LIVE CRICKET</span>
              <span className="lp-footer-subtag">SCORES · LIVE UPDATES · PREDICTIONS · HIGHLIGHTS</span>
            </div>
          </div>

          <div className="lp-footer-cols">
            <div className="lp-fcol">
              <h3 className="lp-fcol-head">Watch</h3>
              <button type="button" className="lp-fcol-link" onClick={onWatchLive}>Live Feed</button>
              <button type="button" className="lp-fcol-link" onClick={onOpenScorecard}>Scorecard</button>
              <button type="button" className="lp-fcol-link" onClick={() => scrollToSection("highlights")}>Highlights</button>
            </div>

            <div className="lp-fcol">
              <h3 className="lp-fcol-head">Compete</h3>
              <button type="button" className="lp-fcol-link" onClick={onPlayPredictions}>Predictions</button>
              <button type="button" className="lp-fcol-link" onClick={() => scrollToSection("snapshot")}>Leaderboard</button>
              <button type="button" className="lp-fcol-link" onClick={onOpenLogin}>Sign In</button>
            </div>

            <div className="lp-fcol">
              <h3 className="lp-fcol-head">Discover</h3>
              <button type="button" className="lp-fcol-link" onClick={() => scrollToSection("live-bar")}>Live Match</button>
              <button type="button" className="lp-fcol-link" onClick={() => scrollToSection("features")}>Features</button>
              <button type="button" className="lp-fcol-link" onClick={() => scrollToSection("snapshot")}>Snapshot</button>
            </div>

            <div className="lp-fcol">
              <h3 className="lp-fcol-head">Highlights</h3>
              <button type="button" className="lp-fcol-link" onClick={onOpenHighlights}>AI Match Highlights</button>
              <span className="lp-fcol-text">AI Commentary</span>
              <span className="lp-fcol-text">Ask the Match</span>
              <span className="lp-fcol-text">Fan Chat</span>
            </div>

            <div className="lp-fcol">
              <h3 className="lp-fcol-head">About</h3>
              <span className="lp-fcol-text">Real-time WebSocket Demo</span>
              <span className="lp-fcol-text">Keyboard Accessible</span>
            </div>
          </div>

          <div className="lp-footer-bottom">
            <span className="lp-footer-locale">
              TIMEZONE: <strong>{getTimezoneLabel()}</strong> · LANGUAGE: <strong>ENGLISH</strong>
            </span>
            <span className="lp-footer-copy">Krikbuzz Live</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
