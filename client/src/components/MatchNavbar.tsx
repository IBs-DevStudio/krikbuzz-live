import { useEffect, useMemo, useRef, useState } from "react";
import { getInitials } from "../lib/cricket";
import {
  BrandEmblem,
  NavHomeIcon,
  NavLiveFeedIcon,
  NavSparkleIcon,
} from "./CricketGraphics";
import type { LiveScore } from "../hooks/useMatchLive";
import type { AuthUser, BallEvent, ConnectionStatus } from "../types";
import { PushToggle } from "./PushToggle";

type MatchNavbarProps = {
  token: string | null;
  roundLabel: string;
  status: ConnectionStatus;
  user: AuthUser | null;
  balls?: BallEvent[];
  score?: LiveScore | null;
  teamA?: string;
  teamB?: string;
  askOpen: boolean;
  activeRoute?: "match" | "highlights";

  onToggleAsk: () => void;
  onOpenMatch?: () => void;
  onOpenHighlights?: () => void;
  onOpenLogin: () => void;
  onLogout: () => void;
  onGoHome: () => void;
};

function AlertKindIcon({ kind }: { kind: "wicket" | "six" | "four" | "milestone" }) {
  if (kind === "wicket") {
    return (
      <svg className="pmc-alert-svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 20V6M12 20V6M18 20V6M4 6h16" />
      </svg>
    );
  }
  if (kind === "six") {
    return (
      <svg className="pmc-alert-svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
      </svg>
    );
  }
  if (kind === "four") {
    return (
      <svg className="pmc-alert-svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v10M7 12h10" />
      </svg>
    );
  }
  return (
    <svg className="pmc-alert-svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  );
}

export function MatchNavbar({
  token,
  roundLabel: _roundLabel,
  status,
  user,
  balls = [],
  score = null,
  teamA = "Nagpur Knights",
  teamB = "Pune Panthers",
  askOpen: _askOpen,
  onToggleAsk: _onToggleAsk,
  onOpenLogin,
  onLogout,
  onGoHome,
  activeRoute = "match",
  onOpenMatch,
  onOpenHighlights,
}: MatchNavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [seenAlertSeq, setSeenAlertSeq] = useState(0);
  const [clearedBeforeSeq, setClearedBeforeSeq] = useState(0);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);
  const alertsWrapRef = useRef<HTMLDivElement | null>(null);


  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  // Close menu if user logs out externally
  useEffect(() => {
    if (!user && menuOpen) setMenuOpen(false);
  }, [user, menuOpen]);

  useEffect(() => {
    if (!alertsOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (alertsWrapRef.current && !alertsWrapRef.current.contains(e.target as Node)) {
        setAlertsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setAlertsOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [alertsOpen]);

  const matchAlerts = useMemo(() => {
    const items: { id: string; seq: number; kind: "wicket" | "six" | "four" | "milestone"; title: string; detail: string }[] = [];
    if (balls.length === 0) return items;

    const currentRound = score?.round ?? balls[balls.length - 1].round;
    const currentInnings = score?.innings ?? balls[balls.length - 1].innings;
    const curBalls = balls.filter((b) => b.round === currentRound && b.innings === currentInnings);
    const battingTeam = currentInnings === 1 ? teamA : teamB;

    if (score && score.runs >= 50) {
      items.push({
        id: `team-50-${currentRound}-${currentInnings}`,
        seq: curBalls[curBalls.length - 1]?.seq ?? 0,
        kind: "milestone",
        title: `${battingTeam} 50+!`,
        detail: `${battingTeam} reached ${score.runs}/${score.wickets} in ${score.overs} ov`,
      });
    }

    const batterTotals = new Map<string, number>();
    for (const b of curBalls) {
      const prev = batterTotals.get(b.batter) ?? 0;
      const next = prev + b.runs;
      batterTotals.set(b.batter, next);
      if (prev < 25 && next >= 25) {
        items.push({
          id: `bat-25-${b.seq}`,
          seq: b.seq,
          kind: "milestone",
          title: `${b.batter} 25+!`,
          detail: `Strong knock — ${next} runs in Rd ${b.round}`,
        });
      }
    }

    for (let i = balls.length - 1; i >= 0 && items.length < 8; i -= 1) {
      const b = balls[i];
      if (b.wicket) {
        items.push({
          id: `w-${b.seq}`,
          seq: b.seq,
          kind: "wicket",
          title: "Wicket!",
          detail: `${b.bowler} dismissed ${b.batter} (${b.over}.${b.ball})`,
        });
      } else if (b.extra !== "wide" && b.runs === 6) {
        items.push({
          id: `6-${b.seq}`,
          seq: b.seq,
          kind: "six",
          title: "Maximum SIX!",
          detail: `${b.batter} smashed 6 off ${b.bowler}`,
        });
      } else if (b.extra !== "wide" && b.runs === 4) {
        items.push({
          id: `4-${b.seq}`,
          seq: b.seq,
          kind: "four",
          title: "Boundary FOUR!",
          detail: `${b.batter} hit 4 off ${b.bowler}`,
        });
      }
    }

    return items.filter((a) => a.seq > clearedBeforeSeq).slice(0, 6);
  }, [balls, score, teamA, teamB, clearedBeforeSeq]);

  const latestAlertSeq = matchAlerts.reduce((m, a) => Math.max(m, a.seq), 0);
  const hasUnreadAlerts = latestAlertSeq > seenAlertSeq && matchAlerts.length > 0;

  const statusText =
    status === "live" ? "Live" : status === "connecting" ? "Connecting" : "Reconnecting";

  return (
    <nav className="mc-navbar" aria-label="Match centre header">
      <div className="mc-navbar-inner">
        {/* Left: Krikbuzz logo */}
        <div className="mc-nav-left">
          <a
            href="/"
            className="mc-brand-link"
            onClick={(e) => {
              e.preventDefault();
              onGoHome();
            }}
            aria-label={`Krikbuzz home — status ${statusText}`}
          >
            <BrandEmblem />
            <span className="mc-wordmark">Krikbuzz</span>
          </a>
        </div>

        {/* Center: Unified Home | Live Feed | AI Highlights pill dock */}
        <nav className="lp-nav-center" aria-label="Primary navigation">
          <a
            href="/"
            className="lp-nav-item"
            onClick={(e) => {
              e.preventDefault();
              onGoHome();
            }}
          >
            <NavHomeIcon size={15} />
            <span>Home</span>
          </a>
          <a
            href="/match"
            className={`lp-nav-item ${activeRoute === "match" ? "is-active" : ""}`}
            onClick={(e) => {
              e.preventDefault();
              onOpenMatch?.();
            }}
          >
            <NavLiveFeedIcon size={15} />
            <span>Live Feed</span>
          </a>
          <a
            href="/highlights"
            className={`lp-nav-item lp-nav-item--highlights ${activeRoute === "highlights" ? "is-active" : ""}`}
            onClick={(e) => {
              e.preventDefault();
              onOpenHighlights?.();
            }}
          >
            <NavSparkleIcon size={15} />
            <span>AI Highlights</span>
          </a>
        </nav>

        {/* Right: User / Admin + Match Alerts */}
        <div className="mc-nav-right">
          {!user ? (
            <button
              type="button"
              className="mc-ghost-btn mc-auth-btn"
              onClick={onOpenLogin}
              aria-label="Log in"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M4.5 20a7.5 7.5 0 0 1 15 0"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
              <span className="mc-btn-label">Log in</span>
            </button>
          ) : (
            <div className="mc-user-wrap" ref={menuWrapRef}>
              <button
                type="button"
                className="mc-avatar-btn mc-admin-pill"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-label={`Account menu for ${user.name}`}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
              >
                <span className="mc-avatar-circle" aria-hidden="true">
                  {getInitials(user.name)}
                </span>
                <span className="mc-admin-label">{user.name.split(" ")[0]}</span>
              </button>

              {menuOpen && (
                <div className="mc-dropdown" role="menu" aria-label="Account options">
                  <div className="mc-dd-header">
                    <span className="mc-dd-name">{user.name}</span>
                    <span className="mc-dd-email">{user.email}</span>
                  </div>
                  <div className="mc-dd-divider" role="separator" />
                  <button
                    type="button"
                    role="menuitem"
                    className="mc-dd-item is-disabled"
                    disabled
                  >
                    <span>Profile</span>
                    <span className="mc-dd-soon">Soon</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="mc-dd-item mc-dd-logout"
                    onClick={() => {
                      setMenuOpen(false);
                      onLogout();
                    }}
                  >
                    Log out
                  </button>
                </div>
              )}
            </div>
          )}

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
                <div className="pmc-alerts-head">
                  <span>Match Alerts</span>
                  {matchAlerts.length > 0 && (
                    <div className="pmc-alerts-actions">
                      {hasUnreadAlerts && (
                        <button
                          type="button"
                          className="pmc-alerts-act-btn"
                          onClick={() => setSeenAlertSeq(latestAlertSeq)}
                        >
                          Mark read
                        </button>
                      )}
                      <button
                        type="button"
                        className="pmc-alerts-act-btn"
                        onClick={() => {
                          setClearedBeforeSeq(latestAlertSeq);
                          setSeenAlertSeq(latestAlertSeq);
                        }}
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>
                <PushToggle
                  token={token}
                  onLogin={onOpenLogin}
                />
                {matchAlerts.length === 0 ? (
                  <p className="pmc-alerts-empty">
                    Milestones, boundaries, and wickets will appear here.
                  </p>
                ) : (
                  <ul className="pmc-alerts-list">
                    {matchAlerts.map((a) => (
                      <li key={a.id} className={`pmc-alert-item pmc-alert-item--${a.kind}`}>
                        <span className="pmc-alert-icon-wrap">
                          <AlertKindIcon kind={a.kind} />
                        </span>
                        <div className="pmc-alert-copy">
                          <strong>{a.title}</strong>
                          <span>{a.detail}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Mobile menu toggle (<760px) */}
          <button
            type="button"
            className={`lp-burger-btn ${mobileNavOpen ? "is-open" : ""}`}
            aria-label={mobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileNavOpen}
            onClick={() => setMobileNavOpen((prev) => !prev)}
          >
            <span className="lp-burger-line line-1" />
            <span className="lp-burger-line line-2" />
            <span className="lp-burger-line line-3" />
          </button>
        </div>
      </div>

      {mobileNavOpen && (
        <div
          className="lp-mobile-overlay is-open"
          onClick={() => setMobileNavOpen(false)}
        />
      )}
      <nav
        tabIndex={-1}
        className={`lp-mobile-drawer ${mobileNavOpen ? "is-open" : ""}`}
        aria-label="Mobile navigation"
        aria-hidden={!mobileNavOpen}
      >
        <button
          type="button"
          className="lp-mobile-link"
          tabIndex={mobileNavOpen ? 0 : -1}
          onClick={() => {
            setMobileNavOpen(false);
            onGoHome();
          }}
        >
          <NavHomeIcon size={16} />
          <span>Home</span>
        </button>
        <button
          type="button"
          className={`lp-mobile-link ${activeRoute === "match" ? "lp-mobile-link-accent" : ""}`}
          tabIndex={mobileNavOpen ? 0 : -1}
          onClick={() => {
            setMobileNavOpen(false);
            onOpenMatch?.();
          }}
        >
          <NavLiveFeedIcon size={16} />
          <span>Live Feed</span>
        </button>
        <button
          type="button"
          className={`lp-mobile-link ${activeRoute === "highlights" ? "lp-mobile-link-accent" : ""}`}
          tabIndex={mobileNavOpen ? 0 : -1}
          onClick={() => {
            setMobileNavOpen(false);
            onOpenHighlights?.();
          }}
        >
          <NavSparkleIcon size={16} />
          <span>AI Highlights</span>
        </button>
      </nav>
    </nav>
  );
}
