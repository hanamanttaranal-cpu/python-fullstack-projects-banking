import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../api.ts';
import { LedgerModal } from './LedgerModal.tsx';
import {
  formatMoney,
  type AdminCustomerItem,
  type LedgerEntry,
  type Transaction,
} from '../types.ts';

export type SupportTab = 'customers' | 'alerts';

interface SupportWorkspaceProps {
  activeTab: SupportTab;
}

export function SupportWorkspace({ activeTab }: SupportWorkspaceProps) {
  const [customers, setCustomers] = useState<AdminCustomerItem[]>([]);
  const [alerts, setAlerts] = useState<Transaction[]>([]);
  const [search, setSearch] = useState('');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Support note & notification state
  const [notifyCustomerId, setNotifyCustomerId] = useState('');
  const [notifyTitle, setNotifyTitle] = useState('');
  const [notifyMessage, setNotifyMessage] = useState('');

  // Ledger modal
  const [inspectTx, setInspectTx] = useState<Transaction | null>(null);
  const [inspectEntries, setInspectEntries] = useState<LedgerEntry[]>([]);
  const [inspectLoading, setInspectLoading] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [cust, al] = await Promise.all([
        apiRequest<{ customers: AdminCustomerItem[] }>('/api/admin/customers'),
        apiRequest<{ alerts: Transaction[] }>('/api/admin/alerts'),
      ]);
      setCustomers(cust.customers);
      setAlerts(al.alerts);
      if (cust.customers.length > 0 && !notifyCustomerId) {
        setNotifyCustomerId(cust.customers[0].id);
      }
    } catch (err: unknown) {
      setBanner({ type: 'error', text: (err as Error).message });
    }
  }, [notifyCustomerId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSendNotification(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    try {
      await apiRequest('/api/support/notify', {
        method: 'POST',
        body: JSON.stringify({
          userId: notifyCustomerId,
          title: notifyTitle,
          message: notifyMessage,
        }),
      });
      setNotifyTitle('');
      setNotifyMessage('');
      setBanner({ type: 'success', text: 'Advisory notification dispatched to customer.' });
    } catch (err: unknown) {
      setBanner({ type: 'error', text: (err as Error).message });
    }
  }

  async function handleTriageAlert(txId: string, status: 'REVIEWED' | 'ESCALATED') {
    setBanner(null);
    try {
      await apiRequest(`/api/admin/alerts/${txId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          alertStatus: status,
          notes: `Triaged by Support Desk (${status})`,
        }),
      });
      setBanner({ type: 'success', text: `Alert marked as ${status}.` });
      await loadData();
    } catch (err: unknown) {
      setBanner({ type: 'error', text: (err as Error).message });
    }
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

  const filteredCustomers = customers.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.email.toLowerCase().includes(q) ||
      (c.profile?.fullName ?? '').toLowerCase().includes(q) ||
      c.accounts.some((a) => a.accountNumber.includes(q))
    );
  });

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

      {activeTab === 'customers' && (
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Customer Lookup (Read-Only Account View)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Support agents can inspect accounts and send advisories; freeze actions require Bank Admin privileges.
                </p>
              </div>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, or account #..."
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
              {filteredCustomers.map((c) => (
                <div key={c.id} className="py-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {c.profile?.fullName ?? c.email}
                      </div>
                      <div className="text-xs text-slate-500">
                        {c.email} · {c.profile?.phone ?? 'No phone'}
                      </div>
                    </div>
                    <div className="font-mono text-sm font-semibold tabular-nums">
                      {formatMoney(c.totalBalanceCents)}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {c.accounts.map((a) => (
                      <div
                        key={a.id}
                        className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-800"
                      >
                        <span className="font-mono">
                          {a.accountNumber} ({a.accountType})
                        </span>
                        <span className="font-mono font-medium tabular-nums">
                          {formatMoney(a.balanceCents)} · {a.status}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Dispatch Customer Advisory
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Send an official notification directly to the customer’s Veridian inbox.
            </p>
            <form onSubmit={handleSendNotification} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Customer
                </label>
                <select
                  value={notifyCustomerId}
                  onChange={(e) => setNotifyCustomerId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.profile?.fullName ?? c.email} ({c.email})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Subject
                </label>
                <input
                  type="text"
                  required
                  value={notifyTitle}
                  onChange={(e) => setNotifyTitle(e.target.value)}
                  placeholder="Account verification follow-up"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Message
                </label>
                <textarea
                  rows={4}
                  required
                  value={notifyMessage}
                  onChange={(e) => setNotifyMessage(e.target.value)}
                  placeholder="Write advisory message..."
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
              <button
                type="submit"
                className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white dark:bg-teal-600"
              >
                Send Customer Notification
              </button>
            </form>
          </div>
        </section>
      )}

      {activeTab === 'alerts' && (
        <section className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Flagged Transaction Triage Queue
            </h2>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {alerts.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No flagged transactions in queue.</div>
            ) : (
              alerts.map((al) => (
                <div key={al.id} className="flex flex-col justify-between gap-4 p-5 md:flex-row md:items-center">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {al.txRef}
                      </span>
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
                    <div className="text-xs text-slate-500">{al.description}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openLedger(al)}
                      className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium dark:border-slate-700"
                    >
                      Inspect Ledger
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTriageAlert(al.id, 'REVIEWED')}
                      className="rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white dark:bg-slate-700"
                    >
                      Mark Reviewed
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTriageAlert(al.id, 'ESCALATED')}
                      className="rounded-md bg-rose-700 px-2.5 py-1.5 text-xs font-medium text-white"
                    >
                      Escalate to Admin
                    </button>
                  </div>
                </div>
              ))
            )}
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
