import type { LedgerEntry, LoanRecord, UserProfile } from '../types/treasury';

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

function triggerCsvDownload(filename: string, headers: string[], rows: (string | number | null | undefined)[][]): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportLedgerEntriesCsv(entries: LedgerEntry[], chamaCode: string): void {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const headers = [
    'Entry ID',
    'Date (UTC)',
    'Reference Code',
    'Entry Type',
    'Direction',
    'Member',
    'Recorded By',
    'Amount (KES)',
    'Signed Amount (KES)',
    'Notes',
  ];

  const rows = entries.map((e) => {
    const signedAmount = e.direction === 'INFLOW' ? e.amount : -e.amount;
    return [
      e.id,
      e.created_at,
      e.reference_code,
      e.entry_type,
      e.direction,
      e.member_name || 'Chama Pool',
      e.recorded_by_name || 'System',
      e.amount,
      signedAmount,
      e.notes,
    ];
  });

  triggerCsvDownload(`${chamaCode.toLowerCase()}-ledger-${dateStamp}.csv`, headers, rows);
}

export function exportMembersStatementCsv(
  members: UserProfile[],
  loans: LoanRecord[],
  chamaCode: string
): void {
  const dateStamp = new Date().toISOString().slice(0, 10);
  const headers = [
    'Member ID',
    'Full Name',
    'Role',
    'Phone',
    'Email',
    'Status',
    'Cumulative Contributions (KES)',
    'Active Loan Balance (KES)',
    'Total Repaid Loans (KES)',
  ];

  const rows = members.map((m) => {
    const memberLoans = loans.filter((l) => l.member_id === m.id);
    const activeBalance = memberLoans
      .filter((l) => l.status === 'APPROVED')
      .reduce((sum, l) => sum + Math.max(0, l.total_repayable - l.amount_repaid), 0);
    const totalRepaid = memberLoans.reduce((sum, l) => sum + l.amount_repaid, 0);

    return [
      m.id,
      m.full_name,
      m.role,
      m.phone,
      m.email,
      m.status,
      m.member_balance,
      activeBalance,
      totalRepaid,
    ];
  });

  triggerCsvDownload(`${chamaCode.toLowerCase()}-member-balances-${dateStamp}.csv`, headers, rows);
}