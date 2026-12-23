import { useMemo, useState } from "react";
import { getInitials } from "../lib/cricket";
import type { LiveScore } from "../hooks/useMatchLive";
import type { BallEvent } from "../types";

interface SquadsPanelProps {
  balls: BallEvent[];
  score: LiveScore | null;
  teamA: string;
  teamB: string;
}

type PlayerRole = "Batter" | "Bowler" | "All-rounder";

interface SquadPlayer {
  name: string;
  role: PlayerRole;
  batRuns: number;
  batBalls: number;
  batOut: boolean;
  bowlLegal: number;
  bowlRuns: number;
  bowlWickets: number;
  isActive: boolean;
}

function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

function RoleIcon({ role }: { role: PlayerRole }) {
  if (role === "Batter") {
    return (
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M19 3L9 13" />
        <path d="M16 2l6 6-3 3-6-6 3-3z" />
        <path d="M9 13l-5 5 2 2 5-5" />
      </svg>
    );
  }
  if (role === "Bowler") {
    return (
      <svg
        width="14"
        height="14"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M7.5 6.5c2 3.5 2 7.5 0 11" />
        <path d="M16.5 6.5c-2 3.5-2 7.5 0 11" />
      </svg>
    );
  }
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

function buildTeamSquad(
  balls: BallEvent[],
  batInnings: 1 | 2,
  bowlInnings: 1 | 2,
  activeBatter: string | null,
  activeBowler: string | null,
  currentInnings: number | null,
): SquadPlayer[] {
  const map = new Map<
    string,
    {
      batRuns: number;
      batBalls: number;
      batOut: boolean;
      hasBatted: boolean;
      bowlLegal: number;
      bowlRuns: number;
      bowlWickets: number;
      hasBowled: boolean;
      firstSeq: number;
    }
  >();

  const ensure = (name: string, seq: number) => {
    let entry = map.get(name);
    if (!entry) {
      entry = {
        batRuns: 0,
        batBalls: 0,
        batOut: false,
        hasBatted: false,
        bowlLegal: 0,
        bowlRuns: 0,
        bowlWickets: 0,
        hasBowled: false,
        firstSeq: seq,
      };
      map.set(name, entry);
    }
    return entry;
  };

  for (const b of balls) {
    if (b.innings === batInnings) {
      const p = ensure(b.batter, b.seq);
      p.hasBatted = true;
      p.batRuns += b.runs;
      if (b.extra !== "wide") p.batBalls += 1;
      if (b.wicket) p.batOut = true;
    }
    if (b.innings === bowlInnings) {
      const p = ensure(b.bowler, b.seq);
      p.hasBowled = true;
      if (b.legal) p.bowlLegal += 1;
      p.bowlRuns += b.runs + b.extraRuns;
      if (b.wicket) p.bowlWickets += 1;
    }
  }

  return Array.from(map.entries())
    .sort((a, b) => a[1].firstSeq - b[1].firstSeq)
    .map(([name, s]) => {
      const role: PlayerRole =
        s.hasBatted && s.hasBowled
          ? "All-rounder"
          : s.hasBowled
            ? "Bowler"
            : "Batter";
      const isActive =
        (currentInnings === batInnings && activeBatter === name) ||
        (currentInnings === bowlInnings && activeBowler === name);

      return {
        name,
        role,
        batRuns: s.batRuns,
        batBalls: s.batBalls,
        batOut: s.batOut,
        bowlLegal: s.bowlLegal,
        bowlRuns: s.bowlRuns,
        bowlWickets: s.bowlWickets,
        isActive,
      };
    });
}

export function SquadsPanel({ balls, score, teamA, teamB }: SquadsPanelProps) {
  const [teamFilter, setTeamFilter] = useState<"all" | "teamA" | "teamB">("all");

  const { squadA, squadB, roundLabel } = useMemo(() => {
    if (balls.length === 0) {
      return { squadA: [], squadB: [], roundLabel: score ? `Round ${score.round}` : "Live" };
    }
    const targetRound = score?.round ?? balls[balls.length - 1].round;
    const roundBalls = balls.filter((b) => b.round === targetRound);
    const source = roundBalls.length > 0 ? roundBalls : balls;
    const latest = source[source.length - 1];
    const currentInnings = score?.innings ?? latest?.innings ?? null;

    return {
      squadA: buildTeamSquad(
        source,
        1,
        2,
        latest?.batter ?? null,
        latest?.bowler ?? null,
        currentInnings,
      ),
      squadB: buildTeamSquad(
        source,
        2,
        1,
        latest?.batter ?? null,
        latest?.bowler ?? null,
        currentInnings,
      ),
      roundLabel: `Round ${latest?.round ?? targetRound}`,
    };
  }, [balls, score]);

  if (balls.length === 0) {
    return (
      <div className="card feed-empty">
        <div className="feed-empty-graphic" aria-hidden="true">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
            <path d="M16 3.13a4 4 0 0 1 0 7.75" />
          </svg>
        </div>
        <h3 className="empty-title">Squad activity will appear soon</h3>
        <p className="empty-sub">
          Batters and bowlers from {teamA} and {teamB} appear here as deliveries stream in.
        </p>
      </div>
    );
  }

  const teams = [
    {
      key: "teamA" as const,
      name: teamA,
      initials: getInitials(teamA),
      players: squadA,
      battingNow: score?.innings === 1,
    },
    {
      key: "teamB" as const,
      name: teamB,
      initials: getInitials(teamB),
      players: squadB,
      battingNow: score?.innings === 2,
    },
  ].filter((t) => teamFilter === "all" || teamFilter === t.key);

  return (
    <div className="squads-panel">
      <div className="squads-filter-row" role="group" aria-label="Filter squad by team">
        <button
          type="button"
          className={`filter-pill ${teamFilter === "all" ? "is-active" : ""}`}
          aria-pressed={teamFilter === "all"}
          onClick={() => setTeamFilter("all")}
        >
          Both Teams
        </button>
        <button
          type="button"
          className={`filter-pill team-accent-a ${teamFilter === "teamA" ? "is-active" : ""}`}
          aria-pressed={teamFilter === "teamA"}
          onClick={() => setTeamFilter("teamA")}
        >
          {teamA}
        </button>
        <button
          type="button"
          className={`filter-pill team-accent-b ${teamFilter === "teamB" ? "is-active" : ""}`}
          aria-pressed={teamFilter === "teamB"}
          onClick={() => setTeamFilter("teamB")}
        >
          {teamB}
        </button>
      </div>

      {teams.map((team) => (
        <section
          key={team.key}
          className={`card squad-card squad-card--${team.key === "teamA" ? "a" : "b"}`}
          aria-label={`${team.name} squad`}
        >
          <div className="squad-card-head">
            <div className="squad-team-id">
              <span
                className={`squad-team-badge squad-team-badge--${team.key === "teamA" ? "a" : "b"}`}
                aria-hidden="true"
              >
                {team.initials}
              </span>
              <div>
                <h3 className="squad-team-name">{team.name}</h3>
                <p className="squad-team-meta">
                  {roundLabel} · {team.players.length} active{" "}
                  {team.players.length === 1 ? "player" : "players"}
                </p>
              </div>
            </div>
            <span className={`squad-status-chip ${team.battingNow ? "squad-status-chip--bat" : ""}`}>
              {team.battingNow ? "Batting" : "Bowling"}
            </span>
          </div>

          {team.players.length === 0 ? (
            <p className="squad-empty-note">
              No {team.name} players recorded in {roundLabel} yet.
            </p>
          ) : (
            <ul className="squad-player-list">
              {team.players.map((p) => (
                <li key={p.name} className={`squad-player-row ${p.isActive ? "squad-player-row--active" : ""}`}>
                  <div className="squad-player-left">
                    <span
                      className={`squad-player-avatar squad-player-avatar--${team.key === "teamA" ? "a" : "b"}`}
                      aria-hidden="true"
                    >
                      {getInitials(p.name)}
                    </span>
                    <div className="squad-player-info">
                      <span className="squad-player-name">
                        {p.name}
                        {p.isActive && <span className="squad-live-dot" title="Active on field" />}
                      </span>
                      <span className="squad-player-role">
                        <RoleIcon role={p.role} />
                        <span>{p.role}</span>
                      </span>
                    </div>
                  </div>

                  <div className="squad-player-stats">
                    {p.batBalls > 0 && (
                      <span className="squad-stat-pill">
                        <strong>
                          {p.batRuns}
                          {p.batOut ? "" : "*"}
                        </strong>{" "}
                        ({p.batBalls})
                      </span>
                    )}
                    {p.bowlLegal > 0 || p.bowlRuns > 0 ? (
                      <span className="squad-stat-pill squad-stat-pill--bowl">
                        <strong>
                          {p.bowlWickets}/{p.bowlRuns}
                        </strong>{" "}
                        ({formatOvers(p.bowlLegal)})
                      </span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}
