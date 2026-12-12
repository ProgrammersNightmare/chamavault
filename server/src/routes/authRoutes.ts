import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db } from '../db/database.js';
import { signToken, requireAuth, AuthenticatedRequest } from '../middleware/auth.js';

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

const registerMemberSchema = z.object({
  full_name: z.string().min(2).max(120),
  email: z.string().email(),
  phone: z.string().min(7).max(25),
  password: z.string().min(8).max(128),
  role: z.enum(['CHAIR', 'TREASURER', 'MEMBER']).optional().default('MEMBER'),
});

interface UserRow {
  id: number;
  chama_id: number;
  full_name: string;
  email: string;
  phone: string;
  password_hash: string;
  role: 'CHAIR' | 'TREASURER' | 'MEMBER';
  member_balance: number;
  status: 'ACTIVE' | 'SUSPENDED';
  created_at: string;
}

authRouter.post('/login', (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required.', details: parsed.error.flatten() });
    return;
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(normalizedEmail) as UserRow | undefined;

  if (!user) {
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }

  if (user.status !== 'ACTIVE') {
    res.status(403).json({ error: 'Account is suspended. Contact Chama leadership.' });
    return;
  }

  const passwordValid = bcrypt.compareSync(parsed.data.password, user.password_hash);
  if (!passwordValid) {
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }

  const chama = db.prepare('SELECT id, name, code, contribution_amount, interest_rate_percent FROM chamas WHERE id = ?').get(user.chama_id);

  const token = signToken({
    userId: user.id,
    chamaId: user.chama_id,
    role: user.role,
    fullName: user.full_name,
    email: user.email,
  });

  res.json({
    token,
    user: {
      id: user.id,
      chama_id: user.chama_id,
      full_name: user.full_name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      member_balance: user.member_balance,
      status: user.status,
    },
    chama,
  });
});

authRouter.post('/register', (req: Request, res: Response) => {
  const parsed = registerMemberSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid registration details.', details: parsed.error.flatten() });
    return;
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(normalizedEmail) as { id: number } | undefined;
  if (existing) {
    res.status(409).json({ error: 'An account with that email already exists.' });
    return;
  }

  const defaultChama = db.prepare('SELECT id, name, code, contribution_amount, interest_rate_percent FROM chamas ORDER BY id ASC LIMIT 1').get() as
    | { id: number; name: string; code: string; contribution_amount: number; interest_rate_percent: number }
    | undefined;

  if (!defaultChama) {
    res.status(500).json({ error: 'No Chama organization configured.' });
    return;
  }

  const passwordHash = bcrypt.hashSync(parsed.data.password, 10);
  const insertResult = db
    .prepare(
      `INSERT INTO users (chama_id, full_name, email, phone, password_hash, role, member_balance, status)
       VALUES (?, ?, ?, ?, ?, ?, 0, 'ACTIVE')`
    )
    .run(
      defaultChama.id,
      parsed.data.full_name.trim(),
      normalizedEmail,
      parsed.data.phone.trim(),
      passwordHash,
      parsed.data.role
    );

  const newUserId = Number(insertResult.lastInsertRowid);
  const token = signToken({
    userId: newUserId,
    chamaId: defaultChama.id,
    role: parsed.data.role,
    fullName: parsed.data.full_name.trim(),
    email: normalizedEmail,
  });

  res.status(201).json({
    token,
    user: {
      id: newUserId,
      chama_id: defaultChama.id,
      full_name: parsed.data.full_name.trim(),
      email: normalizedEmail,
      phone: parsed.data.phone.trim(),
      role: parsed.data.role,
      member_balance: 0,
      status: 'ACTIVE',
    },
    chama: defaultChama,
  });
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const authUser = req.user!;
  const user = db
    .prepare('SELECT id, chama_id, full_name, email, phone, role, member_balance, status, created_at FROM users WHERE id = ?')
    .get(authUser.userId);

  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const chama = db.prepare('SELECT id, name, code, contribution_amount, interest_rate_percent FROM chamas WHERE id = ?').get(authUser.chamaId);

  res.json({ user, chama });
});