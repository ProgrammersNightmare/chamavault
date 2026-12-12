export type UserRole = 'CHAIR' | 'TREASURER' | 'MEMBER';

export interface ChamaInfo {
  id: number;
  name: string;
  code: string;
  contribution_amount: number;
  interest_rate_percent: number;
}

export interface ChamaWorkspace extends ChamaInfo {
  role: UserRole;
  member_balance: number;
  status: 'ACTIVE' | 'SUSPENDED';
}

export interface UserProfile {
  id: number;
  chama_id: number;
  full_name: string;
  email: string;
  phone: string;
  role: UserRole;
  member_balance: number;
  status: 'ACTIVE' | 'SUSPENDED';
  created_at?: string;
}

export interface TreasurySummary {
  chama: ChamaInfo;
  member_count: number;
  total_contributions: number;
  total_penalties: number;
  total_expenses: number;
  total_disbursed: number;
  total_repaid: number;
  net_treasury_cash: number;
  pending_loans_count: number;
  active_loan_receivables: number;
}

export type LedgerEntryType =
  | 'CONTRIBUTION'
  | 'LOAN_DISBURSEMENT'
  | 'LOAN_REPAYMENT'
  | 'PENALTY'
  | 'EXPENSE';

export interface LedgerEntry {
  id: number;
  chama_id: number;
  member_id: number | null;
  loan_id?: number | null;
  recorded_by: number;
  entry_type: LedgerEntryType;
  direction: 'INFLOW' | 'OUTFLOW';
  amount: number;
  reference_code: string;
  notes: string;
  created_at: string;
  member_name: string | null;
  recorded_by_name: string | null;
}

export type LoanStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CLEARED';

export interface LoanRecord {
  id: number;
  chama_id: number;
  member_id: number;
  principal_amount: number;
  interest_amount: number;
  total_repayable: number;
  amount_repaid: number;
  status: LoanStatus;
  purpose: string;
  approved_by: number | null;
  created_at: string;
  updated_at: string;
  member_name: string;
  member_phone: string;
  approved_by_name?: string | null;
}