import type { CSSProperties } from "react";
import type { InningsHighlight } from "../types";

type HighlightCardProps = {
  highlight: InningsHighlight;
  index: number;
};

type IconTone = "lavender" | "emerald" | "amber";

function resolveCategory(title: string, index: number): {
  tone: IconTone;
  kind: "batter" | "bowler" | "over" | "outcome" | "boundary";
} {
  const t = title.toLowerCase();
  if (t.includes("batter") || t.includes("standout")) {
    return { tone: "lavender", kind: "batter" };
  }
  if (t.includes("bowler") || t.includes("wicket")) {
    return { tone: "emerald", kind: "bowler" };
  }
  if (t.includes("over") || t.includes("boundary") || t.includes("boundaries")) {
    return { tone: "amber", kind: "over" };
  }
  if (t.includes("outcome") || t.includes("result")) {
    return { tone: "emerald", kind: "outcome" };
  }
  const fallbackTones: IconTone[] = ["lavender", "amber", "emerald"];
  const fallbackKinds: ("batter" | "over" | "outcome")[] = ["batter", "over", "outcome"];
  return {
    tone: fallbackTones[index % 3],
    kind: fallbackKinds[index % 3],
  };
}

function MomentIcon({ kind }: { kind: "batter" | "bowler" | "over" | "outcome" | "boundary" }) {
  if (kind === "batter") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 2l2.4 5.2L20 8l-4 3.9.9 5.6L12 14.8 7.1 17.5 8 11.9 4 8l5.6-.8L12 2z" />
      </svg>
    );
  }
  if (kind === "bowler") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M7.5 6.5c2 3.5 2 7.5 0 11" />
        <path d="M16.5 6.5c-2 3.5-2 7.5 0 11" />
      </svg>
    );
  }
  if (kind === "over" || kind === "boundary") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 20V10" />
        <path d="M12 20V4" />
        <path d="M6 20v-6" />
      </svg>
    );
  }
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  );
}

export function HighlightCard({ highlight, index }: HighlightCardProps) {
  const { tone, kind } = resolveCategory(highlight.title, index);
  const numLabel = String(index + 1).padStart(2, "0");

  return (
    <article
      className="hl-card"
      style={{ "--hl-i": index } as CSSProperties}
    >
      <div className="hl-card-top">
        <span className={`hl-card-icon hl-card-icon--${tone}`}>
          <MomentIcon kind={kind} />
        </span>
        <span className="hl-card-num" aria-hidden="true">
          {numLabel}
        </span>
      </div>
      <h3 className="hl-card-title">{highlight.title}</h3>
      <p className="hl-card-text">{highlight.text}</p>
    </article>
  );
}
