import { z } from 'zod';
import {
  getBallsSince,
  getGroundedMatchFacts,
  getMatchDetails,
  getMatchRow,
  listMatches,
  recordDelivery,
  resetMatch,
} from '../services/matchService.js';
import {
  getLeaderboard,
  getUserPredictions,
  submitPrediction,
} from '../services/predictionService.js';
import { getRecentChats, postChatMessage } from '../services/chatService.js';
import {
  answerMatchQuestion,
  detectRequestedInningsFromQuestion,
  getActiveAiProvider,
} from '../services/aiService.js';
import { matchSimulator } from '../simulator/matchSimulator.js';
import { generateRealisticDelivery } from '../simulator/matchSimulator.js';
import { PREDICTION_BUCKETS } from '../services/scoreCalculator.js';
import { query } from '../config/db.js';
import { eventBroker } from '../config/redis.js';

const predictionSchema = z.object({
  innings: z.coerce.number().int().min(1).max(2),
  over: z.coerce.number().int().min(0).max(50),
  bucket: z.enum(PREDICTION_BUCKETS, {
    errorMap: () => ({ message: "Bucket must be one of '0-5', '6-10', or '11+'." }),
  }),
});

const chatSchema = z.object({
  text: z.string().trim().min(1, 'Message cannot be empty.').max(400, 'Message cannot exceed 400 characters.'),
});

const askSchema = z.object({
  question: z.string().trim().min(2, 'Please enter a question about the match.').max(300, 'Question is too long.'),
  innings: z.coerce.number().int().min(1).max(2).optional(),
});

const simulateSchema = z
  .object({
    action: z.enum(['step', 'start', 'stop', 'reset']).optional().default('step'),
    intervalMs: z.coerce.number().int().min(500).max(60000).optional(),
    delivery: z
      .object({
        runs: z.coerce.number().int().min(0).max(6).default(0),
        extras: z.coerce.number().int().min(0).max(5).default(0),
        extraType: z.enum(['none', 'wide', 'noball', 'bye', 'legbye']).default('none'),
        wickets: z.coerce.number().int().min(0).max(1).default(0),
        dismissalType: z.string().max(60).optional(),
      })
      .optional(),
  })
  .optional()
  .default({ action: 'step' });

export async function getMatches(_req, res) {
  const matches = await listMatches();
  const enriched = matches.map((m) => ({
    ...m,
    simulator: matchSimulator.getStatus(m.id),
  }));
  res.status(200).json({ matches: enriched });
}

export async function getMatchById(req, res) {
  const match = await getMatchDetails(req.params.id);
  res.status(200).json({
    match: {
      ...match,
      simulator: matchSimulator.getStatus(match.id),
    },
  });
}

export async function getMatchBalls(req, res) {
  const since = req.query.since !== undefined ? Number(req.query.since) : 0;
  const limit = req.query.limit !== undefined ? Number(req.query.limit) : 500;
  const balls = await getBallsSince(req.params.id, since, limit);
  res.status(200).json({ balls });
}

export async function getMatchLeaderboard(req, res) {
  await getMatchRow(req.params.id);
  const leaderboard = await getLeaderboard(req.params.id);
  res.status(200).json({ leaderboard });
}

export async function getMyMatchPredictions(req, res) {
  await getMatchRow(req.params.id);
  const predictions = await getUserPredictions(req.params.id, req.user.id);
  res.status(200).json({ predictions });
}

export async function createPrediction(req, res) {
  const parsed = predictionSchema.parse(req.body);
  const prediction = await submitPrediction({
    userId: req.user.id,
    matchId: req.params.id,
    innings: parsed.innings,
    over: parsed.over,
    bucket: parsed.bucket,
  });
  res.status(201).json({ prediction });
}

export async function listChatMessages(req, res) {
  const limit = req.query.limit !== undefined ? Number(req.query.limit) : 60;
  const messages = await getRecentChats(req.params.id, limit);
  res.status(200).json({ messages });
}

export async function createChatMessage(req, res) {
  const parsed = chatSchema.parse(req.body);
  const message = await postChatMessage({
    matchId: req.params.id,
    user: req.user,
    text: parsed.text,
  });
  res.status(201).json({ message });
}

export async function askMatch(req, res) {
  const parsed = askSchema.parse(req.body);
  const requestedInnings =
    parsed.innings !== undefined ? parsed.innings : detectRequestedInningsFromQuestion(parsed.question);
  const facts = await getGroundedMatchFacts(req.params.id, requestedInnings);
  const { answer, source } = await answerMatchQuestion(parsed.question, facts);

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    answer,
    source,
    provider: source === 'ai' ? getActiveAiProvider() : 'grounded-fallback',
    groundedFacts: {
      matchId: facts.matchId,
      battingTeam: facts.battingTeam,
      score: `${facts.totalRuns}/${facts.totalWickets}`,
      overs: facts.overs,
      runRate: facts.runRate,
      innings: facts.selectedInnings,
      lastSeq: facts.lastSeq,
      selectedInningsLastSeq: facts.selectedInningsLastSeq,
      totalBallsDelivered: facts.totalBallsDelivered,
      capturedAt: facts.capturedAt,
      topScorers: (facts.selectedInningsStats.topScorers || []).map((b) => ({
        name: b.name,
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        strikeRate: b.strikeRate,
      })),
      lastOver: facts.selectedInningsStats.lastOver
        ? {
            over: facts.selectedInningsStats.lastOver.over,
            bowler: facts.selectedInningsStats.lastOver.bowler,
            bowlers: facts.selectedInningsStats.lastOver.bowlers,
            runs: facts.selectedInningsStats.lastOver.runs,
            runsOffBat: facts.selectedInningsStats.lastOver.runsOffBat,
            extras: facts.selectedInningsStats.lastOver.extras,
            wickets: facts.selectedInningsStats.lastOver.wickets,
            legalBalls: facts.selectedInningsStats.lastOver.legalBalls,
            totalDeliveries: facts.selectedInningsStats.lastOver.totalDeliveries,
            isCompleted: facts.selectedInningsStats.lastOver.isCompleted,
            sequence: (facts.selectedInningsStats.lastOver.balls || []).map((b) => b.label),
          }
        : null,
    },
  });
}

export async function simulateMatch(req, res) {
  const parsed = simulateSchema.parse(req.body || {});
  const matchId = req.params.id;
  await getMatchRow(matchId);

  if (parsed.action === 'start') {
    const simulator = matchSimulator.start(matchId, parsed.intervalMs);
    return res.status(200).json({ status: 'started', simulator });
  }

  if (parsed.action === 'stop') {
    const simulator = matchSimulator.stop(matchId);
    return res.status(200).json({ status: 'stopped', simulator });
  }

  if (parsed.action === 'reset') {
    const match = await resetMatch(matchId);
    return res.status(200).json({ status: 'reset', match, simulator: matchSimulator.getStatus(matchId) });
  }

  // Default action: 'step' — persist and broadcast a single delivery
  const delivery = parsed.delivery || generateRealisticDelivery();
  const result = await recordDelivery(matchId, delivery);
  return res.status(201).json({
    status: 'simulated',
    ball: result.ballEvent,
    scoredPredictions: result.scoringResult.scoredCount,
    simulator: matchSimulator.getStatus(matchId),
  });
}

export async function getAdminStats(req, res) {
  const wsStats = req.app.locals.wsHub?.getStats() || { totalClients: 0, perMatch: {}, totalMessagesSent: 0 };
  const [counts] = await query(`
    SELECT
      (SELECT COUNT(*) FROM users) AS total_users,
      (SELECT COUNT(*) FROM matches) AS total_matches,
      (SELECT COUNT(*) FROM balls) AS total_balls,
      (SELECT COUNT(*) FROM predictions) AS total_predictions,
      (SELECT COUNT(*) FROM chats) AS total_chats
  `);

  res.status(200).json({
    system: {
      uptimeSeconds: Math.floor(process.uptime()),
      memoryMb: Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(1)),
      nodeVersion: process.version,
      aiProvider: getActiveAiProvider(),
      broker: eventBroker.getStatus(),
    },
    websocket: wsStats,
    simulator: matchSimulator.getStatus(),
    database: {
      users: Number(counts.total_users),
      matches: Number(counts.total_matches),
      balls: Number(counts.total_balls),
      predictions: Number(counts.total_predictions),
      chats: Number(counts.total_chats),
    },
  });
}
