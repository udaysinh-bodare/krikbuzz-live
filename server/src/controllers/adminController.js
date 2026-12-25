import { z } from 'zod';
import {
  adminCreateMatch,
  adminDeleteChat,
  adminDeleteMatch,
  adminDeleteUser,
  adminListChats,
  adminListPredictions,
  adminListUsers,
  adminUpdateMatch,
  adminUpdateUserRole,
} from '../services/adminService.js';
import { getMatchDetails, listMatches } from '../services/matchService.js';
import { matchSimulator } from '../simulator/matchSimulator.js';

const createMatchSchema = z.object({
  id: z.string().trim().min(2).max(48).optional(),
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(200),
  venue: z.string().trim().min(2).max(160).optional(),
  team1: z.string().trim().min(2, 'Team 1 name is required.').max(120),
  team2: z.string().trim().min(2, 'Team 2 name is required.').max(120),
  team1Short: z.string().trim().min(2).max(8).optional(),
  team2Short: z.string().trim().min(2).max(8).optional(),
  maxOvers: z.coerce.number().int().min(2).max(50).optional().default(20),
});

const updateMatchSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  venue: z.string().trim().min(2).max(160).optional(),
  maxOvers: z.coerce.number().int().min(2).max(50).optional(),
  status: z.enum(['upcoming', 'live', 'innings_break', 'completed']).optional(),
});

const updateRoleSchema = z.object({
  role: z.enum(['fan', 'admin']),
});

export async function getMatchesAdmin(_req, res) {
  const matches = await listMatches();
  res.status(200).json({
    matches: matches.map((m) => ({ ...m, simulator: matchSimulator.getStatus(m.id) })),
  });
}

export async function createMatchAdmin(req, res) {
  const parsed = createMatchSchema.parse(req.body);
  const created = await adminCreateMatch(parsed);
  const match = await getMatchDetails(created.id);
  res.status(201).json({ match: { ...match, simulator: matchSimulator.getStatus(match.id) } });
}

export async function updateMatchAdmin(req, res) {
  const parsed = updateMatchSchema.parse(req.body);
  await adminUpdateMatch(req.params.id, parsed);
  const match = await getMatchDetails(req.params.id);
  res.status(200).json({ match: { ...match, simulator: matchSimulator.getStatus(match.id) } });
}

export async function deleteMatchAdmin(req, res) {
  const result = await adminDeleteMatch(req.params.id);
  res.status(200).json(result);
}

export async function getUsersAdmin(_req, res) {
  const users = await adminListUsers();
  res.status(200).json({ users });
}

export async function updateUserRoleAdmin(req, res) {
  const parsed = updateRoleSchema.parse(req.body);
  const user = await adminUpdateUserRole(req.params.id, parsed.role, req.user.id);
  res.status(200).json({ user });
}

export async function deleteUserAdmin(req, res) {
  const result = await adminDeleteUser(req.params.id, req.user.id);
  res.status(200).json(result);
}

export async function getChatsAdmin(req, res) {
  const messages = await adminListChats({
    matchId: req.query.matchId ? String(req.query.matchId) : null,
    limit: req.query.limit ? Number(req.query.limit) : 100,
  });
  res.status(200).json({ messages });
}

export async function deleteChatAdmin(req, res) {
  const result = await adminDeleteChat(req.params.id);
  res.status(200).json(result);
}

export async function getPredictionsAdmin(req, res) {
  const predictions = await adminListPredictions({
    matchId: req.query.matchId ? String(req.query.matchId) : null,
    limit: req.query.limit ? Number(req.query.limit) : 100,
  });
  res.status(200).json({ predictions });
}
