import type {
  ChamaInfo,
  ChamaWorkspace,
  LedgerEntry,
  LedgerEntryType,
  LoanRecord,
  TreasurySummary,
  UserProfile,
  UserRole,
} from '../types/treasury';

const TOKEN_KEY = 'chamavault_token';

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

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`/api${path}`, {
    ...init,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }

  return data as T;
}

export interface AuthResponse {
  token: string;
  user: UserProfile;
  chama: ChamaInfo;
}

export const authApi = {
  login(email: string, password: string): Promise<AuthResponse> {
    return apiRequest<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },
  register(payload: {
    full_name: string;
    email: string;
    phone: string;
    password: string;
    chama_code?: string;
  }): Promise<AuthResponse> {
    return apiRequest<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  me(): Promise<{ user: UserProfile; chama: ChamaInfo }> {
    return apiRequest<{ user: UserProfile; chama: ChamaInfo }>('/auth/me');
  },
};

export const treasuryApi = {
  getWorkspaces(): Promise<{ workspaces: ChamaWorkspace[] }> {
    return apiRequest<{ workspaces: ChamaWorkspace[] }>('/chamas/workspaces');
  },
  switchWorkspace(chamaId: number): Promise<AuthResponse> {
    return apiRequest<AuthResponse>('/chamas/switch', {
      method: 'POST',
      body: JSON.stringify({ chama_id: chamaId }),
    });
  },
  createWorkspace(payload: {
    name: string;
    code: string;
    contribution_amount: number;
    interest_rate_percent: number;
  }): Promise<AuthResponse> {
    return apiRequest<AuthResponse>('/chamas', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getSummary(): Promise<TreasurySummary> {
    return apiRequest<TreasurySummary>('/ledger/summary');
  },
  getEntries(params?: { entry_type?: string; search?: string }): Promise<{ entries: LedgerEntry[] }> {
    const query = new URLSearchParams();
    if (params?.entry_type && params.entry_type !== 'ALL') {
      query.set('entry_type', params.entry_type);
    }
    if (params?.search && params.search.trim()) {
      query.set('search', params.search.trim());
    }
    const qs = query.toString();
    return apiRequest<{ entries: LedgerEntry[] }>(`/ledger/entries${qs ? `?${qs}` : ''}`);
  },
  createEntry(payload: {
    member_id?: number | null;
    entry_type: LedgerEntryType;
    amount: number;
    reference_code: string;
    notes?: string;
    loan_id?: number;
  }): Promise<{ entry: LedgerEntry }> {
    return apiRequest<{ entry: LedgerEntry }>('/ledger/entries', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  getLoans(): Promise<{ loans: LoanRecord[] }> {
    return apiRequest<{ loans: LoanRecord[] }>('/loans');
  },
  requestLoan(payload: {
    principal_amount: number;
    purpose: string;
    member_id?: number;
  }): Promise<{ loan: LoanRecord }> {
    return apiRequest<{ loan: LoanRecord }>('/loans', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  decideLoan(loanId: number, payload: { decision: 'APPROVED' | 'REJECTED' }): Promise<{ loan: LoanRecord }> {
    return apiRequest<{ loan: LoanRecord }>(`/loans/${loanId}/decision`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
  getMembers(): Promise<{ members: UserProfile[] }> {
    return apiRequest<{ members: UserProfile[] }>('/members');
  },
  createMember(payload: {
    full_name: string;
    email: string;
    phone: string;
    password: string;
    role: UserRole;
  }): Promise<{ member: UserProfile }> {
    return apiRequest<{ member: UserProfile }>('/members', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  updateMemberStatus(memberId: number, status: 'ACTIVE' | 'SUSPENDED'): Promise<{ member: UserProfile }> {
    return apiRequest<{ member: UserProfile }>(`/members/${memberId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },
};