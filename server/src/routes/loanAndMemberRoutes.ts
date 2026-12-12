import { Router, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db } from '../db/database.js';
import { requireAuth, requireRole, AuthenticatedRequest } from '../middleware/auth.js';

export const loanAndMemberRouter = Router();

const createLoanSchema = z.object({
  principal_amount: z.number().int().positive().max(50_000_000),
  purpose: z.string().min(3).max(250),
  member_id: z.number().int().positive().optional(),
});

const decisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  reference_code: z.string().min(2).max(60).optional(),
});

const createMemberSchema = z.object({
  full_name: z.string().min(2).max(120),
  email: z.string().email(),
  phone: z.string().min(7).max(25),
  password: z.string().min(8).max(128),
  role: z.enum(['CHAIR', 'TREASURER', 'MEMBER']).optional().default('MEMBER'),
});

const updateMemberStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'SUSPENDED']),
});

loanAndMemberRouter.get('/members', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { chamaId } = req.user!;
  const members = db
    .prepare(
      `SELECT id, chama_id, full_name, email, phone, role, member_balance, status, created_at
       FROM users
       WHERE chama_id = ?
       ORDER BY id ASC`
    )
    .all(chamaId);

  res.json({ members });
});

loanAndMemberRouter.post('/members', requireAuth, requireRole('CHAIR', 'TREASURER'), (req: AuthenticatedRequest, res: Response) => {
  const parsed = createMemberSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid member payload.', details: parsed.error.flatten() });
    return;
  }

  const { chamaId } = req.user!;
  const normalizedEmail = parsed.data.email.trim().toLowerCase();

  const existing = db.prepare('SELECT id FROM users WHERE lower(email) = ?').get(normalizedEmail) as { id: number } | undefined;
  if (existing) {
    res.status(409).json({ error: 'A member account with that email already exists.' });
    return;
  }

  const passwordHash = bcrypt.hashSync(parsed.data.password, 10);
  const insertRes = db
    .prepare(
      `INSERT INTO users (chama_id, full_name, email, phone, password_hash, role, member_balance, status)
       VALUES (?, ?, ?, ?, ?, ?, 0, 'ACTIVE')`
    )
    .run(
      chamaId,
      parsed.data.full_name.trim(),
      normalizedEmail,
      parsed.data.phone.trim(),
      passwordHash,
      parsed.data.role
    );

  const created = db
    .prepare(
      `SELECT id, chama_id, full_name, email, phone, role, member_balance, status, created_at
       FROM users WHERE id = ?`
    )
    .get(Number(insertRes.lastInsertRowid));

  res.status(201).json({ member: created });
});

loanAndMemberRouter.patch('/members/:id/status', requireAuth, requireRole('CHAIR', 'TREASURER'), (req: AuthenticatedRequest, res: Response) => {
  const memberId = Number(req.params.id);
  if (!Number.isInteger(memberId) || memberId <= 0) {
    res.status(400).json({ error: 'Invalid member ID.' });
    return;
  }

  const parsed = updateMemberStatusSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Status must be ACTIVE or SUSPENDED.' });
    return;
  }

  const { chamaId, userId } = req.user!;
  if (memberId === userId && parsed.data.status === 'SUSPENDED') {
    res.status(400).json({ error: 'You cannot suspend your own active leadership account.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE id = ? AND chama_id = ?').get(memberId, chamaId) as { id: number } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Member not found in this Chama.' });
    return;
  }

  db.prepare('UPDATE users SET status = ? WHERE id = ? AND chama_id = ?').run(parsed.data.status, memberId, chamaId);

  const updated = db
    .prepare(
      `SELECT id, chama_id, full_name, email, phone, role, member_balance, status, created_at
       FROM users WHERE id = ?`
    )
    .get(memberId);

  res.json({ member: updated });
});

loanAndMemberRouter.get('/loans', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { chamaId, userId, role } = req.user!;

  const baseQuery = `
    SELECT
      l.*,
      m.full_name AS member_name,
      m.phone AS member_phone,
      a.full_name AS approved_by_name
    FROM loans l
    JOIN users m ON m.id = l.member_id
    LEFT JOIN users a ON a.id = l.approved_by
    WHERE l.chama_id = ?
  `;

  if (role === 'MEMBER') {
    const loans = db.prepare(`${baseQuery} AND l.member_id = ? ORDER BY l.id DESC`).all(chamaId, userId);
    res.json({ loans });
    return;
  }

  const loans = db.prepare(`${baseQuery} ORDER BY l.id DESC`).all(chamaId);
  res.json({ loans });
});

loanAndMemberRouter.post('/loans', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const parsed = createLoanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid loan request.', details: parsed.error.flatten() });
    return;
  }

  const { chamaId, userId, role } = req.user!;
  const targetMemberId = role !== 'MEMBER' && parsed.data.member_id ? parsed.data.member_id : userId;

  const member = db.prepare('SELECT id, status FROM users WHERE id = ? AND chama_id = ?').get(targetMemberId, chamaId) as
    | { id: number; status: string }
    | undefined;

  if (!member || member.status !== 'ACTIVE') {
    res.status(400).json({ error: 'Member is not active in this Chama.' });
    return;
  }

  const chama = db.prepare('SELECT interest_rate_percent FROM chamas WHERE id = ?').get(chamaId) as { interest_rate_percent: number };
  const principal = parsed.data.principal_amount;
  const interest = Math.round((principal * chama.interest_rate_percent) / 100);
  const totalRepayable = principal + interest;

  const result = db
    .prepare(
      `INSERT INTO loans (chama_id, member_id, principal_amount, interest_amount, total_repayable, amount_repaid, status, purpose)
       VALUES (?, ?, ?, ?, ?, 0, 'PENDING', ?)`
    )
    .run(chamaId, targetMemberId, principal, interest, totalRepayable, parsed.data.purpose.trim());

  const created = db
    .prepare(
      `SELECT l.*, m.full_name AS member_name, m.phone AS member_phone
       FROM loans l JOIN users m ON m.id = l.member_id WHERE l.id = ?`
    )
    .get(Number(result.lastInsertRowid));

  res.status(201).json({ loan: created });
});

loanAndMemberRouter.patch('/loans/:id/decision', requireAuth, requireRole('CHAIR', 'TREASURER'), (req: AuthenticatedRequest, res: Response) => {
  const loanId = Number(req.params.id);
  if (!Number.isInteger(loanId) || loanId <= 0) {
    res.status(400).json({ error: 'Invalid loan ID.' });
    return;
  }

  const parsed = decisionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Decision must be APPROVED or REJECTED.' });
    return;
  }

  const { chamaId, userId } = req.user!;

  db.exec('BEGIN');
  try {
    const loan = db
      .prepare('SELECT id, member_id, principal_amount, status FROM loans WHERE id = ? AND chama_id = ?')
      .get(loanId, chamaId) as { id: number; member_id: number; principal_amount: number; status: string } | undefined;

    if (!loan) {
      db.exec('ROLLBACK');
      res.status(404).json({ error: 'Loan not found.' });
      return;
    }

    if (loan.status !== 'PENDING') {
      db.exec('ROLLBACK');
      res.status(400).json({ error: `Cannot decide a loan that is already ${loan.status}.` });
      return;
    }

    if (parsed.data.decision === 'APPROVED') {
      const cashRow = db
        .prepare(
          `SELECT COALESCE(SUM(CASE WHEN direction = 'INFLOW' THEN amount ELSE -amount END), 0) AS cash
           FROM ledger_entries WHERE chama_id = ?`
        )
        .get(chamaId) as { cash: number };

      if (cashRow.cash < loan.principal_amount) {
        db.exec('ROLLBACK');
        res.status(400).json({
          error: `Insufficient Chama treasury cash (KES ${cashRow.cash.toLocaleString()}) to approve KES ${loan.principal_amount.toLocaleString()}.`,
        });
        return;
      }

      const refCode = (parsed.data.reference_code || `LOAN-DISB-${loan.id}`).trim().toUpperCase();

      db.prepare(
        `INSERT INTO ledger_entries (chama_id, member_id, recorded_by, entry_type, direction, amount, reference_code, notes)
         VALUES (?, ?, ?, 'LOAN_DISBURSEMENT', 'OUTFLOW', ?, ?, ?)`
      ).run(chamaId, loan.member_id, userId, loan.principal_amount, refCode, `Approved loan #${loan.id} disbursement`);
    }

    db.prepare(
      `UPDATE loans
       SET status = ?, approved_by = ?, updated_at = datetime('now')
       WHERE id = ? AND chama_id = ?`
    ).run(parsed.data.decision, userId, loan.id, chamaId);

    db.exec('COMMIT');

    const updated = db
      .prepare(
        `SELECT l.*, m.full_name AS member_name, a.full_name AS approved_by_name
         FROM loans l
         JOIN users m ON m.id = l.member_id
         LEFT JOIN users a ON a.id = l.approved_by
         WHERE l.id = ?`
      )
      .get(loan.id);

    res.json({ loan: updated });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});