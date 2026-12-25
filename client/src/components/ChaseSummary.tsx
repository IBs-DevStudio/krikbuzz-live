import "./ChaseSummary.css";

type ChaseSummaryProps = {
  innings: 1 | 2;
  runs: number;
  wickets: number;
  legal: number;
  maxLegal: number;
  runRate: number;
  last6Runs: number;
  last6Count: number;
  target: number | null;
  inn1Runs: number | null;
  battingTeam: string;
  bowlingTeam: string;
};

export function ChaseSummary({
  innings,
  runs,
  wickets,
  legal,
  maxLegal,
  runRate,
  last6Runs,
  last6Count,
  target,
  inn1Runs,
  battingTeam,
  bowlingTeam,
}: ChaseSummaryProps) {
  const safeRuns = Math.max(0, runs);
  const safeWickets = Math.max(0, Math.min(10, wickets));
  const safeLegal = Math.max(0, legal);
  const ballsLeft = Math.max(0, maxLegal - safeLegal);
  const maxOvers = maxLegal / 6;

  if (innings === 1) {
    const projected =
      safeLegal > 0 && Number.isFinite(runRate)
        ? Math.max(safeRuns, Math.round(runRate * maxOvers))
        : safeRuns;

    return (
      <div
        key="innings-1"
        className="chase-summary chase-summary--projected"
        aria-live="polite"
      >
        <div className="chase-target-badge chase-target-badge--projected">
          <span className="chase-target-label">PROJECTED</span>
          <strong className="chase-target-val">{projected}</strong>
        </div>
        <div className="chase-need-line">
          <strong>{ballsLeft}</strong> {ballsLeft === 1 ? "ball" : "balls"} remaining
        </div>
        <div className="chase-rrr-line">
          Last {last6Count} {last6Count === 1 ? "ball" : "balls"} · {last6Runs}{" "}
          {last6Runs === 1 ? "run" : "runs"}
        </div>
      </div>
    );
  }

  if (target === null || inn1Runs === null) {
    return null;
  }

  const need = Math.max(0, target - safeRuns);
  const isTargetReached = safeRuns >= target;
  const isInningsEnded = !isTargetReached && (ballsLeft === 0 || safeWickets >= 10);

  let resultText: string | null = null;
  if (isTargetReached) {
    const wktsLeft = Math.max(1, 10 - safeWickets);
    resultText = `${battingTeam} won by ${wktsLeft} ${wktsLeft === 1 ? "wicket" : "wickets"}`;
  } else if (isInningsEnded) {
    if (safeRuns === inn1Runs) {
      resultText = "Match tied";
    } else {
      const margin = Math.max(1, inn1Runs - safeRuns);
      resultText = `${bowlingTeam} won by ${margin} ${margin === 1 ? "run" : "runs"}`;
    }
  }

  const rrr = !resultText && ballsLeft > 0 ? ((need / ballsLeft) * 6).toFixed(2) : null;

  return (
    <div
      key="innings-2"
      className="chase-summary chase-summary--target"
      aria-live="polite"
    >
      <div className="chase-target-badge chase-target-badge--target">
        <span className="chase-target-label">TARGET</span>
        <strong className="chase-target-val">{target}</strong>
      </div>

      {resultText ? (
        <div className="chase-result-line">{resultText}</div>
      ) : (
        <>
          <div className="chase-need-line">
            Need <strong>{need}</strong> {need === 1 ? "run" : "runs"} from{" "}
            <strong>{ballsLeft}</strong> {ballsLeft === 1 ? "ball" : "balls"}
          </div>
          {rrr && <div className="chase-rrr-line">RRR {rrr}</div>}
        </>
      )}
    </div>
  );
}
