import { useEffect, useRef, useState } from "react";
import "./VoiceAsk.css";

type VoiceAskProps = {
  onTranscript: (text: string) => void;
  disabled?: boolean;
};

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: {
    results: { transcript: string }[][];
  }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

type RecognitionConstructor = new () => Recognition;

export function VoiceAsk({
  onTranscript,
  disabled = false,
}: VoiceAskProps) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");

  const recognitionRef = useRef<Recognition | null>(null);

  const browser = window as Window & {
    SpeechRecognition?: RecognitionConstructor;
    webkitSpeechRecognition?: RecognitionConstructor;
  };

  const SpeechRecognition =
    browser.SpeechRecognition || browser.webkitSpeechRecognition;

  useEffect(() => {
    return () => {
      const mic = recognitionRef.current;

      if (mic) {
        mic.onresult = null;
        mic.onerror = null;
        mic.onend = null;
        mic.abort();
      }
    };
  }, []);

  useEffect(() => {
    if (!error) return;

    const timer = setTimeout(() => setError(""), 4000);

    return () => clearTimeout(timer);
  }, [error]);

  if (!SpeechRecognition) return null;

  function toggleMic() {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      return;
    }

    if (!SpeechRecognition) return;

    const mic = new SpeechRecognition();

    mic.lang = "en-IN";
    mic.continuous = false;
    mic.interimResults = false;

    mic.onresult = (event) => {
      const text = event.results[0][0].transcript.trim();

      if (text) onTranscript(text.slice(0, 200));
    };

    mic.onerror = (event) => {
      const errors: Record<string, string> = {
        "not-allowed": "Allow microphone access.",
        "no-speech": "No speech detected.",
        "audio-capture": "Microphone unavailable.",
        network: "Voice recognition network error.",
      };

      if (event.error !== "aborted") {
        setError(errors[event.error] || "Please try again.");
      }

      setListening(false);
    };

    mic.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };

    try {
      setError("");
      recognitionRef.current = mic;
      setListening(true);
      mic.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setError("Unable to start microphone.");
    }
  }

  return (
    <div className="voice-wrapper">
      {listening && (
        <div className="voice-status" role="status">
          <div className="voice-wave" aria-hidden="true">
            {Array.from({ length: 5 }, (_, i) => (
              <span
                key={i}
                style={{ animationDelay: `${i * 0.1}s` }}
              />
            ))}
          </div>
          Listening...
        </div>
      )}

      {error && (
        <div className="voice-status voice-error" role="alert">
          {error}
        </div>
      )}

      <button
        type="button"
        className={`voice-btn ${listening ? "active" : ""}`}
        onClick={toggleMic}
        disabled={disabled}
        aria-pressed={listening}
        aria-label={listening ? "Stop listening" : "Ask using voice"}
        title={listening ? "Stop listening" : "Ask using voice"}
      >
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {listening ? (
            <rect
              x="5"
              y="5"
              width="14"
              height="14"
              rx="3"
              fill="currentColor"
            />
          ) : (
            <>
              <rect x="9" y="2" width="6" height="12" rx="3" />
              <path d="M5 10v2a7 7 0 0 0 14 0v-2" />
              <path d="M12 19v3M8 22h8" />
            </>
          )}
        </svg>
      </button>
    </div>
  );
}