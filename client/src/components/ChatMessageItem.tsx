import { useEffect, useRef, useState } from "react";
import type { ChatMessage } from "../types";

const AVATAR_PALETTES = [
  { bg: "#ede9fe", fg: "#4c1d95" },
  { bg: "#dbeafe", fg: "#1e40af" },
  { bg: "#dcfce7", fg: "#166534" },
  { bg: "#fef3c7", fg: "#92400e" },
  { bg: "#fce7f3", fg: "#9d174d" },
  { bg: "#e0f2fe", fg: "#075985" },
  { bg: "#f3e8ff", fg: "#6b21a8" },
  { bg: "#ffedd5", fg: "#9a3412" },
];

function getAvatarPalette(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % AVATAR_PALETTES.length;
  return AVATAR_PALETTES[index];
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function formatTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

type ChatMessageItemProps = {
  message: ChatMessage;
  isOwn: boolean;
  isAdmin: boolean;
  onHide: (id: number) => Promise<void>;
  onMute: (userId: number, userName: string) => Promise<boolean>;
};

export function ChatMessageItem({
  message,
  isOwn,
  isAdmin,
  onHide,
  onMute,
}: ChatMessageItemProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"hide" | "mute" | null>(null);
  const [busy, setBusy] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const palette = getAvatarPalette(message.userName || String(message.userId));
  const initials = getInitials(message.userName);
  const timeLabel = formatTime(message.createdAt);

  useEffect(() => {
    if (!menuOpen) return;

    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setConfirmAction(null);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenuOpen(false);
        setConfirmAction(null);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  async function handleConfirmHide() {
    if (busy) return;
    setBusy(true);
    try {
      await onHide(message.id);
      setMenuOpen(false);
      setConfirmAction(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmMute() {
    if (busy) return;
    setBusy(true);
    try {
      await onMute(message.userId, message.userName);
      setMenuOpen(false);
      setConfirmAction(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article
      className={`fc-msg ${isOwn ? "fc-msg--own" : ""}`}
      aria-label={`Message from ${isOwn ? "you" : message.userName}`}
    >
      <span
        className="fc-avatar"
        style={{ backgroundColor: palette.bg, color: palette.fg }}
        aria-hidden="true"
      >
        {initials}
      </span>

      <div className="fc-msg-body">
        <div className="fc-msg-meta">
          <span className="fc-msg-author">{message.userName}</span>
          {isOwn && <span className="fc-you-badge">You</span>}
          {timeLabel && <time className="fc-msg-time" dateTime={message.createdAt}>{timeLabel}</time>}

          {isAdmin && (
            <div className="fc-mod-wrap" ref={menuRef}>
              <button
                type="button"
                className="fc-mod-trigger"
                aria-label={`Moderation options for ${message.userName}`}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setMenuOpen((prev) => !prev);
                  setConfirmAction(null);
                }}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="5" r="2" />
                  <circle cx="12" cy="12" r="2" />
                  <circle cx="12" cy="19" r="2" />
                </svg>
              </button>

              {menuOpen && (
                <div className="fc-mod-menu" role="menu">
                  {confirmAction === "hide" ? (
                    <div className="fc-mod-confirm">
                      <span className="fc-mod-confirm-label">Hide this message?</span>
                      <div className="fc-mod-confirm-actions">
                        <button
                          type="button"
                          className="fc-mod-btn fc-mod-btn--danger"
                          disabled={busy}
                          onClick={() => void handleConfirmHide()}
                        >
                          {busy ? "Hiding..." : "Confirm"}
                        </button>
                        <button
                          type="button"
                          className="fc-mod-btn"
                          disabled={busy}
                          onClick={() => setConfirmAction(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : confirmAction === "mute" ? (
                    <div className="fc-mod-confirm">
                      <span className="fc-mod-confirm-label">
                        Mute {message.userName} for 10m?
                      </span>
                      <div className="fc-mod-confirm-actions">
                        <button
                          type="button"
                          className="fc-mod-btn fc-mod-btn--danger"
                          disabled={busy}
                          onClick={() => void handleConfirmMute()}
                        >
                          {busy ? "Muting..." : "Confirm"}
                        </button>
                        <button
                          type="button"
                          className="fc-mod-btn"
                          disabled={busy}
                          onClick={() => setConfirmAction(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        role="menuitem"
                        className="fc-mod-item"
                        onClick={() => setConfirmAction("hide")}
                      >
                        Hide message
                      </button>
                      {!isOwn && (
                        <button
                          type="button"
                          role="menuitem"
                          className="fc-mod-item fc-mod-item--danger"
                          onClick={() => setConfirmAction("mute")}
                        >
                          Mute user for 10 minutes
                        </button>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <p className="fc-msg-text">{message.text}</p>
      </div>
    </article>
  );
}
