import { X } from 'lucide-react';
import { formatMoney, type LedgerEntry, type Transaction } from '../types.ts';

interface LedgerModalProps {
  transaction: Transaction | null;
  ledgerEntries: LedgerEntry[];
  loading: boolean;
  onClose: () => void;
}

export function LedgerModal({ transaction, ledgerEntries, loading, onClose }: LedgerModalProps) {
  if (!transaction) return null;

  const totalDebit = ledgerEntries
    .filter((e) => e.entryType === 'DEBIT')
    .reduce((acc, e) => acc + e.amountCents, 0);
  const totalCredit = ledgerEntries
    .filter((e) => e.entryType === 'CREDIT')
    .reduce((acc, e) => acc + e.amountCents, 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ledger-modal-title"
    >
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h3 id="ledger-modal-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Double-Entry Ledger Inspection
            </h3>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono">{transaction.txRef}</span>
              <span aria-hidden="true">·</span>
              <span>{transaction.type}</span>
              <span aria-hidden="true">·</span>
              <span>{new Date(transaction.createdAt).toLocaleString()}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            aria-label="Close ledger inspection"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Amount</div>
            <div className="mt-0.5 font-mono text-base font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {formatMoney(transaction.amountCents)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Category & Status</div>
            <div className="mt-0.5 text-slate-800 dark:text-slate-200">
              {transaction.category} · {transaction.flagged ? `FLAGGED (${transaction.alertStatus})` : transaction.status}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Idempotency Key</div>
            <div className="mt-0.5 truncate font-mono text-xs text-slate-700 dark:text-slate-300">
              {transaction.idempotencyKey}
            </div>
          </div>
        </div>

        <div className="mt-3 text-sm text-slate-600 dark:text-slate-300">
          {transaction.description}
        </div>

        {transaction.flaggedReason && (
          <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            Compliance Flag: {transaction.flaggedReason}
          </div>
        )}

        <div className="mt-5 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2.5">GL / Account Code</th>
                <th className="px-3 py-2.5">Entry</th>
                <th className="px-3 py-2.5 text-right">Amount</th>
                <th className="px-3 py-2.5 text-right">Balance After</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-slate-500">
                    Loading ledger entries...
                  </td>
                </tr>
              ) : (
                ledgerEntries.map((entry) => (
                  <tr key={entry.id} className="text-slate-800 dark:text-slate-200">
                    <td className="px-3 py-2.5 font-mono text-xs">{entry.glCode}</td>
                    <td className="px-3 py-2.5">
                      <span
                        className={
                          entry.entryType === 'CREDIT'
                            ? 'font-medium text-emerald-700 dark:text-emerald-400'
                            : 'font-medium text-slate-900 dark:text-slate-100'
                        }
                      >
                        {entry.entryType}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                      {formatMoney(entry.amountCents)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {entry.balanceAfterCents !== null ? formatMoney(entry.balanceAfterCents) : 'GL Clearing'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>
            Double-Entry Check: Debits ({formatMoney(totalDebit)}) = Credits ({formatMoney(totalCredit)})
          </span>
          <span className="font-medium text-emerald-700 dark:text-emerald-400">
            {totalDebit === totalCredit && totalDebit > 0 ? 'Balanced' : 'Pending'}
          </span>
        </div>
      </div>
    </div>
  );
}
