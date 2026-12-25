import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeterministicMatchAnswer,
  buildFallbackCommentary,
  checkLocalModeration,
  detectRequestedInningsFromQuestion,
} from '../../src/services/aiService.js';

describe('aiService - deterministic fallbacks, innings isolation & moderation', () => {
  it('generates grounded fallback commentary matching ball data only', () => {
    const six = buildFallbackCommentary({ runs: 6, extras: 0, extraType: 'none', wickets: 0, batsman: 'R. Sharma', bowler: 'M. Siraj' });
    assert.match(six, /SIX/i);
    assert.match(six, /R\. Sharma/);

    const wicket = buildFallbackCommentary({ runs: 0, extras: 0, extraType: 'none', wickets: 1, dismissalType: 'bowled', batsman: 'I. Kishan', bowler: 'L. Ferguson' });
    assert.match(wicket, /WICKET/i);
    assert.match(wicket, /bowled/i);

    const wide = buildFallbackCommentary({ runs: 0, extras: 1, extraType: 'wide', wickets: 0, batsman: 'A', bowler: 'B' });
    assert.match(wide, /Wide/i);
  });

  it('moderates fan chat accurately and rejects abusive/spam content', () => {
    assert.equal(checkLocalModeration('What a fantastic six!').allowed, true);
    assert.equal(checkLocalModeration('Come on Mumbai, great bowling!').allowed, true);

    assert.equal(checkLocalModeration('You are a fucking idiot').allowed, false);
    assert.equal(checkLocalModeration('go die loser').allowed, false);
    assert.equal(checkLocalModeration('aaaaaaaaaaaaaaaaaaaaaaa').allowed, false);
    assert.equal(checkLocalModeration('   ').allowed, false);
  });

  it('detects explicit innings requests in natural language questions', () => {
    assert.equal(detectRequestedInningsFromQuestion('Top scorer in the first innings?'), 1);
    assert.equal(detectRequestedInningsFromQuestion('Who scored most in 2nd innings?'), 2);
    assert.equal(detectRequestedInningsFromQuestion('Who is the top scorer?'), null);
  });

  it('answers grounded match questions accurately from selected-innings snapshot facts', () => {
    const facts = {
      selectedInnings: 1,
      isCurrentInnings: true,
      totalBallsDelivered: 12,
      targetRuns: null,
      requiredRunRate: null,
      striker: 'R. Sharma',
      currentBowler: 'L. Ferguson',
      selectedInningsStats: {
        innings: 1,
        battingTeam: 'Mumbai Mavericks',
        bowlingTeam: 'Bengaluru Blazers',
        runs: 24,
        wickets: 1,
        overs: '2.0',
        runRate: 12,
        fours: 2,
        sixes: 1,
        extras: { total: 2, wide: 1, noball: 1, bye: 0, legbye: 0 },
        fallOfWickets: [{ wicketNumber: 1, score: 12, overs: '1.1', batsman: 'I. Kishan' }],
        overSummaries: [
          { over: 0, runs: 10, wickets: 0, bowler: 'M. Siraj' },
          { over: 1, runs: 14, wickets: 1, bowler: 'L. Ferguson' },
        ],
        batters: [
          { name: 'R. Sharma', runs: 18, balls: 8, fours: 2, sixes: 1, strikeRate: 225, out: false },
          { name: 'I. Kishan', runs: 4, balls: 4, fours: 0, sixes: 0, strikeRate: 100, out: true, dismissalType: 'bowled' },
        ],
        bowlers: [
          { name: 'L. Ferguson', wickets: 1, runsConceded: 14, overs: '1.0', economy: 14 },
        ],
        topScorers: [
          { name: 'R. Sharma', runs: 18, balls: 8, fours: 2, sixes: 1, strikeRate: 225, out: false },
        ],
        topBowlers: [
          { name: 'L. Ferguson', wickets: 1, runsConceded: 14, overs: '1.0', economy: 14 },
        ],
      },
    };

    const topScorer = buildDeterministicMatchAnswer('Who is the top scorer?', facts);
    assert.match(topScorer, /Innings 1 \(Mumbai Mavericks\) \(24\/1 in 2\.0 overs\)/);
    assert.match(topScorer, /R\. Sharma/);
    assert.match(topScorer, /18 runs off 8 balls/);
    assert.match(topScorer, /SR 225/);

    const bestBowler = buildDeterministicMatchAnswer('Who took the most wickets?', facts);
    assert.match(bestBowler, /L\. Ferguson/);
    assert.match(bestBowler, /1 wicket/);

    const extras = buildDeterministicMatchAnswer('Extras breakdown?', facts);
    assert.match(extras, /2/);
    assert.match(extras, /wides: 1/);

    const unanswerable = buildDeterministicMatchAnswer('Who will win tomorrow?', facts);
    assert.match(unanswerable, /unavailable/i);
  });

  it('reports ties between top scorers explicitly and deterministically', () => {
    const tiedFacts = {
      selectedInnings: 2,
      isCurrentInnings: true,
      totalBallsDelivered: 18,
      selectedInningsStats: {
        innings: 2,
        battingTeam: 'Bengaluru Blazers',
        bowlingTeam: 'Mumbai Mavericks',
        runs: 48,
        wickets: 0,
        overs: '3.0',
        runRate: 16,
        fours: 6,
        sixes: 2,
        extras: { total: 0, wide: 0, noball: 0, bye: 0, legbye: 0 },
        fallOfWickets: [],
        overSummaries: [],
        batters: [
          { name: 'V. Kohli', runs: 24, balls: 10, fours: 3, sixes: 1, strikeRate: 240, out: false },
          { name: 'F. du Plessis', runs: 24, balls: 8, fours: 3, sixes: 1, strikeRate: 300, out: false },
        ],
        bowlers: [],
        topScorers: [
          { name: 'F. du Plessis', runs: 24, balls: 8, fours: 3, sixes: 1, strikeRate: 300, out: false },
          { name: 'V. Kohli', runs: 24, balls: 10, fours: 3, sixes: 1, strikeRate: 240, out: false },
        ],
        topBowlers: [],
      },
    };

    const ans = buildDeterministicMatchAnswer('Who is the top scorer?', tiedFacts);
    assert.match(ans, /tie for top scorer at 24 runs/i);
    assert.match(ans, /F\. du Plessis/);
    assert.match(ans, /V\. Kohli/);
  });

  it('refuses cleanly when selected innings has zero deliveries (never mixes innings)', () => {
    const ans = buildDeterministicMatchAnswer('Who is the top scorer?', {
      selectedInnings: 2,
      totalBallsDelivered: 0,
      selectedInningsStats: { innings: 2, batters: [] },
    });
    assert.match(ans, /not enough match data/i);
    assert.match(ans, /innings 2/i);
  });
});
