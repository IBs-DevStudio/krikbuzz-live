import { useRef, useState } from "react";
import type { FormEvent } from "react";

const QUICK_EMOJIS = ["👍", "👏", "🔥", "❤️", "🎉", "😮"] as const;
const MAX_MESSAGE_LENGTH = 200;

type ChatComposerProps = {
  isAuthenticated: boolean;
  sending: boolean;
  cooldown: number;
  onSend: (text: string) => Promise<boolean>;
  onRequireAuth: () => void;
};

export function ChatComposer({
  isAuthenticated,
  sending,
  cooldown,
  onSend,
  onRequireAuth,
}: ChatComposerProps) {
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  if (!isAuthenticated) {
    return (
      <div className="fc-guest-bar">
        <p className="fc-guest-copy">Log in to join the conversation</p>
        <button
          type="button"
          className="btn-primary fc-guest-btn"
          onClick={onRequireAuth}
        >
          Log in
        </button>
      </div>
    );
  }

  const trimmed = text.trim();
  const canSend = trimmed.length > 0 && !sending && cooldown <= 0;
  const nearLimit = text.length >= 150;
  const atLimit = text.length >= MAX_MESSAGE_LENGTH;

  function insertEmoji(emoji: string) {
    setText((prev) => {
      if (prev.length + emoji.length > MAX_MESSAGE_LENGTH) {
        return prev;
      }
      return `${prev}${emoji}`;
    });
    inputRef.current?.focus();
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSend) return;
    const ok = await onSend(text);
    if (ok) {
      setText("");
    }
  }

  return (
    <div className="fc-composer-wrap">
      <div className="fc-emoji-row" role="group" aria-label="Quick emojis">
        {QUICK_EMOJIS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            className="fc-emoji-btn"
            disabled={sending || text.length + emoji.length > MAX_MESSAGE_LENGTH}
            aria-label={`Insert ${emoji}`}
            onClick={() => insertEmoji(emoji)}
          >
            {emoji}
          </button>
        ))}

        {nearLimit && (
          <span
            className={`fc-char-count ${atLimit ? "fc-char-count--max" : ""}`}
            aria-live="polite"
          >
            {text.length}/{MAX_MESSAGE_LENGTH}
          </span>
        )}
      </div>

      {cooldown > 0 && (
        <div className="fc-cooldown-bar" role="status" aria-live="polite">
          Slow down a little — you can send again in{" "}
          <strong>{cooldown}s</strong>
        </div>
      )}

      {sending && (
        <div className="fc-sending-bar" role="status" aria-live="polite">
          <span className="fc-sending-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span>Sending message...</span>
        </div>
      )}

      <form className="fc-form" onSubmit={(e) => void handleSubmit(e)}>
        <input
          ref={inputRef}
          type="text"
          className="fc-input"
          value={text}
          maxLength={MAX_MESSAGE_LENGTH}
          placeholder="Send a message..."
          aria-label="Send a message"
          disabled={sending}
          onChange={(e) => setText(e.target.value.slice(0, MAX_MESSAGE_LENGTH))}
        />

        <button
          type="submit"
          className="fc-send-btn"
          disabled={!canSend}
          aria-label={sending ? "Sending message" : "Send message"}
        >
          {sending ? (
            <span className="fc-send-spinner" aria-hidden="true" />
          ) : (
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          )}
        </button>
      </form>
    </div>
  );
}
