import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Download,
  FileText,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { apiDownloadFile, apiRequest } from '../api.ts';
import { CategorySpendChart, MonthlyCashflowChart } from './Charts.tsx';
import { LedgerModal } from './LedgerModal.tsx';
import {
  formatMoney,
  type AccountType,
  type AnalyticsSummary,
  type BankAccount,
  type Beneficiary,
  type LedgerEntry,
  type SessionUser,
  type Transaction,
} from '../types.ts';

export type CustomerTab = 'overview' | 'move-money' | 'transactions' | 'profile';

interface CustomerWorkspaceProps {
  user: SessionUser;
  activeTab: CustomerTab;
  onChangeTab: (tab: CustomerTab) => void;
  onUserUpdated: (user: SessionUser) => void;
  darkMode: boolean;
}

const EXPENSE_CATEGORIES = [
  'Groceries',
  'Dining',
  'Housing',
  'Utilities',
  'Travel',
  'Software & Cloud',
  'Equipment',
  'Peer Transfer',
  'Savings Transfer',
  'Payroll',
  'Other',
];

export function CustomerWorkspace({
  user,
  activeTab,
  onChangeTab,
  onUserUpdated,
  darkMode,
}: CustomerWorkspaceProps) {
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [accountFilter, setAccountFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Ledger modal
  const [inspectTx, setInspectTx] = useState<Transaction | null>(null);
  const [inspectEntries, setInspectEntries] = useState<LedgerEntry[]>([]);
  const [inspectLoading, setInspectLoading] = useState(false);

  // Create account modal
  const [showNewAccountModal, setShowNewAccountModal] = useState(false);
  const [newAccType, setNewAccType] = useState<AccountType>('SAVINGS');
  const [newAccNickname, setNewAccNickname] = useState('');

  // Move money form
  const [opMode, setOpMode] = useState<'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER'>('TRANSFER');
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [toAccountNumber, setToAccountNumber] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [opCategory, setOpCategory] = useState('Peer Transfer');
  const [opDescription, setOpDescription] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
  const [submittingTx, setSubmittingTx] = useState(false);

  // Beneficiary form
  const [benName, setBenName] = useState('');
  const [benAccountNum, setBenAccountNum] = useState('');
  const [benNickname, setBenNickname] = useState('');

  // Profile form
  const [profName, setProfName] = useState(user.profile?.fullName ?? '');
  const [profPhone, setProfPhone] = useState(user.profile?.phone ?? '');
  const [profAddress, setProfAddress] = useState(user.profile?.address ?? '');
  const [profBudget, setProfBudget] = useState(
    String(((user.profile?.monthlyBudgetCents ?? 350000) / 100).toFixed(2))
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [accRes, anaRes, txRes, benRes] = await Promise.all([
        apiRequest<{ accounts: BankAccount[] }>('/api/accounts'),
        apiRequest<AnalyticsSummary>('/api/analytics/summary'),
        apiRequest<{ transactions: Transaction[] }>('/api/transactions'),
        apiRequest<{ beneficiaries: Beneficiary[] }>('/api/beneficiaries'),
      ]);
      setAccounts(accRes.accounts);
      setAnalytics(anaRes);
      setTransactions(txRes.transactions);
      setBeneficiaries(benRes.beneficiaries);
      if (accRes.accounts.length > 0 && !selectedAccountId) {
        setSelectedAccountId(accRes.accounts[0].id);
      }
    } catch (err: unknown) {
      setBanner({ type: 'error', text: (err as Error).message });
    } finally {
      setLoading(false);
    }
  }, [selectedAccountId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const fetchFilteredTransactions = useCallback(async () => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (typeFilter !== 'ALL') params.set('type', typeFilter);
    if (categoryFilter !== 'ALL') params.set('category', categoryFilter);
    if (accountFilter !== 'ALL') params.set('accountId', accountFilter);
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    const qs = params.toString();
    const res = await apiRequest<{ transactions: Transaction[] }>(
      `/api/transactions${qs ? `?${qs}` : ''}`
    );
    setTransactions(res.transactions);
  }, [search, typeFilter, categoryFilter, accountFilter, startDate, endDate]);

  useEffect(() => {
    if (activeTab === 'transactions') {
      fetchFilteredTransactions().catch(() => {});
    }
  }, [activeTab, fetchFilteredTransactions]);

  async function openLedgerModal(tx: Transaction) {
    setInspectTx(tx);
    setInspectLoading(true);
    try {
      const res = await apiRequest<{ ledgerEntries: LedgerEntry[] }>(
        `/api/transactions/${tx.id}/ledger`
      );
      setInspectEntries(res.ledgerEntries);
    } catch {
      setInspectEntries([]);
    } finally {
      setInspectLoading(false);
    }
  }

  async function handleCreateAccount(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      await apiRequest('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({
          accountType: newAccType,
          nickname: newAccNickname || `${newAccType} Account`,
        }),
      });
      setShowNewAccountModal(false);
      setNewAccNickname('');
      setBanner({ type: 'success', text: 'New demo bank account created and activated.' });
      await loadAll();
    } catch (err: unknown) {
      setBanner({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleMoveMoney(e: FormEvent) {
    e.preventDefault();
    if (submittingTx) return;
    setBanner(null);
    setSubmittingTx(true);

    try {
      if (opMode === 'DEPOSIT') {
        const res = await apiRequest<{ transaction: Transaction; deduplicated: boolean }>(
          '/api/transactions/deposit',
          {
            method: 'POST',
            body: JSON.stringify({
              accountId: selectedAccountId,
              amount: amountInput,
              category: opCategory || 'Payroll',
              description: opDescription || 'Direct Deposit',
              idempotencyKey,
            }),
          }
        );
        setBanner({
          type: 'success',
          text: `${res.deduplicated ? 'Idempotent replay prevented duplicate:' : 'Deposit completed:'} ${res.transaction.txRef} (${formatMoney(res.transaction.amountCents)}).`,
        });
      } else if (opMode === 'WITHDRAWAL') {
        const res = await apiRequest<{ transaction: Transaction; deduplicated: boolean }>(
          '/api/transactions/withdraw',
          {
            method: 'POST',
            body: JSON.stringify({
              accountId: selectedAccountId,
              amount: amountInput,
              category: opCategory || 'General Expense',
              description: opDescription || 'Account Withdrawal',
              idempotencyKey,
            }),
          }
        );
        setBanner({
          type: 'success',
          text: `Withdrawal completed: ${res.transaction.txRef} (${formatMoney(res.transaction.amountCents)}).`,
        });
      } else {
        const res = await apiRequest<{ transaction: Transaction; deduplicated: boolean }>(
          '/api/transactions/transfer',
          {
            method: 'POST',
            body: JSON.stringify({
              fromAccountId: selectedAccountId,
              toAccountNumber,
              amount: amountInput,
              category: opCategory || 'Internal Transfer',
              description: opDescription || `Transfer to ${toAccountNumber}`,
              idempotencyKey,
            }),
          }
        );
        setBanner({
          type: 'success',
          text: `Transfer settled: ${res.transaction.txRef} (${formatMoney(res.transaction.amountCents)}).`,
        });
      }

      setAmountInput('');
      setOpDescription('');
      setIdempotencyKey(crypto.randomUUID());
      await loadAll();
    } catch (err: unknown) {
      setBanner({ type: 'error', text: (err as Error).message });
    } finally {
      setSubmittingTx(false);
    }
  }

  async function handleAddBeneficiary(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      await apiRequest('/api/beneficiaries', {
        method: 'POST',
        body: JSON.stringify({
          name: benName,
          accountNumber: benAccountNum,
          nickname: benNickname || benName,
        }),
      });
      setBenName('');
      setBenAccountNum('');
      setBenNickname('');
      setBanner({ type: 'success', text: 'Beneficiary saved for quick transfers.' });
      await loadAll();
    } catch (err: unknown) {
      setBanner({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleDeleteBeneficiary(id: string) {
    await apiRequest(`/api/beneficiaries/${id}`, { method: 'DELETE' });
    await loadAll();
  }

  async function handleExport(format: 'csv' | 'pdf') {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (typeFilter !== 'ALL') params.set('type', typeFilter);
    if (categoryFilter !== 'ALL') params.set('category', categoryFilter);
    if (accountFilter !== 'ALL') params.set('accountId', accountFilter);
    if (startDate) params.set('startDate', startDate);
    if (endDate) params.set('endDate', endDate);
    const qs = params.toString();
    try {
      await apiDownloadFile(
        `/api/transactions/export/${format}${qs ? `?${qs}` : ''}`,
        `veridian-statement.${format}`
      );
    } catch (err: unknown) {
      setBanner({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleUpdateProfile(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      const res = await apiRequest<{ profile: SessionUser['profile'] }>('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: profName,
          phone: profPhone,
          address: profAddress,
          monthlyBudget: profBudget,
        }),
      });
      onUserUpdated({ ...user, profile: res.profile });
      setBanner({ type: 'success', text: 'Profile and monthly budget updated.' });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: (err as Error).message });
    }
  }

  const budgetCents = user.profile?.monthlyBudgetCents ?? 350000;
  const monthlySpendCents = analytics?.monthlyExpenditureCents ?? 0;
  const budgetPct = budgetCents > 0 ? Math.min(100, Math.round((monthlySpendCents / budgetCents) * 100)) : 0;

  return (
    <div className="space-y-8">
      {banner && (
        <div
          role="status"
          className={`flex items-center justify-between rounded-lg border px-4 py-3 text-sm ${
            banner.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-medium underline ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {activeTab === 'overview' && (
        <>
          {/* 4-Column KPI Strip */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Consolidated Balance
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                {loading ? '—' : formatMoney(analytics?.totalBalanceCents ?? 0)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {accounts.length} active demo accounts
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Total Deposits
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {loading ? '—' : formatMoney(analytics?.totalDepositsCents ?? 0)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Cumulative incoming credits
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Total Withdrawals
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                {loading ? '—' : formatMoney(analytics?.totalWithdrawalsCents ?? 0)}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Cumulative outgoing debits
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Monthly Expenditure
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                {loading ? '—' : formatMoney(monthlySpendCents)}
              </div>
              <div className="mt-2">
                <div className="flex justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>Budget utilization</span>
                  <span className="font-mono tabular-nums">{budgetPct}%</span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full transition-all ${
                      budgetPct >= 90
                        ? 'bg-rose-600'
                        : budgetPct >= 75
                          ? 'bg-amber-600'
                          : 'bg-teal-600'
                    }`}
                    style={{ width: `${budgetPct}%` }}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Chart.js Financial Analytics */}
          <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Monthly Cashflow Analytics
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Deposits compared against outgoing expenditure over the last 5 months
                  </p>
                </div>
              </div>
              <MonthlyCashflowChart
                series={analytics?.monthlySeries ?? []}
                darkMode={darkMode}
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Category Breakdown
              </h2>
              <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
                Distribution across outgoing spending categories
              </p>
              <CategorySpendChart
                categories={analytics?.categoryBreakdown ?? []}
                darkMode={darkMode}
              />
              <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                {(analytics?.categoryBreakdown ?? []).slice(0, 4).map((cat) => (
                  <div key={cat.category} className="flex items-center justify-between text-xs">
                    <span className="text-slate-700 dark:text-slate-300">{cat.category}</span>
                    <span className="font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                      {formatMoney(cat.amountCents)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Demo Bank Accounts */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Demo Bank Accounts
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Routing 021000021 · Click Move Money to deposit, withdraw, or transfer
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewAccountModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-900 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Open Demo Account</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {accounts.map((acc) => (
                <div
                  key={acc.id}
                  className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {acc.nickname}
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>{acc.accountType}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{acc.accountNumber}</span>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        acc.status === 'ACTIVE'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {acc.status}
                    </span>
                  </div>
                  <div className="mt-5 flex items-end justify-between border-t border-slate-100 pt-4 dark:border-slate-800">
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Available Balance</div>
                      <div className="mt-0.5 font-mono text-xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                        {formatMoney(acc.balanceCents)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAccountId(acc.id);
                        onChangeTab('move-money');
                      }}
                      className="text-xs font-medium text-slate-900 underline hover:text-teal-700 dark:text-teal-400"
                    >
                      Transact
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Recent Transactions */}
          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Recent Transactions
              </h2>
              <button
                type="button"
                onClick={() => onChangeTab('transactions')}
                className="text-xs font-medium text-slate-700 underline hover:text-slate-950 dark:text-slate-300"
              >
                View all & export statements
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3">Date</th>
                    <th className="px-5 py-3">Reference</th>
                    <th className="px-5 py-3">Description & Category</th>
                    <th className="px-5 py-3">Type</th>
                    <th className="px-5 py-3 text-right">Amount</th>
                    <th className="px-5 py-3 text-right">Ledger</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {transactions.slice(0, 6).map((tx) => (
                    <tr
                      key={tx.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-950/60"
                    >
                      <td className="px-5 py-3 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {tx.createdAt.slice(0, 10)}
                      </td>
                      <td className="px-5 py-3 font-mono text-xs text-slate-700 dark:text-slate-300">
                        {tx.txRef}
                      </td>
                      <td className="px-5 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {tx.description}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {tx.category}
                          {tx.flagged ? ' · Flagged for Review' : ''}
                        </div>
                      </td>
                      <td className="px-5 py-3 text-xs font-medium text-slate-700 dark:text-slate-300">
                        {tx.type}
                      </td>
                      <td className="px-5 py-3 text-right font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(tx.amountCents)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openLedgerModal(tx)}
                          className="text-xs font-medium text-teal-700 underline hover:text-teal-900 dark:text-teal-400"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {activeTab === 'move-money' && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Atomic Transaction Terminal
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Protected by decimal-safe integer arithmetic, balance verification, and idempotency keys.
            </p>

            <div className="mt-5 flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => {
                  setOpMode('DEPOSIT');
                  setOpCategory('Payroll');
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap ${
                  opMode === 'DEPOSIT'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <ArrowDownLeft className="h-3.5 w-3.5" />
                <span>Deposit</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpMode('WITHDRAWAL');
                  setOpCategory('Groceries');
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap ${
                  opMode === 'WITHDRAWAL'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
                <span>Withdraw</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpMode('TRANSFER');
                  setOpCategory('Peer Transfer');
                }}
                className={`flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-xs font-medium whitespace-nowrap ${
                  opMode === 'TRANSFER'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
                <span>Transfer</span>
              </button>
            </div>

            <form onSubmit={handleMoveMoney} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {opMode === 'DEPOSIT' ? 'Destination Account' : 'Source Account'}
                </label>
                <select
                  value={selectedAccountId}
                  onChange={(e) => setSelectedAccountId(e.target.value)}
                  required
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  {accounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.nickname} ({acc.accountNumber}) — {formatMoney(acc.balanceCents)} [{acc.status}]
                    </option>
                  ))}
                </select>
              </div>

              {opMode === 'TRANSFER' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Recipient Demo Account Number
                  </label>
                  <input
                    type="text"
                    required
                    value={toAccountNumber}
                    onChange={(e) => setToAccountNumber(e.target.value)}
                    placeholder="e.g. 8842005118 or 8841009912"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Amount (USD)
                  </label>
                  <input
                    type="text"
                    required
                    inputMode="decimal"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="250.00"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Category
                  </label>
                  <select
                    value={opCategory}
                    onChange={(e) => setOpCategory(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Memo / Description
                </label>
                <input
                  type="text"
                  value={opDescription}
                  onChange={(e) => setOpDescription(e.target.value)}
                  placeholder="Optional reference note"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                <span className="truncate font-mono">Idempotency Key: {idempotencyKey}</span>
                <button
                  type="button"
                  onClick={() => setIdempotencyKey(crypto.randomUUID())}
                  className="ml-3 shrink-0 font-medium text-slate-900 underline dark:text-slate-200"
                >
                  Regenerate
                </button>
              </div>

              <button
                type="submit"
                disabled={submittingTx || accounts.length === 0}
                className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                {submittingTx
                  ? 'Posting Atomic Ledger Entry...'
                  : opMode === 'DEPOSIT'
                    ? 'Submit Deposit'
                    : opMode === 'WITHDRAWAL'
                      ? 'Submit Withdrawal'
                      : 'Execute Internal Transfer'}
              </button>
            </form>
          </div>

          <div className="space-y-6 lg:col-span-5">
            <div className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Saved Beneficiaries
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Click any saved beneficiary to populate the transfer recipient.
              </p>

              <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
                {beneficiaries.length === 0 ? (
                  <p className="py-4 text-xs text-slate-500">No saved beneficiaries yet.</p>
                ) : (
                  beneficiaries.map((b) => (
                    <div key={b.id} className="flex items-center justify-between py-3">
                      <div>
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {b.nickname}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {b.name} · <span className="font-mono">{b.accountNumber}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setOpMode('TRANSFER');
                            setToAccountNumber(b.accountNumber);
                          }}
                          className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Use
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBeneficiary(b.id)}
                          aria-label={`Remove ${b.nickname}`}
                          className="rounded-md p-1 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleAddBeneficiary} className="mt-5 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Add New Beneficiary
                </div>
                <input
                  type="text"
                  required
                  value={benName}
                  onChange={(e) => setBenName(e.target.value)}
                  placeholder="Recipient Full Name"
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={benAccountNum}
                    onChange={(e) => setBenAccountNum(e.target.value)}
                    placeholder="Account # (e.g. 8842005118)"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    value={benNickname}
                    onChange={(e) => setBenNickname(e.target.value)}
                    placeholder="Nickname"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  Save Beneficiary
                </button>
              </form>
            </div>
          </div>
        </section>
      )}

      {activeTab === 'transactions' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="relative">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search reference or memo..."
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="ALL">All Types</option>
                <option value="DEPOSIT">Deposits</option>
                <option value="WITHDRAWAL">Withdrawals</option>
                <option value="TRANSFER">Transfers</option>
              </select>

              <select
                value={accountFilter}
                onChange={(e) => setAccountFilter(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="ALL">All Accounts</option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nickname} ({a.accountNumber})
                  </option>
                ))}
              </select>

              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                aria-label="Start date"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />

              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                aria-label="End date"
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleExport('csv')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleExport('pdf')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Download PDF</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Reference</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Accounts</th>
                  <th className="px-4 py-3">Description & Category</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Status</th>
                  <th className="px-4 py-3 text-right">Ledger</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {transactions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-500">
                      No transactions match your current filters.
                    </td>
                  </tr>
                ) : (
                  transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-slate-950/60">
                      <td className="px-4 py-3 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                        {tx.createdAt.slice(0, 10)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-800 dark:text-slate-200">
                        {tx.txRef}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-300">
                        {tx.type}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-400">
                        {tx.fromAccountNumber ?? 'VAULT'} → {tx.toAccountNumber ?? 'VAULT'}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {tx.description}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{tx.category}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                        {formatMoney(tx.amountCents)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-medium">
                        <span
                          className={
                            tx.flagged
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {tx.flagged ? `FLAGGED (${tx.alertStatus})` : tx.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openLedgerModal(tx)}
                          className="text-xs font-medium text-teal-700 underline dark:text-teal-400"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {activeTab === 'profile' && (
        <section className="max-w-2xl rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Customer Profile & Monthly Budget
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Email: {user.email} · KYC Status: {user.profile?.kycStatus ?? 'VERIFIED'}
          </p>

          <form onSubmit={handleUpdateProfile} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Full Name
              </label>
              <input
                type="text"
                required
                value={profName}
                onChange={(e) => setProfName(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Phone Number
                </label>
                <input
                  type="text"
                  value={profPhone}
                  onChange={(e) => setProfPhone(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Monthly Budget Target (USD)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={profBudget}
                  onChange={(e) => setProfBudget(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Mailing Address
              </label>
              <input
                type="text"
                value={profAddress}
                onChange={(e) => setProfAddress(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500"
            >
              Save Profile Changes
            </button>
          </form>
        </section>
      )}

      {showNewAccountModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Open Demo Bank Account
            </h3>
            <form onSubmit={handleCreateAccount} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Account Type
                </label>
                <select
                  value={newAccType}
                  onChange={(e) => setNewAccType(e.target.value as AccountType)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value="CHECKING">Checking Account</option>
                  <option value="SAVINGS">High-Yield Savings</option>
                  <option value="RESERVE">Treasury Reserve</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Account Nickname
                </label>
                <input
                  type="text"
                  required
                  value={newAccNickname}
                  onChange={(e) => setNewAccNickname(e.target.value)}
                  placeholder="e.g. Emergency Reserve"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewAccountModal(false)}
                  className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white dark:bg-teal-600"
                >
                  Create Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <LedgerModal
        transaction={inspectTx}
        ledgerEntries={inspectEntries}
        loading={inspectLoading}
        onClose={() => setInspectTx(null)}
      />
    </div>
  );
}
