import path from 'path';
import { fileURLToPath } from 'url';
import bcrypt from 'bcryptjs';
import { closePool, query } from '../config/db.js';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

const __filename = fileURLToPath(import.meta.url);

export const DEMO_TEAM_1 = {
  name: 'Mumbai Mavericks',
  short: 'MUM',
  players: [
    { name: 'R. Sharma', role: 'batsman', battingOrder: 1 },
    { name: 'I. Kishan', role: 'keeper', battingOrder: 2 },
    { name: 'S. Yadav', role: 'batsman', battingOrder: 3 },
    { name: 'T. Varma', role: 'batsman', battingOrder: 4 },
    { name: 'H. Pandya', role: 'allrounder', battingOrder: 5 },
    { name: 'T. David', role: 'allrounder', battingOrder: 6 },
    { name: 'R. Shepherd', role: 'allrounder', battingOrder: 7 },
    { name: 'P. Chawla', role: 'bowler', battingOrder: 8 },
    { name: 'J. Bumrah', role: 'bowler', battingOrder: 9 },
    { name: 'G. Coetzee', role: 'bowler', battingOrder: 10 },
    { name: 'A. Madhwal', role: 'bowler', battingOrder: 11 },
  ],
};

export const DEMO_TEAM_2 = {
  name: 'Bengaluru Blazers',
  short: 'BLR',
  players: [
    { name: 'V. Kohli', role: 'batsman', battingOrder: 1 },
    { name: 'F. du Plessis', role: 'batsman', battingOrder: 2 },
    { name: 'W. Jacks', role: 'allrounder', battingOrder: 3 },
    { name: 'R. Patidar', role: 'batsman', battingOrder: 4 },
    { name: 'G. Maxwell', role: 'allrounder', battingOrder: 5 },
    { name: 'D. Karthik', role: 'keeper', battingOrder: 6 },
    { name: 'C. Green', role: 'allrounder', battingOrder: 7 },
    { name: 'K. Sharma', role: 'bowler', battingOrder: 8 },
    { name: 'M. Siraj', role: 'bowler', battingOrder: 9 },
    { name: 'L. Ferguson', role: 'bowler', battingOrder: 10 },
    { name: 'Y. Dayal', role: 'bowler', battingOrder: 11 },
  ],
};

export async function seedDatabase({ close = false } = {}) {
  // 1. Seed environment-configured Admin account (never overwrites existing password unless missing)
  const adminRows = await query('SELECT id FROM users WHERE email = ?', [env.adminEmail]);
  if (adminRows.length === 0) {
    const adminHash = await bcrypt.hash(env.adminPassword, 10);
    await query(
      'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
      [env.adminName, env.adminEmail, adminHash, 'admin']
    );
    logger.info('Seeded admin user', { email: env.adminEmail });
  } else {
    logger.info('Admin user already exists', { email: env.adminEmail });
  }

  // 2. Seed optional demo fan account
  const fanRows = await query('SELECT id FROM users WHERE email = ?', [env.demoFanEmail]);
  if (fanRows.length === 0) {
    const fanHash = await bcrypt.hash(env.demoFanPassword, 10);
    await query(
      'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
      [env.demoFanName, env.demoFanEmail, fanHash, 'fan']
    );
    logger.info('Seeded demo fan user', { email: env.demoFanEmail });
  } else {
    logger.info('Demo fan user already exists', { email: env.demoFanEmail });
  }

  // 3. Seed Demo Match (id = 'demo')
  const matchId = env.simulatorMatchId || 'demo';
  const matchRows = await query('SELECT id FROM matches WHERE id = ?', [matchId]);
  if (matchRows.length === 0) {
    await query(
      `INSERT INTO matches (
        id, title, venue, team1, team2, team1_short, team2_short,
        status, max_overs, current_innings, current_over, current_ball,
        total_runs, total_wickets, legal_balls, last_seq,
        striker, non_striker, current_bowler, toss_summary
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'live', ?, 1, 0, 0, 0, 0, 0, 0, ?, ?, ?, ?)`,
      [
        matchId,
        'Mumbai Mavericks vs Bengaluru Blazers · T20 Premier Showcase',
        'Wankhede Stadium, Mumbai',
        DEMO_TEAM_1.name,
        DEMO_TEAM_2.name,
        DEMO_TEAM_1.short,
        DEMO_TEAM_2.short,
        env.simulatorMatchOvers,
        DEMO_TEAM_1.players[0].name,
        DEMO_TEAM_1.players[1].name,
        DEMO_TEAM_2.players[8].name, // M. Siraj opens bowling
        `${DEMO_TEAM_1.name} won the toss and elected to bat first`,
      ]
    );
    logger.info('Seeded demo match', { matchId });
  } else {
    logger.info('Demo match already exists', { matchId });
  }

  // 4. Seed players for both teams (idempotent)
  for (const team of [DEMO_TEAM_1, DEMO_TEAM_2]) {
    for (const p of team.players) {
      await query(
        `INSERT INTO players (match_id, team_name, name, role, batting_order)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE role = VALUES(role), batting_order = VALUES(batting_order)`,
        [matchId, team.name, p.name, p.role, p.battingOrder]
      );
    }
  }
  logger.info('Seeded squad players', {
    matchId,
    count: DEMO_TEAM_1.players.length + DEMO_TEAM_2.players.length,
  });

  if (close) {
    await closePool();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  seedDatabase({ close: true })
    .then(() => process.exit(0))
    .catch((err) => {
      logger.error('Database seeding failed', { err: err.message });
      process.exit(1);
    });
}
