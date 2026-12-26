import { useEffect, useRef, useState } from "react";
import { useFanChat } from "../hooks/useFanChat";
import { API_BASE } from "../lib/api";
import type { AuthUser, ChatListener, ConnectionStatus } from "../types";
import { ChatComposer } from "./ChatComposer";
import { ChatMessageItem } from "./ChatMessageItem";
import "./ChatPanel.css";

type ChatPanelProps = {
  matchId: string;
  token: string | null;
  user: AuthUser | null;
  status: ConnectionStatus;
  reconnectKey: number;
  subscribe: (listener: ChatListener) => () => void;
  onRequireAuth: () => void;
  onAuthExpired: () => void;
};

export function ChatPanel({
  matchId,
  token,
  user,
  status,
  reconnectKey,
  subscribe,
  onRequireAuth,
  onAuthExpired,
}: ChatPanelProps) {
  const {
    messages,
    loading,
    sending,
    error,
    cooldown,
    historyError,
    sendMessage,
    hideMessage,
    muteUser,
    retry,
    clearError,
  } = useFanChat({
    matchId,
    apiUrl: API_BASE,
    token,
    reconnectKey,
    subscribe,
    onAuthExpired,
  });

  const [notice, setNotice] = useState<string | null>(null);
  const [hasNewBelow, setHasNewBelow] = useState(false);

  const listRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  const didInitialScrollRef = useRef(false);
  const prevCountRef = useRef(0);

  const isLive = status === "live";
  const isAdmin = user?.role === "admin";

  // Scroll to bottom on open and when near bottom on new messages
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;

    const prevCount = prevCountRef.current;
    prevCountRef.current = messages.length;

    if (!didInitialScrollRef.current && messages.length > 0) {
      el.scrollTop = el.scrollHeight;
      didInitialScrollRef.current = true;
      nearBottomRef.current = true;
      setHasNewBelow(false);
      return;
    }

    if (messages.length > prevCount) {
      if (nearBottomRef.current) {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
        setHasNewBelow(false);
      } else {
        setHasNewBelow(true);
      }
    }
  }, [messages.length]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function handleListScroll() {
    const el = listRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const atBottom = distanceFromBottom < 80;
    nearBottomRef.current = atBottom;
    if (atBottom && hasNewBelow) {
      setHasNewBelow(false);
    }
  }

  function jumpToLatest() {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    nearBottomRef.current = true;
    setHasNewBelow(false);
  }

  async function handleHide(id: number) {
    await hideMessage(id);
    setNotice("Message hidden.");
  }

  async function handleMute(userId: number, userName: string) {
    const ok = Boolean(await muteUser(userId));
    if (ok) {
      setNotice(`Muted ${userName} for 10 minutes.`);
    }
    return ok;
  }

  return (
    <section className="card fc-card" aria-label="Fan Chat">
      <div className="fc-head">
        <div className="fc-head-row">
          <div className="fc-head-title-wrap">
            <span className="fc-head-icon" aria-hidden="true">
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4c0-1.1.9-2 2-2h8a2 2 0 0 1 2 2v5Z" />
                <path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1" />
              </svg>
            </span>

            <div>
              <h3 className="fc-title">Fan Chat</h3>
              <p className="fc-sub">Live match conversation</p>
            </div>
          </div>

          <span
            className={`fc-status-pill ${isLive ? "fc-status-pill--live" : "fc-status-pill--warn"}`}
          >
            <span className="fc-status-dot" aria-hidden="true" />
            <span>{isLive ? "Live" : "Reconnecting"}</span>
          </span>
        </div>
      </div>

      <div className="fc-body">
        <div
          ref={listRef}
          className="fc-list"
          role="log"
          aria-live="polite"
          aria-label="Fan chat messages"
          onScroll={handleListScroll}
        >
          {loading && (
            <div className="fc-empty">
              <p className="fc-empty-title">Loading chat...</p>
              <p className="fc-empty-sub">Fetching the latest fan messages.</p>
            </div>
          )}

          {!loading && historyError && messages.length === 0 && (
            <div className="fc-empty">
              <p className="fc-empty-title">Could not load chat history</p>
              <p className="fc-empty-sub">Check your connection and try again.</p>
              <button type="button" className="fc-retry-btn" onClick={retry}>
                Retry
              </button>
            </div>
          )}

          {!loading && !historyError && messages.length === 0 && (
            <div className="fc-empty">
              <p className="fc-empty-title">No messages yet</p>
              <p className="fc-empty-sub">Say hello and cheer on your team!</p>
            </div>
          )}

          {messages.map((msg) => (
            <ChatMessageItem
              key={msg.id}
              message={msg}
              isOwn={user?.id === msg.userId}
              isAdmin={isAdmin}
              onHide={handleHide}
              onMute={handleMute}
            />
          ))}
        </div>

        {hasNewBelow && (
          <button
            type="button"
            className="fc-new-msg-btn"
            onClick={jumpToLatest}
          >
            <span>New messages</span>
            <span aria-hidden="true">↓</span>
          </button>
        )}
      </div>

      {notice && (
        <div className="fc-banner fc-banner--info" role="status">
          <span>{notice}</span>
          <button
            type="button"
            className="fc-banner-close"
            aria-label="Dismiss notice"
            onClick={() => setNotice(null)}
          >
            ×
          </button>
        </div>
      )}

      {error && (
        <div className="fc-banner fc-banner--error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="fc-banner-close"
            aria-label="Dismiss error"
            onClick={clearError}
          >
            ×
          </button>
        </div>
      )}

      <ChatComposer
        isAuthenticated={Boolean(user && token)}
        sending={sending}
        cooldown={cooldown}
        onSend={sendMessage}
        onRequireAuth={onRequireAuth}
      />
    </section>
  );
}
