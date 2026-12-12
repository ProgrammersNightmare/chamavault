import { Router, Response } from 'express';
import { z } from 'zod';
import { db } from '../db/database.js';
import { requireAuth, signToken, AuthenticatedRequest } from '../middleware/auth.js';

export const chamaRouter = Router();

const createChamaSchema = z.object({
  name: z.string().min(3).max(120),
  code: z.string().min(2).max(20),
  contribution_amount: z.number().int().positive().max(50_000_000).default(5000),
  interest_rate_percent: z.number().min(0).max(100).default(10.0),
});

const switchChamaSchema = z.object({
  chama_id: z.number().int().positive(),
});

chamaRouter.get('/workspaces', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { userId } = req.user!;

  const workspaces = db
    .prepare(
      `SELECT
         c.id,
         c.name,
         c.code,
         c.contribution_amount,
         c.interest_rate_percent,
         cm.role,
         cm.member_balance,
         cm.status
       FROM chama_memberships cm
       JOIN chamas c ON c.id = cm.chama_id
       WHERE cm.user_id = ?
       ORDER BY c.id ASC`
    )
    .all(userId);

  res.json({ workspaces });
});

chamaRouter.post('/switch', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const parsed = switchChamaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid chama_id is required.' });
    return;
  }

  const { userId } = req.user!;
  const targetChamaId = parsed.data.chama_id;

  const membership = db
    .prepare(
      `SELECT
         cm.role,
         cm.member_balance,
         cm.status,
         c.id AS chama_id,
         c.name AS chama_name,
         c.code AS chama_code,
         c.contribution_amount,
         c.interest_rate_percent
       FROM chama_memberships cm
       JOIN chamas c ON c.id = cm.chama_id
       WHERE cm.user_id = ? AND cm.chama_id = ?`
    )
    .get(userId, targetChamaId) as unknown as
    | {
        role: 'CHAIR' | 'TREASURER' | 'MEMBER';
        member_balance: number;
        status: 'ACTIVE' | 'SUSPENDED';
        chama_id: number;
        chama_name: string;
        chama_code: string;
        contribution_amount: number;
        interest_rate_percent: number;
      }
    | undefined;

  if (!membership) {
    res.status(403).json({ error: 'You are not a member of that Chama workspace.' });
    return;
  }

  if (membership.status !== 'ACTIVE') {
    res.status(403).json({ error: 'Your membership in that Chama is suspended.' });
    return;
  }

  const userRow = db
    .prepare('SELECT id, full_name, email, phone FROM users WHERE id = ?')
    .get(userId) as unknown as { id: number; full_name: string; email: string; phone: string };

  db.prepare('UPDATE users SET chama_id = ?, role = ?, member_balance = ?, status = ? WHERE id = ?').run(
    membership.chama_id,
    membership.role,
    membership.member_balance,
    membership.status,
    userId
  );

  const token = signToken({
    userId: userRow.id,
    chamaId: membership.chama_id,
    role: membership.role,
    fullName: userRow.full_name,
    email: userRow.email,
  });

  res.json({
    token,
    user: {
      id: userRow.id,
      chama_id: membership.chama_id,
      full_name: userRow.full_name,
      email: userRow.email,
      phone: userRow.phone,
      role: membership.role,
      member_balance: membership.member_balance,
      status: membership.status,
    },
    chama: {
      id: membership.chama_id,
      name: membership.chama_name,
      code: membership.chama_code,
      contribution_amount: membership.contribution_amount,
      interest_rate_percent: membership.interest_rate_percent,
    },
  });
});

chamaRouter.post('/', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const parsed = createChamaSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid Chama workspace details.', details: parsed.error.flatten() });
    return;
  }

  const { userId } = req.user!;
  const normalizedCode = parsed.data.code.trim().toUpperCase();
  const normalizedName = parsed.data.name.trim();

  const existing = db
    .prepare('SELECT id FROM chamas WHERE code = ? OR lower(name) = lower(?)')
    .get(normalizedCode, normalizedName);

  if (existing) {
    res.status(409).json({ error: 'A Chama with that code or name already exists.' });
    return;
  }

  const userRow = db
    .prepare('SELECT id, full_name, email, phone FROM users WHERE id = ?')
    .get(userId) as unknown as { id: number; full_name: string; email: string; phone: string };

  db.exec('BEGIN');
  try {
    const chamaRes = db
      .prepare(
        `INSERT INTO chamas (name, code, contribution_amount, interest_rate_percent)
         VALUES (?, ?, ?, ?)`
      )
      .run(normalizedName, normalizedCode, parsed.data.contribution_amount, parsed.data.interest_rate_percent);

    const newChamaId = Number(chamaRes.lastInsertRowid);

    db.prepare(
      `INSERT INTO chama_memberships (user_id, chama_id, role, member_balance, status)
       VALUES (?, ?, 'CHAIR', 0, 'ACTIVE')`
    ).run(userId, newChamaId);

    db.prepare('UPDATE users SET chama_id = ?, role = ?, member_balance = 0, status = ? WHERE id = ?').run(
      newChamaId,
      'CHAIR',
      'ACTIVE',
      userId
    );

    db.exec('COMMIT');

    const token = signToken({
      userId: userRow.id,
      chamaId: newChamaId,
      role: 'CHAIR',
      fullName: userRow.full_name,
      email: userRow.email,
    });

    res.status(201).json({
      token,
      user: {
        id: userRow.id,
        chama_id: newChamaId,
        full_name: userRow.full_name,
        email: userRow.email,
        phone: userRow.phone,
        role: 'CHAIR',
        member_balance: 0,
        status: 'ACTIVE',
      },
      chama: {
        id: newChamaId,
        name: normalizedName,
        code: normalizedCode,
        contribution_amount: parsed.data.contribution_amount,
        interest_rate_percent: parsed.data.interest_rate_percent,
      },
    });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});