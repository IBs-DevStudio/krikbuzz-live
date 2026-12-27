export type PredictionBucket = "0-5" | "6-10" | "11+";

export type NextPrediction = {
  round?: number;
  innings: number;
  over: number; // 0-based (0..4)
};

export type MatchState = {
  matchId?: string;
  teamA: string;
  teamB: string;
  round: number;
  innings: number;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  lastSeq: number;
  target?: number | null;
  nextPrediction: NextPrediction;
};

export type BallEvent = {
  type?: "ball";
  seq: number;
  round: number;
  innings: number;
  over: number; // 0-based
  ball: number; // 1-based within over
  legal: boolean;
  runs: number;
  extra: string | null; // "wide" | "noball" | null
  extraRuns: number;
  wicket: boolean;
  batter: string;
  bowler: string;
  commentary?: string | null;
  commentarySource?: "template" | "ai";
  createdAt?: string;
};

export type AuthUser = {
  id: number;
  email: string;
  name: string;
  role: string;
};

export type AuthResponse = {
  token: string;
  user: AuthUser;
};

export type LeaderboardEntry = {
  userId?: number;
  name: string;
  points: number;
  played: number;
};

export type ConnectionStatus = "connecting" | "live" | "reconnecting";

export type TabId =
  | "feed"
  | "scorecard"
  | "predict"
  | "ask"
  | "chat";

export type FlashEvent = {
  id: number;
  kind: "four" | "six" | "wicket";
  label: string;
  detail: string;
};

export type ChatMessage = {
  id: number;
  userId: number;
  userName: string;
  text: string;
  createdAt: string;
};

export type ChatEvent =
  | {
      type: "chat";
      message: ChatMessage;
    }
  | {
      type: "chat_removed";
      id: number;
    };

export type ChatListener = (
  event: ChatEvent
) => void;

export type InningsHighlight = {
  title: string;
  text: string;
};

export type InningsSummaryData = {
  matchId: string;
  round: number;
  innings: number;
  summary: string;
  highlights: InningsHighlight[];
  source: "ai" | "template";
  status: "pending" | "ready" | "failed";
  updatedAt: string;
};

export type InningsSummaryEvent = InningsSummaryData & {
  type: "innings_summary";
};
