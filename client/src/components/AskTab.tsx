import { FormEvent, useRef, useState } from "react";
import { ApiError, askMatch } from "../lib/api";
import type { AuthUser } from "../types";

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

const EXAMPLE_QUESTIONS = [
  "What is the current score?",
  "Who is the top scorer?",
  "Who has the most wickets?",
  "Who hit the most sixes?",
  "What was the last wicket?",
  "How many extras so far?",
];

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
  const nextIdRef = useRef(1);

  const sendQuestion = async (rawText: string) => {
    const q = rawText.trim();
    if (!q || sending) return;

    if (!token || !user) {
      onRequireAuth();
      return;
    }

    const userMsgId = nextIdRef.current++;
    setMessages((prev) => [...prev, { id: userMsgId, role: "user", text: q }]);
    setQuestion("");
    setSending(true);

    try {
      const res = await askMatch(matchId, token, q);
      const replyId = nextIdRef.current++;
      setMessages((prev) => [...prev, { id: replyId, role: "assistant", text: res.answer }]);
    } catch (err) {
      const errId = nextIdRef.current++;
      if (err instanceof ApiError && err.status === 401) {
        onAuthExpired();
        setMessages((prev) => [
          ...prev,
          { id: errId, role: "error", text: "Your session expired. Please log in again." },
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
            text: err instanceof Error ? err.message : "Could not get an answer right now.",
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

  const content = (
    <div className="ask-stack">
      <div className="card ask-card">
        <div className="ask-head">
          <div className="ask-head-title-row">
            <span className="ask-head-icon" aria-hidden="true">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              </svg>
            </span>
            <div>
              <h3 className="ask-title">Ask the Match</h3>
              <p className="ask-sub">
                Ask about the current round&apos;s score, top batter, wickets, boundaries, or extras.
              </p>
            </div>
          </div>
        </div>

        {!user || !token ? (
          <div className="ask-auth-prompt">
            <p className="ask-auth-copy">
              Log in to ask live questions about this match.
            </p>
            <button type="button" className="btn-primary ask-login-btn" onClick={onRequireAuth}>
              Log in to Ask
            </button>
          </div>
        ) : null}

        <div className="ask-examples" role="group" aria-label="Example questions">
          {EXAMPLE_QUESTIONS.map((ex) => (
            <button
              key={ex}
              type="button"
              className="ask-chip"
              disabled={sending}
              onClick={() => void sendQuestion(ex)}
            >
              {ex}
            </button>
          ))}
        </div>

        <div className="ask-thread" aria-live="polite" aria-label="Match answers">
          {messages.length === 0 && !sending ? (
            <p className="ask-empty">
              Pick an example above or type a question about the current round.
            </p>
          ) : (
            messages.map((m) => (
              <div key={m.id} className={`ask-bubble ask-bubble--${m.role}`}>
                {m.text}
              </div>
            ))
          )}
          {sending && (
            <div className="ask-bubble ask-bubble--assistant ask-typing" aria-label="Thinking">
              <span className="ask-typing-dot" />
              <span className="ask-typing-dot" />
              <span className="ask-typing-dot" />
            </div>
          )}
        </div>

        <form className="ask-form" onSubmit={handleSubmit}>
          <label htmlFor="ask-question-input" className="sr-only">
            Ask a question about the current match
          </label>
          <input
            id="ask-question-input"
            type="text"
            className="ask-input"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={user ? "Ask about score, top scorer, wickets..." : "Log in to ask a question..."}
            maxLength={200}
            disabled={sending}
          />
          <button
            type="submit"
            className="btn-primary ask-submit-btn"
            disabled={sending || !question.trim()}
          >
            {sending ? "Asking..." : "Ask"}
          </button>
        </form>
      </div>
    </div>
  );

  if (!asPanel) return content;

  return (
    <div id="panel-ask" role="tabpanel" aria-labelledby="tab-ask" className="tab-panel">
      {content}
    </div>
  );
}
