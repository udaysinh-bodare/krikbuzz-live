import { EventEmitter } from 'events';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

const CHANNEL_PREFIX = 'krikbuzz:events:';

/**
 * Event broker abstraction supporting:
 * - Default in-process EventEmitter (zero extra infra)
 * - Optional Redis Pub/Sub adapter (G1) when REDIS_URL is configured
 */
class EventBroker extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(50);
    this.mode = 'memory';
    this.pubClient = null;
    this.subClient = null;
    this.connected = false;
    this.instanceId = `inst-${process.pid}-${Math.random().toString(36).slice(2, 8)}`;
  }

  async init() {
    if (!env.redisUrl) {
      this.mode = 'memory';
      this.connected = true;
      return;
    }

    try {
      const { createClient } = await import('redis');
      this.pubClient = createClient({ url: env.redisUrl });
      this.subClient = this.pubClient.duplicate();

      this.pubClient.on('error', (err) => logger.warn('Redis pub error', { err: err.message }));
      this.subClient.on('error', (err) => logger.warn('Redis sub error', { err: err.message }));

      await Promise.all([this.pubClient.connect(), this.subClient.connect()]);

      await this.subClient.pSubscribe(`${CHANNEL_PREFIX}*`, (message, channel) => {
        try {
          const parsed = JSON.parse(message);
          const matchId = channel.slice(CHANNEL_PREFIX.length);
          this.emit('match_event', { matchId, event: parsed.event, origin: parsed.origin });
        } catch (err) {
          logger.warn('Failed to parse Redis event message', { err: err.message });
        }
      });

      this.mode = 'redis';
      this.connected = true;
      logger.info('Redis Pub/Sub broker initialized');
    } catch (err) {
      logger.warn('Redis unavailable, falling back to in-process event broker', { err: err.message });
      this.mode = 'memory';
      this.connected = true;
    }
  }

  async publish(matchId, event) {
    if (this.mode === 'redis' && this.pubClient?.isReady) {
      try {
        await this.pubClient.publish(
          `${CHANNEL_PREFIX}${matchId}`,
          JSON.stringify({ origin: this.instanceId, event })
        );
        return;
      } catch (err) {
        logger.warn('Redis publish failed, emitting locally', { err: err.message });
      }
    }
    this.emit('match_event', { matchId, event, origin: this.instanceId });
  }

  getStatus() {
    return {
      mode: this.mode,
      connected: this.connected,
      redisConfigured: Boolean(env.redisUrl),
    };
  }

  async close() {
    try {
      if (this.subClient?.isOpen) await this.subClient.quit();
      if (this.pubClient?.isOpen) await this.pubClient.quit();
    } catch {
      // ignore
    }
    this.connected = false;
  }
}

export const eventBroker = new EventBroker();
