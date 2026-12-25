import { query, withTransaction } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { PREDICTION_BUCKETS, scorePredictionBucket } from './scoreCalculator.js';

/**
 * Submit a fan prediction for an upcoming over.
 * Strictly enforces:
 * - Valid bucket ('0-5', '6-10', '11+')
 * - Prediction allowed ONLY before the first delivery of that over starts
 * - One prediction per (user, match, innings, over_number)
 */
export async function submitPrediction({ userId, matchId, innings, over, bucket }) {
  if (!PREDICTION_BUCKETS.includes(bucket)) {
    throw new AppError(400, `Invalid bucket. Allowed values: ${PREDICTION_BUCKETS.join(', ')}`);
  }

  const created = await withTransaction(async (conn) => {
    const [matchRows] = await conn.execute(
      'SELECT id, status, max_overs, current_innings, current_over, current_ball FROM matches WHERE id = ? FOR UPDATE',
      [matchId]
    );
    if (matchRows.length === 0) {
      throw new AppError(404, `Match '${matchId}' not found.`);
    }
    const match = matchRows[0];

    if (match.status === 'completed') {
      throw new AppError(409, 'Match is already completed. Predictions are closed.');
    }

    if (over < 0 || over >= match.max_overs) {
      throw new AppError(400, `Over must be between 0 and ${match.max_overs - 1}.`);
    }

    if (innings < match.current_innings) {
      throw new AppError(409, 'Cannot predict a previous innings.');
    }

    if (innings === match.current_innings && over < match.current_over) {
      throw new AppError(409, `Over ${over} has already finished. Predictions are locked.`);
    }

    // Check if ANY delivery (including a wide or no-ball!) has already started this over
    const [startedBalls] = await conn.execute(
      'SELECT COUNT(*) AS cnt FROM balls WHERE match_id = ? AND innings = ? AND over_number = ?',
      [matchId, innings, over]
    );
    if (Number(startedBalls[0].cnt) > 0) {
      throw new AppError(
        409,
        `Predictions are locked because the first delivery of innings ${innings}, over ${over} has already been bowled.`
      );
    }

    // Ensure no duplicate prediction for same user/match/innings/over
    const [existing] = await conn.execute(
      'SELECT id FROM predictions WHERE user_id = ? AND match_id = ? AND innings = ? AND over_number = ?',
      [userId, matchId, innings, over]
    );
    if (existing.length > 0) {
      throw new AppError(409, `You have already submitted a prediction for innings ${innings}, over ${over}.`);
    }

    const [result] = await conn.execute(
      `INSERT INTO predictions (user_id, match_id, innings, over_number, bucket)
       VALUES (?, ?, ?, ?, ?)`,
      [userId, matchId, innings, over, bucket]
    );

    return {
      id: result.insertId,
      userId,
      matchId,
      innings,
      over,
      bucket,
      points: null,
      actualRuns: null,
      scoredAt: null,
    };
  });

  return created;
}

/**
 * Transactional, idempotent over-completion prediction scoring.
 * Uses SELECT ... FOR UPDATE with scored_at IS NULL so concurrent triggers never double-score.
 */
export async function scoreCompletedOver(matchId, innings, overNumber, externalConn = null) {
  const runner = async (conn) => {
    const [pending] = await conn.execute(
      `SELECT id, user_id, bucket
       FROM predictions
       WHERE match_id = ? AND innings = ? AND over_number = ? AND scored_at IS NULL
       FOR UPDATE`,
      [matchId, innings, overNumber]
    );

    if (pending.length === 0) {
      return { scoredCount: 0, actualRuns: null, updates: [] };
    }

    const [sumRows] = await conn.execute(
      `SELECT COALESCE(SUM(runs + extras), 0) AS total_runs
       FROM balls
       WHERE match_id = ? AND innings = ? AND over_number = ?`,
      [matchId, innings, overNumber]
    );
    const actualRuns = Number(sumRows[0].total_runs);

    const updates = [];
    for (const pred of pending) {
      const { points, actualBucket, outcome } = scorePredictionBucket(pred.bucket, actualRuns);
      await conn.execute(
        `UPDATE predictions
         SET points = ?, actual_runs = ?, scored_at = CURRENT_TIMESTAMP
         WHERE id = ? AND scored_at IS NULL`,
        [points, actualRuns, pred.id]
      );
      updates.push({
        predictionId: pred.id,
        userId: pred.user_id,
        bucket: pred.bucket,
        actualRuns,
        actualBucket,
        points,
        outcome,
      });
    }

    return { scoredCount: updates.length, actualRuns, updates };
  };

  if (externalConn) {
    return runner(externalConn);
  }
  return withTransaction(runner);
}

export async function getLeaderboard(matchId) {
  const rows = await query(
    `SELECT
       u.id AS user_id,
       u.name,
       COALESCE(SUM(COALESCE(p.points, 0)), 0) AS total_points,
       COALESCE(SUM(CASE WHEN p.points = 10 THEN 1 ELSE 0 END), 0) AS correct_predictions,
       COUNT(p.id) AS total_predictions,
       COALESCE(SUM(CASE WHEN p.scored_at IS NOT NULL THEN 1 ELSE 0 END), 0) AS scored_predictions
     FROM predictions p
     INNER JOIN users u ON u.id = p.user_id
     WHERE p.match_id = ?
     GROUP BY u.id, u.name
     ORDER BY total_points DESC, correct_predictions DESC, total_predictions ASC, u.name ASC`,
    [matchId]
  );

  // Competition ranking with proper tie handling (e.g., 1, 1, 3)
  let currentRank = 0;
  let prevScoreKey = null;
  return rows.map((row, idx) => {
    const totalPoints = Number(row.total_points);
    const correctPredictions = Number(row.correct_predictions);
    const scoreKey = `${totalPoints}:${correctPredictions}`;
    if (scoreKey !== prevScoreKey) {
      currentRank = idx + 1;
      prevScoreKey = scoreKey;
    }
    return {
      rank: currentRank,
      userId: row.user_id,
      name: row.name,
      totalPoints,
      correctPredictions,
      totalPredictions: Number(row.total_predictions),
      scoredPredictions: Number(row.scored_predictions),
    };
  });
}

export async function getUserPredictions(matchId, userId) {
  const rows = await query(
    `SELECT id, match_id, innings, over_number, bucket, points, actual_runs, scored_at, created_at
     FROM predictions
     WHERE match_id = ? AND user_id = ?
     ORDER BY innings DESC, over_number DESC, id DESC`,
    [matchId, userId]
  );
  return rows.map((r) => ({
    id: r.id,
    matchId: r.match_id,
    innings: Number(r.innings),
    over: Number(r.over_number),
    bucket: r.bucket,
    points: r.points === null ? null : Number(r.points),
    actualRuns: r.actual_runs === null ? null : Number(r.actual_runs),
    scoredAt: r.scored_at instanceof Date ? r.scored_at.toISOString() : r.scored_at,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  }));
}
