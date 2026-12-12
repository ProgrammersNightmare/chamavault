import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Landmark,
  LogOut,
  PlusCircle,
  CheckCircle2,
  XCircle,
  Search,
  RefreshCw,
  Users,
  Wallet,
  HandCoins,
  BookOpen,
  Download,
  UserPlus,
  Receipt,
  FolderPlus,
} from 'lucide-react';
import { treasuryApi } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type {
  ChamaWorkspace,
  LedgerEntry,
  LedgerEntryType,
  LoanRecord,
  TreasurySummary,
  UserProfile,
  UserRole,
} from '../types/treasury';
import { exportLedgerEntriesCsv, exportMembersStatementCsv } from '../utils/csvExport';

function formatKes(amount: number): string {
  return `KES ${amount.toLocaleString('en-KE')}`;
}

export function TreasuryDashboard() {
  const { user, chama, applySession, logout, refreshProfile } = useAuth();
  const [workspaces, setWorkspaces] = useState<ChamaWorkspace[]>([]);
  const [summary, setSummary] = useState<TreasurySummary | null>(null);
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [loans, setLoans] = useState<LoanRecord[]>([]);
  const [members, setMembers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [switchingWorkspace, setSwitchingWorkspace] = useState<boolean>(false);
  const [showCreateWorkspace, setShowCreateWorkspace] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [selectedLoanIdForHistory, setSelectedLoanIdForHistory] = useState<number | null>(null);

  const [newWsName, setNewWsName] = useState<string>('');
  const [newWsCode, setNewWsCode] = useState<string>('');
  const [newWsContribution, setNewWsContribution] = useState<string>('5000');
  const [newWsRate, setNewWsRate] = useState<string>('10');
  const [creatingWorkspace, setCreatingWorkspace] = useState<boolean>(false);

  const [entryTypeFilter, setEntryTypeFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [entryType, setEntryType] = useState<LedgerEntryType>('CONTRIBUTION');
  const [selectedMemberId, setSelectedMemberId] = useState<string>('');
  const [selectedLoanId, setSelectedLoanId] = useState<string>('');
  const [entryAmount, setEntryAmount] = useState<string>('');
  const [referenceCode, setReferenceCode] = useState<string>('');
  const [entryNotes, setEntryNotes] = useState<string>('');
  const [postingEntry, setPostingEntry] = useState<boolean>(false);

  const [loanPrincipal, setLoanPrincipal] = useState<string>('');
  const [loanPurpose, setLoanPurpose] = useState<string>('');
  const [loanApplicantId, setLoanApplicantId] = useState<string>('');
  const [submittingLoan, setSubmittingLoan] = useState<boolean>(false);

  const [newMemberName, setNewMemberName] = useState<string>('');
  const [newMemberEmail, setNewMemberEmail] = useState<string>('');
  const [newMemberPhone, setNewMemberPhone] = useState<string>('');
  const [newMemberPassword, setNewMemberPassword] = useState<string>('MemberPass123!');
  const [newMemberRole, setNewMemberRole] = useState<UserRole>('MEMBER');
  const [creatingMember, setCreatingMember] = useState<boolean>(false);

  const canManageTreasury = user?.role === 'TREASURER' || user?.role === 'CHAIR';
  const activeChamaCode = chama?.code || summary?.chama?.code || 'CHAMA';

  const loadDashboardData = useCallback(async () => {
    setLoading(true);
    try {
      const [workspacesRes, summaryRes, entriesRes, loansRes, membersRes] = await Promise.all([
        treasuryApi.getWorkspaces(),
        treasuryApi.getSummary(),
        treasuryApi.getEntries({ entry_type: entryTypeFilter, search: searchQuery }),
        treasuryApi.getLoans(),
        treasuryApi.getMembers(),
      ]);
      setWorkspaces(workspacesRes.workspaces);
      setSummary(summaryRes);
      setEntries(entriesRes.entries);
      setLoans(loansRes.loans);
      setMembers(membersRes.members);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load treasury data.',
      });
    } finally {
      setLoading(false);
    }
  }, [entryTypeFilter, searchQuery]);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData]);

  const handleSwitchWorkspace = async (nextChamaId: number) => {
    if (!nextChamaId || nextChamaId === chama?.id) return;
    setBanner(null);
    setSwitchingWorkspace(true);
    try {
      const session = await treasuryApi.switchWorkspace(nextChamaId);
      applySession(session.token, session.user, session.chama);
      setSelectedLoanIdForHistory(null);
      setSelectedLoanId('');
      setBanner({ type: 'success', text: `Switched active workspace to ${session.chama.name} (${session.chama.code}).` });
      await loadDashboardData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to switch Chama workspace.',
      });
    } finally {
      setSwitchingWorkspace(false);
    }
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setCreatingWorkspace(true);
    try {
      const res = await treasuryApi.createWorkspace({
        name: newWsName.trim(),
        code: newWsCode.trim().toUpperCase(),
        contribution_amount: Number(newWsContribution),
        interest_rate_percent: Number(newWsRate),
      });
      applySession(res.token, res.user, res.chama);
      setNewWsName('');
      setNewWsCode('');
      setNewWsContribution('5000');
      setNewWsRate('10');
      setShowCreateWorkspace(false);
      setSelectedLoanIdForHistory(null);
      setBanner({ type: 'success', text: `Created and switched to ${res.chama.name} (${res.chama.code}).` });
      await loadDashboardData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to create Chama workspace.',
      });
    } finally {
      setCreatingWorkspace(false);
    }
  };

  const approvedLoans = useMemo(() => loans.filter((l) => l.status === 'APPROVED'), [loans]);
  const activeMembers = useMemo(() => members.filter((m) => m.status === 'ACTIVE'), [members]);

  const inspectedLoan = useMemo(
    () => loans.find((l) => l.id === selectedLoanIdForHistory) || null,
    [loans, selectedLoanIdForHistory]
  );

  const inspectedLoanRepayments = useMemo(() => {
    if (!inspectedLoan) return [];
    return entries.filter(
      (e) => e.entry_type === 'LOAN_REPAYMENT' && e.loan_id === inspectedLoan.id
    );
  }, [entries, inspectedLoan]);

  const handleCreateLedgerEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setPostingEntry(true);

    try {
      const numericAmount = Number(entryAmount);
      if (!Number.isInteger(numericAmount) || numericAmount <= 0) {
        throw new Error('Enter a valid whole-number amount in KES.');
      }

      await treasuryApi.createEntry({
        member_id: selectedMemberId ? Number(selectedMemberId) : null,
        entry_type: entryType,
        amount: numericAmount,
        reference_code: referenceCode.trim(),
        notes: entryNotes.trim(),
        loan_id: entryType === 'LOAN_REPAYMENT' && selectedLoanId ? Number(selectedLoanId) : undefined,
      });

      setEntryAmount('');
      setReferenceCode('');
      setEntryNotes('');
      setSelectedLoanId('');
      setBanner({ type: 'success', text: 'Ledger entry posted and balances updated.' });
      await Promise.all([loadDashboardData(), refreshProfile()]);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to post ledger entry.',
      });
    } finally {
      setPostingEntry(false);
    }
  };

  const handleRequestLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSubmittingLoan(true);

    try {
      const principal = Number(loanPrincipal);
      if (!Number.isInteger(principal) || principal <= 0) {
        throw new Error('Enter a valid loan principal amount in KES.');
      }

      await treasuryApi.requestLoan({
        principal_amount: principal,
        purpose: loanPurpose.trim(),
        member_id: canManageTreasury && loanApplicantId ? Number(loanApplicantId) : undefined,
      });

      setLoanPrincipal('');
      setLoanPurpose('');
      setLoanApplicantId('');
      setBanner({ type: 'success', text: 'Loan request submitted for leadership review.' });
      await loadDashboardData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to submit loan request.',
      });
    } finally {
      setSubmittingLoan(false);
    }
  };

  const handleLoanDecision = async (loanId: number, decision: 'APPROVED' | 'REJECTED') => {
    setBanner(null);
    try {
      await treasuryApi.decideLoan(loanId, { decision });
      setBanner({
        type: 'success',
        text:
          decision === 'APPROVED'
            ? `Loan #${loanId} approved and principal disbursed to ledger.`
            : `Loan #${loanId} marked as REJECTED.`,
      });
      await loadDashboardData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Could not process loan decision.',
      });
    }
  };

  const handleCreateMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setCreatingMember(true);

    try {
      await treasuryApi.createMember({
        full_name: newMemberName.trim(),
        email: newMemberEmail.trim(),
        phone: newMemberPhone.trim(),
        password: newMemberPassword,
        role: newMemberRole,
      });

      setNewMemberName('');
      setNewMemberEmail('');
      setNewMemberPhone('');
      setNewMemberRole('MEMBER');
      setBanner({ type: 'success', text: 'New Chama member account enrolled.' });
      await loadDashboardData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to enroll member.',
      });
    } finally {
      setCreatingMember(false);
    }
  };

  const handleToggleMemberStatus = async (member: UserProfile) => {
    setBanner(null);
    const nextStatus = member.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      await treasuryApi.updateMemberStatus(member.id, nextStatus);
      setBanner({
        type: 'success',
        text: `${member.full_name} set to ${nextStatus}.`,
      });
      await loadDashboardData();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update member status.',
      });
    }
  };

  const rate = chama?.interest_rate_percent ?? summary?.chama?.interest_rate_percent ?? 10;
  const previewPrincipal = Number(loanPrincipal) || 0;
  const previewInterest = Math.round((previewPrincipal * rate) / 100);
  const previewTotal = previewPrincipal + previewInterest;

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      <header className="bg-white border-b border-slate-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-16 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded bg-[#1E293B] text-white flex items-center justify-center shrink-0">
              <Landmark className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold text-slate-900 truncate">
                  {chama?.name || 'ChamaVault Treasury'}
                </h1>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-slate-800">
                  {activeChamaCode}
                </span>
              </div>
              <p className="text-xs text-slate-600 truncate">
                {user?.full_name} · <span className="font-semibold text-[#C2410C]">{user?.role}</span> · My Contributions:{' '}
                <span className="font-semibold tabular-nums">{formatKes(user?.member_balance ?? 0)}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {workspaces.length > 0 && (
              <select
                aria-label="Active Chama Workspace"
                disabled={switchingWorkspace}
                value={chama?.id ?? ''}
                onChange={(e) => void handleSwitchWorkspace(Number(e.target.value))}
                className="px-2.5 py-1.5 text-xs font-semibold rounded border border-slate-300 bg-white text-slate-900 focus:outline-none focus:border-[#C2410C]"
              >
                {workspaces.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.code} — {ws.name} ({ws.role})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setShowCreateWorkspace((prev) => !prev)}
              className="px-3 py-1.5 text-xs font-semibold rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 flex items-center gap-1.5"
            >
              <FolderPlus className="w-3.5 h-3.5 text-[#C2410C]" />
              <span>New Chama</span>
            </button>

            <button
              type="button"
              onClick={() => void loadDashboardData()}
              className="px-3 py-1.5 text-xs font-semibold rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Sync</span>
            </button>

            <button
              type="button"
              onClick={logout}
              className="px-3 py-1.5 text-xs font-semibold rounded bg-[#1E293B] hover:bg-slate-900 text-white flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {showCreateWorkspace && (
          <section className="bg-white border border-slate-300 rounded-md p-5 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-900">Launch New Chama Workspace</h2>
              <button
                type="button"
                onClick={() => setShowCreateWorkspace(false)}
                className="text-xs font-semibold text-slate-600 underline"
              >
                Cancel
              </button>
            </div>
            <form onSubmit={handleCreateWorkspace} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <input
                type="text"
                required
                value={newWsName}
                onChange={(e) => setNewWsName(e.target.value)}
                placeholder="Chama Name (e.g. Maua Farmers Sacco)"
                className="px-3 py-2 text-xs border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#C2410C]"
              />
              <input
                type="text"
                required
                value={newWsCode}
                onChange={(e) => setNewWsCode(e.target.value)}
                placeholder="Code (e.g. MUA-03)"
                className="px-3 py-2 text-xs border border-slate-300 rounded bg-white text-slate-900 uppercase focus:outline-none focus:border-[#C2410C]"
              />
              <input
                type="number"
                min={100}
                step={100}
                required
                value={newWsContribution}
                onChange={(e) => setNewWsContribution(e.target.value)}
                placeholder="Contribution (KES)"
                className="px-3 py-2 text-xs border border-slate-300 rounded bg-white text-slate-900 tabular-nums focus:outline-none focus:border-[#C2410C]"
              />
              <input
                type="number"
                min={0}
                max={100}
                step={0.5}
                required
                value={newWsRate}
                onChange={(e) => setNewWsRate(e.target.value)}
                placeholder="Loan Interest (%)"
                className="px-3 py-2 text-xs border border-slate-300 rounded bg-white text-slate-900 tabular-nums focus:outline-none focus:border-[#C2410C]"
              />
              <button
                type="submit"
                disabled={creatingWorkspace}
                className="px-4 py-2 rounded bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-60 text-white text-xs font-semibold"
              >
                {creatingWorkspace ? 'Creating...' : 'Create & Switch'}
              </button>
            </form>
          </section>
        )}

        {banner && (
          <div
            className={`p-3.5 rounded border text-xs font-semibold flex items-center justify-between ${
              banner.type === 'success'
                ? 'bg-[#fff7ed] border-[#C2410C] text-[#9a3412]'
                : 'bg-red-50 border-red-300 text-red-800'
            }`}
          >
            <span>{banner.text}</span>
            <button type="button" onClick={() => setBanner(null)} className="underline ml-4">
              Dismiss
            </button>
          </div>
        )}

        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-slate-300 rounded-md p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>Net Treasury Cash</span>
              <Wallet className="w-4 h-4 text-[#C2410C]" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
              {formatKes(summary?.net_treasury_cash ?? 0)}
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              Contributions: {formatKes(summary?.total_contributions ?? 0)}
            </p>
          </div>

          <div className="bg-white border border-slate-300 rounded-md p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>Active Loan Receivables</span>
              <HandCoins className="w-4 h-4 text-[#1E293B]" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
              {formatKes(summary?.active_loan_receivables ?? 0)}
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              Repaid to date: {formatKes(summary?.total_repaid ?? 0)}
            </p>
          </div>

          <div className="bg-white border border-slate-300 rounded-md p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>Pending Loan Requests</span>
              <BookOpen className="w-4 h-4 text-[#1E293B]" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
              {summary?.pending_loans_count ?? 0}
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              Interest rate: {rate}% flat
            </p>
          </div>

          <div className="bg-white border border-slate-300 rounded-md p-4">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>Active Members</span>
              <Users className="w-4 h-4 text-[#1E293B]" />
            </div>
            <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
              {summary?.member_count ?? 0}
            </div>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              Target contribution: {formatKes(chama?.contribution_amount ?? 5000)}
            </p>
          </div>
        </section>

        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-300 rounded-md p-5">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
              <PlusCircle className="w-4 h-4 text-[#C2410C]" />
              <h2 className="text-sm font-bold text-slate-900">Record Treasury Ledger Entry</h2>
            </div>

            {canManageTreasury ? (
              <form onSubmit={handleCreateLedgerEntry} className="mt-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Entry Type</label>
                    <select
                      value={entryType}
                      onChange={(e) => setEntryType(e.target.value as LedgerEntryType)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#C2410C]"
                    >
                      <option value="CONTRIBUTION">Contribution (Inflow)</option>
                      <option value="LOAN_REPAYMENT">Loan Repayment (Inflow)</option>
                      <option value="PENALTY">Late Penalty (Inflow)</option>
                      <option value="EXPENSE">Chama Expense (Outflow)</option>
                      <option value="LOAN_DISBURSEMENT">Loan Disbursement (Outflow)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Member (Optional for Expense)</label>
                    <select
                      value={selectedMemberId}
                      onChange={(e) => setSelectedMemberId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#C2410C]"
                    >
                      <option value="">-- Chama General / None --</option>
                      {members.map((m) => (
                        <option key={m.id} value={String(m.id)}>
                          {m.full_name} ({m.role})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {entryType === 'LOAN_REPAYMENT' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Active Approved Loan</label>
                    <select
                      required
                      value={selectedLoanId}
                      onChange={(e) => setSelectedLoanId(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#C2410C]"
                    >
                      <option value="">Select loan to credit repayment...</option>
                      {approvedLoans.map((ln) => {
                        const bal = ln.total_repayable - ln.amount_repaid;
                        return (
                          <option key={ln.id} value={String(ln.id)}>
                            Loan #{ln.id} — {ln.member_name} (Balance: {formatKes(bal)})
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Amount (KES)</label>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      required
                      value={entryAmount}
                      onChange={(e) => setEntryAmount(e.target.value)}
                      placeholder="5000"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white text-slate-900 tabular-nums focus:outline-none focus:border-[#C2410C]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Reference / M-Pesa Code</label>
                    <input
                      type="text"
                      required
                      value={referenceCode}
                      onChange={(e) => setReferenceCode(e.target.value)}
                      placeholder="MPESA-TK92817L"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white text-slate-900 uppercase focus:outline-none focus:border-[#C2410C]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                  <input
                    type="text"
                    value={entryNotes}
                    onChange={(e) => setEntryNotes(e.target.value)}
                    placeholder="December monthly contribution"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#C2410C]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={postingEntry}
                  className="w-full py-2 px-4 rounded bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {postingEntry ? 'Posting Entry...' : 'Commit Entry to Ledger'}
                </button>
              </form>
            ) : (
              <div className="mt-4 p-4 rounded bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-2">
                <p className="font-semibold text-slate-900">Treasurer &amp; Chair Segregation of Duties</p>
                <p>
                  Only accounts with the <span className="font-semibold">TREASURER</span> or{' '}
                  <span className="font-semibold">CHAIR</span> role can write directly to the treasury ledger. Your
                  member account has full read transparency across contributions, disbursements, and loan balances.
                </p>
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-300 rounded-md p-5">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
              <HandCoins className="w-4 h-4 text-[#C2410C]" />
              <h2 className="text-sm font-bold text-slate-900">Request a Chama Loan</h2>
            </div>

            <form onSubmit={handleRequestLoan} className="mt-4 space-y-3">
              {canManageTreasury && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Applicant Member</label>
                  <select
                    value={loanApplicantId}
                    onChange={(e) => setLoanApplicantId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#C2410C]"
                  >
                    <option value="">Myself ({user?.full_name})</option>
                    {activeMembers.map((m) => (
                      <option key={m.id} value={String(m.id)}>
                        {m.full_name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Principal Amount (KES)</label>
                <input
                  type="number"
                  min={100}
                  step={100}
                  required
                  value={loanPrincipal}
                  onChange={(e) => setLoanPrincipal(e.target.value)}
                  placeholder="10000"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white text-slate-900 tabular-nums focus:outline-none focus:border-[#C2410C]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Purpose</label>
                <input
                  type="text"
                  required
                  value={loanPurpose}
                  onChange={(e) => setLoanPurpose(e.target.value)}
                  placeholder="School fees or farm input restock"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#C2410C]"
                />
              </div>

              <div className="p-3 rounded bg-slate-50 border border-slate-200 text-xs flex flex-wrap items-center justify-between gap-2 tabular-nums">
                <span className="text-slate-600">
                  Interest ({rate}%): <strong className="text-slate-900">{formatKes(previewInterest)}</strong>
                </span>
                <span className="text-slate-600">
                  Total Repayable: <strong className="text-[#C2410C]">{formatKes(previewTotal)}</strong>
                </span>
              </div>

              <button
                type="submit"
                disabled={submittingLoan}
                className="w-full py-2 px-4 rounded bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-60 text-white text-sm font-semibold"
              >
                {submittingLoan ? 'Submitting Request...' : 'Submit Loan Request'}
              </button>
            </form>
          </div>
        </section>

        <section className="bg-white border border-slate-300 rounded-md p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200">
            <h2 className="text-sm font-bold text-slate-900">Loan Facilities &amp; Approvals</h2>
            <span className="text-xs text-slate-600 tabular-nums">{loans.length} records</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-300 bg-slate-50 text-slate-700 font-semibold">
                  <th className="py-2.5 px-3">ID</th>
                  <th className="py-2.5 px-3">Member</th>
                  <th className="py-2.5 px-3">Purpose</th>
                  <th className="py-2.5 px-3 text-right">Principal</th>
                  <th className="py-2.5 px-3 text-right">Total Repayable</th>
                  <th className="py-2.5 px-3 text-right">Repaid</th>
                  <th className="py-2.5 px-3 text-right">Balance</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">History</th>
                  {canManageTreasury && <th className="py-2.5 px-3 text-right">Decision</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 tabular-nums">
                {loans.map((loan) => {
                  const balance = Math.max(0, loan.total_repayable - loan.amount_repaid);
                  const isSelected = selectedLoanIdForHistory === loan.id;
                  return (
                    <tr key={loan.id} className={isSelected ? 'bg-[#fff7ed]' : 'hover:bg-slate-50'}>
                      <td className="py-2.5 px-3 font-semibold">#{loan.id}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-900">{loan.member_name}</td>
                      <td className="py-2.5 px-3 text-slate-600">{loan.purpose}</td>
                      <td className="py-2.5 px-3 text-right">{formatKes(loan.principal_amount)}</td>
                      <td className="py-2.5 px-3 text-right">{formatKes(loan.total_repayable)}</td>
                      <td className="py-2.5 px-3 text-right text-emerald-700 font-semibold">
                        {formatKes(loan.amount_repaid)}
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold">{formatKes(balance)}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold border ${
                            loan.status === 'APPROVED'
                              ? 'bg-[#fff7ed] border-[#C2410C] text-[#9a3412]'
                              : loan.status === 'CLEARED'
                                ? 'bg-slate-100 border-slate-400 text-slate-800'
                                : loan.status === 'REJECTED'
                                  ? 'bg-red-50 border-red-300 text-red-800'
                                  : 'bg-amber-50 border-amber-300 text-amber-900'
                          }`}
                        >
                          {loan.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => setSelectedLoanIdForHistory(isSelected ? null : loan.id)}
                          className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold inline-flex items-center gap-1"
                        >
                          <Receipt className="w-3 h-3 text-[#C2410C]" />
                          <span>{isSelected ? 'Hide' : 'Repayments'}</span>
                        </button>
                      </td>
                      {canManageTreasury && (
                        <td className="py-2.5 px-3 text-right">
                          {loan.status === 'PENDING' ? (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void handleLoanDecision(loan.id, 'APPROVED')}
                                className="px-2 py-1 rounded bg-[#C2410C] hover:bg-[#9A3412] text-white font-semibold inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleLoanDecision(loan.id, 'REJECTED')}
                                className="px-2 py-1 rounded border border-red-300 bg-red-50 hover:bg-red-100 text-red-800 font-semibold inline-flex items-center gap-1"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
                {loans.length === 0 && (
                  <tr>
                    <td colSpan={canManageTreasury ? 10 : 9} className="py-6 text-center text-slate-500">
                      No loan records found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {inspectedLoan && (() => {
            const remainingBalance = Math.max(0, inspectedLoan.total_repayable - inspectedLoan.amount_repaid);
            const threeMonthInstallment = remainingBalance > 0 ? Math.ceil(remainingBalance / 3) : 0;
            const sixMonthInstallment = remainingBalance > 0 ? Math.ceil(remainingBalance / 6) : 0;

            return (
              <div className="p-4 rounded bg-slate-50 border border-slate-300 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900">
                      Loan #{inspectedLoan.id} Repayment Log — {inspectedLoan.member_name}
                    </h3>
                    <p className="text-[11px] text-slate-600 tabular-nums">
                      Remaining Balance: <strong className="text-slate-900">{formatKes(remainingBalance)}</strong> ·
                      Illustrative Split: <strong>{formatKes(threeMonthInstallment)}/mo</strong> (3 mos) or{' '}
                      <strong>{formatKes(sixMonthInstallment)}/mo</strong> (6 mos)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedLoanIdForHistory(null)}
                    className="text-xs font-semibold text-slate-700 underline"
                  >
                    Close
                  </button>
                </div>

                {inspectedLoanRepayments.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs bg-white border border-slate-200">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-100 text-slate-700 font-semibold">
                          <th className="py-2 px-3">Ref Code</th>
                          <th className="py-2 px-3">Notes</th>
                          <th className="py-2 px-3">Recorded By</th>
                          <th className="py-2 px-3 text-right">Amount Repaid</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 tabular-nums">
                        {inspectedLoanRepayments.map((rp) => (
                          <tr key={rp.id}>
                            <td className="py-2 px-3 font-mono font-semibold">{rp.reference_code}</td>
                            <td className="py-2 px-3 text-slate-600">{rp.notes || '—'}</td>
                            <td className="py-2 px-3 text-slate-600">{rp.recorded_by_name || 'System'}</td>
                            <td className="py-2 px-3 text-right font-bold text-emerald-700">
                              +{formatKes(rp.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">No repayment entries recorded for Loan #{inspectedLoan.id} yet.</p>
                )}
              </div>
            );
          })()}
        </section>

        <section className="bg-white border border-slate-300 rounded-md p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <h2 className="text-sm font-bold text-slate-900">Treasury Ledger Entries</h2>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search ref, member, note..."
                  className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#C2410C]"
                />
              </div>

              <select
                value={entryTypeFilter}
                onChange={(e) => setEntryTypeFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900 font-medium focus:outline-none focus:border-[#C2410C]"
              >
                <option value="ALL">All Types</option>
                <option value="CONTRIBUTION">Contributions</option>
                <option value="LOAN_DISBURSEMENT">Disbursements</option>
                <option value="LOAN_REPAYMENT">Repayments</option>
                <option value="PENALTY">Penalties</option>
                <option value="EXPENSE">Expenses</option>
              </select>

              <button
                type="button"
                onClick={() => exportLedgerEntriesCsv(entries, activeChamaCode)}
                disabled={entries.length === 0}
                className="px-3 py-1.5 text-xs font-semibold rounded bg-[#1E293B] hover:bg-slate-900 disabled:opacity-50 text-white inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto mt-3">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-300 bg-slate-50 text-slate-700 font-semibold">
                  <th className="py-2.5 px-3">Ref Code</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Member</th>
                  <th className="py-2.5 px-3">Notes</th>
                  <th className="py-2.5 px-3">Recorded By</th>
                  <th className="py-2.5 px-3 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 tabular-nums">
                {entries.map((entry) => {
                  const isInflow = entry.direction === 'INFLOW';
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-900">{entry.reference_code}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-[11px] font-semibold text-slate-800">
                          {entry.entry_type}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-slate-800">{entry.member_name || 'Chama Pool'}</td>
                      <td className="py-2.5 px-3 text-slate-600">{entry.notes || '—'}</td>
                      <td className="py-2.5 px-3 text-slate-600">{entry.recorded_by_name || 'System'}</td>
                      <td
                        className={`py-2.5 px-3 text-right font-bold ${
                          isInflow ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {isInflow ? '+' : '-'}
                        {formatKes(entry.amount)}
                      </td>
                    </tr>
                  );
                })}
                {entries.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">
                      No ledger entries match the current filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="bg-white border border-slate-300 rounded-md p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 gap-3">
            <h2 className="text-sm font-bold text-slate-900">Chama Members &amp; Contribution Balances</h2>
            <div className="flex items-center gap-3">
              <span className="text-xs text-slate-600 tabular-nums">{members.length} members</span>
              <button
                type="button"
                onClick={() => exportMembersStatementCsv(members, loans, activeChamaCode)}
                disabled={members.length === 0}
                className="px-3 py-1.5 text-xs font-semibold rounded bg-[#1E293B] hover:bg-slate-900 disabled:opacity-50 text-white inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {canManageTreasury && (
            <form onSubmit={handleCreateMember} className="p-4 rounded bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <UserPlus className="w-4 h-4 text-[#C2410C]" />
                <span>Enroll New Member</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <input
                  type="text"
                  required
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  placeholder="Full Name"
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#C2410C]"
                />
                <input
                  type="email"
                  required
                  value={newMemberEmail}
                  onChange={(e) => setNewMemberEmail(e.target.value)}
                  placeholder="member@chamavault.local"
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#C2410C]"
                />
                <input
                  type="text"
                  required
                  value={newMemberPhone}
                  onChange={(e) => setNewMemberPhone(e.target.value)}
                  placeholder="+254712000199"
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#C2410C]"
                />
                <input
                  type="password"
                  minLength={8}
                  required
                  value={newMemberPassword}
                  onChange={(e) => setNewMemberPassword(e.target.value)}
                  placeholder="Password (min 8 chars)"
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#C2410C]"
                />
                <select
                  value={newMemberRole}
                  onChange={(e) => setNewMemberRole(e.target.value as UserRole)}
                  className="px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900 font-medium focus:outline-none focus:border-[#C2410C]"
                >
                  <option value="MEMBER">MEMBER</option>
                  <option value="TREASURER">TREASURER</option>
                  <option value="CHAIR">CHAIR</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={creatingMember}
                className="px-4 py-1.5 rounded bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-60 text-white text-xs font-semibold"
              >
                {creatingMember ? 'Enrolling...' : 'Add Member to Chama'}
              </button>
            </form>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-300 bg-slate-50 text-slate-700 font-semibold">
                  <th className="py-2.5 px-3">Name</th>
                  <th className="py-2.5 px-3">Role</th>
                  <th className="py-2.5 px-3">Phone</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Cumulative Contributions</th>
                  {canManageTreasury && <th className="py-2.5 px-3 text-right">Governance</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 tabular-nums">
                {members.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{m.full_name}</td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-300 text-[11px] font-semibold">
                        {m.role}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{m.phone}</td>
                    <td className="py-2.5 px-3 text-slate-700">{m.status}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-slate-900">{formatKes(m.member_balance)}</td>
                    {canManageTreasury && (
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          disabled={m.id === user?.id && m.status === 'ACTIVE'}
                          onClick={() => void handleToggleMemberStatus(m)}
                          className={`px-2.5 py-1 rounded border text-[11px] font-semibold disabled:opacity-40 ${
                            m.status === 'ACTIVE'
                              ? 'border-red-300 bg-red-50 hover:bg-red-100 text-red-800'
                              : 'border-[#C2410C] bg-[#fff7ed] hover:bg-orange-100 text-[#9a3412]'
                          }`}
                        >
                          {m.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}