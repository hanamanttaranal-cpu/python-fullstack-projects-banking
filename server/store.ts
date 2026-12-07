import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  BankAccount,
  CustomerProfile,
  DatabaseState,
  LedgerEntry,
  Transaction,
  User,
} from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'veridian_bank.json');

function id(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
}

function daysAgoIso(daysAgo: number, hour = 10): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - daysAgo);
  d.setUTCHours(hour, 15, 0, 0);
  return d.toISOString();
}

function buildSeedState(): DatabaseState {
  const customer1Id = 'usr_cust_elena';
  const customer2Id = 'usr_cust_liam';
  const adminId = 'usr_admin_marcus';
  const supportId = 'usr_supp_priya';

  const users: User[] = [
    {
      id: customer1Id,
      email: 'elena.vance@veridian.demo',
      passwordHash: 'sandbox-only',
      role: 'CUSTOMER',
      isActive: true,
      isSandboxPersona: true,
      createdAt: daysAgoIso(180),
    },
    {
      id: customer2Id,
      email: 'liam.sato@veridian.demo',
      passwordHash: 'sandbox-only',
      role: 'CUSTOMER',
      isActive: true,
      isSandboxPersona: true,
      createdAt: daysAgoIso(160),
    },
    {
      id: adminId,
      email: 'marcus.chen@veridian.demo',
      passwordHash: 'sandbox-only',
      role: 'ADMIN',
      isActive: true,
      isSandboxPersona: true,
      createdAt: daysAgoIso(200),
    },
    {
      id: supportId,
      email: 'priya.nair@veridian.demo',
      passwordHash: 'sandbox-only',
      role: 'SUPPORT',
      isActive: true,
      isSandboxPersona: true,
      createdAt: daysAgoIso(190),
    },
  ];

  const profiles: CustomerProfile[] = [
    {
      id: 'prof_elena',
      userId: customer1Id,
      fullName: 'Elena Vance',
      phone: '+1 (415) 555-0148',
      address: '420 Market St, Suite 800, San Francisco, CA 94105',
      kycStatus: 'VERIFIED',
      monthlyBudgetCents: 450000, // $4,500.00
      updatedAt: daysAgoIso(12),
    },
    {
      id: 'prof_liam',
      userId: customer2Id,
      fullName: 'Liam Sato',
      phone: '+1 (212) 555-0192',
      address: '88 Pine St, Floor 14, New York, NY 10005',
      kycStatus: 'VERIFIED',
      monthlyBudgetCents: 520000,
      updatedAt: daysAgoIso(18),
    },
    {
      id: 'prof_marcus',
      userId: adminId,
      fullName: 'Marcus Chen',
      phone: '+1 (415) 555-0101',
      address: '1 Veridian Plaza, San Francisco, CA 94105',
      kycStatus: 'VERIFIED',
      monthlyBudgetCents: 0,
      updatedAt: daysAgoIso(30),
    },
    {
      id: 'prof_priya',
      userId: supportId,
      fullName: 'Priya Nair',
      phone: '+1 (415) 555-0109',
      address: '1 Veridian Plaza, San Francisco, CA 94105',
      kycStatus: 'VERIFIED',
      monthlyBudgetCents: 0,
      updatedAt: daysAgoIso(30),
    },
  ];

  const elenaChecking: BankAccount = {
    id: 'acc_elena_chk',
    userId: customer1Id,
    accountNumber: '8841002941',
    routingNumber: '021000021',
    nickname: 'Primary Operating Checking',
    accountType: 'CHECKING',
    status: 'ACTIVE',
    balanceCents: 0,
    currency: 'USD',
    createdAt: daysAgoIso(150),
  };

  const elenaSavings: BankAccount = {
    id: 'acc_elena_sav',
    userId: customer1Id,
    accountNumber: '8841009912',
    routingNumber: '021000021',
    nickname: 'High-Yield Reserve Savings',
    accountType: 'SAVINGS',
    status: 'ACTIVE',
    balanceCents: 0,
    currency: 'USD',
    createdAt: daysAgoIso(145),
  };

  const liamChecking: BankAccount = {
    id: 'acc_liam_chk',
    userId: customer2Id,
    accountNumber: '8842005118',
    routingNumber: '021000021',
    nickname: 'Liam Personal Checking',
    accountType: 'CHECKING',
    status: 'ACTIVE',
    balanceCents: 0,
    currency: 'USD',
    createdAt: daysAgoIso(140),
  };

  const accounts = [elenaChecking, elenaSavings, liamChecking];
  const accountMap = new Map(accounts.map((a) => [a.id, a]));
  const transactions: Transaction[] = [];
  const ledgerEntries: LedgerEntry[] = [];

  const recordSeedTx = (params: {
    txRef: string;
    type: 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER';
    amountCents: number;
    category: string;
    description: string;
    fromAccountId: string | null;
    toAccountId: string | null;
    userId: string;
    daysAgo: number;
    flagged?: boolean;
    flaggedReason?: string | null;
    alertStatus?: 'NONE' | 'OPEN' | 'REVIEWED' | 'CLEARED' | 'ESCALATED';
  }) => {
    const txId = id('txn');
    const createdAt = daysAgoIso(params.daysAgo, 14);
    const fromAcc = params.fromAccountId ? accountMap.get(params.fromAccountId) ?? null : null;
    const toAcc = params.toAccountId ? accountMap.get(params.toAccountId) ?? null : null;

    if (params.type === 'DEPOSIT' && toAcc) {
      toAcc.balanceCents += params.amountCents;
      ledgerEntries.push(
        {
          id: id('led'),
          transactionId: txId,
          accountId: null,
          glCode: 'GL-1001-VAULT',
          entryType: 'DEBIT',
          amountCents: params.amountCents,
          balanceAfterCents: null,
          createdAt,
        },
        {
          id: id('led'),
          transactionId: txId,
          accountId: toAcc.id,
          glCode: `ACCT-${toAcc.accountNumber}`,
          entryType: 'CREDIT',
          amountCents: params.amountCents,
          balanceAfterCents: toAcc.balanceCents,
          createdAt,
        }
      );
    } else if (params.type === 'WITHDRAWAL' && fromAcc) {
      fromAcc.balanceCents -= params.amountCents;
      ledgerEntries.push(
        {
          id: id('led'),
          transactionId: txId,
          accountId: fromAcc.id,
          glCode: `ACCT-${fromAcc.accountNumber}`,
          entryType: 'DEBIT',
          amountCents: params.amountCents,
          balanceAfterCents: fromAcc.balanceCents,
          createdAt,
        },
        {
          id: id('led'),
          transactionId: txId,
          accountId: null,
          glCode: 'GL-1001-VAULT',
          entryType: 'CREDIT',
          amountCents: params.amountCents,
          balanceAfterCents: null,
          createdAt,
        }
      );
    } else if (params.type === 'TRANSFER' && fromAcc && toAcc) {
      fromAcc.balanceCents -= params.amountCents;
      toAcc.balanceCents += params.amountCents;
      ledgerEntries.push(
        {
          id: id('led'),
          transactionId: txId,
          accountId: fromAcc.id,
          glCode: `ACCT-${fromAcc.accountNumber}`,
          entryType: 'DEBIT',
          amountCents: params.amountCents,
          balanceAfterCents: fromAcc.balanceCents,
          createdAt,
        },
        {
          id: id('led'),
          transactionId: txId,
          accountId: toAcc.id,
          glCode: `ACCT-${toAcc.accountNumber}`,
          entryType: 'CREDIT',
          amountCents: params.amountCents,
          balanceAfterCents: toAcc.balanceCents,
          createdAt,
        }
      );
    }

    transactions.push({
      id: txId,
      txRef: params.txRef,
      idempotencyKey: `seed_${params.txRef}`,
      type: params.type,
      status: 'COMPLETED',
      amountCents: params.amountCents,
      category: params.category,
      description: params.description,
      fromAccountId: fromAcc?.id ?? null,
      toAccountId: toAcc?.id ?? null,
      fromAccountNumber: fromAcc?.accountNumber ?? null,
      toAccountNumber: toAcc?.accountNumber ?? null,
      initiatedByUserId: params.userId,
      flagged: Boolean(params.flagged),
      flaggedReason: params.flaggedReason ?? null,
      alertStatus: params.alertStatus ?? 'NONE',
      alertNotes: null,
      createdAt,
    });
  };

  // Seed historical deposits, transfers, and expenses over the past 4 months
  recordSeedTx({
    txRef: 'TXN-2026-000101',
    type: 'DEPOSIT',
    amountCents: 1850000,
    category: 'Payroll',
    description: 'Opening Direct Deposit — Meridian Tech Payroll',
    fromAccountId: null,
    toAccountId: elenaChecking.id,
    userId: customer1Id,
    daysAgo: 115,
  });
  recordSeedTx({
    txRef: 'TXN-2026-000102',
    type: 'DEPOSIT',
    amountCents: 2400000,
    category: 'Savings Funding',
    description: 'Initial Capital Allocation to Reserve',
    fromAccountId: null,
    toAccountId: elenaSavings.id,
    userId: customer1Id,
    daysAgo: 110,
  });
  recordSeedTx({
    txRef: 'TXN-2026-000103',
    type: 'DEPOSIT',
    amountCents: 1200000,
    category: 'Payroll',
    description: 'Liam Sato Payroll Credit',
    fromAccountId: null,
    toAccountId: liamChecking.id,
    userId: customer2Id,
    daysAgo: 100,
  });
  recordSeedTx({
    txRef: 'TXN-2026-000104',
    type: 'WITHDRAWAL',
    amountCents: 265000,
    category: 'Housing',
    description: 'Bayfront Residential Lease Payment',
    fromAccountId: elenaChecking.id,
    toAccountId: null,
    userId: customer1Id,
    daysAgo: 92,
  });
  recordSeedTx({
    txRef: 'TXN-2026-000105',
    type: 'WITHDRAWAL',
    amountCents: 41250,
    category: 'Groceries',
    description: 'Whole Foods Market & Organic Produce',
    fromAccountId: elenaChecking.id,
    toAccountId: null,
    userId: customer1Id,
    daysAgo: 84,
  });
  recordSeedTx({
    txRef: 'TXN-2026-000106',
    type: 'DEPOSIT',
    amountCents: 685000,
    category: 'Payroll',
    description: 'Monthly Salary Direct Deposit',
    fromAccountId: null,
    toAccountId: elenaChecking.id,
    userId: customer1Id,
    daysAgo: 65,
  });
  recordSeedTx({
    txRef: 'TXN-2026-000107',
    type: 'WITHDRAWAL',
    amountCents: 265000,
    category: 'Housing',
    description: 'Bayfront Residential Lease Payment',
    fromAccountId: elenaChecking.id,
    toAccountId: null,
    userId: customer1Id,
    daysAgo: 62,
  });
  recordSeedTx({
    txRef: 'TXN-2026-000108',
    type: 'WITHDRAWAL',
    amountCents: 89400,
    category: 'Travel',
    description: 'Delta Air Lines — Seattle Summit',
    fromAccountId: elenaChecking.id,
    toAccountId: null,
    userId: customer1Id,
    daysAgo: 51,
  });
  recordSeedTx({
    txRef: 'TXN-2026-000109',
    type: 'DEPOSIT',
    amountCents: 685000,
    category: 'Payroll',
    description: 'Monthly Salary Direct Deposit',
    fromAccountId: null,
    toAccountId: elenaChecking.id,
    userId: customer1Id,
    daysAgo: 35,
  });
  recordSeedTx({
    txRef: 'TXN-2026-000110',
    type: 'WITHDRAWAL',
    amountCents: 265000,
    category: 'Housing',
    description: 'Bayfront Residential Lease Payment',
    fromAccountId: elenaChecking.id,
    toAccountId: null,
    userId: customer1Id,
    daysAgo: 31,
  });
  recordSeedTx({
    txRef: 'TXN-2026-000111',
    type: 'TRANSFER',
    amountCents: 150000,
    category: 'Savings Transfer',
    description: 'Monthly Automated Reserve Contribution',
    fromAccountId: elenaChecking.id,
    toAccountId: elenaSavings.id,
    userId: customer1Id,
    daysAgo: 28,
  });
  // Current month activity for Elena (so analytics & AI insights are rich)
  recordSeedTx({
    txRef: 'TXN-2026-000112',
    type: 'DEPOSIT',
    amountCents: 685000,
    category: 'Payroll',
    description: 'Monthly Salary Direct Deposit',
    fromAccountId: null,
    toAccountId: elenaChecking.id,
    userId: customer1Id,
    daysAgo: 14,
  });
  recordSeedTx({
    txRef: 'TXN-2026-000113',
    type: 'WITHDRAWAL',
    amountCents: 265000,
    category: 'Housing',
    description: 'Bayfront Residential Lease Payment',
    fromAccountId: elenaChecking.id,
    toAccountId: null,
    userId: customer1Id,
    daysAgo: 12,
  });
  recordSeedTx({
    txRef: 'TXN-2026-000114',
    type: 'WITHDRAWAL',
    amountCents: 38460,
    category: 'Groceries',
    description: 'Trader Joe’s & Local Grocer',
    fromAccountId: elenaChecking.id,
    toAccountId: null,
    userId: customer1Id,
    daysAgo: 9,
  });
  recordSeedTx({
    txRef: 'TXN-2026-000115',
    type: 'WITHDRAWAL',
    amountCents: 24580,
    category: 'Dining',
    description: 'Bistro Maris & Coffee Roasters',
    fromAccountId: elenaChecking.id,
    toAccountId: null,
    userId: customer1Id,
    daysAgo: 7,
  });
  recordSeedTx({
    txRef: 'TXN-2026-000116',
    type: 'WITHDRAWAL',
    amountCents: 19800,
    category: 'Utilities',
    description: 'PG&E Electric & Fiber Internet',
    fromAccountId: elenaChecking.id,
    toAccountId: null,
    userId: customer1Id,
    daysAgo: 5,
  });
  recordSeedTx({
    txRef: 'TXN-2026-000117',
    type: 'WITHDRAWAL',
    amountCents: 12900,
    category: 'Software & Cloud',
    description: 'Cloud Workspace & Productivity Suite',
    fromAccountId: elenaChecking.id,
    toAccountId: null,
    userId: customer1Id,
    daysAgo: 3,
  });
  recordSeedTx({
    txRef: 'TXN-2026-000118',
    type: 'TRANSFER',
    amountCents: 75000,
    category: 'Peer Transfer',
    description: 'Design Advisory Retainer — Liam Sato',
    fromAccountId: elenaChecking.id,
    toAccountId: liamChecking.id,
    userId: customer1Id,
    daysAgo: 2,
  });
  // Flagged high-value transaction for Admin / Support triage
  recordSeedTx({
    txRef: 'TXN-2026-000119',
    type: 'WITHDRAWAL',
    amountCents: 540000,
    category: 'Equipment',
    description: 'International Hardware Wire Settlement',
    fromAccountId: liamChecking.id,
    toAccountId: null,
    userId: customer2Id,
    daysAgo: 1,
    flagged: true,
    flaggedReason: 'High-value withdrawal exceeding $5,000.00 threshold',
    alertStatus: 'OPEN',
  });

  return {
    users,
    profiles,
    accounts,
    transactions,
    ledgerEntries,
    beneficiaries: [
      {
        id: 'ben_liam_01',
        userId: customer1Id,
        name: 'Liam Sato',
        accountNumber: '8842005118',
        bankName: 'Veridian Bank',
        nickname: 'Liam Design Retainer',
        createdAt: daysAgoIso(45),
      },
      {
        id: 'ben_elena_sav',
        userId: customer1Id,
        name: 'Elena Vance (Reserve)',
        accountNumber: '8841009912',
        bankName: 'Veridian Bank',
        nickname: 'Personal High-Yield Reserve',
        createdAt: daysAgoIso(90),
      },
    ],
    aiChatHistory: [
      {
        id: 'chat_seed_1',
        userId: customer1Id,
        role: 'assistant',
        content:
          'Hello Elena. I am your read-only Veridian AI Banking Assistant. Ask me about your balances, monthly spending breakdown, recent transactions, or budgeting insights.',
        createdAt: daysAgoIso(1, 9),
      },
    ],
    auditLogs: [
      {
        id: 'aud_seed_1',
        actorUserId: customer2Id,
        actorEmail: 'liam.sato@veridian.demo',
        actorRole: 'CUSTOMER',
        action: 'TRANSACTION_FLAGGED',
        targetType: 'Transaction',
        targetId: 'TXN-2026-000119',
        details: 'Automatic velocity & threshold rule flagged $5,400.00 withdrawal for review.',
        ipAddress: '127.0.0.1',
        createdAt: daysAgoIso(1, 14),
      },
      {
        id: 'aud_seed_2',
        actorUserId: customer1Id,
        actorEmail: 'elena.vance@veridian.demo',
        actorRole: 'CUSTOMER',
        action: 'TRANSFER_COMPLETED',
        targetType: 'Transaction',
        targetId: 'TXN-2026-000118',
        details: 'Internal transfer of $750.00 from 8841002941 to 8842005118.',
        ipAddress: '127.0.0.1',
        createdAt: daysAgoIso(2, 14),
      },
    ],
    notifications: [
      {
        id: 'not_seed_1',
        userId: customer1Id,
        title: 'Monthly Statement Ready',
        message: 'Your latest checking and reserve activity is available for CSV or PDF export.',
        severity: 'INFO',
        isRead: false,
        createdAt: daysAgoIso(2, 16),
      },
      {
        id: 'not_seed_2',
        userId: customer2Id,
        title: 'Security Review Notice',
        message: 'Withdrawal TXN-2026-000119 ($5,400.00) was flagged for routine compliance review.',
        severity: 'WARNING',
        isRead: false,
        createdAt: daysAgoIso(1, 15),
      },
    ],
  };
}

class TransactionalBankStore {
  private state: DatabaseState;
  private lockQueue: Promise<void> = Promise.resolve();

  constructor() {
    this.state = this.loadOrSeed();
  }

  private loadOrSeed(): DatabaseState {
    try {
      if (fs.existsSync(DATA_FILE)) {
        const raw = fs.readFileSync(DATA_FILE, 'utf8');
        const parsed = JSON.parse(raw) as DatabaseState;
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.accounts)) {
          return parsed;
        }
      }
    } catch {
      // Fall back to fresh seed if file is missing or unreadable
    }
    const seeded = buildSeedState();
    this.persistSync(seeded);
    return seeded;
  }

  private persistSync(nextState: DatabaseState): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmpFile = `${DATA_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(nextState, null, 2), 'utf8');
    fs.renameSync(tmpFile, DATA_FILE);
  }

  private verifyLedgerInvariants(state: DatabaseState): void {
    const sumsByTx = new Map<string, { debit: number; credit: number }>();
    for (const entry of state.ledgerEntries) {
      const current = sumsByTx.get(entry.transactionId) ?? { debit: 0, credit: 0 };
      if (entry.entryType === 'DEBIT') {
        current.debit += entry.amountCents;
      } else {
        current.credit += entry.amountCents;
      }
      sumsByTx.set(entry.transactionId, current);
    }

    for (const tx of state.transactions) {
      const sums = sumsByTx.get(tx.id);
      if (!sums || sums.debit !== sums.credit || sums.debit !== tx.amountCents) {
        throw new Error(`Double-entry ledger invariant violation on transaction ${tx.txRef}`);
      }
    }

    for (const acc of state.accounts) {
      if (!Number.isSafeInteger(acc.balanceCents) || acc.balanceCents < 0) {
        throw new Error(`Account balance invariant violation on account ${acc.accountNumber}`);
      }
    }
  }

  public getSnapshot(): DatabaseState {
    return structuredClone(this.state);
  }

  public async runAtomic<T>(mutator: (draft: DatabaseState) => T): Promise<T> {
    let release!: () => void;
    const prev = this.lockQueue;
    this.lockQueue = new Promise<void>((resolve) => {
      release = resolve;
    });

    await prev;
    try {
      const draft = structuredClone(this.state);
      const result = mutator(draft);
      this.verifyLedgerInvariants(draft);
      this.persistSync(draft);
      this.state = draft;
      return result;
    } finally {
      release();
    }
  }
}

export const bankStore = new TransactionalBankStore();
