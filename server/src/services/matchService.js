import { query, withConsistentSnapshot, withTransaction } from '../config/db.js';
import { eventBroker } from '../config/redis.js';
import { AppError } from '../utils/AppError.js';
import { logger } from '../utils/logger.js';
import {
  applyBallToInningsState,
  calculateRequiredRunRate,
  calculateRunRate,
  computeScoreFromBalls,
  formatBallEvent,
  formatOvers,
} from './scoreCalculator.js';
import { buildFallbackCommentary, generateBallCommentary } from './aiService.js';
import { getLeaderboard, scoreCompletedOver } from './predictionService.js';

// Per-match async serializer so DB commit + broker publish strictly preserve seq order
const matchLocks = new Map();

async function withMatchSerialLock(matchId, fn) {
  const prev = matchLocks.get(matchId) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  matchLocks.set(matchId, prev.then(() => current));
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (matchLocks.get(matchId) === current) {
      matchLocks.delete(matchId);
    }
  }
}

function getTeamNamesForInnings(match, innings) {
  if (Number(innings) === 1) {
    return { battingTeam: match.team1, bowlingTeam: match.team2 };
  }
  return { battingTeam: match.team2, bowlingTeam: match.team1 };
}

function formatMatchSummary(row) {
  const legalBalls = Number(row.legal_balls) || 0;
  const totalRuns = Number(row.total_runs) || 0;
  const totalWickets = Number(row.total_wickets) || 0;
  const targetRuns = row.target_runs === null ? null : Number(row.target_runs);
  const maxOvers = Number(row.max_overs) || 20;
  const { battingTeam, bowlingTeam } = getTeamNamesForInnings(row, row.current_innings);

  return {
    id: row.id,
    title: row.title,
    venue: row.venue,
    team1: row.team1,
    team2: row.team2,
    team1Short: row.team1_short,
    team2Short: row.team2_short,
    battingTeam,
    bowlingTeam,
    status: row.status,
    maxOvers,
    currentInnings: Number(row.current_innings),
    currentOver: Number(row.current_over),
    currentBall: Number(row.current_ball),
    lastSeq: Number(row.last_seq),
    totalRuns,
    totalWickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(totalRuns, legalBalls),
    firstInnings: row.first_innings_runs !== null
      ? {
          runs: Number(row.first_innings_runs),
          wickets: Number(row.first_innings_wickets || 0),
          legalBalls: Number(row.first_innings_balls || 0),
          overs: formatOvers(Number(row.first_innings_balls || 0)),
        }
      : null,
    targetRuns,
    requiredRunRate: calculateRequiredRunRate(targetRuns, totalRuns, legalBalls, maxOvers),
    runsNeeded: targetRuns ? Math.max(0, targetRuns - totalRuns) : null,
    ballsRemaining: targetRuns ? Math.max(0, maxOvers * 6 - legalBalls) : null,
    striker: row.striker,
    nonStriker: row.non_striker,
    currentBowler: row.current_bowler,
    winner: row.winner,
    tossSummary: row.toss_summary,
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at,
  };
}

export async function listMatches() {
  const rows = await query('SELECT * FROM matches ORDER BY created_at DESC');
  return rows.map(formatMatchSummary);
}

export async function getMatchRow(matchId) {
  const rows = await query('SELECT * FROM matches WHERE id = ?', [matchId]);
  if (rows.length === 0) {
    throw new AppError(404, `Match '${matchId}' not found.`);
  }
  return rows[0];
}

export async function getMatchDetails(matchId) {
  const matchRow = await getMatchRow(matchId);
  const summary = formatMatchSummary(matchRow);

  const ballRows = await query(
    'SELECT * FROM balls WHERE match_id = ? ORDER BY seq ASC',
    [matchId]
  );

  const innings1Balls = ballRows.filter((b) => Number(b.innings) === 1);
  const innings2Balls = ballRows.filter((b) => Number(b.innings) === 2);
  const currentBalls = Number(matchRow.current_innings) === 1 ? innings1Balls : innings2Balls;

  const currentStats = computeScoreFromBalls(currentBalls);
  const innings1Stats = innings1Balls.length ? computeScoreFromBalls(innings1Balls) : null;
  const innings2Stats = innings2Balls.length ? computeScoreFromBalls(innings2Balls) : null;

  const recentBalls = ballRows.slice(-24).map(formatBallEvent);
  const players = await query(
    'SELECT team_name, name, role, batting_order FROM players WHERE match_id = ? ORDER BY team_name, batting_order',
    [matchId]
  );

  return {
    ...summary,
    currentStats,
    innings1Stats,
    innings2Stats,
    recentBalls,
    players,
  };
}

export async function getBallsSince(matchId, since = 0, limit = 500) {
  await getMatchRow(matchId);

  const safeSince = Math.max(
    0,
    Number.isFinite(Number(since)) ? Math.floor(Number(since)) : 0
  );

  const parsedLimit = Number(limit);
  const safeLimit = Math.min(
    2000,
    Math.max(1, Number.isFinite(parsedLimit) ? Math.floor(parsedLimit) : 500)
  );

  const rows = await query(
  `SELECT * FROM balls WHERE match_id = ? AND seq > ? ORDER BY seq ASC LIMIT ${safeLimit}`,
  [matchId, safeSince]
);
  return rows.map(formatBallEvent);
}

/**
 * Picks the next batter from the batting team's order who hasn't batted yet.
 */
async function pickNextBatter(conn, matchId, battingTeam, usedNames) {
  const [rows] = await conn.execute(
    'SELECT name FROM players WHERE match_id = ? AND team_name = ? ORDER BY batting_order ASC',
    [matchId, battingTeam]
  );
  const next = rows.find((r) => !usedNames.has(r.name));
  return next ? next.name : null;
}

/**
 * Picks the next bowler from the bowling team (preferring bowlers/allrounders, avoiding consecutive overs).
 */
async function pickNextBowler(conn, matchId, bowlingTeam, lastBowlerName) {
  const [rows] = await conn.execute(
    `SELECT name, role FROM players
     WHERE match_id = ? AND team_name = ?
     ORDER BY CASE role WHEN 'bowler' THEN 1 WHEN 'allrounder' THEN 2 ELSE 3 END, batting_order DESC`,
    [matchId, bowlingTeam]
  );
  const candidates = rows.filter((r) => r.role === 'bowler' || r.role === 'allrounder');
  const pool = candidates.length >= 2 ? candidates : rows;
  const filtered = pool.filter((r) => r.name !== lastBowlerName);
  const choiceList = filtered.length > 0 ? filtered : pool;
  return choiceList[Math.floor(Math.random() * choiceList.length)]?.name || lastBowlerName || 'Bowler';
}

/**
 * Records a delivery atomically in MySQL using SELECT ... FOR UPDATE on matches.last_seq.
 * Retries safely on deadlock so concurrent simulator processes cannot collide on seq.
 * Broadcasts ball event ONLY after transaction COMMIT, and triggers async AI commentary after.
 */
export async function recordDelivery(matchId, deliveryInput, options = {}) {
  const { skipAi = false } = options;

  return withMatchSerialLock(matchId, async () => {
    let txResult;
    const maxRetries = 3;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        txResult = await withTransaction(async (conn) => {
          const [matchRows] = await conn.execute(
            'SELECT * FROM matches WHERE id = ? FOR UPDATE',
            [matchId]
          );
          if (matchRows.length === 0) {
            throw new AppError(404, `Match '${matchId}' not found.`);
          }
          const match = matchRows[0];
          if (match.status === 'completed') {
            throw new AppError(409, `Match '${matchId}' is already completed.`);
          }

          // Transition out of innings_break automatically when next delivery arrives
          const effectiveStatus = match.status === 'innings_break' ? 'live' : match.status;
          const innings = Number(match.current_innings);
          const { battingTeam, bowlingTeam } = getTeamNamesForInnings(match, innings);

          const striker = match.striker || 'Batter 1';
          const nonStriker = match.non_striker || 'Batter 2';
          const bowler = match.current_bowler || 'Bowler 1';

          const state = {
            maxOvers: Number(match.max_overs),
            currentInnings: innings,
            totalRuns: Number(match.total_runs),
            totalWickets: Number(match.total_wickets),
            legalBalls: Number(match.legal_balls),
            targetRuns: match.target_runs === null ? null : Number(match.target_runs),
            striker,
            nonStriker,
          };

          const transition = applyBallToInningsState(state, deliveryInput);

          // Safe monotonically increasing sequence number protected by row lock + UNIQUE(match_id, seq)
          const [maxSeqRows] = await conn.execute(
            'SELECT COALESCE(MAX(seq), 0) AS max_seq FROM balls WHERE match_id = ?',
            [matchId]
          );
          const nextSeq = Math.max(Number(match.last_seq), Number(maxSeqRows[0].max_seq)) + 1;

          const fallbackCommentary = buildFallbackCommentary({
            batsman: striker,
            bowler,
            runs: transition.runsOffBat,
            extras: transition.extras,
            extraType: transition.extraType,
            wickets: transition.wickets,
            dismissalType: deliveryInput.dismissalType || null,
          });

          const dismissedBatsman = transition.wickets > 0 ? striker : null;
          const dismissalType = transition.wickets > 0 ? (deliveryInput.dismissalType || 'caught') : null;

          const [insertRes] = await conn.execute(
            `INSERT INTO balls (
              match_id, innings, seq, over_number, ball_number,
              batsman, bowler, runs, extras, extra_type, is_legal,
              wickets, dismissal_type, dismissed_batsman,
              score_runs, score_wickets, score_legal_balls, score_overs, run_rate,
              commentary, commentary_source
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'fallback')`,
            [
              matchId,
              innings,
              nextSeq,
              transition.overNumber,
              transition.ballNumber,
              striker,
              bowler,
              transition.runsOffBat,
              transition.extras,
              transition.extraType,
              transition.isLegal ? 1 : 0,
              transition.wickets,
              dismissalType,
              dismissedBatsman,
              transition.totalRuns,
              transition.totalWickets,
              transition.legalBalls,
              transition.overs,
              transition.runRate,
              fallbackCommentary,
            ]
          );

          // Determine next batters & bowler
          let nextStriker = transition.striker;
          let nextNonStriker = transition.nonStriker;
          let nextBowler = bowler;
          let lastBowler = match.last_bowler;

          if (transition.wickets > 0 && !transition.allOut && !transition.inningsCompleted) {
            const [usedRows] = await conn.execute(
              'SELECT DISTINCT batsman FROM balls WHERE match_id = ? AND innings = ?',
              [matchId, innings]
            );
            const usedNames = new Set(usedRows.map((r) => r.batsman));
            usedNames.add(striker);
            usedNames.add(nonStriker);
            const replacement = await pickNextBatter(conn, matchId, battingTeam, usedNames);
            if (replacement) {
              if (transition.overCompleted) {
                // On end-of-over wicket, applyBallToInningsState already swapped striker/nonStriker,
                // so the dismissed batter moved into nextNonStriker slot
                nextNonStriker = replacement;
              } else {
                nextStriker = replacement;
              }
            }
          }

          if (transition.overCompleted && !transition.inningsCompleted) {
            lastBowler = bowler;
            nextBowler = await pickNextBowler(conn, matchId, bowlingTeam, bowler);
          }

          // Score predictions if the over finished OR innings ended early (all out / chase completed)
          let scoringResult = { scoredCount: 0, actualRuns: null, updates: [] };
          if (transition.overCompleted || transition.inningsCompleted) {
            scoringResult = await scoreCompletedOver(matchId, innings, transition.overNumber, conn);
          }

          // Handle innings / match completion transitions
          let nextStatus = effectiveStatus;
          let nextInnings = innings;
          let nextOver = transition.nextOverPointer;
          let nextBall = transition.nextBallPointer;
          let nextTotalRuns = transition.totalRuns;
          let nextTotalWickets = transition.totalWickets;
          let nextLegalBalls = transition.legalBalls;
          let firstInningsRuns = match.first_innings_runs;
          let firstInningsWickets = match.first_innings_wickets;
          let firstInningsBalls = match.first_innings_balls;
          let targetRuns = match.target_runs;
          let winner = match.winner;
          let statusChanged = null;

          if (transition.inningsCompleted && innings === 1) {
            // Save first innings summary and immediately ready innings 2
            firstInningsRuns = transition.totalRuns;
            firstInningsWickets = transition.totalWickets;
            firstInningsBalls = transition.legalBalls;
            targetRuns = transition.totalRuns + 1;
            nextInnings = 2;
            nextOver = 0;
            nextBall = 0;
            nextTotalRuns = 0;
            nextTotalWickets = 0;
            nextLegalBalls = 0;
            nextStatus = 'live';

            const [inn2Batters] = await conn.execute(
              'SELECT name FROM players WHERE match_id = ? AND team_name = ? ORDER BY batting_order ASC LIMIT 2',
              [matchId, match.team2]
            );
            nextStriker = inn2Batters[0]?.name || 'Opener 1';
            nextNonStriker = inn2Batters[1]?.name || 'Opener 2';
            nextBowler = await pickNextBowler(conn, matchId, match.team1, null);
            lastBowler = null;

            statusChanged = {
              type: 'match_status',
              matchId,
              status: 'innings_transition',
              innings: 2,
              targetRuns,
              firstInnings: {
                team: match.team1,
                runs: firstInningsRuns,
                wickets: firstInningsWickets,
                overs: formatOvers(firstInningsBalls),
              },
              message: `Innings break! ${match.team1} finished at ${firstInningsRuns}/${firstInningsWickets}. Target for ${match.team2}: ${targetRuns}.`,
            };
          } else if (transition.inningsCompleted && innings === 2) {
            nextStatus = 'completed';
            if (transition.totalRuns >= Number(targetRuns)) {
              const wktsLeft = Math.max(0, 10 - transition.totalWickets);
              winner = `${match.team2} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}`;
            } else if (transition.totalRuns === Number(targetRuns) - 1) {
              winner = 'Match tied';
            } else {
              const runsMargin = Number(targetRuns) - 1 - transition.totalRuns;
              winner = `${match.team1} won by ${runsMargin} run${runsMargin === 1 ? '' : 's'}`;
            }
            statusChanged = {
              type: 'match_status',
              matchId,
              status: 'completed',
              winner,
              message: `Match complete! ${winner}.`,
            };
          }

          await conn.execute(
            `UPDATE matches SET
              status = ?,
              current_innings = ?,
              current_over = ?,
              current_ball = ?,
              total_runs = ?,
              total_wickets = ?,
              legal_balls = ?,
              first_innings_runs = ?,
              first_innings_wickets = ?,
              first_innings_balls = ?,
              target_runs = ?,
              last_seq = ?,
              striker = ?,
              non_striker = ?,
              current_bowler = ?,
              last_bowler = ?,
              winner = ?
             WHERE id = ?`,
            [
              nextStatus,
              nextInnings,
              nextOver,
              nextBall,
              nextTotalRuns,
              nextTotalWickets,
              nextLegalBalls,
              firstInningsRuns,
              firstInningsWickets,
              firstInningsBalls,
              targetRuns,
              nextSeq,
              nextStriker,
              nextNonStriker,
              nextBowler,
              lastBowler,
              winner,
              matchId,
            ]
          );

          const [savedRows] = await conn.execute('SELECT * FROM balls WHERE id = ?', [insertRes.insertId]);
          const ballEvent = formatBallEvent(savedRows[0]);
          // Attach live context for richer scoreboard updates without breaking required fields
          ballEvent.nextStriker = nextStriker;
          ballEvent.nextNonStriker = nextNonStriker;
          ballEvent.nextBowler = nextBowler;
          ballEvent.overCompleted = transition.overCompleted;
          ballEvent.inningsCompleted = transition.inningsCompleted;
          ballEvent.targetRuns = targetRuns === null ? null : Number(targetRuns);
          ballEvent.requiredRunRate =
            nextInnings === 2
              ? calculateRequiredRunRate(targetRuns, nextTotalRuns, nextLegalBalls, Number(match.max_overs))
              : null;
          ballEvent.battingTeam = getTeamNamesForInnings(match, nextInnings).battingTeam;
          ballEvent.bowlingTeam = getTeamNamesForInnings(match, nextInnings).bowlingTeam;
          ballEvent.matchStatus = nextStatus;

          return {
            ballId: insertRes.insertId,
            ballEvent,
            scoringResult,
            statusChanged,
            matchState: {
              innings,
              overCompleted: transition.overCompleted,
              inningsCompleted: transition.inningsCompleted,
              nextStatus,
            },
          };
        });
        break;
      } catch (err) {
        const isDeadlock = err?.code === 'ER_LOCK_DEADLOCK' || err?.code === 'ER_DUP_ENTRY';
        if (isDeadlock && attempt < maxRetries) {
          logger.warn('Retrying ball insert after transient lock/dup error', {
            matchId,
            attempt,
            code: err.code,
          });
          await new Promise((r) => setTimeout(r, 40 * attempt));
          continue;
        }
        throw err;
      }
    }

    // 1. Immediately publish committed ball event (NEVER blocked by AI!)
    await eventBroker.publish(matchId, txResult.ballEvent);

    // 2. If predictions were scored, publish updated leaderboard right away
    if (txResult.scoringResult.scoredCount > 0) {
      try {
        const leaderboard = await getLeaderboard(matchId);
        await eventBroker.publish(matchId, {
          type: 'leaderboard_update',
          matchId,
          innings: txResult.matchState.innings,
          over: txResult.ballEvent.over,
          actualRuns: txResult.scoringResult.actualRuns,
          scoredCount: txResult.scoringResult.scoredCount,
          leaderboard,
        });
      } catch (err) {
        logger.warn('Failed to publish leaderboard update', { err: err.message });
      }
    }

    // 3. If innings transition or match completion happened, broadcast status
    if (txResult.statusChanged) {
      await eventBroker.publish(matchId, txResult.statusChanged);
    }

    // 4. Fire-and-forget asynchronous AI ball commentary enhancement
    if (!skipAi) {
      setImmediate(async () => {
        try {
          const { commentary, source } = await generateBallCommentary(txResult.ballEvent);
          if (source === 'ai' && commentary) {
            await query(
              'UPDATE balls SET commentary = ?, commentary_source = ? WHERE id = ?',
              [commentary, 'ai', txResult.ballId]
            );
            await eventBroker.publish(matchId, {
              type: 'commentary_update',
              matchId,
              seq: txResult.ballEvent.seq,
              commentary,
              commentarySource: 'ai',
            });
          }
        } catch (err) {
          logger.debug('Async commentary update skipped', { err: err.message });
        }
      });
    }

    return txResult;
  });
}

/**
 * Resets a match back to 0.0 overs in innings 1 (Admin-only, useful for demo restarts).
 */
export async function resetMatch(matchId) {
  return withMatchSerialLock(matchId, async () => {
    await withTransaction(async (conn) => {
      const [matchRows] = await conn.execute('SELECT * FROM matches WHERE id = ? FOR UPDATE', [matchId]);
      if (matchRows.length === 0) {
        throw new AppError(404, `Match '${matchId}' not found.`);
      }
      const match = matchRows[0];

      await conn.execute('DELETE FROM balls WHERE match_id = ?', [matchId]);
      await conn.execute('DELETE FROM predictions WHERE match_id = ?', [matchId]);

      const [t1Batters] = await conn.execute(
        'SELECT name FROM players WHERE match_id = ? AND team_name = ? ORDER BY batting_order ASC LIMIT 2',
        [matchId, match.team1]
      );
      const openingBowler = await pickNextBowler(conn, matchId, match.team2, null);

      await conn.execute(
        `UPDATE matches SET
          status = 'live',
          current_innings = 1,
          current_over = 0,
          current_ball = 0,
          total_runs = 0,
          total_wickets = 0,
          legal_balls = 0,
          first_innings_runs = NULL,
          first_innings_wickets = NULL,
          first_innings_balls = NULL,
          target_runs = NULL,
          last_seq = 0,
          striker = ?,
          non_striker = ?,
          current_bowler = ?,
          last_bowler = NULL,
          winner = NULL
         WHERE id = ?`,
        [t1Batters[0]?.name || 'Opener 1', t1Batters[1]?.name || 'Opener 2', openingBowler, matchId]
      );
    });

    await eventBroker.publish(matchId, {
      type: 'match_status',
      matchId,
      status: 'reset',
      message: 'A new match is starting! Scores and predictions have been reset.',
    });

    return getMatchDetails(matchId);
  });
}

/**
 * Computes deterministic leader arrays with explicit tie handling.
 */
function findTopScorers(batters = []) {
  if (batters.length === 0) return [];
  const maxRuns = Math.max(...batters.map((b) => Number(b.runs) || 0));
  if (maxRuns <= 0) return [];
  return batters
    .filter((b) => Number(b.runs) === maxRuns)
    .sort((a, b) => Number(a.balls) - Number(b.balls) || String(a.name).localeCompare(String(b.name)));
}

function findTopBowlers(bowlers = []) {
  if (bowlers.length === 0) return [];
  const maxWickets = Math.max(...bowlers.map((b) => Number(b.wickets) || 0));
  if (maxWickets <= 0) return [];
  return bowlers
    .filter((b) => Number(b.wickets) === maxWickets)
    .sort(
      (a, b) =>
        Number(a.runsConceded) - Number(b.runsConceded) || String(a.name).localeCompare(String(b.name))
    );
}

/**
 * Extracts strictly SQL-verified match statistics for "Ask the Match"
 * from a SINGLE InnoDB REPEATABLE READ consistent snapshot.
 * Never caches, never uses hardcoded/seeded stats, and never mixes
 * innings 1 and innings 2 figures.
 */
export async function getGroundedMatchFacts(matchId, requestedInnings = null) {
  return withConsistentSnapshot(async (conn) => {
    const [matchRows] = await conn.execute('SELECT * FROM matches WHERE id = ?', [matchId]);
    if (matchRows.length === 0) {
      throw new AppError(404, `Match '${matchId}' not found.`);
    }
    const matchRow = matchRows[0];
    const summary = formatMatchSummary(matchRow);

    const [ballRows] = await conn.execute(
      'SELECT * FROM balls WHERE match_id = ? ORDER BY seq ASC',
      [matchId]
    );

    const currentInnings = Number(matchRow.current_innings) || 1;
    const selectedInnings =
      requestedInnings !== null && requestedInnings !== undefined
        ? Number(requestedInnings)
        : currentInnings;

    if (selectedInnings !== 1 && selectedInnings !== 2) {
      throw new AppError(400, 'Innings must be 1 or 2.');
    }

    const inn1Balls = ballRows.filter((b) => Number(b.innings) === 1);
    const inn2Balls = ballRows.filter((b) => Number(b.innings) === 2);
    const selectedBalls = selectedInnings === 1 ? inn1Balls : inn2Balls;

    // Derive ALL stats purely from persisted balls in this exact consistent snapshot
    const inn1Stats = computeScoreFromBalls(inn1Balls);
    const inn2Stats = computeScoreFromBalls(inn2Balls);
    const selectedStats = selectedInnings === 1 ? inn1Stats : inn2Stats;

    const { battingTeam, bowlingTeam } = getTeamNamesForInnings(matchRow, selectedInnings);
    const selectedLastSeq = selectedBalls.length
      ? Number(selectedBalls[selectedBalls.length - 1].seq)
      : 0;
    const matchLastSeq = ballRows.length ? Number(ballRows[ballRows.length - 1].seq) : 0;

    const topScorers = findTopScorers(selectedStats.batters);
    const topBowlers = findTopBowlers(selectedStats.bowlers);

    const maxOvers = Number(matchRow.max_overs) || 20;
    const targetRuns =
      selectedInnings === 2 && inn1Balls.length > 0 ? inn1Stats.totalRuns + 1 : summary.targetRuns;
    const requiredRunRate =
      selectedInnings === 2 && targetRuns
        ? calculateRequiredRunRate(targetRuns, selectedStats.totalRuns, selectedStats.legalBalls, maxOvers)
        : null;

    // Last ball determines active striker/bowler context strictly within this snapshot
    const lastSelectedBall = selectedBalls[selectedBalls.length - 1] || null;
    const activeStriker = selectedInnings === currentInnings ? summary.striker : null;
    const activeNonStriker = selectedInnings === currentInnings ? summary.nonStriker : null;
    const activeBowler =
      selectedInnings === currentInnings
        ? summary.currentBowler
        : lastSelectedBall?.bowler || null;

    return {
      matchId: summary.id,
      title: summary.title,
      status: summary.status,
      venue: summary.venue,
      team1: summary.team1,
      team2: summary.team2,
      battingTeam,
      bowlingTeam,
      currentInnings,
      selectedInnings,
      isCurrentInnings: selectedInnings === currentInnings,
      // Snapshot score fields strictly match `selectedInnings` balls!
      totalRuns: selectedStats.totalRuns,
      totalWickets: selectedStats.totalWickets,
      legalBalls: selectedStats.legalBalls,
      overs: selectedStats.overs,
      runRate: selectedStats.runRate,
      lastSeq: matchLastSeq,
      selectedInningsLastSeq: selectedLastSeq,
      targetRuns: selectedInnings === 2 ? targetRuns : null,
      requiredRunRate,
      winner: summary.winner,
      striker: activeStriker,
      nonStriker: activeNonStriker,
      currentBowler: activeBowler,
      totalBallsDelivered: selectedBalls.length,
      matchTotalBallsDelivered: ballRows.length,
      capturedAt: new Date().toISOString(),
      // Strictly selected-innings stats (NO cross-innings mixing!)
      selectedInningsStats: {
        innings: selectedInnings,
        battingTeam,
        bowlingTeam,
        runs: selectedStats.totalRuns,
        wickets: selectedStats.totalWickets,
        legalBalls: selectedStats.legalBalls,
        overs: selectedStats.overs,
        runRate: selectedStats.runRate,
        fours: selectedStats.fours,
        sixes: selectedStats.sixes,
        dotBalls: selectedStats.dotBalls,
        extras: selectedStats.extras,
        batters: selectedStats.batters,
        bowlers: selectedStats.bowlers,
        topScorers,
        topBowlers,
        fallOfWickets: selectedStats.fallOfWickets,
        overSummaries: selectedStats.overSummaries,
        lastOver: selectedStats.overSummaries.length
          ? selectedStats.overSummaries[selectedStats.overSummaries.length - 1]
          : null,
        lastCompletedOver:
          [...selectedStats.overSummaries].reverse().find((o) => o.isCompleted) || null,
        recentDeliveries: selectedBalls.slice(-6).map((b) => formatBallEvent(b)),
      },
      // Separate summary per innings (never mixed into selectedInningsStats)
      inningsSummaries: {
        1: inn1Balls.length
          ? {
              innings: 1,
              battingTeam: matchRow.team1,
              bowlingTeam: matchRow.team2,
              runs: inn1Stats.totalRuns,
              wickets: inn1Stats.totalWickets,
              overs: inn1Stats.overs,
              runRate: inn1Stats.runRate,
              ballsCount: inn1Balls.length,
              topScorers: findTopScorers(inn1Stats.batters),
              topBowlers: findTopBowlers(inn1Stats.bowlers),
            }
          : null,
        2: inn2Balls.length
          ? {
              innings: 2,
              battingTeam: matchRow.team2,
              bowlingTeam: matchRow.team1,
              runs: inn2Stats.totalRuns,
              wickets: inn2Stats.totalWickets,
              overs: inn2Stats.overs,
              runRate: inn2Stats.runRate,
              ballsCount: inn2Balls.length,
              topScorers: findTopScorers(inn2Stats.batters),
              topBowlers: findTopBowlers(inn2Stats.bowlers),
            }
          : null,
      },
    };
  });
}
