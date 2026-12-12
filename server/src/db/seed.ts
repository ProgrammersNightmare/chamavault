import bcrypt from 'bcryptjs';
import { db } from './database.js';

export function seedDatabase(): void {
  const existingChama = db.prepare('SELECT id FROM chamas WHERE code = ?').get('MRL-01') as { id: number } | undefined;

  if (existingChama) {
    return;
  }

  db.exec('BEGIN');
  try {
    const chamaInsert = db.prepare(`
      INSERT INTO chamas (name, code, contribution_amount, interest_rate_percent)
      VALUES (?, ?, ?, ?)
    `);
    const chamaOneId = Number(
      chamaInsert.run('Meru Ridge Investment Chama', 'MRL-01', 5000, 10.0).lastInsertRowid
    );
    const chamaTwoId = Number(
      chamaInsert.run('Igembe Dairy & Sacco Guild', 'IGB-02', 3000, 8.0).lastInsertRowid
    );

    const passwordHash = bcrypt.hashSync('ChamaPass123!', 10);

    const insertUser = db.prepare(`
      INSERT INTO users (chama_id, full_name, email, phone, password_hash, role, member_balance, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE')
    `);

    const insertMembership = db.prepare(`
      INSERT INTO chama_memberships (user_id, chama_id, role, member_balance, status)
      VALUES (?, ?, ?, ?, 'ACTIVE')
    `);

    const chairId = Number(
      insertUser.run(chamaOneId, 'Grace Muthoni', 'chair@chamavault.local', '+254712000101', passwordHash, 'CHAIR', 25000).lastInsertRowid
    );
    const treasurerId = Number(
      insertUser.run(chamaOneId, 'Peter Kamau', 'treasurer@chamavault.local', '+254712000102', passwordHash, 'TREASURER', 30000).lastInsertRowid
    );
    const memberOneId = Number(
      insertUser.run(chamaOneId, 'Amina Hassan', 'amina@chamavault.local', '+254712000103', passwordHash, 'MEMBER', 20000).lastInsertRowid
    );
    const memberTwoId = Number(
      insertUser.run(chamaOneId, 'David Mwangi', 'david@chamavault.local', '+254712000104', passwordHash, 'MEMBER', 15000).lastInsertRowid
    );

    insertMembership.run(chairId, chamaOneId, 'CHAIR', 25000);
    insertMembership.run(treasurerId, chamaOneId, 'TREASURER', 30000);
    insertMembership.run(memberOneId, chamaOneId, 'MEMBER', 20000);
    insertMembership.run(memberTwoId, chamaOneId, 'MEMBER', 15000);

    // Multi-chama memberships for second workspace (IGB-02)
    insertMembership.run(chairId, chamaTwoId, 'CHAIR', 12000);
    insertMembership.run(treasurerId, chamaTwoId, 'TREASURER', 9000);
    insertMembership.run(memberOneId, chamaTwoId, 'MEMBER', 6000);

    const insertLedger = db.prepare(`
      INSERT INTO ledger_entries (chama_id, member_id, loan_id, recorded_by, entry_type, direction, amount, reference_code, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertLedger.run(chamaOneId, chairId, null, treasurerId, 'CONTRIBUTION', 'INFLOW', 25000, 'MPESA-Q1-881', 'Initial & Q1 contributions');
    insertLedger.run(chamaOneId, treasurerId, null, treasurerId, 'CONTRIBUTION', 'INFLOW', 30000, 'MPESA-Q1-882', 'Initial & Q1 contributions');
    insertLedger.run(chamaOneId, memberOneId, null, treasurerId, 'CONTRIBUTION', 'INFLOW', 20000, 'MPESA-Q1-883', 'Initial & Q1 contributions');
    insertLedger.run(chamaOneId, memberTwoId, null, treasurerId, 'CONTRIBUTION', 'INFLOW', 15000, 'MPESA-Q1-884', 'Initial & Q1 contributions');

    insertLedger.run(chamaTwoId, chairId, null, treasurerId, 'CONTRIBUTION', 'INFLOW', 12000, 'MPESA-IGB-101', 'Guild opening contribution');
    insertLedger.run(chamaTwoId, treasurerId, null, treasurerId, 'CONTRIBUTION', 'INFLOW', 9000, 'MPESA-IGB-102', 'Guild opening contribution');
    insertLedger.run(chamaTwoId, memberOneId, null, treasurerId, 'CONTRIBUTION', 'INFLOW', 6000, 'MPESA-IGB-103', 'Guild opening contribution');

    const insertLoan = db.prepare(`
      INSERT INTO loans (chama_id, member_id, principal_amount, interest_amount, total_repayable, amount_repaid, status, purpose, approved_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const loanIdOne = Number(
      insertLoan.run(chamaOneId, memberOneId, 15000, 1500, 16500, 5000, 'APPROVED', 'Dairy feed & mineral restock', chairId).lastInsertRowid
    );
    insertLoan.run(chamaOneId, memberTwoId, 10000, 1000, 11000, 0, 'PENDING', 'Short-term working capital', null);
    insertLoan.run(chamaTwoId, memberOneId, 6000, 480, 6480, 0, 'PENDING', 'Milk chiller spare parts', null);

    insertLedger.run(chamaOneId, memberOneId, loanIdOne, treasurerId, 'LOAN_DISBURSEMENT', 'OUTFLOW', 15000, 'TXN-LN-401', 'Disbursed approved loan #1');
    insertLedger.run(chamaOneId, memberOneId, loanIdOne, treasurerId, 'LOAN_REPAYMENT', 'INFLOW', 5000, 'MPESA-RP-901', 'First installment repayment on loan #1');

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}