import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db } from '../db/database.js';
import { requireAuth, signToken, AuthenticatedRequest } from '../middleware/auth.js';

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const registerSchema = z.object({
  full_name: z.string().min(2).max(100),
  email: z.string().email(),
  phone: z.string().min(6).max(25),
  password: z.string().min(8).max(100),
  chama_code: z.string().min(2).max(20).optional().default('MRL-01'),
});

interface UserRecord {
  id: number;
  chama_id: number;
  full_name: string;
  email: string;
  phone: string;
  password_hash: string;
  role: 'CHAIR' | 'TREASURER' | 'MEMBER';
  member_balance: number;
  status: 'ACTIVE' | 'SUSPENDED';
}

interface ChamaRecord {
  id: number;
  name: string;
  code: string;
  contribution_amount: number;
  interest_rate_percent: number;
}

authRouter.post('/login', (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(email) as unknown as UserRecord | undefined;

  if (!user || !bcrypt.compareSync(parsed.data.password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid credentials.' });
    return;
  }

  const membership = db
    .prepare('SELECT chama_id, role, member_balance, status FROM chama_memberships WHERE user_id = ? AND chama_id = ?')
    .get(user.id, user.chama_id) as unknown as
    | { chama_id: number; role: 'CHAIR' | 'TREASURER' | 'MEMBER'; member_balance: number; status: 'ACTIVE' | 'SUSPENDED' }
    | undefined;

  const activeChamaId = membership?.chama_id ?? user.chama_id;
  const activeRole = membership?.role ?? user.role;
  const activeBalance = membership?.member_balance ?? user.member_balance;
  const activeStatus = membership?.status ?? user.status;

  if (activeStatus !== 'ACTIVE') {
    res.status(403).json({ error: 'Member account is suspended.' });
    return;
  }

  const chama = db
    .prepare('SELECT id, name, code, contribution_amount, interest_rate_percent FROM chamas WHERE id = ?')
    .get(activeChamaId) as unknown as ChamaRecord;

  const token = signToken({
    userId: user.id,
    chamaId: activeChamaId,
    role: activeRole,
    fullName: user.full_name,
    email: user.email,
  });

  res.json({
    token,
    user: {
      id: user.id,
      chama_id: activeChamaId,
      full_name: user.full_name,
      email: user.email,
      phone: user.phone,
      role: activeRole,
      member_balance: activeBalance,
      status: activeStatus,
    },
    chama,
  });
});

authRouter.post('/register', (req: Request, res: Response) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid registration details.', details: parsed.error.flatten() });
    return;
  }

  const code = parsed.data.chama_code.trim().toUpperCase();
  const chama = db
    .prepare('SELECT id, name, code, contribution_amount, interest_rate_percent FROM chamas WHERE code = ?')
    .get(code) as unknown as ChamaRecord | undefined;

  if (!chama) {
    res.status(404).json({ error: `Chama with code "${code}" was not found.` });
    return;
  }

  const trimmedName = parsed.data.full_name.trim();
  const trimmedPhone = parsed.data.phone.trim();
  const email = parsed.data.email.trim().toLowerCase();
  const existingUser = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email) as unknown as
    | { id: number }
    | undefined;
  const passwordHash = bcrypt.hashSync(parsed.data.password, 10);

  db.exec('BEGIN');
  try {
    let userId: number;

    if (existingUser) {
      userId = existingUser.id;
      const existingMembership = db
        .prepare('SELECT id FROM chama_memberships WHERE user_id = ? AND chama_id = ?')
        .get(userId, chama.id);

      if (existingMembership) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'You are already a member of this Chama workspace.' });
        return;
      }

      db.prepare(
        `INSERT INTO chama_memberships (user_id, chama_id, role, member_balance, status)
         VALUES (?, ?, 'MEMBER', 0, 'ACTIVE')`
      ).run(userId, chama.id);

      db.prepare('UPDATE users SET chama_id = ?, role = ?, member_balance = 0, status = ? WHERE id = ?').run(
        chama.id,
        'MEMBER',
        'ACTIVE',
        userId
      );
    } else {
      const result = db
        .prepare(
          `INSERT INTO users (chama_id, full_name, email, phone, password_hash, role, member_balance, status)
           VALUES (?, ?, ?, ?, ?, 'MEMBER', 0, 'ACTIVE')`
        )
        .run(chama.id, trimmedName, email, trimmedPhone, passwordHash);

      userId = Number(result.lastInsertRowid);

      db.prepare(
        `INSERT INTO chama_memberships (user_id, chama_id, role, member_balance, status)
         VALUES (?, ?, 'MEMBER', 0, 'ACTIVE')`
      ).run(userId, chama.id);
    }

    db.exec('COMMIT');

    const token = signToken({
      userId,
      chamaId: chama.id,
      role: 'MEMBER',
      fullName: trimmedName,
      email,
    });

    res.status(201).json({
      token,
      user: {
        id: userId,
        chama_id: chama.id,
        full_name: trimmedName,
        email,
        phone: trimmedPhone,
        role: 'MEMBER',
        member_balance: 0,
        status: 'ACTIVE',
      },
      chama,
    });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { userId, chamaId } = req.user!;

  const user = db
    .prepare('SELECT id, full_name, email, phone, status FROM users WHERE id = ?')
    .get(userId) as unknown as
    | { id: number; full_name: string; email: string; phone: string; status: 'ACTIVE' | 'SUSPENDED' }
    | undefined;

  if (!user) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const membership = db
    .prepare('SELECT role, member_balance, status FROM chama_memberships WHERE user_id = ? AND chama_id = ?')
    .get(userId, chamaId) as unknown as
    | { role: 'CHAIR' | 'TREASURER' | 'MEMBER'; member_balance: number; status: 'ACTIVE' | 'SUSPENDED' }
    | undefined;

  const chama = db
    .prepare('SELECT id, name, code, contribution_amount, interest_rate_percent FROM chamas WHERE id = ?')
    .get(chamaId) as unknown as ChamaRecord;

  res.json({
    user: {
      id: user.id,
      chama_id: chamaId,
      full_name: user.full_name,
      email: user.email,
      phone: user.phone,
      role: membership?.role ?? 'MEMBER',
      member_balance: membership?.member_balance ?? 0,
      status: membership?.status ?? user.status,
    },
    chama,
  });
});