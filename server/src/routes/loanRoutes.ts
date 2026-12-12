import { Router, Response } from 'express';
import { z } from 'zod';
import { db } from '../db/database.js';
import { requireAuth, requireRole, AuthenticatedRequest } from '../middleware/auth.js';

export const loanRouter = Router();

const requestLoanSchema = z.object({
  principal_amount: z.number().int().positive().max(100_000_000),
  purpose: z.string().min(2).max(300),
  member_id: z.number().int().positive().optional(),
});

const decisionSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
});

loanRouter.get('/', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { chamaId } = req.user!;

  const loans = db
    .prepare(
      `SELECT
         l.id,
         l.chama_id,
         l.member_id,
         l.principal_amount,
         l.interest_amount,
         l.total_repayable,
         l.amount_repaid,
         l.status,
         l.purpose,
         l.approved_by,
         l.created_at,
         l.updated_at,
         m.full_name AS member_name,
         m.phone AS member_phone,
         a.full_name AS approved_by_name
       FROM loans l
       JOIN users m ON m.id = l.member_id
       LEFT JOIN users a ON a.id = l.approved_by
       WHERE l.chama_id = ?
       ORDER BY l.id DESC`
    )
    .all(chamaId);

  res.json({ loans });
});

loanRouter.post('/', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const parsed = requestLoanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid loan request payload.', details: parsed.error.flatten() });
    return;
  }

  const { chamaId, userId, role } = req.user!;
  const canManage = role === 'TREASURER' || role === 'CHAIR';
  const applicantId = canManage && parsed.data.member_id ? parsed.data.member_id : userId;

  const membership = db
    .prepare('SELECT status FROM chama_memberships WHERE user_id = ? AND chama_id = ?')
    .get(applicantId, chamaId) as { status: 'ACTIVE' | 'SUSPENDED' } | undefined;

  if (!membership || membership.status !== 'ACTIVE') {
    res.status(400).json({ error: 'Applicant must be an active member of this Chama.' });
    return;
  }

  const chama = db
    .prepare('SELECT interest_rate_percent FROM chamas WHERE id = ?')
    .get(chamaId) as { interest_rate_percent: number } | undefined;

  const rate = chama?.interest_rate_percent ?? 10;
  const principal = parsed.data.principal_amount;
  const interest = Math.round((principal * rate) / 100);
  const totalRepayable = principal + interest;

  const insertRes = db
    .prepare(
      `INSERT INTO loans (chama_id, member_id, principal_amount, interest_amount, total_repayable, amount_repaid, status, purpose)
       VALUES (?, ?, ?, ?, ?, 0, 'PENDING', ?)`
    )
    .run(chamaId, applicantId, principal, interest, totalRepayable, parsed.data.purpose.trim());

  const created = db
    .prepare(
      `SELECT
         l.*,
         m.full_name AS member_name,
         m.phone AS member_phone,
         a.full_name AS approved_by_name
       FROM loans l
       JOIN users m ON m.id = l.member_id
       LEFT JOIN users a ON a.id = l.approved_by
       WHERE l.id = ?`
    )
    .get(Number(insertRes.lastInsertRowid));

  res.status(201).json({ loan: created });
});

loanRouter.patch('/:id/decision', requireAuth, requireRole('TREASURER', 'CHAIR'), (req: AuthenticatedRequest, res: Response) => {
  const loanId = Number(req.params.id);
  if (!Number.isInteger(loanId) || loanId <= 0) {
    res.status(400).json({ error: 'Invalid loan id.' });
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
      .prepare(
        `SELECT id, member_id, principal_amount, status, purpose
         FROM loans WHERE id = ? AND chama_id = ?`
      )
      .get(loanId, chamaId) as
      | { id: number; member_id: number; principal_amount: number; status: string; purpose: string }
      | undefined;

    if (!loan) {
      db.exec('ROLLBACK');
      res.status(404).json({ error: 'Loan not found in this Chama.' });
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
          error: `Insufficient treasury cash to disburse KES ${loan.principal_amount.toLocaleString()}. Available: KES ${cashRow.cash.toLocaleString()}.`,
        });
        return;
      }

      db.prepare(
        `UPDATE loans
         SET status = 'APPROVED', approved_by = ?, updated_at = datetime('now')
         WHERE id = ? AND chama_id = ?`
      ).run(userId, loan.id, chamaId);

      db.prepare(
        `INSERT INTO ledger_entries (chama_id, member_id, loan_id, recorded_by, entry_type, direction, amount, reference_code, notes)
         VALUES (?, ?, ?, ?, 'LOAN_DISBURSEMENT', 'OUTFLOW', ?, ?, ?)`
      ).run(
        chamaId,
        loan.member_id,
        loan.id,
        userId,
        loan.principal_amount,
        `TXN-LN-${loan.id}-${Date.now().toString().slice(-4)}`,
        `Disbursed loan #${loan.id}: ${loan.purpose}`
      );
    } else {
      db.prepare(
        `UPDATE loans
         SET status = 'REJECTED', approved_by = ?, updated_at = datetime('now')
         WHERE id = ? AND chama_id = ?`
      ).run(userId, loan.id, chamaId);
    }

    db.exec('COMMIT');

    const updated = db
      .prepare(
        `SELECT
           l.*,
           m.full_name AS member_name,
           m.phone AS member_phone,
           a.full_name AS approved_by_name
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