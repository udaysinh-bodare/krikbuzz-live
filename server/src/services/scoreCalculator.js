export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'];

export function isLegalDelivery(extraType = 'none') {
  return extraType !== 'wide' && extraType !== 'noball';
}

export function formatOvers(legalBalls = 0) {
  const safe = Math.max(0, Math.floor(Number(legalBalls) || 0));
  const completedOvers = Math.floor(safe / 6);
  const ballsInOver = safe % 6;
  return `${completedOvers}.${ballsInOver}`;
}

export function calculateRunRate(totalRuns = 0, legalBalls = 0) {
  const runs = Number(totalRuns) || 0;
  const balls = Number(legalBalls) || 0;
  if (balls <= 0) return 0;
  return Number(((runs * 6) / balls).toFixed(2));
}

export function calculateRequiredRunRate(targetRuns, currentRuns = 0, legalBalls = 0, maxOvers = 20) {
  if (!targetRuns || targetRuns <= 0) return null;
  const runsNeeded = targetRuns - currentRuns;
  if (runsNeeded <= 0) return 0;
  const totalBalls = maxOvers * 6;
  const ballsRemaining = totalBalls - legalBalls;
  if (ballsRemaining <= 0) return null;
  return Number(((runsNeeded * 6) / ballsRemaining).toFixed(2));
}

export function getBallTotalRuns(ball) {
  return (Number(ball.runs) || 0) + (Number(ball.extras) || 0);
}

export function getBucketForRuns(runs) {
  const n = Number(runs) || 0;
  if (n <= 5) return '0-5';
  if (n <= 10) return '6-10';
  return '11+';
}

export function scorePredictionBucket(predictedBucket, actualRuns) {
  const predictedIdx = PREDICTION_BUCKETS.indexOf(predictedBucket);
  if (predictedIdx === -1) {
    throw new Error(`Invalid prediction bucket: ${predictedBucket}`);
  }
  const actualBucket = getBucketForRuns(actualRuns);
  const actualIdx = PREDICTION_BUCKETS.indexOf(actualBucket);
  const distance = Math.abs(predictedIdx - actualIdx);
  if (distance === 0) return { points: 10, actualBucket, outcome: 'exact' };
  if (distance === 1) return { points: 3, actualBucket, outcome: 'adjacent' };
  return { points: 0, actualBucket, outcome: 'miss' };
}

/**
 * Pure cricket state transition for a single delivery.
 * overNumber is 0-based matching Math.floor(legalBallsBefore / 6), aligning with
 * the WS event spec example: { over: 5, ball: 2, score: { overs: "5.2" } }.
 */
export function applyBallToInningsState(state, delivery) {
  const extraType = delivery.extraType || 'none';
  const isLegal = isLegalDelivery(extraType);
  const runsOffBat = Number(delivery.runs) || 0;
  const extras = Number(delivery.extras) || 0;
  const wickets = Number(delivery.wickets) || 0;
  const maxOvers = Number(state.maxOvers) || 20;
  const maxBalls = maxOvers * 6;
  const legalBallsBefore = Number(state.legalBalls) || 0;

  const overNumber = Math.floor(legalBallsBefore / 6);
  const ballInOverBefore = legalBallsBefore % 6;
  const ballNumber = isLegal ? ballInOverBefore + 1 : ballInOverBefore + 1;

  const nextLegalBalls = isLegal ? legalBallsBefore + 1 : legalBallsBefore;
  const nextRuns = (Number(state.totalRuns) || 0) + runsOffBat + extras;
  const nextWickets = Math.min(10, (Number(state.totalWickets) || 0) + wickets);
  const nextOvers = formatOvers(nextLegalBalls);
  const runRate = calculateRunRate(nextRuns, nextLegalBalls);

  const overCompleted = isLegal && nextLegalBalls > 0 && nextLegalBalls % 6 === 0;
  const nextOverPointer = Math.floor(nextLegalBalls / 6);
  const nextBallPointer = nextLegalBalls % 6;

  // Strike rotation:
  // - Off bat runs (normal or noball): swap on odd runs
  // - Byes/leg-byes: swap on odd extras
  // - Wides: if total extra runs beyond the 1 penalty is odd (e.g., 2 wides = 1 penalty + 1 run), swap
  let runsForSwap = 0;
  if (extraType === 'none' || extraType === 'noball') {
    runsForSwap = runsOffBat;
  } else if (extraType === 'bye' || extraType === 'legbye') {
    runsForSwap = extras;
  } else if (extraType === 'wide') {
    runsForSwap = Math.max(0, extras - 1);
  }
  const rotatedForRuns = runsForSwap % 2 === 1;

  let striker = state.striker;
  let nonStriker = state.nonStriker;
  if (rotatedForRuns && wickets === 0) {
    [striker, nonStriker] = [nonStriker, striker];
  }

  // End of over swaps strike after run rotation (and after wicket replacement handled by caller)
  if (overCompleted) {
    [striker, nonStriker] = [nonStriker, striker];
  }

  const allOut = nextWickets >= 10;
  const oversExhausted = nextLegalBalls >= maxBalls;
  const targetChased = Boolean(state.targetRuns && state.currentInnings === 2 && nextRuns >= state.targetRuns);
  const inningsCompleted = allOut || oversExhausted || targetChased;

  return {
    overNumber,
    ballNumber,
    isLegal,
    runsOffBat,
    extras,
    extraType,
    wickets,
    totalRuns: nextRuns,
    totalWickets: nextWickets,
    legalBalls: nextLegalBalls,
    overs: nextOvers,
    runRate,
    nextOverPointer,
    nextBallPointer,
    overCompleted,
    inningsCompleted,
    allOut,
    oversExhausted,
    targetChased,
    rotatedForRuns,
    striker,
    nonStriker,
  };
}

/**
 * Reconstructs complete, authoritative innings/match statistics directly from ball rows.
 */
export function computeScoreFromBalls(balls = []) {
  const sorted = [...balls].sort((a, b) => Number(a.seq) - Number(b.seq));
  let totalRuns = 0;
  let totalWickets = 0;
  let legalBalls = 0;
  let fours = 0;
  let sixes = 0;
  let dotBalls = 0;
  const extrasBreakdown = { total: 0, wide: 0, noball: 0, bye: 0, legbye: 0 };

  const battersMap = new Map();
  const bowlersMap = new Map();
  const oversMap = new Map();
  const fallOfWickets = [];

  for (const b of sorted) {
    const runs = Number(b.runs) || 0;
    const extras = Number(b.extras) || 0;
    const extraType = b.extra_type || b.extraType || 'none';
    const isLegal = b.is_legal !== undefined ? Boolean(b.is_legal) : isLegalDelivery(extraType);
    const wkts = Number(b.wickets) || 0;
    const overNum = Number(b.over_number ?? b.over ?? 0);
    const batsman = b.batsman || 'Unknown';
    const bowler = b.bowler || 'Unknown';

    const ballTotal = runs + extras;
    totalRuns += ballTotal;
    totalWickets += wkts;
    if (isLegal) legalBalls += 1;

    if (runs === 4) fours += 1;
    if (runs === 6) sixes += 1;
    if (isLegal && ballTotal === 0 && wkts === 0) dotBalls += 1;

    if (extras > 0 && extraType !== 'none') {
      extrasBreakdown.total += extras;
      if (extrasBreakdown[extraType] !== undefined) {
        extrasBreakdown[extraType] += extras;
      }
    }

    // Batter stats
    if (!battersMap.has(batsman)) {
      battersMap.set(batsman, {
        name: batsman,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        out: false,
        dismissalType: null,
        strikeRate: 0,
      });
    }
    const bat = battersMap.get(batsman);
    bat.runs += runs;
    // Wides do not count as balls faced by batter; byes/leg-byes/normal/no-ball do
    if (extraType !== 'wide') bat.balls += 1;
    if (runs === 4) bat.fours += 1;
    if (runs === 6) bat.sixes += 1;
    bat.strikeRate = bat.balls > 0 ? Number(((bat.runs * 100) / bat.balls).toFixed(2)) : 0;

    if (wkts > 0) {
      const dismissedName = b.dismissed_batsman || b.dismissedBatsman || batsman;
      if (!battersMap.has(dismissedName)) {
        battersMap.set(dismissedName, {
          name: dismissedName,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          out: true,
          dismissalType: b.dismissal_type || b.dismissalType || 'out',
          strikeRate: 0,
        });
      } else {
        const d = battersMap.get(dismissedName);
        d.out = true;
        d.dismissalType = b.dismissal_type || b.dismissalType || 'out';
      }
      fallOfWickets.push({
        wicketNumber: totalWickets,
        score: totalRuns,
        overs: formatOvers(legalBalls),
        batsman: dismissedName,
        bowler,
        dismissalType: b.dismissal_type || b.dismissalType || 'out',
      });
    }

    // Bowler stats (byes/leg-byes are NOT charged to the bowler)
    if (!bowlersMap.has(bowler)) {
      bowlersMap.set(bowler, {
        name: bowler,
        runsConceded: 0,
        legalBalls: 0,
        overs: '0.0',
        wickets: 0,
        wides: 0,
        noballs: 0,
        dots: 0,
        economy: 0,
      });
    }
    const bowl = bowlersMap.get(bowler);
    const concededToBowler = extraType === 'bye' || extraType === 'legbye' ? 0 : ballTotal;
    bowl.runsConceded += concededToBowler;
    if (isLegal) bowl.legalBalls += 1;
    if (wkts > 0 && (b.dismissal_type || b.dismissalType) !== 'run out') bowl.wickets += wkts;
    if (extraType === 'wide') bowl.wides += 1;
    if (extraType === 'noball') bowl.noballs += 1;
    if (isLegal && concededToBowler === 0) bowl.dots += 1;
    bowl.overs = formatOvers(bowl.legalBalls);
    bowl.economy = calculateRunRate(bowl.runsConceded, bowl.legalBalls);

    // Over summaries (computed purely from stored deliveries in seq order)
    if (!oversMap.has(overNum)) {
      oversMap.set(overNum, {
        over: overNum,
        runs: 0,
        runsOffBat: 0,
        wickets: 0,
        legalBalls: 0,
        totalDeliveries: 0,
        extras: { total: 0, wide: 0, noball: 0, bye: 0, legbye: 0 },
        bowler,
        bowlers: [bowler],
        dismissals: [],
        isCompleted: false,
        balls: [],
      });
    }
    const ov = oversMap.get(overNum);
    ov.runs += ballTotal;
    ov.runsOffBat += runs;
    ov.wickets += wkts;
    ov.totalDeliveries += 1;
    if (isLegal) ov.legalBalls += 1;
    ov.isCompleted = ov.legalBalls >= 6;
    if (!ov.bowlers.includes(bowler)) ov.bowlers.push(bowler);
    if (extras > 0 && extraType !== 'none') {
      ov.extras.total += extras;
      if (ov.extras[extraType] !== undefined) {
        ov.extras[extraType] += extras;
      }
    }
    if (wkts > 0) {
      ov.dismissals.push({
        seq: b.seq,
        batsman: b.dismissed_batsman || b.dismissedBatsman || batsman,
        bowler,
        dismissalType: b.dismissal_type || b.dismissalType || 'out',
      });
    }
    ov.balls.push({
      seq: b.seq,
      ball: b.ball_number ?? b.ball,
      batsman,
      bowler,
      runs,
      extras,
      extraType,
      isLegal,
      wickets: wkts,
      dismissalType: b.dismissal_type || b.dismissalType || null,
      dismissedBatsman: wkts > 0 ? (b.dismissed_batsman || b.dismissedBatsman || batsman) : null,
      label: formatBallBadge({ runs, extras, extraType, wickets: wkts }),
    });
  }

  return {
    totalRuns,
    totalWickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(totalRuns, legalBalls),
    fours,
    sixes,
    dotBalls,
    extras: extrasBreakdown,
    batters: Array.from(battersMap.values()),
    bowlers: Array.from(bowlersMap.values()),
    overSummaries: Array.from(oversMap.values()).sort((a, b) => a.over - b.over),
    fallOfWickets,
  };
}

export function formatBallBadge({ runs = 0, extras = 0, extraType = 'none', wickets = 0 }) {
  if (wickets > 0) return 'W';
  if (extraType === 'wide') return extras > 1 ? `${extras}WD` : 'WD';
  if (extraType === 'noball') return runs > 0 ? `${runs}+NB` : 'NB';
  if (extraType === 'bye') return `${extras}B`;
  if (extraType === 'legbye') return `${extras}LB`;
  return String(runs);
}

export function formatBallEvent(row) {
  return {
    type: 'ball',
    seq: Number(row.seq),
    matchId: row.match_id,
    innings: Number(row.innings),
    over: Number(row.over_number),
    ball: Number(row.ball_number),
    batsman: row.batsman,
    bowler: row.bowler,
    runs: Number(row.runs),
    extras: Number(row.extras),
    extraType: row.extra_type,
    isLegal: Boolean(row.is_legal),
    wickets: Number(row.wickets),
    dismissalType: row.dismissal_type || null,
    dismissedBatsman: row.dismissed_batsman || null,
    badge: formatBallBadge({
      runs: Number(row.runs),
      extras: Number(row.extras),
      extraType: row.extra_type,
      wickets: Number(row.wickets),
    }),
    score: {
      runs: Number(row.score_runs),
      wickets: Number(row.score_wickets),
      overs: row.score_overs,
      runRate: Number(row.run_rate),
    },
    commentary: row.commentary,
    commentarySource: row.commentary_source || 'fallback',
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
  };
}
