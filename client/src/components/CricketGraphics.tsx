import { useId } from "react";

export function RedCricketBallSvg({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      width="26"
      height="26"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="kbBallGrad" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FF6B6B" />
          <stop offset="55%" stopColor="#C62828" />
          <stop offset="100%" stopColor="#7A1111" />
        </radialGradient>
      </defs>
      <circle cx="16" cy="16" r="14" fill="url(#kbBallGrad)" />
      <path
        d="M6.8 8.2 C 12.6 13.2, 19.4 18.8, 25.2 23.8"
        stroke="#FFFFFF"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeDasharray="2.5 2.5"
      />
      <path
        d="M8.8 6.2 C 14.6 11.2, 21.4 16.8, 27.2 21.8"
        stroke="#FFFFFF"
        strokeOpacity="0.78"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeDasharray="2 2.5"
      />
      <ellipse
        cx="11.5"
        cy="9.5"
        rx="3.8"
        ry="1.9"
        transform="rotate(-32 11.5 9.5)"
        fill="#FFFFFF"
        fillOpacity="0.24"
      />
    </svg>
  );
}

export function AskSparkleIcon({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12.5 4.2A8.3 8.3 0 0 0 4.8 15.8L3.5 20l4.3-1.2A8.3 8.3 0 0 0 19.8 11.5" />
      <path
        d="M18 2.5l1.1 2.7 2.7 1.1-2.7 1.1L18 10.1l-1.1-2.7-2.7-1.1 2.7-1.1L18 2.5z"
        fill="currentColor"
        stroke="none"
      />
    </svg>
  );
}

export function BrandEmblem() {
  return <RedCricketBallSvg className="brand-emblem" />;
}

export function CricketBallLoader({ label = "Checking the scorebook…" }: { label?: string }) {
  return (
    <div className="cricket-loader" role="status" aria-live="polite">
      <span className="cricket-loader-track" aria-hidden="true">
        <RedCricketBallSvg className="cricket-loader-ball" />
      </span>
      <span className="cricket-loader-text">{label}</span>
    </div>
  );
}

export function CardCricketWatermark() {
  return (
    <svg
      className="card-watermark"
      viewBox="0 0 360 240"
      preserveAspectRatio="xMaxYMid slice"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="wmGlow" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#A992FF" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#5B3FD8" stopOpacity="0.06" />
        </linearGradient>
      </defs>

      {/* Oversized soft cricket ball + crest halo bleeding off the right edge */}
      <circle cx="290" cy="112" r="132" fill="url(#wmGlow)" />

      {/* Dramatic tilted stumps + flying bails silhouette (echoes reference crown graphic) */}
      <g fill="#FFFFFF" fillOpacity="0.11">
        {/* Left stump */}
        <rect x="208" y="48" width="18" height="175" rx="9" transform="rotate(-11 208 48)" />
        {/* Middle stump */}
        <rect x="252" y="34" width="18" height="190" rx="9" transform="rotate(-2 252 34)" />
        {/* Right stump */}
        <rect x="296" y="44" width="18" height="180" rx="9" transform="rotate(8 296 44)" />
        {/* Left bail flying off */}
        <rect x="184" y="18" width="54" height="12" rx="6" transform="rotate(-26 184 18)" />
        {/* Right bail flying off */}
        <rect x="278" y="8" width="54" height="12" rx="6" transform="rotate(22 278 8)" />
      </g>

      {/* Bold cricket ball with stitched seam curve in foreground layer */}
      <g transform="translate(158, 128)">
        <circle cx="38" cy="38" r="34" fill="#FFFFFF" fillOpacity="0.085" />
        <path
          d="M12 18 C 28 34, 48 44, 64 58"
          stroke="#FFFFFF"
          strokeOpacity="0.18"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeDasharray="4 6"
        />
        <path
          d="M18 11 C 34 27, 54 37, 70 51"
          stroke="#FFFFFF"
          strokeOpacity="0.13"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="3.5 6.5"
        />
      </g>

      {/* Crisp sweeping impact arc */}
      <path
        d="M132 198 C 172 138, 232 96, 354 64"
        stroke="#FFFFFF"
        strokeOpacity="0.11"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function HeroStadiumArtwork() {
  return (
    <svg
      className="hero-artwork"
      viewBox="0 0 1200 220"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="floodBeamLeft" x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
          <stop offset="65%" stopColor="#B8A9FF" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#35209A" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="floodBeamRight" x1="1" y1="0" x2="0.2" y2="1">
          <stop offset="0%" stopColor="#5EF29E" stopOpacity="0.16" />
          <stop offset="60%" stopColor="#FFFFFF" stopOpacity="0.05" />
          <stop offset="100%" stopColor="#35209A" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="pitchGlow" cx="50%" cy="62%" r="45%">
          <stop offset="0%" stopColor="#9B87FF" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#35209A" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="seamSweep" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
          <stop offset="45%" stopColor="#FFFFFF" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#5EF29E" stopOpacity="0.3" />
        </linearGradient>
      </defs>

      {/* Center ambient spotlight */}
      <ellipse cx="600" cy="145" rx="460" ry="120" fill="url(#pitchGlow)" />

      {/* Sweeping stadium floodlight cones */}
      <polygon points="0,0 210,0 520,220 120,220" fill="url(#floodBeamLeft)" />
      <polygon points="1200,0 990,0 680,220 1080,220" fill="url(#floodBeamRight)" />

      {/* Perspective cricket oval boundary & 30-yard inner circle */}
      <ellipse
        cx="600"
        cy="195"
        rx="540"
        ry="150"
        stroke="#FFFFFF"
        strokeOpacity="0.09"
        strokeWidth="1.5"
      />
      <ellipse
        cx="600"
        cy="195"
        rx="340"
        ry="96"
        stroke="#FFFFFF"
        strokeOpacity="0.12"
        strokeWidth="1.5"
        strokeDasharray="6 8"
      />

      {/* Dynamic cricket-ball stitched seam ribbon */}
      <path
        d="M-40 168 C 210 42, 430 22, 650 86 C 860 148, 1020 106, 1240 24"
        stroke="url(#seamSweep)"
        strokeWidth="2"
      />
      <path
        d="M-40 179 C 210 53, 430 33, 650 97 C 860 159, 1020 117, 1240 35"
        stroke="#FFFFFF"
        strokeOpacity="0.16"
        strokeWidth="1.4"
        strokeDasharray="4 6"
      />

      {/* Stylized left cricket ball emblem */}
      <g opacity="0.11" transform="translate(88, 28)">
        <circle cx="52" cy="52" r="46" stroke="#FFFFFF" strokeWidth="2.5" />
        <path
          d="M19 20 C 38 42, 66 62, 85 84"
          stroke="#FFFFFF"
          strokeWidth="2"
          strokeDasharray="5 5"
        />
        <path
          d="M25 14 C 44 36, 72 56, 91 78"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeDasharray="4 6"
        />
      </g>

      {/* Stylized right stumps & bails watermark (echoes reference crest silhouette) */}
      <g opacity="0.14" transform="translate(990, 8)">
        <rect x="24" y="28" width="9" height="118" rx="4.5" fill="#FFFFFF" />
        <rect x="48" y="24" width="9" height="122" rx="4.5" fill="#FFFFFF" />
        <rect x="72" y="28" width="9" height="118" rx="4.5" fill="#FFFFFF" />
        <rect x="22" y="18" width="29" height="7" rx="3.5" fill="#5EF29E" transform="rotate(-8 22 18)" />
        <rect x="55" y="14" width="29" height="7" rx="3.5" fill="#5EF29E" transform="rotate(9 55 14)" />
        {/* Rising speed arcs */}
        <path d="M98 34 L126 16" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.7" />
        <path d="M104 54 L134 42" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" strokeOpacity="0.5" />
      </g>

      {/* Subtle stadium floodlight bokeh sparkles */}
      <circle cx="170" cy="40" r="2.2" fill="#FFFFFF" opacity="0.35" />
      <circle cx="240" cy="22" r="1.5" fill="#5EF29E" opacity="0.45" />
      <circle cx="940" cy="36" r="2" fill="#FFFFFF" opacity="0.3" />
      <circle cx="885" cy="20" r="1.4" fill="#5EF29E" opacity="0.4" />
      <circle cx="430" cy="26" r="1.5" fill="#FFFFFF" opacity="0.22" />
      <circle cx="770" cy="30" r="1.6" fill="#FFFFFF" opacity="0.24" />
    </svg>
  );
}

export function ScoreCardPitchGraphic() {
  return (
    <svg
      className="scorecard-graphic"
      viewBox="0 0 800 160"
      preserveAspectRatio="xMidYMid slice"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="pitchStrip" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#35209A" stopOpacity="0.065" />
          <stop offset="50%" stopColor="#35209A" stopOpacity="0.035" />
          <stop offset="100%" stopColor="#176B3A" stopOpacity="0.065" />
        </linearGradient>
        <linearGradient id="sideArcL" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#35209A" stopOpacity="0.09" />
          <stop offset="100%" stopColor="#35209A" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="sideArcR" x1="1" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#176B3A" stopOpacity="0.085" />
          <stop offset="100%" stopColor="#176B3A" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Center 22-yard pitch corridor behind the score */}
      <rect x="330" y="0" width="140" height="160" rx="8" fill="url(#pitchStrip)" />
      {/* Popping creases */}
      <line x1="340" y1="20" x2="460" y2="20" stroke="#35209A" strokeOpacity="0.11" strokeWidth="1.5" />
      <line x1="340" y1="140" x2="460" y2="140" stroke="#35209A" strokeOpacity="0.11" strokeWidth="1.5" />
      {/* Return creases */}
      <line x1="354" y1="6" x2="354" y2="26" stroke="#35209A" strokeOpacity="0.09" strokeWidth="1.3" />
      <line x1="446" y1="6" x2="446" y2="26" stroke="#35209A" strokeOpacity="0.09" strokeWidth="1.3" />
      <line x1="354" y1="134" x2="354" y2="154" stroke="#35209A" strokeOpacity="0.09" strokeWidth="1.3" />
      <line x1="446" y1="134" x2="446" y2="154" stroke="#35209A" strokeOpacity="0.09" strokeWidth="1.3" />
      {/* Tiny stump dots on creases */}
      <circle cx="394" cy="14" r="1.8" fill="#35209A" fillOpacity="0.16" />
      <circle cx="400" cy="14" r="1.8" fill="#35209A" fillOpacity="0.16" />
      <circle cx="406" cy="14" r="1.8" fill="#35209A" fillOpacity="0.16" />
      <circle cx="394" cy="146" r="1.8" fill="#35209A" fillOpacity="0.16" />
      <circle cx="400" cy="146" r="1.8" fill="#35209A" fillOpacity="0.16" />
      <circle cx="406" cy="146" r="1.8" fill="#35209A" fillOpacity="0.16" />

      {/* Left corner seam curves */}
      <circle cx="-12" cy="80" r="118" fill="url(#sideArcL)" />
      <path
        d="M-24 14 C 58 34, 88 94, 46 156"
        stroke="#35209A"
        strokeOpacity="0.12"
        strokeWidth="1.6"
        strokeDasharray="4 6"
      />

      {/* Right corner seam curves */}
      <circle cx="812" cy="80" r="118" fill="url(#sideArcR)" />
      <path
        d="M824 14 C 742 34, 712 94, 754 156"
        stroke="#176B3A"
        strokeOpacity="0.12"
        strokeWidth="1.6"
        strokeDasharray="4 6"
      />

      {/* Subtle boundary arc sweeping across bottom */}
      <path
        d="M110 160 Q 400 108 690 160"
        stroke="#35209A"
        strokeOpacity="0.06"
        strokeWidth="1.5"
        strokeDasharray="5 7"
      />
    </svg>
  );
}

export function CardCornerSeam({ tone = "accent" }: { tone?: "accent" | "boundary" }) {
  const color = tone === "boundary" ? "#176B3A" : "#35209A";
  return (
    <svg
      className="card-corner-seam"
      width="110"
      height="78"
      viewBox="0 0 110 78"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="96" cy="-6" r="64" fill={color} fillOpacity="0.045" />
      <path
        d="M32 -8 C 46 28, 76 48, 118 52"
        stroke={color}
        strokeOpacity="0.14"
        strokeWidth="1.4"
        strokeDasharray="3.5 5"
      />
      <path
        d="M44 -12 C 58 22, 84 40, 120 44"
        stroke={color}
        strokeOpacity="0.1"
        strokeWidth="1.2"
        strokeDasharray="3.5 5"
      />
    </svg>
  );
}

export function FlashEventIcon({ kind }: { kind: "four" | "six" | "wicket" }) {
  if (kind === "wicket") {
    return (
      <svg className="flash-icon" width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        {/* Three stumps + flying bails */}
        <rect x="6" y="10" width="2.8" height="14" rx="1.4" fill="#FFFFFF" transform="rotate(-8 6 10)" />
        <rect x="12.6" y="9" width="2.8" height="15" rx="1.4" fill="#FFFFFF" />
        <rect x="19" y="10" width="2.8" height="14" rx="1.4" fill="#FFFFFF" transform="rotate(11 19 10)" />
        <rect x="3" y="5.5" width="7" height="2.4" rx="1.2" fill="#FFE082" transform="rotate(-24 3 5.5)" />
        <rect x="17" y="3.5" width="7" height="2.4" rx="1.2" fill="#FFE082" transform="rotate(22 17 3.5)" />
      </svg>
    );
  }

  if (kind === "six") {
    return (
      <svg className="flash-icon" width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        {/* Ball soaring along parabolic trajectory over boundary */}
        <path
          d="M3 22 Q 11 5 22 8"
          stroke="#FFFFFF"
          strokeOpacity="0.85"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeDasharray="2.5 3"
        />
        <line x1="2" y1="23" x2="26" y2="23" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="22" cy="8.5" r="4" fill="#FFFFFF" />
        <path d="M19.5 6.4 L24.5 10.6" stroke="#176B3A" strokeWidth="1.2" strokeDasharray="1.5 1.5" />
      </svg>
    );
  }

  return (
    <svg className="flash-icon" width="26" height="26" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      {/* Fast ball streaking with speed lines */}
      <line x1="3" y1="11" x2="12" y2="11" stroke="#FFFFFF" strokeOpacity="0.7" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="5" y1="15" x2="14" y2="15" stroke="#FFFFFF" strokeOpacity="0.9" strokeWidth="1.8" strokeLinecap="round" />
      <line x1="2" y1="19" x2="11" y2="19" stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="20.5" cy="14.5" r="4.5" fill="#FFFFFF" />
      <path d="M17.5 12 L23.5 17" stroke="#176B3A" strokeWidth="1.2" strokeDasharray="1.5 1.5" />
    </svg>
  );
}

export function NavHomeIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 10.5L12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h4.5v-6h3v6H18a1 1 0 0 0 1-1V9.5" />
    </svg>
  );
}

export function NavLiveFeedIcon({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9" />
      <path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5" />
      <circle cx="12" cy="12" r="2" fill="currentColor" />
      <path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5" />
      <path d="M19.1 4.9C23 8.8 23 15.2 19.1 19.1" />
    </svg>
  );
}

export function NavSparkleIcon({ size = 15 }: { size?: number }) {
  const gradId = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7C5CFF" />
          <stop offset="55%" stopColor="#4B31C9" />
          <stop offset="100%" stopColor="#0EA5E9" />
        </linearGradient>
      </defs>
      <path
        d="M11 2.5C11.4 7.1 13.9 9.6 18.5 10C13.9 10.4 11.4 12.9 11 17.5C10.6 12.9 8.1 10.4 3.5 10C8.1 9.6 10.6 7.1 11 2.5Z"
        fill={`url(#${gradId})`}
      />
      <path
        d="M18.5 14.5C18.7 16.5 19.7 17.5 21.7 17.7C19.7 17.9 18.7 18.9 18.5 20.9C18.3 18.9 17.3 17.9 15.3 17.7C17.3 17.5 18.3 16.5 18.5 14.5Z"
        fill="#6D4AFF"
      />
      <circle cx="18.2" cy="5.2" r="1.15" fill="#38BDF8" />
    </svg>
  );
}
