import type { RefObject } from "react";
import { getInitials } from "../lib/cricket";
import type { AuthUser } from "../types";
import { BrandEmblem } from "./CricketGraphics";
import { PushToggle } from "./PushToggle";
import "./AccountModal.css";

type AccountModalProps = {
  user: AuthUser;
  token: string | null;
  closeBtnRef: RefObject<HTMLButtonElement>;
  onClose: () => void;
  onLogout: () => void;
};

export function AccountModal({
  user,
  token,
  closeBtnRef,
  onClose,
  onLogout,
}: AccountModalProps) {
  const roleLabel = user.role === "admin" ? "Admin" : "Fan";

  return (
    <div className="account-modal">
      <div className="account-header-strip">
        <svg
          className="account-header-seam"
          viewBox="0 0 320 120"
          fill="none"
          aria-hidden="true"
        >
          <circle cx="272" cy="36" r="54" stroke="rgba(255,255,255,0.1)" strokeWidth="2" />
          <path
            d="M236 0C258 26 278 48 308 72"
            stroke="rgba(255,255,255,0.14)"
            strokeWidth="2"
            strokeDasharray="5 5"
            strokeLinecap="round"
          />
          <path
            d="M244 -6C266 20 286 42 316 66"
            stroke="rgba(255,255,255,0.1)"
            strokeWidth="1.5"
            strokeDasharray="4 5"
            strokeLinecap="round"
          />
        </svg>

        <div className="auth-sheet-handle" aria-hidden="true" />
        <div className="account-header-top">
          <div className="account-header-brand">
            <BrandEmblem />
            <span className="account-header-brand-name">KRIKBUZZ</span>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="account-close-btn"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <h2 id="auth-dialog-title" className="account-header-title">
          My Account
        </h2>
        <p className="account-header-sub">
          Manage your profile and match preferences.
        </p>
      </div>

      <div className="account-body">
        <section className="account-profile-card" aria-label="Profile">
          <div className="account-avatar" aria-hidden="true">
            {getInitials(user.name)}
          </div>
          <div className="account-profile-info">
            <div className="account-name-row">
              <span className="account-name">{user.name}</span>
              <span className={`account-role-badge account-role--${user.role === "admin" ? "admin" : "fan"}`}>
                {roleLabel}
              </span>
            </div>
            <div className="account-email">{user.email}</div>
            <div className="account-status-row">
              <span className="account-status-dot" aria-hidden="true" />
              <span>Signed in</span>
            </div>
          </div>
        </section>

        <section className="account-prefs-card" aria-label="Match preferences">
          <h3 className="account-prefs-heading">Match Preferences</h3>
          <PushToggle token={token} onLogin={onClose} />
        </section>

        <button
          type="button"
          className="account-logout-btn"
          onClick={() => {
            onLogout();
            onClose();
          }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
          <span>Log out</span>
        </button>
      </div>
    </div>
  );
}
