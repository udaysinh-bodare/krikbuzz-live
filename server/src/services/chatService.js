import { query } from '../config/db.js';
import { eventBroker } from '../config/redis.js';
import { AppError } from '../utils/AppError.js';
import { moderateChatMessage } from './aiService.js';
import { getMatchRow } from './matchService.js';


export async function getRecentChats(matchId, limit = 60) {
  await getMatchRow(matchId);

  const parsedLimit = Number(limit);
  const safeLimit = Math.min(
    200,
    Math.max(1, Number.isFinite(parsedLimit) ? Math.floor(parsedLimit) : 60)
  );

  const rows = await query(
    `SELECT c.id, c.match_id, c.user_id, u.name AS user_name, u.role AS user_role, c.message, c.created_at
     FROM chats c
     INNER JOIN users u ON u.id = c.user_id
     WHERE c.match_id = ?
     ORDER BY c.id DESC
     LIMIT ${safeLimit}`,
    [matchId]
  );

  return rows.reverse().map((r) => ({
    id: r.id,
    matchId: r.match_id,
    userId: r.user_id,
    userName: r.user_name,
    userRole: r.user_role,
    text: r.message,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  }));
}


export async function postChatMessage({ matchId, user, text }) {
  await getMatchRow(matchId);

  const trimmed = String(text || '').trim();
  if (!trimmed) {
    throw new AppError(400, 'Message cannot be empty.');
  }
  if (trimmed.length > 400) {
    throw new AppError(400, 'Message is too long (maximum 400 characters).');
  }

  // Moderate BEFORE saving or broadcasting — reject abusive messages with HTTP 422
  const moderation = await moderateChatMessage(trimmed);
  if (!moderation.allowed) {
    throw new AppError(
      422,
      moderation.reason || 'Message rejected by moderation.',
      { moderationSource: moderation.source }
    );
  }

  const result = await query(
    'INSERT INTO chats (user_id, match_id, message) VALUES (?, ?, ?)',
    [user.id, matchId, trimmed]
  );

  const chatEvent = {
    type: 'chat',
    id: result.insertId,
    matchId,
    userId: user.id,
    userName: user.name,
    userRole: user.role,
    text: trimmed,
    createdAt: new Date().toISOString(),
  };

  await eventBroker.publish(matchId, chatEvent);
  return chatEvent;
}
