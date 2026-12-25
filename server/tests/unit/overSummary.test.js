import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { computeScoreFromBalls } from '../../src/services/scoreCalculator.js';
import { buildDeterministicMatchAnswer } from '../../src/services/aiService.js';

function makeFacts(balls, innings = 1, battingTeam = 'Mumbai Mavericks', bowlingTeam = 'Bengaluru Blazers') {
  const stats = computeScoreFromBalls(balls);
  return {
    selectedInnings: innings,
    isCurrentInnings: true,
    totalBallsDelivered: balls.length,
    selectedInningsStats: {
      innings,
      battingTeam,
      bowlingTeam,
      runs: stats.totalRuns,
      wickets: stats.totalWickets,
      legalBalls: stats.legalBalls,
      overs: stats.overs,
      runRate: stats.runRate,
      fours: stats.fours,
      sixes: stats.sixes,
      extras: stats.extras,
      batters: stats.batters,
      bowlers: stats.bowlers,
      fallOfWickets: stats.fallOfWickets,
      overSummaries: stats.overSummaries,
      lastOver: stats.overSummaries.length ? stats.overSummaries[stats.overSummaries.length - 1] : null,
      lastCompletedOver: [...stats.overSummaries].reverse().find((o) => o.isCompleted) || null,
    },
  };
}

describe('Ask the Match - Summarize the last over', () => {
  it('summarizes a normal completed over accurately with exact delivery sequence', () => {
    const balls = [
      { seq: 1, over_number: 0, ball_number: 1, batsman: 'R. Sharma', bowler: 'M. Siraj', runs: 1, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 2, over_number: 0, ball_number: 2, batsman: 'I. Kishan', bowler: 'M. Siraj', runs: 0, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 3, over_number: 0, ball_number: 3, batsman: 'I. Kishan', bowler: 'M. Siraj', runs: 4, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 4, over_number: 0, ball_number: 4, batsman: 'I. Kishan', bowler: 'M. Siraj', runs: 2, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 5, over_number: 0, ball_number: 5, batsman: 'I. Kishan', bowler: 'M. Siraj', runs: 1, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 6, over_number: 0, ball_number: 6, batsman: 'R. Sharma', bowler: 'M. Siraj', runs: 0, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
    ];
    const facts = makeFacts(balls);
    const ans = buildDeterministicMatchAnswer('Summarize the last over', facts);

    assert.match(ans, /over 0 \[completed \(6 legal balls, 6 total deliveries\)\]/);
    assert.match(ans, /bowled by M\. Siraj/);
    assert.match(ans, /8 runs \(8 off the bat, 0 extras\) and 0 wickets/);
    assert.match(ans, /Ball sequence: \[1, 0, 4, 2, 1, 0\]/);
  });

  it('includes wides, no-balls, and leg-byes accurately in totals and delivery sequence', () => {
    const balls = [
      { seq: 1, over_number: 2, ball_number: 1, batsman: 'S. Yadav', bowler: 'L. Ferguson', runs: 0, extras: 1, extra_type: 'wide', is_legal: 0, wickets: 0 },
      { seq: 2, over_number: 2, ball_number: 1, batsman: 'S. Yadav', bowler: 'L. Ferguson', runs: 4, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 3, over_number: 2, ball_number: 2, batsman: 'S. Yadav', bowler: 'L. Ferguson', runs: 6, extras: 1, extra_type: 'noball', is_legal: 0, wickets: 0 },
      { seq: 4, over_number: 2, ball_number: 2, batsman: 'S. Yadav', bowler: 'L. Ferguson', runs: 1, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 5, over_number: 2, ball_number: 3, batsman: 'H. Pandya', bowler: 'L. Ferguson', runs: 0, extras: 1, extra_type: 'legbye', is_legal: 1, wickets: 0 },
      { seq: 6, over_number: 2, ball_number: 4, batsman: 'S. Yadav', bowler: 'L. Ferguson', runs: 2, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 7, over_number: 2, ball_number: 5, batsman: 'S. Yadav', bowler: 'L. Ferguson', runs: 0, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 8, over_number: 2, ball_number: 6, batsman: 'S. Yadav', bowler: 'L. Ferguson', runs: 1, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
    ];
    const facts = makeFacts(balls);
    const ans = buildDeterministicMatchAnswer('Summarize the last over', facts);

    assert.match(ans, /over 2 \[completed \(6 legal balls, 8 total deliveries\)\]/);
    assert.match(ans, /bowled by L\. Ferguson/);
    // Bat runs: 4 + 6 + 1 + 2 + 0 + 1 = 14; Extras: 1 (wide) + 1 (noball) + 1 (legbye) = 3; Total = 17
    assert.match(ans, /17 runs \(14 off the bat, 3 extras \(1 wide, 1 no-ball, 1 leg-bye\)\) and 0 wickets/);
    assert.match(ans, /Ball sequence: \[WD, 4, 6\+NB, 1, 1LB, 2, 0, 1\]/);
  });

  it('includes wicket details, dismissal type, and active vs completed over distinction', () => {
    const balls = [
      // Completed over 0
      { seq: 1, over_number: 0, ball_number: 1, batsman: 'R. Sharma', bowler: 'M. Siraj', runs: 0, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 2, over_number: 0, ball_number: 2, batsman: 'R. Sharma', bowler: 'M. Siraj', runs: 4, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 3, over_number: 0, ball_number: 3, batsman: 'R. Sharma', bowler: 'M. Siraj', runs: 0, extras: 0, extra_type: 'none', is_legal: 1, wickets: 1, dismissal_type: 'caught', dismissed_batsman: 'R. Sharma' },
      { seq: 4, over_number: 0, ball_number: 4, batsman: 'S. Yadav', bowler: 'M. Siraj', runs: 1, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 5, over_number: 0, ball_number: 5, batsman: 'I. Kishan', bowler: 'M. Siraj', runs: 0, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 6, over_number: 0, ball_number: 6, batsman: 'I. Kishan', bowler: 'M. Siraj', runs: 2, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      // Active in-progress over 1 (2 legal + 1 wide = 3 deliveries)
      { seq: 7, over_number: 1, ball_number: 1, batsman: 'S. Yadav', bowler: 'Y. Dayal', runs: 0, extras: 1, extra_type: 'wide', is_legal: 0, wickets: 0 },
      { seq: 8, over_number: 1, ball_number: 1, batsman: 'S. Yadav', bowler: 'Y. Dayal', runs: 0, extras: 0, extra_type: 'none', is_legal: 1, wickets: 1, dismissal_type: 'bowled', dismissed_batsman: 'S. Yadav' },
      { seq: 9, over_number: 1, ball_number: 2, batsman: 'T. Varma', bowler: 'Y. Dayal', runs: 1, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
    ];
    const facts = makeFacts(balls);

    const activeSummary = buildDeterministicMatchAnswer('Summarize the last over', facts);
    assert.match(activeSummary, /over 1 \[in progress \(2 legal balls, 3 total deliveries\)\]/);
    assert.match(activeSummary, /bowled by Y\. Dayal/);
    assert.match(activeSummary, /2 runs \(1 off the bat, 1 extra \(1 wide\)\) and 1 wicket/);
    assert.match(activeSummary, /Wicket: S\. Yadav \(bowled\)/);
    assert.match(activeSummary, /Ball sequence: \[WD, W, 1\]/);

    const completedSummary = buildDeterministicMatchAnswer('What happened in the last completed over?', facts);
    assert.match(completedSummary, /over 0 \[completed \(6 legal balls, 6 total deliveries\)\]/);
    assert.match(completedSummary, /bowled by M\. Siraj/);
    assert.match(completedSummary, /7 runs \(7 off the bat, 0 extras\) and 1 wicket/);
    assert.match(completedSummary, /Wicket: R\. Sharma \(caught\)/);
    assert.match(completedSummary, /Ball sequence: \[0, 4, W, 1, 0, 2\]/);
  });

  it('refuses cleanly when selected innings has no overs yet', () => {
    const facts = makeFacts([], 2, 'Bengaluru Blazers', 'Mumbai Mavericks');
    const ans = buildDeterministicMatchAnswer('Summarize the last over', facts);
    assert.match(ans, /not enough match data/i);
    assert.match(ans, /innings 2/i);
  });

  it('answers top scorer and wickets in the last completed over WITHOUT returning innings totals', () => {
    const balls = [
      // Over 0 (completed): R. Sharma dominates innings with 18 runs, 0 wickets
      { seq: 1, over_number: 0, ball_number: 1, batsman: 'R. Sharma', bowler: 'M. Siraj', runs: 6, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 2, over_number: 0, ball_number: 2, batsman: 'R. Sharma', bowler: 'M. Siraj', runs: 6, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 3, over_number: 0, ball_number: 3, batsman: 'R. Sharma', bowler: 'M. Siraj', runs: 6, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 4, over_number: 0, ball_number: 4, batsman: 'R. Sharma', bowler: 'M. Siraj', runs: 0, extras: 0, extra_type: 'none', is_legal: 1, wickets: 1, dismissal_type: 'caught', dismissed_batsman: 'R. Sharma' },
      { seq: 5, over_number: 0, ball_number: 5, batsman: 'S. Yadav', bowler: 'M. Siraj', runs: 0, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 6, over_number: 0, ball_number: 6, batsman: 'S. Yadav', bowler: 'M. Siraj', runs: 0, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      // Over 1 (completed): I. Kishan scores 4 runs, 0 wickets in this over!
      { seq: 7, over_number: 1, ball_number: 1, batsman: 'I. Kishan', bowler: 'Y. Dayal', runs: 4, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 8, over_number: 1, ball_number: 2, batsman: 'I. Kishan', bowler: 'Y. Dayal', runs: 0, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 9, over_number: 1, ball_number: 3, batsman: 'I. Kishan', bowler: 'Y. Dayal', runs: 0, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 10, over_number: 1, ball_number: 4, batsman: 'I. Kishan', bowler: 'Y. Dayal', runs: 0, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 11, over_number: 1, ball_number: 5, batsman: 'I. Kishan', bowler: 'Y. Dayal', runs: 0, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 12, over_number: 1, ball_number: 6, batsman: 'I. Kishan', bowler: 'Y. Dayal', runs: 0, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
    ];
    const facts = makeFacts(balls);

    const overTop = buildDeterministicMatchAnswer('Who scored the most runs in the last completed over?', facts);
    assert.match(overTop, /over 1/i);
    assert.match(overTop, /I\. Kishan/);
    assert.match(overTop, /4 runs/);
    assert.doesNotMatch(overTop, /R\. Sharma/);

    const overWkts = buildDeterministicMatchAnswer('How many wickets fell in the last completed over?', facts);
    assert.match(overWkts, /over 1/i);
    assert.match(overWkts, /0 wickets fell/);

    const lastDeliveries = buildDeterministicMatchAnswer('What happened in the last few deliveries?', facts);
    assert.match(lastDeliveries, /last 5 deliveries/i);
    assert.match(lastDeliveries, /Y\. Dayal to I\. Kishan/);

    const highlights = buildDeterministicMatchAnswer('Give me innings summary highlights', facts);
    assert.match(highlights, /1\)/);
    assert.match(highlights, /2\)/);
    assert.match(highlights, /3\)/);
    assert.match(highlights, /R\. Sharma/);
  });
});
