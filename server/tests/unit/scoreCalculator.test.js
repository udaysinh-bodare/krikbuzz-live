import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyBallToInningsState,
  calculateRequiredRunRate,
  calculateRunRate,
  computeScoreFromBalls,
  formatOvers,
  getBucketForRuns,
  isLegalDelivery,
  scorePredictionBucket,
} from '../../src/services/scoreCalculator.js';

describe('scoreCalculator - cricket rules', () => {
  it('formats overs using cricket base-6 notation, not decimals', () => {
    assert.equal(formatOvers(0), '0.0');
    assert.equal(formatOvers(1), '0.1');
    assert.equal(formatOvers(5), '0.5');
    assert.equal(formatOvers(6), '1.0');
    assert.equal(formatOvers(32), '5.2');
    assert.equal(formatOvers(64), '10.4');
    assert.equal(formatOvers(120), '20.0');
  });

  it('computes accurate run rate from legal balls only', () => {
    assert.equal(calculateRunRate(0, 0), 0);
    assert.equal(calculateRunRate(10, 0), 0);
    assert.equal(calculateRunRate(6, 6), 6);
    assert.equal(calculateRunRate(42, 32), 7.88);
    assert.equal(calculateRunRate(180, 120), 9);
  });

  it('computes required run rate accurately during chase', () => {
    assert.equal(calculateRequiredRunRate(null, 50, 30, 20), null);
    assert.equal(calculateRequiredRunRate(150, 150, 100, 20), 0);
    assert.equal(calculateRequiredRunRate(151, 101, 60, 20), 5); // 50 runs in 10 overs
    assert.equal(calculateRequiredRunRate(151, 140, 120, 20), null); // no balls left
  });

  it('classifies legal vs illegal deliveries correctly', () => {
    assert.equal(isLegalDelivery('none'), true);
    assert.equal(isLegalDelivery('bye'), true);
    assert.equal(isLegalDelivery('legbye'), true);
    assert.equal(isLegalDelivery('wide'), false);
    assert.equal(isLegalDelivery('noball'), false);
  });

  it('does not advance legal balls on wides and no-balls, adds extras to total', () => {
    const base = {
      maxOvers: 20,
      currentInnings: 1,
      totalRuns: 10,
      totalWickets: 0,
      legalBalls: 5,
      targetRuns: null,
      striker: 'A',
      nonStriker: 'B',
    };

    const wide = applyBallToInningsState(base, { runs: 0, extras: 1, extraType: 'wide', wickets: 0 });
    assert.equal(wide.isLegal, false);
    assert.equal(wide.legalBalls, 5);
    assert.equal(wide.overs, '0.5');
    assert.equal(wide.totalRuns, 11);
    assert.equal(wide.overCompleted, false);
    assert.equal(wide.striker, 'A');

    const nb = applyBallToInningsState(base, { runs: 4, extras: 1, extraType: 'noball', wickets: 0 });
    assert.equal(nb.isLegal, false);
    assert.equal(nb.legalBalls, 5);
    assert.equal(nb.overs, '0.5');
    assert.equal(nb.totalRuns, 15);
    assert.equal(nb.overCompleted, false);
  });

  it('advances legal balls on byes and leg-byes and swaps strike on odd runs', () => {
    const base = {
      maxOvers: 20,
      currentInnings: 1,
      totalRuns: 20,
      totalWickets: 1,
      legalBalls: 10,
      targetRuns: null,
      striker: 'A',
      nonStriker: 'B',
    };
    const lb = applyBallToInningsState(base, { runs: 0, extras: 1, extraType: 'legbye', wickets: 0 });
    assert.equal(lb.isLegal, true);
    assert.equal(lb.legalBalls, 11);
    assert.equal(lb.overs, '1.5');
    assert.equal(lb.totalRuns, 21);
    assert.equal(lb.striker, 'B');
    assert.equal(lb.nonStriker, 'A');
  });

  it('completes over on 6th legal ball and rotates strike at end of over', () => {
    const base = {
      maxOvers: 20,
      currentInnings: 1,
      totalRuns: 8,
      totalWickets: 0,
      legalBalls: 5,
      targetRuns: null,
      striker: 'A',
      nonStriker: 'B',
    };
    const dotLast = applyBallToInningsState(base, { runs: 0, extras: 0, extraType: 'none', wickets: 0 });
    assert.equal(dotLast.overNumber, 0);
    assert.equal(dotLast.ballNumber, 6);
    assert.equal(dotLast.overs, '1.0');
    assert.equal(dotLast.overCompleted, true);
    assert.equal(dotLast.striker, 'B');
    assert.equal(dotLast.nonStriker, 'A');

    // Single on last ball: swaps once for run, swaps back for over end -> A retains strike!
    const singleLast = applyBallToInningsState(base, { runs: 1, extras: 0, extraType: 'none', wickets: 0 });
    assert.equal(singleLast.overCompleted, true);
    assert.equal(singleLast.striker, 'A');
    assert.equal(singleLast.nonStriker, 'B');
  });

  it('detects innings completion on all-out, max overs, and target chased', () => {
    const allOutState = applyBallToInningsState(
      { maxOvers: 20, currentInnings: 1, totalRuns: 100, totalWickets: 9, legalBalls: 50, targetRuns: null, striker: 'A', nonStriker: 'B' },
      { runs: 0, extras: 0, extraType: 'none', wickets: 1 }
    );
    assert.equal(allOutState.allOut, true);
    assert.equal(allOutState.inningsCompleted, true);

    const chaseState = applyBallToInningsState(
      { maxOvers: 20, currentInnings: 2, totalRuns: 148, totalWickets: 3, legalBalls: 110, targetRuns: 150, striker: 'A', nonStriker: 'B' },
      { runs: 4, extras: 0, extraType: 'none', wickets: 0 }
    );
    assert.equal(chaseState.targetChased, true);
    assert.equal(chaseState.inningsCompleted, true);
  });

  it('reconstructs batting/bowling stats and extras accurately from balls', () => {
    const balls = [
      { seq: 1, over_number: 0, ball_number: 1, batsman: 'Rohit', bowler: 'Siraj', runs: 4, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 2, over_number: 0, ball_number: 2, batsman: 'Rohit', bowler: 'Siraj', runs: 0, extras: 1, extra_type: 'wide', is_legal: 0, wickets: 0 },
      { seq: 3, over_number: 0, ball_number: 2, batsman: 'Rohit', bowler: 'Siraj', runs: 6, extras: 0, extra_type: 'none', is_legal: 1, wickets: 0 },
      { seq: 4, over_number: 0, ball_number: 3, batsman: 'Rohit', bowler: 'Siraj', runs: 0, extras: 1, extra_type: 'bye', is_legal: 1, wickets: 0 },
      { seq: 5, over_number: 0, ball_number: 4, batsman: 'Ishan', bowler: 'Siraj', runs: 0, extras: 0, extra_type: 'none', is_legal: 1, wickets: 1, dismissal_type: 'bowled', dismissed_batsman: 'Ishan' },
    ];
    const summary = computeScoreFromBalls(balls);
    assert.equal(summary.totalRuns, 12);
    assert.equal(summary.totalWickets, 1);
    assert.equal(summary.legalBalls, 4);
    assert.equal(summary.overs, '0.4');
    assert.equal(summary.fours, 1);
    assert.equal(summary.sixes, 1);
    assert.equal(summary.extras.total, 2);
    assert.equal(summary.extras.wide, 1);
    assert.equal(summary.extras.bye, 1);

    const rohit = summary.batters.find((b) => b.name === 'Rohit');
    assert.equal(rohit.runs, 10);
    assert.equal(rohit.balls, 3); // wide excluded!

    const siraj = summary.bowlers.find((b) => b.name === 'Siraj');
    assert.equal(siraj.runsConceded, 11); // bye NOT charged to bowler
    assert.equal(siraj.wickets, 1);
    assert.equal(siraj.overs, '0.4');
  });

  it('scores prediction buckets accurately (10 exact, 3 adjacent, 0 miss)', () => {
    assert.equal(getBucketForRuns(0), '0-5');
    assert.equal(getBucketForRuns(5), '0-5');
    assert.equal(getBucketForRuns(6), '6-10');
    assert.equal(getBucketForRuns(10), '6-10');
    assert.equal(getBucketForRuns(11), '11+');
    assert.equal(getBucketForRuns(24), '11+');

    assert.equal(scorePredictionBucket('6-10', 8).points, 10);
    assert.equal(scorePredictionBucket('0-5', 7).points, 3);
    assert.equal(scorePredictionBucket('11+', 9).points, 3);
    assert.equal(scorePredictionBucket('0-5', 14).points, 0);
    assert.equal(scorePredictionBucket('11+', 3).points, 0);
  });
});
