import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Lock, Unlock } from 'lucide-react';
import { apiRequest } from '../api.ts';
import { LedgerModal } from './LedgerModal.tsx';
import {
  formatMoney,
  type AdminCustomerItem,
  type AlertStatus,
  type AuditLog,
  type BankAccount,
  type LedgerEntry,
  type SupportAgentItem,
  type Transaction,
} from '../types.ts';

export type AdminTab = 'overview' | 'accounts' | 'alerts' | 'team' | 'audit';

interface AdminOverviewStats {
  totalCustodyCents: number;
  totalVolumeCents: number;
  totalTransactions: number;
  totalAccounts: number;
  frozenAccounts: number;
  openAlerts: number;
  customerCount: number;
  supportAgentCount: number;
}

interface AdminWorkspaceProps {
  activeTab: AdminTab;
}

export function AdminWorkspace({ activeTab }: AdminWorkspaceProps) {
  const [stats, setStats] = useState<AdminOverviewStats | null>(null);
  const [customers, setCustomers] = useState<AdminCustomerItem[]>([]);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [alerts, setAlerts] = useState<Transaction[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [agents, setAgents] = useState<SupportAgentItem[]>([]);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Support agent onboarding
  const [agentName, setAgentName] = useState('');
  const [agentEmail, setAgentEmail] = useState('');
  const [agentPassword, setAgentPassword] = useState('');

  // Ledger inspection
  const [inspectTx, setInspectTx] = useState<Transaction | null>(null);
  const [inspectEntries, setInspectEntries] = useState<LedgerEntry[]>([]);
  const [inspectLoading, setInspectLoading] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [ov, cust, acc, tx, al, aud, ag] = await Promise.all([
        apiRequest<{ stats: AdminOverviewStats }>('/api/admin/overview'),
        apiRequest<{ customers: AdminCustomerItem[] }>('/api/admin/customers'),
        apiRequest<{ accounts: BankAccount[] }>('/api/admin/accounts'),
        apiRequest<{ transactions: Transaction[] }>('/api/admin/transactions'),
        apiRequest<{ alerts: Transaction[] }>('/api/admin/alerts'),
        apiRequest<{ auditLogs: AuditLog[] }>('/api/admin/audit-logs'),
        apiRequest<{ agents: SupportAgentItem[] }>('/api/admin/support-agents'),
      ]);
      setStats(ov.stats);
      setCustomers(cust.customers);
      setAccounts(acc.accounts);
      setTransactions(tx.transactions);
      setAlerts(al.alerts);
      setAuditLogs(aud.auditLogs);
      setAgents(ag.agents);
    } catch (err: unknown) {
      setBanner({ type: 'error', text: (err as Error).message });
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleToggleFreeze(acc: BankAccount) {
    setBanner(null);
    const endpoint =
      acc.status === 'ACTIVE'
        ? `/api/admin/accounts/${acc.id}/freeze`
        : `/api/admin/accounts/${acc.id}/unfreeze`;
    try {
      await apiRequest(endpoint, {
        method: 'POST',
        body: JSON.stringify({
          reason:
            acc.status === 'ACTIVE'
              ? 'Compliance freeze initiated from Admin Console'
              : 'Account verified and restored by Bank Admin',
        }),
      });
      setBanner({
        type: 'success',
        text: `Account ${acc.accountNumber} is now ${acc.status === 'ACTIVE' ? 'FROZEN' : 'ACTIVE'}.`,
      });
      await loadData();
    } catch (err: unknown) {
      setBanner({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleResolveAlert(txId: string, alertStatus: AlertStatus) {
    setBanner(null);
    try {
      await apiRequest(`/api/admin/alerts/${txId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          alertStatus,
          notes: `Status set to ${alertStatus} by Bank Admin`,
        }),
      });
      setBanner({ type: 'success', text: `Alert updated to ${alertStatus}.` });
      await loadData();
    } catch (err: unknown) {
      setBanner({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleCreateSupportAgent(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      await apiRequest('/api/admin/support-agents', {
        method: 'POST',
        body: JSON.stringify({
          fullName: agentName,
          email: agentEmail,
          password: agentPassword,
        }),
      });
      setAgentName('');
      setAgentEmail('');
      setAgentPassword('');
      setBanner({ type: 'success', text: 'New support agent provisioned.' });
      await loadData();
    } catch (err: unknown) {
      setBanner({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleToggleAgent(id: string) {
    await apiRequest(`/api/admin/support-agents/${id}/toggle`, { method: 'POST' });
    await loadData();
  }

  async function openLedger(tx: Transaction) {
    setInspectTx(tx);
    setInspectLoading(true);
    try {
      const res = await apiRequest<{ ledgerEntries: LedgerEntry[] }>(
        `/api/transactions/${tx.id}/ledger`
      );
      setInspectEntries(res.ledgerEntries);
    } finally {
      setInspectLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      {banner && (
        <div
          className={`flex items-center justify-between rounded-lg border px-4 py-3 text-sm ${
            banner.type === 'success'
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {activeTab === 'overview' && (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Total Deposits Under Custody
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                {stats ? formatMoney(stats.totalCustodyCents) : '—'}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Across {stats?.totalAccounts ?? 0} accounts ({stats?.customerCount ?? 0} customers)
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Settled Ledger Volume
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                {stats ? formatMoney(stats.totalVolumeCents) : '—'}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {stats?.totalTransactions ?? 0} double-entry transactions
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Open Suspicious Alerts
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                {stats?.openAlerts ?? 0}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Flagged by velocity & threshold rules
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Frozen Accounts & Staff
              </div>
              <div className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                {stats?.frozenAccounts ?? 0} frozen
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {stats?.supportAgentCount ?? 0} support agents provisioned
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                System-Wide Transaction Monitoring
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3">Flow</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Compliance</th>
                    <th className="px-4 py-3 text-right">Ledger</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {transactions.slice(0, 12).map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50 dark:hover:bg-slate-950/60">
                      <td className="px-4 py-3 font-mono text-xs text-slate-500">
                        {tx.createdAt.slice(0, 10)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">{tx.txRef}</td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 dark:text-slate-400">
                        {tx.fromAccountNumber ?? 'VAULT'} → {tx.toAccountNumber ?? 'VAULT'}
                      </td>
                      <td className="px-4 py-3 text-xs">{tx.category}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatMoney(tx.amountCents)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-medium">
                        {tx.flagged ? (
                          <span className="text-amber-700 dark:text-amber-400">
                            FLAGGED ({tx.alertStatus})
                          </span>
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-400">NOMINAL</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openLedger(tx)}
                          className="text-xs font-medium text-teal-700 underline dark:text-teal-400"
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

      {activeTab === 'accounts' && (
        <section className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Customer Accounts & Freeze Controls
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Freezing an account immediately blocks deposits, withdrawals, and transfers in the ledger engine.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Account #</th>
                    <th className="px-4 py-3">Holder</th>
                    <th className="px-4 py-3">Nickname & Type</th>
                    <th className="px-4 py-3 text-right">Balance</th>
                    <th className="px-4 py-3 text-right">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {accounts.map((acc) => (
                    <tr key={acc.id}>
                      <td className="px-4 py-3 font-mono text-xs">{acc.accountNumber}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {acc.ownerName}
                        </div>
                        <div className="text-xs text-slate-500">{acc.ownerEmail}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {acc.nickname} · {acc.accountType}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {formatMoney(acc.balanceCents)}
                      </td>
                      <td className="px-4 py-3 text-right text-xs font-semibold">
                        <span
                          className={
                            acc.status === 'ACTIVE'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }
                        >
                          {acc.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleToggleFreeze(acc)}
                          className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                            acc.status === 'ACTIVE'
                              ? 'border border-rose-300 text-rose-800 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300'
                              : 'border border-emerald-300 text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300'
                          }`}
                        >
                          {acc.status === 'ACTIVE' ? (
                            <>
                              <Lock className="h-3 w-3" />
                              <span>Freeze</span>
                            </>
                          ) : (
                            <>
                              <Unlock className="h-3 w-3" />
                              <span>Unfreeze</span>
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Customer Directory ({customers.length})
            </h3>
            <div className="mt-3 divide-y divide-slate-200 dark:divide-slate-800">
              {customers.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">
                      {c.profile?.fullName ?? c.email}
                    </div>
                    <div className="text-xs text-slate-500">
                      {c.email} · {c.accounts.length} accounts · KYC {c.profile?.kycStatus ?? 'VERIFIED'}
                    </div>
                  </div>
                  <div className="font-mono font-semibold tabular-nums">
                    {formatMoney(c.totalBalanceCents)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {activeTab === 'alerts' && (
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Suspicious Transaction Alerts
            </h2>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {alerts.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No flagged transactions found.</div>
            ) : (
              alerts.map((al) => (
                <div key={al.id} className="flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {al.txRef}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{al.type}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{formatMoney(al.amountCents)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-amber-700 dark:text-amber-400">
                        {al.alertStatus}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {al.flaggedReason}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {al.description} {al.alertNotes ? `· Note: ${al.alertNotes}` : ''}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openLedger(al)}
                      className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium dark:border-slate-700"
                    >
                      Inspect Ledger
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolveAlert(al.id, 'CLEARED')}
                      className="rounded-md bg-emerald-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-600"
                    >
                      Clear Alert
                    </button>
                    <button
                      type="button"
                      onClick={() => handleResolveAlert(al.id, 'ESCALATED')}
                      className="rounded-md bg-rose-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-rose-600"
                    >
                      Escalate
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {activeTab === 'team' && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Support Agents
            </h2>
            <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
              {agents.map((ag) => (
                <div key={ag.id} className="flex items-center justify-between py-3 text-sm">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-slate-100">{ag.fullName}</div>
                    <div className="text-xs text-slate-500">
                      {ag.email} · {ag.isActive ? 'ACTIVE' : 'SUSPENDED'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleAgent(ag.id)}
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium dark:border-slate-700"
                  >
                    {ag.isActive ? 'Suspend' : 'Activate'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Provision Support Agent
            </h3>
            <form onSubmit={handleCreateSupportAgent} className="mt-4 space-y-3">
              <input
                type="text"
                required
                value={agentName}
                onChange={(e) => setAgentName(e.target.value)}
                placeholder="Agent Full Name"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="email"
                required
                value={agentEmail}
                onChange={(e) => setAgentEmail(e.target.value)}
                placeholder="agent@veridian.bank"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <input
                type="password"
                required
                minLength={8}
                value={agentPassword}
                onChange={(e) => setAgentPassword(e.target.value)}
                placeholder="Temporary password (8+ chars)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <button
                type="submit"
                className="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white dark:bg-teal-600"
              >
                Create Support Agent
              </button>
            </form>
          </div>
        </section>
      )}

      {activeTab === 'audit' && (
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Immutable Audit Log
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Target</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-4 py-2.5 font-mono text-slate-500 tabular-nums">
                      {log.createdAt.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="px-4 py-2.5">
                      {log.actorEmail} ({log.actorRole})
                    </td>
                    <td className="px-4 py-2.5 font-mono font-semibold">{log.action}</td>
                    <td className="px-4 py-2.5 font-mono">{log.targetId}</td>
                    <td className="px-4 py-2.5 text-slate-600 dark:text-slate-300">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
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
