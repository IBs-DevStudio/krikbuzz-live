import { hasCurrentInningsAi } from "./lib/cricket";
import { useCallback, useEffect, useRef, useState } from "react";
import { AskTab } from "./components/AskTab";
import { AuthModal } from "./components/AuthModal";
import { ChatPanel } from "./components/ChatPanel";
import { AskSparkleIcon } from "./components/CricketGraphics";
import { FeedTab } from "./components/FeedTab";
import { LandingPage } from "./components/LandingPage";
import { MatchHeader } from "./components/MatchHeader";
import { MatchNavbar } from "./components/MatchNavbar";
import { PredictTab } from "./components/PredictTab";
import { ScorecardTab } from "./components/ScorecardTab";
import { SquadsPanel } from "./components/SquadsPanel";
import { OfflineScorecard } from "./components/OfflineScorecard";
import { HighlightsPage } from "./pages/HighlightsPage";
import { useWicketSound } from "./hooks/useWicketSound";

import { useMatchLive } from "./hooks/useMatchLive";
import { useOfflineScore } from "./hooks/useOfflineScore";

import { loadAuth, saveAuth } from "./lib/storage";
import type { AuthResponse, TabId } from "./types";

const MATCH_ID = "demo";
const DESKTOP_QUERY = "(min-width: 960px)";

type RouteState = {
  path: "/" | "/match" | "/highlights";
  tab?: TabId;
  round?: number;
  innings?: 1 | 2;
};

function readRoute(): RouteState {
  if (typeof window === "undefined") return { path: "/" };
  const pathname = window.location.pathname.replace(/\/+$/, "") || "/";
  const params = new URLSearchParams(window.location.search);

  if (pathname === "/highlights") {
    const rawRound = Number(params.get("round"));
    const rawInn = Number(params.get("innings"));
    return {
      path: "/highlights",
      round: Number.isInteger(rawRound) && rawRound >= 1 ? rawRound : undefined,
      innings: rawInn === 1 || rawInn === 2 ? rawInn : undefined,
    };
  }

  if (pathname === "/match") {
    const t = params.get("tab");
    const tab: TabId | undefined =
      t === "feed" || t === "scorecard" || t === "predict" || t === "ask" || t === "chat"
        ? t
        : undefined;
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
  const [route, setRoute] = useState<"/" | "/match" | "/highlights">(initial.path);
  const [highlightsQuery, setHighlightsQuery] = useState<{
    round?: number;
    innings?: 1 | 2;
  }>({ round: initial.round, innings: initial.innings });
  const [activeTab, setActiveTab] = useState<TabId>(initial.tab ?? "feed");
  const [sideTab, setSideTab] = useState<"stats" | "squads" | "predict" | "ask" | "chat">(
    initial.tab === "predict"
      ? "predict"
      : initial.tab === "ask"
        ? "ask"
        : initial.tab === "chat"
          ? "chat"
          : "stats",
  );
  const [mobileScoreSubTab, setMobileScoreSubTab] = useState<"stats" | "squads">("stats");
  const [auth, setAuth] = useState<AuthResponse | null>(() => loadAuth());
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [pendingPredictNav, setPendingPredictNav] = useState(false);
  const [chatUnreadCount, setChatUnreadCount] = useState(0);
  const seenChatIdsRef = useRef(new Set<number>());
  const isDesktop = useIsDesktop();

  // Single shared live data & WebSocket hook reused across "/" and "/match"
  const live = useMatchLive(MATCH_ID);
  useWicketSound();

  const isChatActive =
    route === "/match" && (isDesktop ? sideTab === "chat" : activeTab === "chat");

  useEffect(() => {
    if (isChatActive) {
      setChatUnreadCount(0);
    }
  }, [isChatActive]);

  useEffect(() => {
    return live.subscribeChat((event) => {
      if (event.type !== "chat") return;
      const msg = event.message;
      if (seenChatIdsRef.current.has(msg.id)) return;
      seenChatIdsRef.current.add(msg.id);
      if (auth?.user?.id === msg.userId) return;
      if (!isChatActive) {
        setChatUnreadCount((prev) => prev + 1);
      }
    });
  }, [live.subscribeChat, auth?.user?.id, isChatActive]);

  const navigate = useCallback(
    (
      nextPath: "/" | "/match" | "/highlights",
      tab?: TabId,
      hlParams?: { round?: number; innings?: 1 | 2 },
    ) => {
      let url: string = nextPath;
      if (nextPath === "/match" && tab && tab !== "feed") {
        url = `/match?tab=${tab}`;
      } else if (nextPath === "/highlights" && hlParams?.round) {
        const qs = new URLSearchParams({ round: String(hlParams.round) });
        if (hlParams.innings) qs.set("innings", String(hlParams.innings));
        url = `/highlights?${qs.toString()}`;
      }
      if (window.location.pathname + window.location.search !== url) {
        window.history.pushState({}, "", url);
      }
      setRoute(nextPath);
      if (nextPath === "/highlights") {
        setHighlightsQuery({ round: hlParams?.round, innings: hlParams?.innings });
      }
      if (tab) {
        setActiveTab(tab);
        if (tab === "predict" || tab === "ask" || tab === "chat") setSideTab(tab);
      }
      window.scrollTo({ top: 0 });
    },
    [],
  );

  useEffect(() => {
    const onPopState = () => {
      const next = readRoute();
      setRoute(next.path);
      if (next.path === "/highlights") {
        setHighlightsQuery({ round: next.round, innings: next.innings });
      }
      if (next.tab) {
        setActiveTab(next.tab);
        if (next.tab === "predict" || next.tab === "ask" || next.tab === "chat") {
          setSideTab(next.tab);
        }
      }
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

  // Offline PWA Scorecard
  const { isOffline, cachedScore } = useOfflineScore({
    matchId: MATCH_ID,
    teamA: live.teamA,
    teamB: live.teamB,
    score: live.score,
    balls: live.balls,
    lastSeq: live.lastSeq,
    initialReplaySeq: live.initialReplaySeq,
    status: live.status,
  });

  // Recover connection when internet returns
  useEffect(() => {
    const handleOnline = () => {
      if (live.error) {
        live.retry();
      }
    };

    window.addEventListener("online", handleOnline);

    return () => {
      window.removeEventListener("online", handleOnline);
    };
  }, [live.error, live.retry]);

  // Show saved scorecard when offline
  if (isOffline) {
    return <OfflineScorecard data={cachedScore} />;
  }

  return (
    <div className={route === "/match" ? "app-shell app-shell--match" : "app-shell"}>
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
          onOpenHighlights={() => navigate("/highlights")}
          onPlayPredictions={handlePlayPredictions}
        />
      ) : route === "/highlights" ? (
        <HighlightsPage
          matchId={MATCH_ID}
          loading={live.loading}
          error={live.error}
          retry={live.retry}
          teamA={live.teamA}
          teamB={live.teamB}
          score={live.score}
          balls={live.balls}
          status={live.status}
          initialReplaySeq={live.initialReplaySeq}
          inningsSummaries={live.inningsSummaries}
          onSummaryLoaded={live.upsertInningsSummary}
          initialRound={highlightsQuery.round}
          initialInnings={highlightsQuery.innings}
          onSelectionChange={(round, innings) => {
            const url = `/highlights?round=${round}&innings=${innings}`;
            if (window.location.pathname + window.location.search !== url) {
              window.history.replaceState({}, "", url);
            }
            setHighlightsQuery({ round, innings });
          }}
          onGoHome={() => navigate("/")}
          onBackToMatch={(tab) => navigate("/match", tab ?? "feed")}
          user={auth?.user ?? null}
          token={auth?.token ?? null}
          onOpenLogin={handleOpenLogin}
          onLogout={handleLogout}
        />
      ) : (
        <>
          <MatchNavbar
            token={auth?.token ?? null}
            roundLabel={live.score ? `Round ${live.score.round}` : "Live"}
            status={live.status}
            user={auth?.user ?? null}
            balls={live.balls}
            score={live.score}
            teamA={live.teamA}
            teamB={live.teamB}
            askOpen={isDesktop ? sideTab === "ask" : activeTab === "ask"}
            activeRoute="match"
            onOpenMatch={() => navigate("/match", "feed")}
            onOpenHighlights={() => navigate("/highlights")}
            onToggleAsk={() => {
              if (isDesktop) {
                setSideTab("ask");
                document.querySelector(".desktop-col-side")?.scrollIntoView({ behavior: "smooth", block: "start" });
              } else {
                setActiveTab("ask");
                document.querySelector(".main-content")?.scrollIntoView({ behavior: "smooth", block: "start" });
              }
            }}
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
            mobileScoreSubTab={mobileScoreSubTab}
            onMobileScoreSubTabChange={setMobileScoreSubTab}
            showTabs={!isDesktop}
            chatUnreadCount={chatUnreadCount}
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
                  <div className="feed-header-bar">
                    <div className="feed-header-left">
                      <span className="feed-header-icon" aria-hidden="true">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                          <circle cx="12" cy="12" r="9" />
                          <path d="M7.5 6.5c2 3.5 2 7.5 0 11" />
                          <path d="M16.5 6.5c-2 3.5-2 7.5 0 11" />
                        </svg>
                      </span>
                      <h2 className="section-heading">Live Ball-by-Ball</h2>
                    </div>
                    <div className="feed-header-right">
                      {hasCurrentInningsAi(live.balls) && (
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
                        {live.balls.length} {live.balls.length === 1 ? "ball" : "balls"}
                      </span>
                    </div>
                  </div>
                  <FeedTab
                    balls={live.balls}
                    latestBallSeq={live.latestBallSeq}
                    flash={live.flash}
                    asPanel={false}
                  />
                </div>

                <aside className="desktop-col-side" aria-label="Stats, Squads, Predictions, Ask, and Fan Chat">
                  <div
                    className="side-switcher"
                    role="tablist"
                    aria-label="Match insights"
                    style={
                      {
                        "--side-count": 5,
                        "--side-idx":
                          sideTab === "stats"
                            ? 0
                            : sideTab === "squads"
                              ? 1
                              : sideTab === "predict"
                                ? 2
                                : sideTab === "ask"
                                  ? 3
                                  : 4,
                      } as React.CSSProperties
                    }
                  >
                    <span className="side-switcher-thumb" aria-hidden="true" />
                    <button
                      type="button"
                      role="tab"
                      aria-selected={sideTab === "stats"}
                      className={`side-switcher-btn ${sideTab === "stats" ? "is-active" : ""}`}
                      onClick={() => setSideTab("stats")}
                    >
                      <span className="side-switcher-icon" aria-hidden="true">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M18 20V10" />
                          <path d="M12 20V4" />
                          <path d="M6 20v-6" />
                        </svg>
                      </span>
                      <span className="side-switcher-label">Stats</span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={sideTab === "squads"}
                      className={`side-switcher-btn ${sideTab === "squads" ? "is-active" : ""}`}
                      onClick={() => setSideTab("squads")}
                    >
                      <span className="side-switcher-icon" aria-hidden="true">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                          <circle cx="9" cy="7" r="3.5" />
                          <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                          <path d="M16 3.5a3.5 3.5 0 0 1 0 6.8" />
                        </svg>
                      </span>
                      <span className="side-switcher-label">Squads</span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={sideTab === "predict"}
                      className={`side-switcher-btn ${sideTab === "predict" ? "is-active" : ""}`}
                      onClick={() => setSideTab("predict")}
                    >
                      <span className="side-switcher-icon" aria-hidden="true">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
                          <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
                          <path d="M4 22h16" />
                          <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
                          <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
                          <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
                        </svg>
                      </span>
                      <span className="side-switcher-label">Predict</span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={sideTab === "ask"}
                      className={`side-switcher-btn ${sideTab === "ask" ? "is-active" : ""}`}
                      onClick={() => setSideTab("ask")}
                    >
                      <span className="side-switcher-icon" aria-hidden="true">
                        <AskSparkleIcon size={16} />
                      </span>
                      <span className="side-switcher-label">Ask</span>
                    </button>

                    <button
                      type="button"
                      role="tab"
                      aria-selected={sideTab === "chat"}
                      className={`side-switcher-btn ${sideTab === "chat" ? "is-active" : ""}`}
                      onClick={() => setSideTab("chat")}
                    >
                      <span className="side-switcher-icon" aria-hidden="true">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4c0-1.1.9-2 2-2h8a2 2 0 0 1 2 2v5Z" />
                          <path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1" />
                        </svg>
                      </span>
                      <span className="side-switcher-label">Chat</span>
                      {chatUnreadCount > 0 && (
                        <span className="chat-unread-badge" aria-label={`${chatUnreadCount} unread messages`}>
                          {chatUnreadCount > 99 ? "99+" : chatUnreadCount}
                        </span>
                      )}
                    </button>
                  </div>

                  <div key={sideTab} className="side-panel-stage" role="tabpanel">
                    {sideTab === "stats" && (
                      <ScorecardTab
                        matchId={MATCH_ID}
                        balls={live.balls}
                        score={live.score}
                        teamA={live.teamA}
                        teamB={live.teamB}
                        initialReplaySeq={live.initialReplaySeq}
                        inningsSummaries={live.inningsSummaries}
                        onSummaryLoaded={live.upsertInningsSummary}
                        onOpenHighlights={(r, inn) =>
                          navigate("/highlights", undefined, { round: r, innings: inn })
                        }
                        asPanel={false}
                      />
                    )}
                    {sideTab === "squads" && (
                      <SquadsPanel
                        balls={live.balls}
                        score={live.score}
                        teamA={live.teamA}
                        teamB={live.teamB}
                      />
                    )}
                    {sideTab === "predict" && (
                      <PredictTab
                        matchId={MATCH_ID}
                        score={live.score}
                        balls={live.balls}
                        token={auth?.token ?? null}
                        user={auth?.user ?? null}
                        completedOverCount={live.completedOverCount}
                        onRequireAuth={handleOpenLogin}
                        onAuthExpired={handleLogout}
                        asPanel={false}
                      />
                    )}
                    {sideTab === "ask" && (
                      <AskTab
                        matchId={MATCH_ID}
                        token={auth?.token ?? null}
                        user={auth?.user ?? null}
                        onRequireAuth={handleOpenLogin}
                        onAuthExpired={handleLogout}
                        asPanel={false}
                      />
                    )}
                    {sideTab === "chat" && (
                      <ChatPanel
                        matchId={MATCH_ID}
                        token={auth?.token ?? null}
                        user={auth?.user ?? null}
                        status={live.status}
                        reconnectKey={live.chatReconnectKey}
                        subscribe={live.subscribeChat}
                        onRequireAuth={handleOpenLogin}
                        onAuthExpired={handleLogout}
                      />
                    )}
                  </div>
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
                  <div className="tab-panel">
                    <div
                      className="side-switcher side-switcher--compact"
                      role="tablist"
                      aria-label="Scorecard and Squad Info"
                      style={
                        {
                          "--side-idx": mobileScoreSubTab === "stats" ? 0 : 1,
                          "--side-count": 2,
                        } as React.CSSProperties
                      }
                    >
                      <span className="side-switcher-thumb" aria-hidden="true" />
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mobileScoreSubTab === "stats"}
                        className={`side-switcher-btn ${mobileScoreSubTab === "stats" ? "is-active" : ""}`}
                        onClick={() => setMobileScoreSubTab("stats")}
                      >
                        <span className="side-switcher-icon" aria-hidden="true">
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M18 20V10" />
                            <path d="M12 20V4" />
                            <path d="M6 20v-6" />
                          </svg>
                        </span>
                        <span className="side-switcher-label">Stats</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={mobileScoreSubTab === "squads"}
                        className={`side-switcher-btn ${mobileScoreSubTab === "squads" ? "is-active" : ""}`}
                        onClick={() => setMobileScoreSubTab("squads")}
                      >
                        <span className="side-switcher-icon" aria-hidden="true">
                          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                            <circle cx="9" cy="7" r="3.5" />
                            <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                            <path d="M16 3.5a3.5 3.5 0 0 1 0 6.8" />
                          </svg>
                        </span>
                        <span className="side-switcher-label">Squads</span>
                      </button>
                    </div>
                    <div key={mobileScoreSubTab} className="side-panel-stage">
                      {mobileScoreSubTab === "stats" ? (
                        <ScorecardTab
                          matchId={MATCH_ID}
                          balls={live.balls}
                          score={live.score}
                          teamA={live.teamA}
                          teamB={live.teamB}
                          initialReplaySeq={live.initialReplaySeq}
                          inningsSummaries={live.inningsSummaries}
                          onSummaryLoaded={live.upsertInningsSummary}
                          onOpenHighlights={(r, inn) =>
                            navigate("/highlights", undefined, { round: r, innings: inn })
                          }
                          asPanel={false}
                        />
                      ) : (
                        <SquadsPanel
                          balls={live.balls}
                          score={live.score}
                          teamA={live.teamA}
                          teamB={live.teamB}
                        />
                      )}
                    </div>
                  </div>
                )}
                {activeTab === "predict" && (
                  <PredictTab
                    matchId={MATCH_ID}
                    score={live.score}
                    balls={live.balls}
                    token={auth?.token ?? null}
                    user={auth?.user ?? null}
                    completedOverCount={live.completedOverCount}
                    onRequireAuth={handleOpenLogin}
                    onAuthExpired={handleLogout}
                    asPanel
                  />
                )}
                {activeTab === "ask" && (
                  <AskTab
                    matchId={MATCH_ID}
                    token={auth?.token ?? null}
                    user={auth?.user ?? null}
                    onRequireAuth={handleOpenLogin}
                    onAuthExpired={handleLogout}
                    asPanel
                  />
                )}
                {activeTab === "chat" && (
                  <ChatPanel
                    matchId={MATCH_ID}
                    token={auth?.token ?? null}
                    user={auth?.user ?? null}
                    status={live.status}
                    reconnectKey={live.chatReconnectKey}
                    subscribe={live.subscribeChat}
                    onRequireAuth={handleOpenLogin}
                    onAuthExpired={handleLogout}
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
        token={auth?.token ?? null}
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