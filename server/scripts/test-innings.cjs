const assert = require("node:assert/strict");
const test = require("node:test");
const { computeVerifiedInningsStats, buildVerifiedFactCatalog, validateAiInningsSummary,
  isInningsComplete } = require("../src/inningsSummary.ts");
const { nextOverFromBall } = require("../../client/src/lib/cricket.ts");

test("predictions move to the next round when an extra wins a chase", () => {
  const ball = { round: 3, innings: 2, over: 1 };
  const state = { innings: 2, legalBalls: 9, wickets: 0, totalRuns: 15, target: 16 };
  assert.equal(isInningsComplete(state), false);
  assert.deepEqual(nextOverFromBall(ball, false), { ...ball, over: 2 });
  const won = isInningsComplete({ ...state, totalRuns: 16 });
  assert.equal(won, true);
  assert.deepEqual(nextOverFromBall(ball, won), { round: 4, innings: 1, over: 0 });
  assert.ok(isInningsComplete({ ...state, legalBalls: 30 }));
  assert.ok(isInningsComplete({ ...state, wickets: 10 }));
});

test("a summary cannot swap two batters' runs in one sentence", () => {
  const stats = computeVerifiedInningsStats({
    matchId: "demo", round: 1, innings: 1, teamA: "A", teamB: "B", firstInningsRuns: null,
    balls: [1, 4].map((runs, i) => ({
      seq: i + 1, over: 0, ball: i + 1, legal: true, extra: null, extraRuns: 0, runs,
      batter: i ? "V. Nair" : "A. Rao", bowler: "J. Khan", wicket: false,
    })),
  });
  const highlightIds = buildVerifiedFactCatalog(stats).slice(0, 3).map(f => f.id);
  const validate = summary => validateAiInningsSummary(JSON.stringify({ summary, highlightIds }), stats);
  assert.ok(validate("A. Rao scored 1 run and V. Nair scored 4 runs."));
  assert.equal(validate("A. Rao scored 4 runs and V. Nair scored 1 run."), null);
});
