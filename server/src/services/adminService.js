import { query, withTransaction } from '../config/db.js';
import { eventBroker } from '../config/redis.js';
import { AppError } from '../utils/AppError.js';
import { matchSimulator } from '../simulator/matchSimulator.js';
import { DEMO_TEAM_1, DEMO_TEAM_2 } from '../database/seed.js';

function slugifyId(raw) {
  return String(raw || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function defaultSquadForTeam(teamName, template) {
  return template.players.map((p, idx) => ({
    teamName,
    name: p.name,
    role: p.role,
    battingOrder: idx + 1,
  }));
}

export async function adminCreateMatch({ id, title, venue, team1, team2, team1Short, team2Short, maxOvers = 20 }) {
  const matchId = slugifyId(id || `${team1Short}-vs-${team2Short}-${Date.now().toString(36)}`);
  if (!matchId || matchId.length < 2) {
    throw new AppError(400, 'Match ID must be at least 2 alphanumeric characters.');
  }

  return withTransaction(async (conn) => {
    const [existing] = await conn.execute('SELECT id FROM matches WHERE id = ?', [matchId]);
    if (existing.length > 0) {
      throw new AppError(409, `Match ID '${matchId}' already exists.`);
    }

    const t1 = team1.trim();
    const t2 = team2.trim();
    const s1 = (team1Short || t1.slice(0, 3)).toUpperCase().slice(0, 8);
    const s2 = (team2Short || t2.slice(0, 3)).toUpperCase().slice(0, 8);

    const t1Players = defaultSquadForTeam(t1, DEMO_TEAM_1);
    const t2Players = defaultSquadForTeam(t2, DEMO_TEAM_2);

    await conn.execute(
      `INSERT INTO matches (
        id, title, venue, team1, team2, team1_short, team2_short,
        status, max_overs, current_innings, current_over, current_ball,
        total_runs, total_wickets, legal_balls, last_seq,
        striker, non_striker, current_bowler, toss_summary
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'upcoming', ?, 1, 0, 0, 0, 0, 0, 0, ?, ?, ?, ?)`,
      [
        matchId,
        title.trim(),
        (venue || 'Krikbuzz Arena (Simulated)').trim(),
        t1,
        t2,
        s1,
        s2,
        Number(maxOvers) || 20,
        t1Players[0].name,
        t1Players[1].name,
        t2Players[8].name,
        `${t1} won the toss and elected to bat first (Simulated)`,
      ]
    );

    for (const p of [...t1Players, ...t2Players]) {
      await conn.execute(
        'INSERT INTO players (match_id, team_name, name, role, batting_order) VALUES (?, ?, ?, ?, ?)',
        [matchId, p.teamName, p.name, p.role, p.battingOrder]
      );
    }

    const [created] = await conn.execute('SELECT * FROM matches WHERE id = ?', [matchId]);
    return created[0];
  });
}

export async function adminUpdateMatch(matchId, updates) {
  const existing = await query('SELECT * FROM matches WHERE id = ?', [matchId]);
  if (existing.length === 0) {
    throw new AppError(404, `Match '${matchId}' not found.`);
  }

  const fields = [];
  const params = [];

  if (updates.title !== undefined) {
    fields.push('title = ?');
    params.push(updates.title.trim());
  }
  if (updates.venue !== undefined) {
    fields.push('venue = ?');
    params.push(updates.venue.trim());
  }
  if (updates.maxOvers !== undefined) {
    fields.push('max_overs = ?');
    params.push(Number(updates.maxOvers));
  }
  if (updates.status !== undefined) {
    fields.push('status = ?');
    params.push(updates.status);
  }

  if (fields.length === 0) {
    throw new AppError(400, 'No valid fields provided for update.');
  }

  params.push(matchId);
  await query(`UPDATE matches SET ${fields.join(', ')} WHERE id = ?`, params);

  const [updated] = await query('SELECT * FROM matches WHERE id = ?', [matchId]);
  await eventBroker.publish(matchId, {
    type: 'match_status',
    matchId,
    status: updated.status,
    message: `Match updated by admin (${updated.title}).`,
  });
  return updated;
}

export async function adminDeleteMatch(matchId) {
  if (matchId === 'demo') {
    throw new AppError(400, "The primary 'demo' match cannot be deleted. Use Reset instead.");
  }
  const existing = await query('SELECT id FROM matches WHERE id = ?', [matchId]);
  if (existing.length === 0) {
    throw new AppError(404, `Match '${matchId}' not found.`);
  }
  matchSimulator.stop(matchId);
  await query('DELETE FROM matches WHERE id = ?', [matchId]);
  return { deleted: true, matchId };
}

export async function adminListUsers() {
  const rows = await query(
    `SELECT
       u.id,
       u.name,
       u.email,
       u.role,
       u.created_at,
       (SELECT COUNT(*) FROM predictions p WHERE p.user_id = u.id) AS total_predictions,
       (SELECT COALESCE(SUM(COALESCE(p.points, 0)), 0) FROM predictions p WHERE p.user_id = u.id) AS total_points,
       (SELECT COUNT(*) FROM chats c WHERE c.user_id = u.id) AS total_chats
     FROM users u
     ORDER BY u.created_at DESC, u.id DESC`
  );

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    role: r.role,
    totalPredictions: Number(r.total_predictions),
    totalPoints: Number(r.total_points),
    totalChats: Number(r.total_chats),
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  }));
}

export async function adminUpdateUserRole(targetUserId, newRole, actingAdminId) {
  const id = Number(targetUserId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Invalid user ID.');
  }
  if (newRole !== 'fan' && newRole !== 'admin') {
    throw new AppError(400, "Role must be 'fan' or 'admin'.");
  }
  if (id === Number(actingAdminId) && newRole !== 'admin') {
    throw new AppError(400, 'You cannot remove admin privileges from your own account.');
  }

  const rows = await query('SELECT id, name, email, role FROM users WHERE id = ?', [id]);
  if (rows.length === 0) {
    throw new AppError(404, 'User not found.');
  }

  await query('UPDATE users SET role = ? WHERE id = ?', [newRole, id]);
  return { ...rows[0], role: newRole };
}

export async function adminDeleteUser(targetUserId, actingAdminId) {
  const id = Number(targetUserId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Invalid user ID.');
  }
  if (id === Number(actingAdminId)) {
    throw new AppError(400, 'You cannot delete your own account while signed in.');
  }

  const rows = await query('SELECT id, email, role FROM users WHERE id = ?', [id]);
  if (rows.length === 0) {
    throw new AppError(404, 'User not found.');
  }
  await query('DELETE FROM users WHERE id = ?', [id]);
  return { deleted: true, id, email: rows[0].email };
}

export async function adminListChats({ matchId = null, limit = 100 } = {}) {
  const parsedLimit = Number(limit);
  const safeLimit = Math.min(
    300,
    Math.max(1, Number.isFinite(parsedLimit) ? Math.floor(parsedLimit) : 100)
  );

  const params = [];
  let where = '';

  if (matchId) {
    where = 'WHERE c.match_id = ?';
    params.push(matchId);
  }

  const rows = await query(
    `SELECT c.id, c.match_id, c.user_id, u.name AS user_name, u.email AS user_email, u.role AS user_role, c.message, c.created_at
     FROM chats c
     INNER JOIN users u ON u.id = c.user_id
     ${where}
     ORDER BY c.id DESC
     LIMIT ${safeLimit}`,
    params
  );

  return rows.map((r) => ({
    id: r.id,
    matchId: r.match_id,
    userId: r.user_id,
    userName: r.user_name,
    userEmail: r.user_email,
    userRole: r.user_role,
    text: r.message,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  }));
}

export async function adminDeleteChat(chatId) {
  const id = Number(chatId);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(400, 'Invalid chat message ID.');
  }
  const rows = await query('SELECT id, match_id FROM chats WHERE id = ?', [id]);
  if (rows.length === 0) {
    throw new AppError(404, 'Chat message not found.');
  }
  const matchId = rows[0].match_id;
  await query('DELETE FROM chats WHERE id = ?', [id]);

  // Real-time removal for connected fans
  await eventBroker.publish(matchId, {
    type: 'chat_deleted',
    id,
    matchId,
  });

  return { deleted: true, id, matchId };
}

export async function adminListPredictions({ matchId = null, limit = 100 } = {}) {
  const parsedLimit = Number(limit);
  const safeLimit = Math.min(
    300,
    Math.max(1, Number.isFinite(parsedLimit) ? Math.floor(parsedLimit) : 100)
  );

  const params = [];
  let where = '';

  if (matchId) {
    where = 'WHERE p.match_id = ?';
    params.push(matchId);
  }

  const rows = await query(
    `SELECT
       p.id, p.match_id, p.user_id, u.name AS user_name, u.email AS user_email,
       p.innings, p.over_number, p.bucket, p.points, p.actual_runs, p.scored_at, p.created_at
     FROM predictions p
     INNER JOIN users u ON u.id = p.user_id
     ${where}
     ORDER BY p.id DESC
     LIMIT ${safeLimit}`,
    params
  );

  return rows.map((r) => ({
    id: r.id,
    matchId: r.match_id,
    userId: r.user_id,
    userName: r.user_name,
    userEmail: r.user_email,
    innings: Number(r.innings),
    over: Number(r.over_number),
    bucket: r.bucket,
    points: r.points === null ? null : Number(r.points),
    actualRuns: r.actual_runs === null ? null : Number(r.actual_runs),
    scoredAt: r.scored_at instanceof Date ? r.scored_at.toISOString() : r.scored_at,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : r.created_at,
  }));
}
