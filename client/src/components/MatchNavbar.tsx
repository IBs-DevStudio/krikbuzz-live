import { useEffect, useRef, useState } from "react";
import { getInitials } from "../lib/cricket";
import { BrandEmblem } from "./CricketGraphics";
import type { AuthUser, ConnectionStatus } from "../types";

type MatchNavbarProps = {
  roundLabel: string;
  status: ConnectionStatus;
  user: AuthUser | null;
  askOpen: boolean;
  onToggleAsk: () => void;
  onOpenLogin: () => void;
  onLogout: () => void;
  onGoHome: () => void;
};

export function MatchNavbar({
  roundLabel,
  status,
  user,
  askOpen,
  onToggleAsk,
  onOpenLogin,
  onLogout,
  onGoHome,
}: MatchNavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement | null>(null);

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

  const statusText =
    status === "live" ? "Live" : status === "connecting" ? "Connecting" : "Reconnecting";

  return (
    <nav className="mc-navbar" aria-label="Match centre header">
      <div className="mc-navbar-inner">
        {/* Left: Back button + exact Krikbuzz logo & live dot */}
        <div className="mc-nav-left">
          <button
            type="button"
            className="mc-back-btn"
            onClick={onGoHome}
            aria-label="Back to home"
            title="Back to home"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M15 18l-6-6 6-6"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>

          <a
            href="/"
            className="mc-brand-link"
            onClick={(e) => {
              e.preventDefault();
              onGoHome();
            }}
            aria-label={`Krikbuzz home — status ${statusText}`}
          >
            <span className="mc-logo-wrap">
              <BrandEmblem />
              <span
                className={`mc-live-dot dot-${status}`}
                aria-hidden="true"
                title={statusText}
              />
            </span>
            <span className="mc-wordmark">Krikbuzz</span>
          </a>
        </div>

        {/* Center: breadcrumb */}
        <div className="mc-nav-center" aria-label="Current location">
          <span className="mc-breadcrumb">
            <span className="mc-crumb-base">Match Centre</span>
            <span className="mc-crumb-sep" aria-hidden="true">·</span>
            <span className="mc-crumb-round">{roundLabel}</span>
          </span>
        </div>

        {/* Right: Ask AI ghost button + Login / User dropdown */}
        <div className="mc-nav-right">
          <button
            type="button"
            className={`mc-ghost-btn mc-ask-btn ${askOpen ? "is-open" : ""}`}
            onClick={onToggleAsk}
            aria-label="Ask AI"
            aria-expanded={askOpen}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M21 12a8 8 0 0 1-8 8 8.4 8.4 0 0 1-3.4-.7L4 21l1.5-4.8A7.9 7.9 0 0 1 5 12a8 8 0 1 1 16 0z"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <circle cx="9.5" cy="12" r="1" fill="currentColor" />
              <circle cx="12.5" cy="12" r="1" fill="currentColor" />
              <circle cx="15.5" cy="12" r="1" fill="currentColor" />
            </svg>
            <span className="mc-btn-label">Ask AI</span>
          </button>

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
                className="mc-avatar-btn"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-label={`Account menu for ${user.name}`}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
              >
                <span className="mc-avatar-circle" aria-hidden="true">
                  {getInitials(user.name)}
                </span>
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
        </div>
      </div>
    </nav>
  );
}
