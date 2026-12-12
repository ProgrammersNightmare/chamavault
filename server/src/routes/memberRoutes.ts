import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db } from '../db/database.js';
import { requireAuth, requireRole, AuthenticatedRequest } from '../middleware/auth.js';

export const memberRouter = Router();

const createMemberSchema = z.object({
  full_name: z.string().min(2).max(100),
  email: z.string().email(),
  phone: z.string().min(6).max(25),
  password: z.string().min(8).max(100),
  role: z.enum(['CHAIR', 'TREASURER', 'MEMBER']).optional().default('MEMBER'),
});

const statusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED']),
});

memberRouter.get('/', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { chamaId } = req.user!;
  const members = db
    .prepare(
      `SELECT
         u.id,
         cm.chama_id,
         u.full_name,
         u.email,
         u.phone,
         cm.role,
         cm.member_balance,
         cm.status,
         cm.created_at
       FROM chama_memberships cm
       JOIN users u ON u.id = cm.user_id
       WHERE cm.chama_id = ?
       ORDER BY u.full_name ASC`
    )
    .all(chamaId);

  res.json({ members });
});

memberRouter.post('/', requireAuth, requireRole('TREASURER', 'CHAIR'), (req: AuthenticatedRequest, res: Response) => {
  const parsed = createMemberSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid member enrollment payload.', details: parsed.error.flatten() });
    return;
  }

  const { chamaId } = req.user!;
  const email = parsed.data.email.trim().toLowerCase();
  const existingUser = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(email) as { id: number } | undefined;

  db.exec('BEGIN');
  try {
    let targetUserId: number;
    if (existingUser) {
      targetUserId = existingUser.id;
      const alreadyInChama = db
        .prepare('SELECT id FROM chama_memberships WHERE user_id = ? AND chama_id = ?')
        .get(targetUserId, chamaId);
      if (alreadyInChama) {
        db.exec('ROLLBACK');
        res.status(409).json({ error: 'This user is already enrolled in this Chama.' });
        return;
      }

      db.prepare(
        `INSERT INTO chama_memberships (user_id, chama_id, role, member_balance, status)
         VALUES (?, ?, ?, 0, 'ACTIVE')`
      ).run(targetUserId, chamaId, parsed.data.role);
    } else {
      const passwordHash = bcrypt.hashSync(parsed.data.password, 10);
      const insertRes = db
        .prepare(
          `INSERT INTO users (chama_id, full_name, email, phone, password_hash, role, member_balance, status)
           VALUES (?, ?, ?, ?, ?, ?, 0, 'ACTIVE')`
        )
        .run(chamaId, parsed.data.full_name.trim(), email, parsed.data.phone.trim(), passwordHash, parsed.data.role);

      targetUserId = Number(insertRes.lastInsertRowid);

      db.prepare(
        `INSERT INTO chama_memberships (user_id, chama_id, role, member_balance, status)
         VALUES (?, ?, ?, 0, 'ACTIVE')`
      ).run(targetUserId, chamaId, parsed.data.role);
    }

    db.exec('COMMIT');

    const created = db
      .prepare(
        `SELECT
           u.id,
           cm.chama_id,
           u.full_name,
           u.email,
           u.phone,
           cm.role,
           cm.member_balance,
           cm.status,
           cm.created_at
         FROM chama_memberships cm
         JOIN users u ON u.id = cm.user_id
         WHERE u.id = ? AND cm.chama_id = ?`
      )
      .get(targetUserId, chamaId);

    res.status(201).json({ member: created });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});

memberRouter.patch('/:id/status', requireAuth, requireRole('TREASURER', 'CHAIR'), (req: AuthenticatedRequest, res: Response) => {
  const memberId = Number(req.params.id);
  if (!Number.isInteger(memberId) || memberId <= 0) {
    res.status(400).json({ error: 'Invalid member id.' });
    return;
  }

  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Status must be ACTIVE or SUSPENDED.' });
    return;
  }

  const { chamaId } = req.user!;
  const existing = db
    .prepare('SELECT user_id FROM chama_memberships WHERE user_id = ? AND chama_id = ?')
    .get(memberId, chamaId);

  if (!existing) {
    res.status(404).json({ error: 'Member not found in this Chama.' });
    return;
  }

  db.prepare('UPDATE chama_memberships SET status = ? WHERE user_id = ? AND chama_id = ?').run(
    parsed.data.status,
    memberId,
    chamaId
  );

  const updated = db
    .prepare(
      `SELECT
         u.id,
         cm.chama_id,
         u.full_name,
         u.email,
         u.phone,
         cm.role,
         cm.member_balance,
         cm.status
       FROM chama_memberships cm
       JOIN users u ON u.id = cm.user_id
       WHERE u.id = ? AND cm.chama_id = ?`
    )
    .get(memberId, chamaId);

  res.json({ member: updated });
});