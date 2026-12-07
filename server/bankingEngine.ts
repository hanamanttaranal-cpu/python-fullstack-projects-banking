import crypto from 'node:crypto';
import { addCents, formatCents, parseDecimalToCents, subtractCents } from './money.ts';
import { bankStore } from './store.ts';
import type {
  AccountType,
  AlertStatus,
  AuditLog,
  BankAccount,
  DatabaseState,
  Transaction,
  UserRole,
} from './types.ts';

function genId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
}

function generateUniqueAccountNumber(existing: BankAccount[]): string {
  const taken = new Set(existing.map((a) => a.accountNumber));
  for (let i = 0; i < 20; i++) {
    const suffix = String(crypto.randomInt(100000, 999999));
    const candidate = `8845${suffix}`;
    if (!taken.has(candidate)) {
      return candidate;
    }
  }
  return `8845${Date.now().toString().slice(-6)}`;
}

function generateTxRef(existingCount: number): string {
  const year = new Date().getUTCFullYear();
  const seq = String(existingCount + 101).padStart(6, '0');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `TXN-${year}-${seq}-${rand}`;
}

function appendAudit(
  draft: DatabaseState,
  params: {
    actorUserId: string | null;
    actorEmail: string;
    actorRole: UserRole | 'SYSTEM';
    action: string;
    targetType: string;
    targetId: string;
    details: string;
    ipAddress?: string;
  }
): AuditLog {
  const log: AuditLog = {
    id: genId('aud'),
    actorUserId: params.actorUserId,
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    details: params.details,
    ipAddress: params.ipAddress ?? '127.0.0.1',
    createdAt: new Date().toISOString(),
  };
  draft.auditLogs.unshift(log);
  return log;
}

function evaluateSuspiciousActivity(
  draft: DatabaseState,
  params: {
    userId: string;
    type: 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER';
    amountCents: number;
  }
): { flagged: boolean; reason: string | null } {
  if (params.type === 'DEPOSIT' && params.amountCents >= 1_000_000) {
    return {
      flagged: true,
      reason: 'Large cash-equivalent deposit ($10,000.00+) flagged for CTR review',
    };
  }
  if ((params.type === 'WITHDRAWAL' || params.type === 'TRANSFER') && params.amountCents >= 500_000) {
    return {
      flagged: true,
      reason: `High-value ${params.type.toLowerCase()} ($5,000.00+) flagged for compliance monitoring`,
    };
  }

  const fiveMinutesAgo = Date.now() - 5 * 60 * 1000;
  const recentBurst = draft.transactions.filter(
    (t) => t.initiatedByUserId === params.userId && new Date(t.createdAt).getTime() >= fiveMinutesAgo
  );
  if (recentBurst.length >= 4) {
    return {
      flagged: true,
      reason: 'Rapid transaction velocity (5+ operations within 5 minutes)',
    };
  }

  return { flagged: false, reason: null };
}

export async function createDemoAccount(params: {
  userId: string;
  accountType: AccountType;
  nickname: string;
  ipAddress: string;
}): Promise<BankAccount> {
  return bankStore.runAtomic((draft) => {
    const user = draft.users.find((u) => u.id === params.userId);
    if (!user) throw new Error('User not found.');
    const userAccounts = draft.accounts.filter((a) => a.userId === params.userId);
    if (userAccounts.length >= 6) {
      throw new Error('Maximum of 6 demo accounts allowed per customer.');
    }

    const cleanNickname = params.nickname.trim().slice(0, 60) || `${params.accountType} Account`;
    const account: BankAccount = {
      id: genId('acc'),
      userId: params.userId,
      accountNumber: generateUniqueAccountNumber(draft.accounts),
      routingNumber: '021000021',
      nickname: cleanNickname,
      accountType: params.accountType,
      status: 'ACTIVE',
      balanceCents: 0,
      currency: 'USD',
      createdAt: new Date().toISOString(),
    };
    draft.accounts.push(account);

    appendAudit(draft, {
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'ACCOUNT_CREATED',
      targetType: 'BankAccount',
      targetId: account.accountNumber,
      details: `Opened ${account.accountType} account "${account.nickname}" (${account.accountNumber}).`,
      ipAddress: params.ipAddress,
    });

    draft.notifications.unshift({
      id: genId('not'),
      userId: user.id,
      title: 'New Account Opened',
      message: `Your ${account.accountType.toLowerCase()} account ${account.accountNumber} is active and ready.`,
      severity: 'SUCCESS',
      isRead: false,
      createdAt: new Date().toISOString(),
    });

    return account;
  });
}

export async function executeDeposit(params: {
  userId: string;
  accountId: string;
  amount: string | number;
  category: string;
  description: string;
  idempotencyKey: string;
  ipAddress: string;
}): Promise<{ transaction: Transaction; account: BankAccount; deduplicated: boolean }> {
  const cleanKey = params.idempotencyKey.trim();
  if (!cleanKey) {
    throw new Error('Idempotency key is required for deposit operations.');
  }

  return bankStore.runAtomic((draft) => {
    const existing = draft.transactions.find(
      (t) => t.idempotencyKey === cleanKey && t.initiatedByUserId === params.userId
    );
    if (existing) {
      const existingAcc = draft.accounts.find((a) => a.id === existing.toAccountId);
      if (!existingAcc) throw new Error('Account record missing for idempotent transaction.');
      return { transaction: existing, account: existingAcc, deduplicated: true };
    }

    const user = draft.users.find((u) => u.id === params.userId);
    if (!user) throw new Error('Authenticated user not found.');

    const account = draft.accounts.find((a) => a.id === params.accountId && a.userId === params.userId);
    if (!account) throw new Error('Target bank account not found or unauthorized.');
    if (account.status === 'FROZEN') {
      throw new Error('Account is currently frozen. Contact support or an administrator.');
    }

    const amountCents = parseDecimalToCents(params.amount);
    const now = new Date().toISOString();
    const txId = genId('txn');
    const txRef = generateTxRef(draft.transactions.length);

    account.balanceCents = addCents(account.balanceCents, amountCents);

    const risk = evaluateSuspiciousActivity(draft, {
      userId: params.userId,
      type: 'DEPOSIT',
      amountCents,
    });

    const tx: Transaction = {
      id: txId,
      txRef,
      idempotencyKey: cleanKey,
      type: 'DEPOSIT',
      status: 'COMPLETED',
      amountCents,
      category: params.category.trim().slice(0, 40) || 'Deposit',
      description: params.description.trim().slice(0, 140) || 'Cash / ACH Deposit',
      fromAccountId: null,
      toAccountId: account.id,
      fromAccountNumber: null,
      toAccountNumber: account.accountNumber,
      initiatedByUserId: params.userId,
      flagged: risk.flagged,
      flaggedReason: risk.reason,
      alertStatus: risk.flagged ? 'OPEN' : 'NONE',
      alertNotes: null,
      createdAt: now,
    };

    draft.transactions.unshift(tx);
    draft.ledgerEntries.push(
      {
        id: genId('led'),
        transactionId: tx.id,
        accountId: null,
        glCode: 'GL-1001-VAULT',
        entryType: 'DEBIT',
        amountCents,
        balanceAfterCents: null,
        createdAt: now,
      },
      {
        id: genId('led'),
        transactionId: tx.id,
        accountId: account.id,
        glCode: `ACCT-${account.accountNumber}`,
        entryType: 'CREDIT',
        amountCents,
        balanceAfterCents: account.balanceCents,
        createdAt: now,
      }
    );

    appendAudit(draft, {
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: risk.flagged ? 'DEPOSIT_FLAGGED' : 'DEPOSIT_COMPLETED',
      targetType: 'Transaction',
      targetId: tx.txRef,
      details: `Deposited ${formatCents(amountCents)} into ${account.accountNumber}.`,
      ipAddress: params.ipAddress,
    });

    draft.notifications.unshift({
      id: genId('not'),
      userId: user.id,
      title: 'Deposit Credited',
      message: `${formatCents(amountCents)} was deposited to ${account.nickname} (${account.accountNumber}).`,
      severity: 'SUCCESS',
      isRead: false,
      createdAt: now,
    });

    return { transaction: tx, account, deduplicated: false };
  });
}

export async function executeWithdrawal(params: {
  userId: string;
  accountId: string;
  amount: string | number;
  category: string;
  description: string;
  idempotencyKey: string;
  ipAddress: string;
}): Promise<{ transaction: Transaction; account: BankAccount; deduplicated: boolean }> {
  const cleanKey = params.idempotencyKey.trim();
  if (!cleanKey) {
    throw new Error('Idempotency key is required for withdrawal operations.');
  }

  return bankStore.runAtomic((draft) => {
    const existing = draft.transactions.find(
      (t) => t.idempotencyKey === cleanKey && t.initiatedByUserId === params.userId
    );
    if (existing) {
      const existingAcc = draft.accounts.find((a) => a.id === existing.fromAccountId);
      if (!existingAcc) throw new Error('Account record missing for idempotent transaction.');
      return { transaction: existing, account: existingAcc, deduplicated: true };
    }

    const user = draft.users.find((u) => u.id === params.userId);
    if (!user) throw new Error('Authenticated user not found.');

    const account = draft.accounts.find((a) => a.id === params.accountId && a.userId === params.userId);
    if (!account) throw new Error('Source bank account not found or unauthorized.');
    if (account.status === 'FROZEN') {
      throw new Error('Source account is frozen. Withdrawals are disabled.');
    }

    const amountCents = parseDecimalToCents(params.amount);
    // Atomic insufficient balance check & subtraction
    account.balanceCents = subtractCents(account.balanceCents, amountCents);

    const now = new Date().toISOString();
    const txId = genId('txn');
    const txRef = generateTxRef(draft.transactions.length);

    const risk = evaluateSuspiciousActivity(draft, {
      userId: params.userId,
      type: 'WITHDRAWAL',
      amountCents,
    });

    const tx: Transaction = {
      id: txId,
      txRef,
      idempotencyKey: cleanKey,
      type: 'WITHDRAWAL',
      status: 'COMPLETED',
      amountCents,
      category: params.category.trim().slice(0, 40) || 'General Expense',
      description: params.description.trim().slice(0, 140) || 'Account Withdrawal',
      fromAccountId: account.id,
      toAccountId: null,
      fromAccountNumber: account.accountNumber,
      toAccountNumber: null,
      initiatedByUserId: params.userId,
      flagged: risk.flagged,
      flaggedReason: risk.reason,
      alertStatus: risk.flagged ? 'OPEN' : 'NONE',
      alertNotes: null,
      createdAt: now,
    };

    draft.transactions.unshift(tx);
    draft.ledgerEntries.push(
      {
        id: genId('led'),
        transactionId: tx.id,
        accountId: account.id,
        glCode: `ACCT-${account.accountNumber}`,
        entryType: 'DEBIT',
        amountCents,
        balanceAfterCents: account.balanceCents,
        createdAt: now,
      },
      {
        id: genId('led'),
        transactionId: tx.id,
        accountId: null,
        glCode: 'GL-1001-VAULT',
        entryType: 'CREDIT',
        amountCents,
        balanceAfterCents: null,
        createdAt: now,
      }
    );

    appendAudit(draft, {
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: risk.flagged ? 'WITHDRAWAL_FLAGGED' : 'WITHDRAWAL_COMPLETED',
      targetType: 'Transaction',
      targetId: tx.txRef,
      details: `Withdrew ${formatCents(amountCents)} from ${account.accountNumber}.`,
      ipAddress: params.ipAddress,
    });

    if (risk.flagged) {
      draft.notifications.unshift({
        id: genId('not'),
        userId: user.id,
        title: 'Security Alert Triggered',
        message: `Withdrawal ${tx.txRef} (${formatCents(amountCents)}) was flagged for routine compliance review.`,
        severity: 'WARNING',
        isRead: false,
        createdAt: now,
      });
    }

    return { transaction: tx, account, deduplicated: false };
  });
}

export async function executeTransfer(params: {
  userId: string;
  fromAccountId: string;
  toAccountNumber: string;
  amount: string | number;
  category: string;
  description: string;
  idempotencyKey: string;
  ipAddress: string;
}): Promise<{
  transaction: Transaction;
  fromAccount: BankAccount;
  toAccount: BankAccount;
  deduplicated: boolean;
}> {
  const cleanKey = params.idempotencyKey.trim();
  if (!cleanKey) {
    throw new Error('Idempotency key is required for internal transfers.');
  }

  return bankStore.runAtomic((draft) => {
    const existing = draft.transactions.find(
      (t) => t.idempotencyKey === cleanKey && t.initiatedByUserId === params.userId
    );
    if (existing) {
      const fromAcc = draft.accounts.find((a) => a.id === existing.fromAccountId);
      const toAcc = draft.accounts.find((a) => a.id === existing.toAccountId);
      if (!fromAcc || !toAcc) throw new Error('Account records missing for idempotent transfer.');
      return { transaction: existing, fromAccount: fromAcc, toAccount: toAcc, deduplicated: true };
    }

    const user = draft.users.find((u) => u.id === params.userId);
    if (!user) throw new Error('Authenticated user not found.');

    const fromAccount = draft.accounts.find(
      (a) => a.id === params.fromAccountId && a.userId === params.userId
    );
    if (!fromAccount) throw new Error('Source account not found or unauthorized.');
    if (fromAccount.status === 'FROZEN') {
      throw new Error('Source account is frozen. Transfers cannot be initiated.');
    }

    const cleanTargetNum = params.toAccountNumber.trim();
    const toAccount = draft.accounts.find((a) => a.accountNumber === cleanTargetNum);
    if (!toAccount) {
      throw new Error(`Destination account ${cleanTargetNum} not found in Veridian Bank.`);
    }
    if (toAccount.id === fromAccount.id) {
      throw new Error('Source and destination accounts must be different.');
    }
    if (toAccount.status === 'FROZEN') {
      throw new Error('Destination account is currently frozen and cannot receive transfers.');
    }

    const amountCents = parseDecimalToCents(params.amount);
    fromAccount.balanceCents = subtractCents(fromAccount.balanceCents, amountCents);
    toAccount.balanceCents = addCents(toAccount.balanceCents, amountCents);

    const now = new Date().toISOString();
    const txId = genId('txn');
    const txRef = generateTxRef(draft.transactions.length);

    const risk = evaluateSuspiciousActivity(draft, {
      userId: params.userId,
      type: 'TRANSFER',
      amountCents,
    });

    const tx: Transaction = {
      id: txId,
      txRef,
      idempotencyKey: cleanKey,
      type: 'TRANSFER',
      status: 'COMPLETED',
      amountCents,
      category: params.category.trim().slice(0, 40) || 'Internal Transfer',
      description:
        params.description.trim().slice(0, 140) ||
        `Transfer to ${toAccount.accountNumber}`,
      fromAccountId: fromAccount.id,
      toAccountId: toAccount.id,
      fromAccountNumber: fromAccount.accountNumber,
      toAccountNumber: toAccount.accountNumber,
      initiatedByUserId: params.userId,
      flagged: risk.flagged,
      flaggedReason: risk.reason,
      alertStatus: risk.flagged ? 'OPEN' : 'NONE',
      alertNotes: null,
      createdAt: now,
    };

    draft.transactions.unshift(tx);
    draft.ledgerEntries.push(
      {
        id: genId('led'),
        transactionId: tx.id,
        accountId: fromAccount.id,
        glCode: `ACCT-${fromAccount.accountNumber}`,
        entryType: 'DEBIT',
        amountCents,
        balanceAfterCents: fromAccount.balanceCents,
        createdAt: now,
      },
      {
        id: genId('led'),
        transactionId: tx.id,
        accountId: toAccount.id,
        glCode: `ACCT-${toAccount.accountNumber}`,
        entryType: 'CREDIT',
        amountCents,
        balanceAfterCents: toAccount.balanceCents,
        createdAt: now,
      }
    );

    appendAudit(draft, {
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: risk.flagged ? 'TRANSFER_FLAGGED' : 'TRANSFER_COMPLETED',
      targetType: 'Transaction',
      targetId: tx.txRef,
      details: `Transferred ${formatCents(amountCents)} from ${fromAccount.accountNumber} to ${toAccount.accountNumber}.`,
      ipAddress: params.ipAddress,
    });

    draft.notifications.unshift({
      id: genId('not'),
      userId: fromAccount.userId,
      title: 'Transfer Sent',
      message: `${formatCents(amountCents)} sent from ${fromAccount.accountNumber} to ${toAccount.accountNumber}.`,
      severity: risk.flagged ? 'WARNING' : 'INFO',
      isRead: false,
      createdAt: now,
    });

    if (toAccount.userId !== fromAccount.userId) {
      draft.notifications.unshift({
        id: genId('not'),
        userId: toAccount.userId,
        title: 'Incoming Transfer Received',
        message: `${formatCents(amountCents)} credited to your account ${toAccount.accountNumber}.`,
        severity: 'SUCCESS',
        isRead: false,
        createdAt: now,
      });
    }

    return { transaction: tx, fromAccount, toAccount, deduplicated: false };
  });
}

export async function toggleAccountFreeze(params: {
  adminUserId: string;
  accountId: string;
  targetStatus: 'ACTIVE' | 'FROZEN';
  reason: string;
  ipAddress: string;
}): Promise<BankAccount> {
  return bankStore.runAtomic((draft) => {
    const admin = draft.users.find((u) => u.id === params.adminUserId && u.role === 'ADMIN');
    if (!admin) throw new Error('Administrator authorization required.');

    const account = draft.accounts.find((a) => a.id === params.accountId);
    if (!account) throw new Error('Account not found.');

    account.status = params.targetStatus;
    const now = new Date().toISOString();

    appendAudit(draft, {
      actorUserId: admin.id,
      actorEmail: admin.email,
      actorRole: admin.role,
      action: params.targetStatus === 'FROZEN' ? 'ACCOUNT_FROZEN' : 'ACCOUNT_UNFROZEN',
      targetType: 'BankAccount',
      targetId: account.accountNumber,
      details: `${params.targetStatus === 'FROZEN' ? 'Froze' : 'Unfroze'} account ${account.accountNumber}. Reason: ${params.reason || 'Administrative review'}`,
      ipAddress: params.ipAddress,
    });

    draft.notifications.unshift({
      id: genId('not'),
      userId: account.userId,
      title: params.targetStatus === 'FROZEN' ? 'Account Frozen' : 'Account Restored',
      message:
        params.targetStatus === 'FROZEN'
          ? `Account ${account.accountNumber} was frozen by Bank Operations (${params.reason || 'Compliance check'}).`
          : `Account ${account.accountNumber} has been unfrozen and restored to active status.`,
      severity: params.targetStatus === 'FROZEN' ? 'WARNING' : 'SUCCESS',
      isRead: false,
      createdAt: now,
    });

    return account;
  });
}

export async function updateAlertResolution(params: {
  actorUserId: string;
  transactionId: string;
  alertStatus: AlertStatus;
  notes: string;
  ipAddress: string;
}): Promise<Transaction> {
  return bankStore.runAtomic((draft) => {
    const actor = draft.users.find(
      (u) => u.id === params.actorUserId && (u.role === 'ADMIN' || u.role === 'SUPPORT')
    );
    if (!actor) throw new Error('Staff authorization required.');

    if (actor.role === 'SUPPORT' && (params.alertStatus === 'CLEARED' || params.alertStatus === 'NONE')) {
      throw new Error('Only Bank Admins can permanently clear flagged transactions.');
    }

    const tx = draft.transactions.find((t) => t.id === params.transactionId);
    if (!tx) throw new Error('Transaction not found.');

    tx.alertStatus = params.alertStatus;
    tx.alertNotes = params.notes.trim().slice(0, 300) || tx.alertNotes;

    appendAudit(draft, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'ALERT_UPDATED',
      targetType: 'Transaction',
      targetId: tx.txRef,
      details: `Set alert status to ${params.alertStatus}. Notes: ${params.notes || 'None'}`,
      ipAddress: params.ipAddress,
    });

    return tx;
  });
}
