import { z } from 'zod';
import { getUserProfile, signupFan, loginUser } from '../services/authService.js';

const signupSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(120, 'Name is too long.'),
  email: z.string().trim().email('Please provide a valid email address.').max(191),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export async function signup(req, res) {
  const parsed = signupSchema.parse(req.body);
  const result = await signupFan(parsed);
  res.status(201).json(result);
}

export async function login(req, res) {
  const parsed = loginSchema.parse(req.body);
  const result = await loginUser(parsed);
  res.status(200).json(result);
}

export async function me(req, res) {
  res.status(200).json({ user: req.user });
}

export async function profile(req, res) {
  const data = await getUserProfile(req.user.id);
  res.status(200).json(data);
}
