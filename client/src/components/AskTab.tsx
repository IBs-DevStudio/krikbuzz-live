import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { ApiError, askMatch } from "../lib/api";
import type { AuthUser } from "../types";
import { CricketBallLoader } from "./CricketGraphics";
import { VoiceAsk } from "./VoiceAsk";

type AskTabProps = {
  matchId: string;
  token: string | null;
  user: AuthUser | null;
  onRequireAuth: () => void;
  onAuthExpired: () => void;
  asPanel?: boolean;
};

type ChatMessage = {
  id: number;
  role: "user" | "assistant" | "error";
  text: string;
};

const EXAMPLE_QUESTIONS: { icon: string; text: string }[] = [
  { icon: "📊", text: "What is the current score?" },
  { icon: "🏏", text: "Who is the top scorer?" },
  { icon: "☝️", text: "Who has the most wickets?" },
  { icon: "💥", text: "Who hit the most sixes?" },
  { icon: "🎯", text: "What was the last wicket?" },
  { icon: "🔢", text: "How many extras so far?" },
];

function AiAvatar({ square = false }: { square?: boolean }) {
  return (
    <span
      className={`ask-ai-avatar ${
        square ? "ask-ai-avatar--square" : ""
      }`}
      aria-hidden="true"
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M12 3l1.9 4.3L18 9.2l-4.1 1.9L12 15.4l-1.9-4.3L6 9.2l4.1-1.9L12 3z" />
        <path d="M19 15l1 2.2L22 18l-2 1-1 2-1-2-2-1 2-.8 1-2.2z" />
      </svg>
    </span>
  );
}

function EmptyMatchBallArt() {
  return (
    <svg
      className="ask-empty-art"
      width="74"
      height="70"
      viewBox="0 0 74 70"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id="askSparkGrad"
          x1="0%"
          y1="0%"
          x2="100%"
          y2="100%"
        >
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#6D4AFF" />
        </linearGradient>

        <linearGradient
          id="askBallShade"
          x1="20%"
          y1="15%"
          x2="85%"
          y2="85%"
        >
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#F3EFFD" />
          <stop offset="100%" stopColor="#DED4FA" />
        </linearGradient>
      </defs>

      {/* Diagonal speed trails */}
      <path
        d="M8 49L16 41"
        stroke="#C5B6F6"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M7 59L21 45"
        stroke="#B29EF4"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M16 59L25 50"
        stroke="#C5B6F6"
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      {/* Cricket ball */}
      <circle
        cx="33"
        cy="36"
        r="15.5"
        fill="url(#askBallShade)"
        stroke="#5B3DE0"
        strokeWidth="2.4"
      />

      <path
        d="M26 22.5C30 28.5 29.5 34.5 20.5 38.5"
        stroke="#5B3DE0"
        strokeWidth="1.9"
        strokeLinecap="round"
      />

      <path
        d="M23.5 24.5C26.5 29 26 33.2 20 36"
        stroke="#7F66EB"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeDasharray="2.2 2.6"
      />

      <path
        d="M46.5 33.5C38 37.5 37.5 43.5 41 49.5"
        stroke="#5B3DE0"
        strokeWidth="1.9"
        strokeLinecap="round"
      />

      <path
        d="M46.5 36.2C40.5 39.2 40 43.5 43 48"
        stroke="#7F66EB"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeDasharray="2.2 2.6"
      />

      {/* Sparkles */}
      <path
        d="M46 6l1.3 3.2L50.5 10.5l-3.2 1.3L46 15l-1.3-3.2L41.5 10.5l3.2-1.3L46 6z"
        fill="#4FD1C5"
      />

      <path
        d="M57.5 9.5l2.1 5.4 5.4 2.1-5.4 2.1-2.1 5.4-2.1-5.4-5.4-2.1 5.4-2.1 2.1-5.4z"
        fill="#EDE8FC"
        stroke="url(#askSparkGrad)"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />

      <path
        d="M61 25.5l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1 1-2.5z"
        fill="#B7A3F6"
      />
    </svg>
  );
}

export function AskTab({
  matchId,
  token,
  user,
  onRequireAuth,
  onAuthExpired,
  asPanel = true,
}: AskTabProps) {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const nextIdRef = useRef(1);
  const inputRef = useRef<HTMLInputElement>(null);

  // Handle voice recognition results
  const handleVoiceTranscript = (text: string) => {
    setQuestion(text.slice(0, 200));
    inputRef.current?.focus();
  };

  // Send question to existing Ask AI backend
  const sendQuestion = async (rawText: string) => {
    const q = rawText.trim();

    if (!q || sending) return;

    if (!token || !user) {
      onRequireAuth();
      return;
    }

    setConfirmClear(false);

    const userMsgId = nextIdRef.current++;

    setMessages((prev) => [
      ...prev,
      {
        id: userMsgId,
        role: "user",
        text: q,
      },
    ]);

    setQuestion("");
    setSending(true);

    try {
      const res = await askMatch(matchId, token, q);

      const replyId = nextIdRef.current++;

      setMessages((prev) => [
        ...prev,
        {
          id: replyId,
          role: "assistant",
          text: res.answer,
        },
      ]);
    } catch (err) {
      const errId = nextIdRef.current++;

      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();

        setMessages((prev) => [
          ...prev,
          {
            id: errId,
            role: "error",
            text: "Your session expired. Please log in again.",
          },
        ]);
      } else if (err instanceof ApiError && err.status === 429) {
        setMessages((prev) => [
          ...prev,
          {
            id: errId,
            role: "error",
            text: "Slow down a little — you can ask up to 5 questions every 30 seconds.",
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: errId,
            role: "error",
            text:
              err instanceof Error
                ? err.message
                : "Could not get an answer right now.",
          },
        ]);
      }
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuestion(question);
  };

  const canClear = messages.length > 0 && !sending;

  const content = (
    <div className="ask-stack">
      <div className="card ask-card">

        {/* Header */}
        <div className="ask-head ask-head--gradient">
          <div className="ask-head-row">
            <div className="ask-head-title-row">
              <AiAvatar square />

              <div className="ask-head-copy">
                <h3 className="ask-title">Ask the Match</h3>

                <p className="ask-sub">
                  Score, top batter, wickets, boundaries, or extras
                  from this round.
                </p>
              </div>
            </div>

            {/* Clear conversation */}
            <div className="ask-clear-wrap">
              {confirmClear ? (
                <div
                  className="ask-clear-confirm"
                  role="group"
                  aria-label="Confirm clear chat"
                >
                  <button
                    type="button"
                    className="ask-clear-confirm-btn"
                    onClick={() => {
                      setMessages([]);
                      setConfirmClear(false);
                    }}
                  >
                    Clear
                  </button>

                  <button
                    type="button"
                    className="ask-clear-cancel-btn"
                    onClick={() => setConfirmClear(false)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="ask-clear-btn"
                  disabled={!canClear}
                  onClick={() => setConfirmClear(true)}
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                    <path d="M3 3v5h5" />
                  </svg>

                  <span>Clear chat</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Main body */}
        <div className="ask-body">

          {/* Authentication prompt */}
          {!user || !token ? (
            <div className="ask-auth-prompt">
              <p className="ask-auth-copy">
                Log in to ask live questions about this match.
              </p>

              <button
                type="button"
                className="btn-primary ask-login-btn"
                onClick={onRequireAuth}
              >
                Log in to Ask
              </button>
            </div>
          ) : null}

          {/* Suggested questions */}
          <div className="ask-suggestions-head">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 3l1.9 4.3L18 9.2l-4.1 1.9L12 15.4l-1.9-4.3L6 9.2l4.1-1.9L12 3z" />
            </svg>

            <span>Suggested Questions</span>
          </div>

          <div
            className="ask-examples"
            role="group"
            aria-label="Suggested questions"
          >
            {EXAMPLE_QUESTIONS.map((ex) => (
              <button
                key={ex.text}
                type="button"
                className="ask-chip"
                disabled={sending}
                onClick={() => void sendQuestion(ex.text)}
              >
                <span
                  className="ask-chip-icon"
                  aria-hidden="true"
                >
                  {ex.icon}
                </span>

                <span>{ex.text}</span>
              </button>
            ))}
          </div>

          {/* Conversation thread */}
          <div
            className="ask-thread"
            aria-live="polite"
            aria-label="Match answers"
          >
            {messages.length === 0 && !sending ? (
              <div className="ask-empty-state">
                <EmptyMatchBallArt />

                <h4 className="ask-empty-title">
                  Ask anything about this match
                </h4>

                <p className="ask-empty-sub">
                  Pick an example, type a question or use your
                  voice where supported.
                </p>

                <span className="ask-empty-note">
                  AI-powered live match insights updated ball-by-ball.
                </span>
              </div>
            ) : (
              messages.map((m) =>
                m.role === "assistant" ? (
                  <div
                    key={m.id}
                    className="ask-msg-row ask-msg-row--ai"
                  >
                    <AiAvatar />

                    <div className="ask-bubble ask-bubble--assistant">
                      {m.text}
                    </div>
                  </div>
                ) : (
                  <div
                    key={m.id}
                    className={`ask-bubble ask-bubble--${m.role}`}
                  >
                    {m.text}
                  </div>
                ),
              )
            )}

            {/* AI loading animation */}
            {sending && (
              <div className="ask-msg-row ask-msg-row--ai">
                <AiAvatar />

                <div className="ask-bubble ask-bubble--assistant ask-bubble--loading">
                  <CricketBallLoader label="Checking the scorebook…" />
                </div>
              </div>
            )}
          </div>

          {/* Question composer */}
          <form
            className="ask-form ask-composer"
            onSubmit={handleSubmit}
          >
            <span
              className="ask-composer-icon"
              aria-hidden="true"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M21 21l-4.3-4.3" />
              </svg>
            </span>

            <label
              htmlFor="ask-question-input"
              className="sr-only"
            >
              Ask a question about the current match
            </label>

            <input
              ref={inputRef}
              id="ask-question-input"
              type="text"
              className="ask-input ask-composer-input"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                user
                  ? "Ask about score, top scorer, wickets..."
                  : "Log in to ask a question..."
              }
              maxLength={200}
              disabled={sending}
              autoComplete="off"
            />

            {/* Voice Ask AI component */}
            <VoiceAsk
              disabled={sending || !user || !token}
              onTranscript={handleVoiceTranscript}
            />

            {/* Submit button */}
            <button
              type="submit"
              className="btn-primary ask-submit-btn ask-composer-btn"
              disabled={sending || !question.trim()}
            >
              <svg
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
                <line x1="22" y1="2" x2="11" y2="13" />
                <polygon points="22 2 15 22 11 13 2 9 22 2" />
              </svg>

              <span>{sending ? "Asking..." : "Ask"}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );

  if (!asPanel) return content;

  return (
    <div
      id="panel-ask"
      role="tabpanel"
      aria-labelledby="tab-ask"
      className="tab-panel"
    >
      {content}
    </div>
  );
}