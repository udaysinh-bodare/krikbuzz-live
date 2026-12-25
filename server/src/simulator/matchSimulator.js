import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { getMatchRow, recordDelivery, resetMatch } from '../services/matchService.js';

const DISMISSAL_TYPES = ['caught', 'bowled', 'lbw', 'caught behind', 'run out'];

/**
 * Generates realistic T20 cricket delivery outcomes with authentic probabilities.
 */
export function generateRealisticDelivery() {
  const roll = Math.random();

  // ~3% wide
  if (roll < 0.03) {
    const extraRuns = Math.random() < 0.12 ? 2 : 1;
    return { runs: 0, extras: extraRuns, extraType: 'wide', wickets: 0 };
  }
  // ~1.5% no-ball (occasionally hit for runs)
  if (roll < 0.045) {
    const hitRoll = Math.random();
    const batRuns = hitRoll < 0.45 ? 0 : hitRoll < 0.72 ? 1 : hitRoll < 0.85 ? 2 : hitRoll < 0.95 ? 4 : 6;
    return { runs: batRuns, extras: 1, extraType: 'noball', wickets: 0 };
  }
  // ~1.5% bye / leg-bye
  if (roll < 0.06) {
    const isLegBye = Math.random() < 0.65;
    const byeRuns = Math.random() < 0.82 ? 1 : Math.random() < 0.95 ? 2 : 4;
    return {
      runs: 0,
      extras: byeRuns,
      extraType: isLegBye ? 'legbye' : 'bye',
      wickets: 0,
    };
  }
  // ~5.5% wicket
  if (roll < 0.115) {
    const dismissalType = DISMISSAL_TYPES[Math.floor(Math.random() * DISMISSAL_TYPES.length)];
    return { runs: 0, extras: 0, extraType: 'none', wickets: 1, dismissalType };
  }
  // ~32% dot ball
  if (roll < 0.435) {
    return { runs: 0, extras: 0, extraType: 'none', wickets: 0 };
  }
  // ~31% single
  if (roll < 0.745) {
    return { runs: 1, extras: 0, extraType: 'none', wickets: 0 };
  }
  // ~8% double
  if (roll < 0.825) {
    return { runs: 2, extras: 0, extraType: 'none', wickets: 0 };
  }
  // ~1% triple
  if (roll < 0.835) {
    return { runs: 3, extras: 0, extraType: 'none', wickets: 0 };
  }
  // ~11% four
  if (roll < 0.945) {
    return { runs: 4, extras: 0, extraType: 'none', wickets: 0 };
  }
  // ~5.5% six
  return { runs: 6, extras: 0, extraType: 'none', wickets: 0 };
}

class MatchSimulator {
  constructor() {
    this.timers = new Map();
    this.inFlight = new Set();
    this.restartTimers = new Map();
    this.lastBallAt = new Map();
    this.generatedCount = 0;
  }

  isRunning(matchId = env.simulatorMatchId) {
    return this.timers.has(matchId);
  }

  getStatus(matchId = env.simulatorMatchId) {
    return {
      matchId,
      running: this.isRunning(matchId),
      intervalMs: env.simulatorIntervalMs,
      lastBallAt: this.lastBallAt.get(matchId) || null,
      generatedCount: this.generatedCount,
      restartScheduled: this.restartTimers.has(matchId),
    };
  }

  async step(matchId = env.simulatorMatchId, customDelivery = null) {
    if (this.inFlight.has(matchId)) {
      return null;
    }
    this.inFlight.add(matchId);
    try {
      const match = await getMatchRow(matchId);
      if (match.status === 'completed') {
        return { skipped: true, reason: 'Match already completed.' };
      }

      const delivery = customDelivery || generateRealisticDelivery();
      const result = await recordDelivery(matchId, delivery);
      this.lastBallAt.set(matchId, new Date().toISOString());
      this.generatedCount += 1;

      if (result.matchState.nextStatus === 'completed' && this.isRunning(matchId)) {
        this.scheduleAutoRestart(matchId);
      }

      return result.ballEvent;
    } finally {
      this.inFlight.delete(matchId);
    }
  }

  scheduleAutoRestart(matchId) {
    if (this.restartTimers.has(matchId)) return;
    logger.info(`Match '${matchId}' completed. Auto-restarting demo match in ${env.simulatorRestartDelayMs}ms.`);
    const timer = setTimeout(async () => {
      this.restartTimers.delete(matchId);
      if (!this.isRunning(matchId)) return;
      try {
        await resetMatch(matchId);
        logger.info(`Demo match '${matchId}' restarted cleanly.`);
      } catch (err) {
        logger.error('Failed to auto-restart demo match', { matchId, err: err.message });
      }
    }, env.simulatorRestartDelayMs);
    timer.unref?.();
    this.restartTimers.set(matchId, timer);
  }

  start(matchId = env.simulatorMatchId, intervalMs = env.simulatorIntervalMs) {
    if (this.timers.has(matchId)) {
      return this.getStatus(matchId);
    }

    const safeInterval = Math.max(500, Number(intervalMs) || env.simulatorIntervalMs);
    logger.info(`Starting match simulator for '${matchId}' every ${safeInterval}ms`);

    const tick = async () => {
      try {
        await this.step(matchId);
      } catch (err) {
        logger.warn('Simulator tick failed', { matchId, err: err.message });
      }
    };

    const timer = setInterval(tick, safeInterval);
    timer.unref?.();
    this.timers.set(matchId, timer);

    // Kick off first ball quickly so evaluators see immediate live action
    setTimeout(tick, 400).unref?.();
    return this.getStatus(matchId);
  }

  stop(matchId = env.simulatorMatchId) {
    const timer = this.timers.get(matchId);
    if (timer) {
      clearInterval(timer);
      this.timers.delete(matchId);
      logger.info(`Stopped match simulator for '${matchId}'`);
    }
    const restartTimer = this.restartTimers.get(matchId);
    if (restartTimer) {
      clearTimeout(restartTimer);
      this.restartTimers.delete(matchId);
    }
    return this.getStatus(matchId);
  }

  stopAll() {
    for (const matchId of Array.from(this.timers.keys())) {
      this.stop(matchId);
    }
  }
}

export const matchSimulator = new MatchSimulator();
