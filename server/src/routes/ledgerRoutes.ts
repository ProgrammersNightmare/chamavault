import { Router, Response } from 'express';
import { z } from 'zod';
import { db } from '../db/database.js';
import { requireAuth, requireRole, AuthenticatedRequest } from '../middleware/auth.js';

export const ledgerRouter = Router();

const createLedgerSchema = z.object({
  member_id: z.number().int().positive().nullable().optional(),
  entry_type: z.enum(['CONTRIBUTION', 'LOAN_DISBURSEMENT', 'LOAN_REPAYMENT', 'PENALTY', 'EXPENSE']),
  amount: z.number().int().positive().max(100_000_000),
  reference_code: z.string().min(2).max(60),
  notes: z.string().max(300).optional().default(''),
  loan_id: z.number().int().positive().optional(),
});

function inferDirection(entryType: string): 'INFLOW' | 'OUTFLOW' {
  if (entryType === 'CONTRIBUTION' || entryType === 'LOAN_REPAYMENT' || entryType === 'PENALTY') {
    return 'INFLOW';
  }
  return 'OUTFLOW';
}

ledgerRouter.get('/summary', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { chamaId } = req.user!;

  const totals = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN entry_type = 'CONTRIBUTION' THEN amount ELSE 0 END), 0) AS total_contributions,
         COALESCE(SUM(CASE WHEN entry_type = 'PENALTY' THEN amount ELSE 0 END), 0) AS total_penalties,
         COALESCE(SUM(CASE WHEN entry_type = 'EXPENSE' THEN amount ELSE 0 END), 0) AS total_expenses,
         COALESCE(SUM(CASE WHEN entry_type = 'LOAN_DISBURSEMENT' THEN amount ELSE 0 END), 0) AS total_disbursed,
         COALESCE(SUM(CASE WHEN entry_type = 'LOAN_REPAYMENT' THEN amount ELSE 0 END), 0) AS total_repaid,
         COALESCE(SUM(CASE WHEN direction = 'INFLOW' THEN amount ELSE -amount END), 0) AS net_treasury_cash
       FROM ledger_entries
       WHERE chama_id = ?`
    )
    .get(chamaId) as {
    total_contributions: number;
    total_penalties: number;
    total_expenses: number;
    total_disbursed: number;
    total_repaid: number;
    net_treasury_cash: number;
  };

  const loanStats = db
    .prepare(
      `SELECT
         COUNT(CASE WHEN status = 'PENDING' THEN 1 END) AS pending_loans_count,
         COALESCE(SUM(CASE WHEN status IN ('APPROVED', 'CLEARED') THEN total_repayable - amount_repaid ELSE 0 END), 0) AS active_loan_receivables
       FROM loans
       WHERE chama_id = ?`
    )
    .get(chamaId) as {
    pending_loans_count: number;
    active_loan_receivables: number;
  };

  const memberCountRow = db
    .prepare(`SELECT COUNT(*) AS member_count FROM chama_memberships WHERE chama_id = ? AND status = 'ACTIVE'`)
    .get(chamaId) as { member_count: number };

  const chama = db
    .prepare('SELECT id, name, code, contribution_amount, interest_rate_percent FROM chamas WHERE id = ?')
    .get(chamaId);

  res.json({
    chama,
    member_count: memberCountRow.member_count,
    ...totals,
    ...loanStats,
  });
});

ledgerRouter.get('/entries', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const { chamaId } = req.user!;
  const entryType = typeof req.query.entry_type === 'string' ? req.query.entry_type : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

  let sql = `
    SELECT
      le.id,
      le.chama_id,
      le.member_id,
      le.loan_id,
      le.recorded_by,
      le.entry_type,
      le.direction,
      le.amount,
      le.reference_code,
      le.notes,
      le.created_at,
      m.full_name AS member_name,
      r.full_name AS recorded_by_name
    FROM ledger_entries le
    LEFT JOIN users m ON m.id = le.member_id
    LEFT JOIN users r ON r.id = le.recorded_by
    WHERE le.chama_id = ?
  `;
  const params: (string | number)[] = [chamaId];

  if (entryType && ['CONTRIBUTION', 'LOAN_DISBURSEMENT', 'LOAN_REPAYMENT', 'PENALTY', 'EXPENSE'].includes(entryType)) {
    sql += ' AND le.entry_type = ?';
    params.push(entryType);
  }

  if (search) {
    sql += ' AND (lower(le.reference_code) LIKE ? OR lower(le.notes) LIKE ? OR lower(COALESCE(m.full_name, \'\')) LIKE ?)';
    const pattern = `%${search}%`;
    params.push(pattern, pattern, pattern);
  }

  sql += ' ORDER BY le.id DESC LIMIT 200';

  const entries = db.prepare(sql).all(...params);
  res.json({ entries });
});

ledgerRouter.post('/entries', requireAuth, requireRole('TREASURER', 'CHAIR'), (req: AuthenticatedRequest, res: Response) => {
  const parsed = createLedgerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid ledger entry payload.', details: parsed.error.flatten() });
    return;
  }

  const { chamaId, userId } = req.user!;
  const { member_id, entry_type, amount, reference_code, notes, loan_id } = parsed.data;
  const direction = inferDirection(entry_type);

  if (member_id) {
    const member = db
      .prepare('SELECT user_id FROM chama_memberships WHERE user_id = ? AND chama_id = ?')
      .get(member_id, chamaId);
    if (!member) {
      res.status(404).json({ error: 'Target member does not belong to this Chama.' });
      return;
    }
  }

  db.exec('BEGIN');
  try {
    const cashRow = db
      .prepare(
        `SELECT COALESCE(SUM(CASE WHEN direction = 'INFLOW' THEN amount ELSE -amount END), 0) AS cash
         FROM ledger_entries WHERE chama_id = ?`
      )
      .get(chamaId) as { cash: number };

    if (direction === 'OUTFLOW' && cashRow.cash < amount) {
      db.exec('ROLLBACK');
      res.status(400).json({
        error: `Insufficient treasury cash. Available: KES ${cashRow.cash.toLocaleString()}, requested outflow: KES ${amount.toLocaleString()}.`,
      });
      return;
    }

    if (entry_type === 'CONTRIBUTION' && member_id) {
      db.prepare(
        'UPDATE chama_memberships SET member_balance = member_balance + ? WHERE user_id = ? AND chama_id = ?'
      ).run(amount, member_id, chamaId);
    }

    let linkedLoanId: number | null = null;
    if (entry_type === 'LOAN_REPAYMENT') {
      if (!loan_id) {
        db.exec('ROLLBACK');
        res.status(400).json({ error: 'loan_id is required when recording a LOAN_REPAYMENT.' });
        return;
      }

      const loan = db
        .prepare('SELECT id, member_id, total_repayable, amount_repaid, status FROM loans WHERE id = ? AND chama_id = ?')
        .get(loan_id, chamaId) as
        | { id: number; member_id: number; total_repayable: number; amount_repaid: number; status: string }
        | undefined;

      if (!loan) {
        db.exec('ROLLBACK');
        res.status(404).json({ error: 'Loan not found in this Chama.' });
        return;
      }

      if (loan.status !== 'APPROVED') {
        db.exec('ROLLBACK');
        res.status(400).json({ error: 'Repayments can only be posted against APPROVED loans.' });
        return;
      }

      const remaining = loan.total_repayable - loan.amount_repaid;
      if (amount > remaining) {
        db.exec('ROLLBACK');
        res.status(400).json({ error: `Repayment (KES ${amount}) exceeds remaining loan balance (KES ${remaining}).` });
        return;
      }

      const nextRepaid = loan.amount_repaid + amount;
      const nextStatus = nextRepaid >= loan.total_repayable ? 'CLEARED' : 'APPROVED';

      db.prepare(
        `UPDATE loans
         SET amount_repaid = ?, status = ?, updated_at = datetime('now')
         WHERE id = ? AND chama_id = ?`
      ).run(nextRepaid, nextStatus, loan.id, chamaId);

      linkedLoanId = loan.id;
    }

    const insertRes = db
      .prepare(
        `INSERT INTO ledger_entries (chama_id, member_id, loan_id, recorded_by, entry_type, direction, amount, reference_code, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(chamaId, member_id ?? null, linkedLoanId, userId, entry_type, direction, amount, reference_code.trim().toUpperCase(), notes.trim());

    db.exec('COMMIT');

    const created = db
      .prepare(
        `SELECT le.*, m.full_name AS member_name, r.full_name AS recorded_by_name
         FROM ledger_entries le
         LEFT JOIN users m ON m.id = le.member_id
         LEFT JOIN users r ON r.id = le.recorded_by
         WHERE le.id = ?`
      )
      .get(Number(insertRes.lastInsertRowid));

    res.status(201).json({ entry: created });
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
});