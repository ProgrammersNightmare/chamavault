import type { ChamaInfo, LedgerEntry, LoanRecord, TreasurySummary, UserProfile, UserRole } from '../types/treasury';

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const TOKEN_KEY = 'chamavault_jwt_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Request failed (${response.status})`);
  }

  return data as T;
}

export const authApi = {
  login(email: string, password: string) {
    return apiRequest<{ token: string; user: UserProfile; chama: ChamaInfo }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },
  register(payload: { full_name: string; email: string; phone: string; password: string }) {
    return apiRequest<{ token: string; user: UserProfile; chama: ChamaInfo }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  me() {
    return apiRequest<{ user: UserProfile; chama: ChamaInfo }>('/auth/me');
  },
};

export const treasuryApi = {
  getSummary() {
    return apiRequest<TreasurySummary>('/ledger/summary');
  },
  getEntries(params?: { entry_type?: string; search?: string }) {
    const query = new URLSearchParams();
    if (params?.entry_type && params.entry_type !== 'ALL') {
      query.set('entry_type', params.entry_type);
    }
    if (params?.search?.trim()) {
      query.set('search', params.search.trim());
    }
    const qs = query.toString();
    return apiRequest<{ entries: LedgerEntry[] }>(`/ledger/entries${qs ? `?${qs}` : ''}`);
  },
  createEntry(payload: {
    member_id?: number | null;
    entry_type: 'CONTRIBUTION' | 'LOAN_DISBURSEMENT' | 'LOAN_REPAYMENT' | 'PENALTY' | 'EXPENSE';
    amount: number;
    reference_code: string;
    notes?: string;
    loan_id?: number;
  }) {
    return apiRequest<{ entry: LedgerEntry }>('/ledger/entries', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getMembers() {
    return apiRequest<{ members: UserProfile[] }>('/members');
  },
  createMember(payload: {
    full_name: string;
    email: string;
    phone: string;
    password: string;
    role?: UserRole;
  }) {
    return apiRequest<{ member: UserProfile }>('/members', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateMemberStatus(memberId: number, status: 'ACTIVE' | 'SUSPENDED') {
    return apiRequest<{ member: UserProfile }>(`/members/${memberId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
  getLoans() {
    return apiRequest<{ loans: LoanRecord[] }>('/loans');
  },
  requestLoan(payload: { principal_amount: number; purpose: string; member_id?: number }) {
    return apiRequest<{ loan: LoanRecord }>('/loans', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  decideLoan(loanId: number, payload: { decision: 'APPROVED' | 'REJECTED'; reference_code?: string }) {
    return apiRequest<{ loan: LoanRecord }>(`/loans/${loanId}/decision`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
};