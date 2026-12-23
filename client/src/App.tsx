import { useCallback, useEffect, useState } from "react";
import { AuthModal } from "./components/AuthModal";
import { FeedTab } from "./components/FeedTab";
import { LandingPage } from "./components/LandingPage";
import { MatchHeader } from "./components/MatchHeader";
import { MatchNavbar } from "./components/MatchNavbar";
import { PredictTab } from "./components/PredictTab";
import { ScorecardTab } from "./components/ScorecardTab";
import { useMatchLive } from "./hooks/useMatchLive";
import { loadAuth, saveAuth } from "./lib/storage";
import type { AuthResponse, TabId } from "./types";

const MATCH_ID = "demo";
const DESKTOP_QUERY = "(min-width: 960px)";

function readRoute(): { path: "/" | "/match"; tab?: TabId } {
  if (typeof window === "undefined") return { path: "/" };
  const pathname = window.location.pathname.replace(/\/+$/, "") || "/";
  if (pathname === "/match") {
    const t = new URLSearchParams(window.location.search).get("tab");
    const tab: TabId | undefined =
      t === "feed" || t === "scorecard" || t === "predict" ? t : undefined;
    return { path: "/match", tab };
  }
  return { path: "/" };
}

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia(DESKTOP_QUERY).matches : false,
  );

  useEffect(() => {
    const mq = window.matchMedia(DESKTOP_QUERY);
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return isDesktop;
}

export function App() {
  const initial = readRoute();
  const [route, setRoute] = useState<"/" | "/match">(initial.path);
  const [activeTab, setActiveTab] = useState<TabId>(initial.tab ?? "feed");
  const [auth, setAuth] = useState<AuthResponse | null>(() => loadAuth());
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [pendingPredictNav, setPendingPredictNav] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const isDesktop = useIsDesktop();

  // Single shared live data & WebSocket hook reused across "/" and "/match"
  const live = useMatchLive(MATCH_ID);

  const navigate = useCallback((nextPath: "/" | "/match", tab?: TabId) => {
    const url = nextPath === "/match" && tab && tab !== "feed" ? `/match?tab=${tab}` : nextPath;
    if (window.location.pathname + window.location.search !== url) {
      window.history.pushState({}, "", url);
    }
    setRoute(nextPath);
    if (tab) setActiveTab(tab);
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const next = readRoute();
      setRoute(next.path);
      if (next.tab) setActiveTab(next.tab);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const handleOpenLogin = () => {
    setAuthMode("login");
    setPendingPredictNav(false);
    setAuthOpen(true);
  };

  const handlePlayPredictions = () => {
    if (auth?.user) {
      navigate("/match", "predict");
    } else {
      setAuthMode("signup");
      setPendingPredictNav(true);
      setAuthOpen(true);
    }
  };

  const handleAuthenticated = (next: AuthResponse) => {
    setAuth(next);
    saveAuth(next);
    if (pendingPredictNav) {
      setPendingPredictNav(false);
      navigate("/match", "predict");
    }
  };

  const handleLogout = () => {
    setAuth(null);
    saveAuth(null);
  };

  return (
    <div className="app-shell">
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {live.announcement}
      </div>

      {route === "/" ? (
        <LandingPage
          matchId={MATCH_ID}
          loading={live.loading}
          error={live.error}
          retry={live.retry}
          teamA={live.teamA}
          teamB={live.teamB}
          score={live.score}
          balls={live.balls}
          status={live.status}
          completedOverCount={live.completedOverCount}
          user={auth?.user ?? null}
          onOpenLogin={handleOpenLogin}
          onWatchLive={() => navigate("/match", "feed")}
          onOpenScorecard={() => navigate("/match", "scorecard")}
          onPlayPredictions={handlePlayPredictions}
        />
      ) : (
        <>
          <MatchNavbar
            roundLabel={live.score ? `Round ${live.score.round}` : "Live"}
            status={live.status}
            user={auth?.user ?? null}
            askOpen={askOpen}
            onToggleAsk={() => setAskOpen((prev) => !prev)}
            onOpenLogin={handleOpenLogin}
            onLogout={handleLogout}
            onGoHome={() => navigate("/")}
          />

          <MatchHeader
            teamA={live.teamA}
            teamB={live.teamB}
            score={live.score}
            balls={live.balls}
            status={live.status}
            scoreTick={live.scoreTick}
            latestBallSeq={live.latestBallSeq}
            flash={live.flash}
            activeTab={activeTab}
            onTabChange={setActiveTab}
            showTabs={!isDesktop}
            user={auth?.user ?? null}
            onOpenAuth={handleOpenLogin}
            onGoHome={() => navigate("/")}
          />

          <main className="main-content">
            {live.loading ? (
              <div
                className={isDesktop ? "desktop-grid" : "tab-panel"}
                aria-busy="true"
                aria-label="Loading live match"
              >
                <div className="card skeleton-card skel-feed-card">
                  <div className="skeleton-line skeleton-wide" />
                  <div className="skel-ball-row">
                    <span className="skeleton-circle" />
                    <div className="skeleton-line skel-grow" />
                  </div>
                  <div className="skel-ball-row">
                    <span className="skeleton-circle" />
                    <div className="skeleton-line skel-grow" />
                  </div>
                  <div className="skel-ball-row">
                    <span className="skeleton-circle" />
                    <div className="skeleton-line skeleton-short" />
                  </div>
                </div>
                <div className="card skeleton-card skel-table-card">
                  <div className="skeleton-line skeleton-wide" />
                  <div className="skeleton-line" />
                  <div className="skeleton-line" />
                  <div className="skeleton-line skeleton-short" />
                </div>
              </div>
            ) : live.error ? (
              <div className="tab-panel">
                <div className="card error-banner-card" role="alert">
                  <div className="error-banner-head">
                    <span className="error-banner-dot" aria-hidden="true" />
                    <h2 className="empty-title">Could not load live match</h2>
                  </div>
                  <p className="empty-copy">{live.error}</p>
                  <button type="button" className="btn-error-retry" onClick={live.retry}>
                    Retry connection
                  </button>
                </div>
              </div>
            ) : isDesktop ? (
              <div className="desktop-grid">
                <div className="desktop-col-feed">
                  <div className="section-label-row">
                    <h2 className="section-heading">Live Ball-by-Ball</h2>
                  </div>
                  <FeedTab
                    balls={live.balls}
                    latestBallSeq={live.latestBallSeq}
                    flash={live.flash}
                    asPanel={false}
                  />
                </div>

                <aside className="desktop-col-side" aria-label="Scorecard and Predictions">
                  <div className="section-label-row">
                    <h2 className="section-heading">Scorecard &amp; Stats</h2>
                  </div>
                  <ScorecardTab
                    balls={live.balls}
                    score={live.score}
                    teamA={live.teamA}
                    teamB={live.teamB}
                    initialReplaySeq={live.initialReplaySeq}
                    asPanel={false}
                  />

                  <div className="section-label-row section-label-spaced">
                    <h2 className="section-heading">Predict &amp; Leaderboard</h2>
                  </div>
                  <PredictTab
                    matchId={MATCH_ID}
                    score={live.score}
                    token={auth?.token ?? null}
                    user={auth?.user ?? null}
                    completedOverCount={live.completedOverCount}
                    onRequireAuth={handleOpenLogin}
                    onAuthExpired={handleLogout}
                    asPanel={false}
                  />
                </aside>
              </div>
            ) : (
              <>
                {activeTab === "feed" && (
                  <FeedTab
                    balls={live.balls}
                    latestBallSeq={live.latestBallSeq}
                    flash={live.flash}
                    asPanel
                  />
                )}
                {activeTab === "scorecard" && (
                  <ScorecardTab
                    balls={live.balls}
                    score={live.score}
                    teamA={live.teamA}
                    teamB={live.teamB}
                    initialReplaySeq={live.initialReplaySeq}
                    asPanel
                  />
                )}
                {activeTab === "predict" && (
                  <PredictTab
                    matchId={MATCH_ID}
                    score={live.score}
                    token={auth?.token ?? null}
                    user={auth?.user ?? null}
                    completedOverCount={live.completedOverCount}
                    onRequireAuth={handleOpenLogin}
                    onAuthExpired={handleLogout}
                    asPanel
                  />
                )}
              </>
            )}
          </main>
        </>
      )}

      <AuthModal
        open={authOpen}
        initialMode={authMode}
        user={auth?.user ?? null}
        onClose={() => {
          setAuthOpen(false);
          setPendingPredictNav(false);
        }}
        onAuthenticated={handleAuthenticated}
        onLogout={handleLogout}
      />
    </div>
  );
}
