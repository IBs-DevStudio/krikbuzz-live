import { useEffect, useMemo, useState } from "react";
import { fetchInningsSummary } from "../lib/api";
import { computeScorecard, formatOvers, getInitials } from "../lib/cricket";
import { AskSparkleIcon, CardCornerSeam } from "./CricketGraphics";
import type { LiveScore } from "../hooks/useMatchLive";
import type { BallEvent, InningsSummaryData } from "../types";
import "./InningsSummary.css";

type ScorecardTabProps = {
  matchId?: string;
  balls: BallEvent[];
  score: LiveScore | null;
  teamA: string;
  teamB: string;
  initialReplaySeq: number;
  inningsSummaries?: Record<string, InningsSummaryData>;
  onSummaryLoaded?: (summary: InningsSummaryData) => void;
  onOpenHighlights?: (round: number, innings: 1 | 2) => void;
  asPanel?: boolean;
};

type InningsOption = {
  key: string;
  round: number;
  innings: number;
  label: string;
  teamName: string;
};

type StatBarItem = {
  label: string;
  leftVal: string | number;
  rightVal: string | number;
  leftPct: number;
  rightPct: number;
  leftTone?: "accent" | "boundary" | "wicket";
  rightTone?: "accent" | "boundary" | "wicket";
};

function summarizeInnings(balls: BallEvent[], round: number, innings: number) {
  const list = balls.filter((b) => b.round === round && b.innings === innings);
  let runs = 0;
  let wickets = 0;
  let boundaries = 0;
  let dots = 0;
  let extras = 0;
  for (const b of list) {
    runs += b.runs + b.extraRuns;
    if (b.wicket) wickets += 1;
    if (b.extra !== "wide" && (b.runs === 4 || b.runs === 6)) boundaries += 1;
    if (b.legal && b.runs === 0 && !b.wicket) dots += 1;
    extras += b.extraRuns;
  }
  return { count: list.length, runs, wickets, boundaries, dots, extras };
}

export function ScorecardTab({
  matchId = "demo",
  balls,
  score,
  teamA,
  teamB,
  initialReplaySeq,
  inningsSummaries = {},
  onSummaryLoaded = () => undefined,
  onOpenHighlights,
  asPanel = true,
}: ScorecardTabProps) {
  const options = useMemo<InningsOption[]>(() => {
    const byKey = new Map<string, InningsOption>();
    for (const b of balls) {
      const key = `${b.round}-${b.innings}`;
      if (!byKey.has(key)) {
        byKey.set(key, {
          key,
          round: b.round,
          innings: b.innings,
          label: `Rd ${b.round} · Inn ${b.innings}`,
          teamName: b.innings === 1 ? teamA : teamB,
        });
      }
    }
    if (score) {
      const activeKey = `${score.round}-${score.innings}`;
      if (!byKey.has(activeKey)) {
        byKey.set(activeKey, {
          key: activeKey,
          round: score.round,
          innings: score.innings,
          label: `Rd ${score.round} · Inn ${score.innings}`,
          teamName: score.innings === 1 ? teamA : teamB,
        });
      }
      const prevRound = score.innings === 2 ? score.round : score.round - 1;
      const prevInnings = score.innings === 2 ? 1 : 2;
      const prevKey = `${prevRound}-${prevInnings}`;
      const list: InningsOption[] = [];
      const curOpt = byKey.get(activeKey);
      if (curOpt) list.push(curOpt);
      const prevOpt = byKey.get(prevKey);
      if (prevOpt) list.push(prevOpt);
      return list;
    }
    return [...byKey.values()]
      .sort((a, b) => (b.round !== a.round ? b.round - a.round : b.innings - a.innings))
      .slice(0, 2);
  }, [balls, score, teamA, teamB]);

  const [selectedKey, setSelectedKey] = useState<string>("");

  useEffect(() => {
    if (options.length === 0) return;
    if (!options.some((o) => o.key === selectedKey)) {
      const activeKey = score ? `${score.round}-${score.innings}` : options[0].key;
      const exists = options.some((o) => o.key === activeKey);
      setSelectedKey(exists ? activeKey : options[0].key);
    }
  }, [options, selectedKey, score]);

  const selected = options.find((o) => o.key === selectedKey) ?? options[0] ?? null;

  // Check whether a completed innings summary is available for the banner
  const bannerTarget = useMemo<{ round: number; innings: 1 | 2 } | null>(() => {
    if (!selected) return null;
    const selKey = `${selected.round}-${selected.innings}`;
    if (inningsSummaries[selKey]?.status === "ready") {
      return { round: selected.round, innings: selected.innings === 2 ? 2 : 1 };
    }
    const selInnBalls = balls.filter(
      (b) => b.round === selected.round && b.innings === selected.innings,
    );
    const selLegal = selInnBalls.filter((b) => b.legal).length;
    const selWkts = selInnBalls.filter((b) => b.wicket).length;
    const selFinished =
      selLegal >= 30 ||
      selWkts >= 10 ||
      balls.some(
        (b) =>
          b.round > selected.round ||
          (b.round === selected.round && b.innings > selected.innings),
      );
    if (selFinished) {
      return { round: selected.round, innings: selected.innings === 2 ? 2 : 1 };
    }
    if (selected.innings === 2) {
      const inn1Balls = balls.filter(
        (b) => b.round === selected.round && b.innings === 1,
      );
      if (inn1Balls.length > 0) {
        return { round: selected.round, innings: 1 };
      }
    }
    return null;
  }, [selected, balls, inningsSummaries]);

  useEffect(() => {
    if (!bannerTarget || !onOpenHighlights) return;
    const key = `${bannerTarget.round}-${bannerTarget.innings}`;
    if (inningsSummaries[key]?.status === "ready") return;
    const controller = new AbortController();
    fetchInningsSummary(matchId, bannerTarget.round, bannerTarget.innings, controller.signal)
      .then((res) => {
        if (res && !controller.signal.aborted) {
          onSummaryLoaded(res);
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [matchId, bannerTarget?.round, bannerTarget?.innings, inningsSummaries, onSummaryLoaded, onOpenHighlights]);

  const card = useMemo(() => {
    if (!selected) return null;
    return computeScorecard(balls, selected.round, selected.innings);
  }, [balls, selected]);

  // Current striker vs current bowler duel card (derived strictly from existing balls)
  const duel = useMemo(() => {
    if (!selected || !card || card.ballCount === 0) return null;
    const latest = balls
      .filter((b) => b.round === selected.round && b.innings === selected.innings)
      .reduce<BallEvent | null>((max, b) => (!max || b.seq > max.seq ? b : max), null);
    if (!latest) return null;
    const batter = card.batters.find((r) => r.batter === latest.batter) ?? null;
    const bowler = card.bowlers.find((r) => r.bowler === latest.bowler) ?? null;
    if (!batter || !bowler) return null;
    return {
      batter,
      bowler,
      batIsA: selected.innings === 1,
    };
  }, [balls, selected, card]);

  // Show partial-data note only when the selected innings is missing earlier deliveries
  const isPartial = useMemo(() => {
    if (!selected || !card || card.ballCount === 0) return false;
    if (score && selected.round === score.round && selected.innings === score.innings) {
      return (
        card.totalLegal < score.legal ||
        card.totalRuns < score.runs ||
        card.totalWickets < score.wickets
      );
    }
    const firstBall = balls
      .filter((b) => b.round === selected.round && b.innings === selected.innings)
      .reduce<BallEvent | null>((min, b) => (!min || b.seq < min.seq ? b : min), null);
    if (!firstBall) return false;
    return firstBall.over > 0 || firstBall.ball > 1;
  }, [selected, card, score, balls]);

  const comparison = useMemo<{
    title: string;
    subtitle: string;
    rows: StatBarItem[];
  } | null>(() => {
    if (!selected) return null;
    const inn1 = summarizeInnings(balls, selected.round, 1);
    const inn2 = summarizeInnings(balls, selected.round, 2);

    if (inn1.count > 0 && inn2.count > 0) {
      const makeRow = (
        label: string,
        a: number,
        b: number,
        leftTone: "accent" | "boundary" | "wicket" = "boundary",
        rightTone: "accent" | "boundary" | "wicket" = "accent",
      ): StatBarItem => {
        const total = a + b;
        return {
          label,
          leftVal: a,
          rightVal: b,
          leftPct: total > 0 ? Math.round((a / total) * 100) : 0,
          rightPct: total > 0 ? Math.round((b / total) * 100) : 0,
          leftTone,
          rightTone,
        };
      };

      return {
        title: "Innings Comparison",
        subtitle: `${teamA || "Inn 1"} vs ${teamB || "Inn 2"} (Round ${selected.round})`,
        rows: [
          makeRow("Runs", inn1.runs, inn2.runs, "boundary", "accent"),
          makeRow("Boundaries", inn1.boundaries, inn2.boundaries, "boundary", "accent"),
          makeRow("Wickets", inn1.wickets, inn2.wickets, "wicket", "wicket"),
          makeRow("Dots", inn1.dots, inn2.dots, "boundary", "accent"),
        ],
      };
    }

    const cur = selected.innings === 1 ? inn1 : inn2;
    if (cur.count === 0) return null;
    const boundaryRuns = balls
      .filter(
        (b) =>
          b.round === selected.round &&
          b.innings === selected.innings &&
          b.extra !== "wide" &&
          (b.runs === 4 || b.runs === 6),
      )
      .reduce((n, b) => n + b.runs, 0);
    const otherRuns = Math.max(0, cur.runs - boundaryRuns);
    const scoringBalls = Math.max(0, cur.count - cur.dots);

    const bTotal = boundaryRuns + otherRuns;
    const sTotal = cur.dots + scoringBalls;
    return {
      title: "Innings Breakdown",
      subtitle: `${selected.teamName || `Innings ${selected.innings}`}`,
      rows: [
        {
          label: "Boundary vs Other Runs",
          leftVal: boundaryRuns,
          rightVal: otherRuns,
          leftPct: bTotal > 0 ? Math.round((boundaryRuns / bTotal) * 100) : 0,
          rightPct: bTotal > 0 ? Math.round((otherRuns / bTotal) * 100) : 0,
          leftTone: "boundary",
          rightTone: "accent",
        },
        {
          label: "Dots vs Scoring Balls",
          leftVal: cur.dots,
          rightVal: scoringBalls,
          leftPct: sTotal > 0 ? Math.round((cur.dots / sTotal) * 100) : 0,
          rightPct: sTotal > 0 ? Math.round((scoringBalls / sTotal) * 100) : 0,
          leftTone: "wicket",
          rightTone: "boundary",
        },
      ],
    };
  }, [balls, selected, teamA, teamB]);

  const batTeamClass = selected?.innings === 1 ? "team-accent-a" : "team-accent-b";
  const bowlTeamClass = selected?.innings === 1 ? "team-accent-b" : "team-accent-a";

  return (
    <section
      id={asPanel ? "panel-scorecard" : undefined}
      role={asPanel ? "tabpanel" : undefined}
      aria-labelledby={asPanel ? "tab-scorecard" : undefined}
      aria-label={asPanel ? undefined : "Match scorecard"}
      className="tab-panel"
    >
      {options.length > 0 && (
        <div className="pill-row" role="group" aria-label="Select innings">
          {options.map((opt) => {
            const active = selected?.key === opt.key;
            const toneClass = opt.innings === 1 ? "pill-team-a" : "pill-team-b";
            return (
              <button
                key={opt.key}
                type="button"
                className={`filter-pill ${toneClass} ${active ? "is-active" : ""}`}
                aria-pressed={active}
                onClick={() => setSelectedKey(opt.key)}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {!card || card.ballCount === 0 ? (
        <div className="card empty-card">
          <div className="empty-title">No scorecard data yet</div>
          <p className="empty-copy">
            Batting and bowling figures will fill in as deliveries arrive for this innings.
          </p>
        </div>
      ) : (
        <div className="scorecard-stack">
          {/* Batsman vs Bowler duel card */}
          {duel && (
            <div className="card duel-card" aria-label="Current striker versus bowler">
              <div className={`duel-side ${duel.batIsA ? "duel-a" : "duel-b"}`}>
                <span className="duel-avatar" aria-hidden="true">
                  {getInitials(duel.batter.batter)}
                </span>
                <div className="duel-info">
                  <span className="duel-role">Striker</span>
                  <span className="duel-name">
                    {duel.batter.batter}{duel.batter.out ? "" : "*"}
                  </span>
                  <span className="duel-stat">
                    <strong>{duel.batter.runs}</strong> ({duel.batter.balls}) · SR {duel.batter.sr}
                  </span>
                </div>
              </div>

              <span className="duel-vs" aria-hidden="true">VS</span>

              <div className={`duel-side duel-side-right ${duel.batIsA ? "duel-b" : "duel-a"}`}>
                <div className="duel-info duel-info-right">
                  <span className="duel-role">Bowler</span>
                  <span className="duel-name">{duel.bowler.bowler}</span>
                  <span className="duel-stat">
                    <strong>{duel.bowler.wickets}/{duel.bowler.runs}</strong> ({duel.bowler.overs}) · Ec {duel.bowler.econ}
                  </span>
                </div>
                <span className="duel-avatar" aria-hidden="true">
                  {getInitials(duel.bowler.bowler)}
                </span>
              </div>
            </div>
          )}

          {/* Compact AI Highlights banner above Innings Comparison */}
          {bannerTarget && onOpenHighlights && (
            <button
              type="button"
              className="sc-highlights-banner"
              onClick={() => onOpenHighlights(bannerTarget.round, bannerTarget.innings)}
            >
              <span className="sc-highlights-banner-left">
                <span className="sc-highlights-banner-icon" aria-hidden="true">
                  <AskSparkleIcon size={16} />
                </span>
                <span className="sc-highlights-banner-label">
                  {inningsSummaries[`${bannerTarget.round}-${bannerTarget.innings}`]?.source === "template"
                    ? "Innings Highlights available"
                    : "AI Highlights available"}
                </span>
              </span>
              <span className="sc-highlights-banner-cta">View Highlights →</span>
            </button>
          )}

          {/* Split visual stat bars card */}
          {comparison && (
            <div className="card stats-card card-decorated">
              <CardCornerSeam tone="boundary" />
              <div className="card-header-row">
                <div>
                  <h2 className="card-title">{comparison.title}</h2>
                  <p className="card-subtitle">{comparison.subtitle}</p>
                </div>
              </div>
              <div className="stat-bars-list">
                {comparison.rows.map((row) => (
                  <div
                    key={row.label}
                    className="stat-bar-item"
                    aria-label={`${row.label}: ${row.leftVal} (${row.leftPct}%) versus ${row.rightVal} (${row.rightPct}%)`}
                  >
                    <div className="stat-bar-meta">
                      <span className={`stat-val val-${row.leftTone ?? "accent"}`}>
                        {row.leftVal} <small className="stat-pct">({row.leftPct}%)</small>
                      </span>
                      <span className="stat-label">{row.label}</span>
                      <span className={`stat-val val-${row.rightTone ?? "accent"}`}>
                        <small className="stat-pct">({row.rightPct}%)</small> {row.rightVal}
                      </span>
                    </div>
                    <div className="stat-bar-track-pair" aria-hidden="true">
                      <div className="stat-track stat-track-left">
                        <div
                          className={`stat-fill tone-${row.leftTone ?? "accent"}`}
                          style={{ width: `${row.leftPct}%` }}
                        />
                      </div>
                      <div className="stat-track stat-track-right">
                        <div
                          className={`stat-fill tone-${row.rightTone ?? "accent"}`}
                          style={{ width: `${row.rightPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Batting table */}
          <div className={`card table-card ${batTeamClass}`}>
            <div className="card-header-row">
              <div>
                <h2 className="card-title">{selected?.teamName || "Batting"}</h2>
                <p className="card-subtitle">
                  Batting · {card.totalRuns}/{card.totalWickets} ({formatOvers(card.totalLegal)} / 5 ov)
                </p>
              </div>
              {isPartial && (
                <span className="window-note" title="Computed from live replay stream">
                  Recent window
                </span>
              )}
            </div>

            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col" className="col-name">Batter</th>
                    <th scope="col" className="col-num">R</th>
                    <th scope="col" className="col-num">B</th>
                    <th scope="col" className="col-num">4s</th>
                    <th scope="col" className="col-num">6s</th>
                    <th scope="col" className="col-num">SR</th>
                  </tr>
                </thead>
                <tbody>
                  {card.batters.map((row) => {
                    const isActive =
                      !row.out &&
                      score !== null &&
                      selected?.round === score.round &&
                      selected?.innings === score.innings &&
                      row.batter === card.latestBatter;
                    return (
                      <tr
                        key={row.batter}
                        className={isActive ? `row-active ${batTeamClass}` : ""}
                      >
                        <td className="col-name">
                          <div className="player-cell">
                            <span className="player-name">
                              {row.batter}
                              {!row.out && isActive ? "*" : ""}
                            </span>
                            <span className="player-status">
                              {row.out ? "out" : "not out"}
                            </span>
                          </div>
                        </td>
                        <td className="col-num cell-strong">{row.runs}</td>
                        <td className="col-num">{row.balls}</td>
                        <td className="col-num">{row.fours}</td>
                        <td className="col-num">{row.sixes}</td>
                        <td className="col-num">{row.sr}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="table-footer">
              <span>Extras</span>
              <span>
                <strong>{card.extras.total}</strong>{" "}
                <span className="muted-inline">
                  (Wd {card.extras.wides}, Nb {card.extras.noballs})
                </span>
              </span>
            </div>
          </div>

          {/* Bowling table */}
          <div className={`card table-card ${bowlTeamClass}`}>
            <div className="card-header-row">
              <div>
                <h2 className="card-title">Bowling</h2>
                <p className="card-subtitle">Figures this innings</p>
              </div>
            </div>

            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th scope="col" className="col-name">Bowler</th>
                    <th scope="col" className="col-num">O</th>
                    <th scope="col" className="col-num">R</th>
                    <th scope="col" className="col-num">W</th>
                    <th scope="col" className="col-num">Econ</th>
                  </tr>
                </thead>
                <tbody>
                  {card.bowlers.map((row) => {
                    const isBowlingNow =
                      score !== null &&
                      selected?.round === score.round &&
                      selected?.innings === score.innings &&
                      duel?.bowler.bowler === row.bowler;
                    return (
                      <tr
                        key={row.bowler}
                        className={isBowlingNow ? `row-active ${bowlTeamClass}` : ""}
                      >
                        <td className="col-name">
                          <span className="player-name">
                            {row.bowler}
                            {isBowlingNow ? "*" : ""}
                          </span>
                        </td>
                        <td className="col-num">{row.overs}</td>
                        <td className="col-num">{row.runs}</td>
                        <td className="col-num cell-strong">{row.wickets}</td>
                        <td className="col-num">{row.econ}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {isPartial && initialReplaySeq > 0 && (
            <p className="footnote">
              Partial innings data — figures reflect balls from sequence #{initialReplaySeq + 1} onward.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
