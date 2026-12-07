export type UserRole = 'CUSTOMER' | 'ADMIN' | 'SUPPORT';
export type AccountType = 'CHECKING' | 'SAVINGS' | 'RESERVE';
export type AccountStatus = 'ACTIVE' | 'FROZEN';
export type TransactionType = 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER';
export type AlertStatus = 'NONE' | 'OPEN' | 'REVIEWED' | 'CLEARED' | 'ESCALATED';

export interface CustomerProfile {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  address: string;
  kycStatus: 'VERIFIED' | 'PENDING';
  monthlyBudgetCents: number;
  updatedAt: string;
}

export interface SessionUser {
  id: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  profile: CustomerProfile | null;
}

export interface BankAccount {
  id: string;
  userId: string;
  accountNumber: string;
  routingNumber: string;
  nickname: string;
  accountType: AccountType;
  status: AccountStatus;
  balanceCents: number;
  currency: 'USD';
  createdAt: string;
  ownerEmail?: string;
  ownerName?: string;
}

export interface Transaction {
  id: string;
  txRef: string;
  idempotencyKey: string;
  type: TransactionType;
  status: 'COMPLETED' | 'FAILED';
  amountCents: number;
  category: string;
  description: string;
  fromAccountId: string | null;
  toAccountId: string | null;
  fromAccountNumber: string | null;
  toAccountNumber: string | null;
  initiatedByUserId: string;
  flagged: boolean;
  flaggedReason: string | null;
  alertStatus: AlertStatus;
  alertNotes: string | null;
  createdAt: string;
}

export interface LedgerEntry {
  id: string;
  transactionId: string;
  accountId: string | null;
  glCode: string;
  entryType: 'DEBIT' | 'CREDIT';
  amountCents: number;
  balanceAfterCents: number | null;
  createdAt: string;
}

export interface Beneficiary {
  id: string;
  userId: string;
  name: string;
  accountNumber: string;
  bankName: string;
  nickname: string;
  createdAt: string;
}

export interface AIChatMessage {
  id: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorUserId: string | null;
  actorEmail: string;
  actorRole: UserRole | 'SYSTEM';
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  ipAddress: string;
  createdAt: string;
}

export interface BankNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  severity: 'INFO' | 'WARNING' | 'SUCCESS';
  isRead: boolean;
  createdAt: string;
}

export interface AnalyticsSummary {
  totalBalanceCents: number;
  totalDepositsCents: number;
  totalWithdrawalsCents: number;
  monthlyExpenditureCents: number;
  transactionCount: number;
  categoryBreakdown: Array<{ category: string; amountCents: number }>;
  monthlySeries: Array<{ month: string; depositsCents: number; spendingCents: number }>;
}

export interface AdminCustomerItem {
  id: string;
  email: string;
  isActive: boolean;
  createdAt: string;
  profile: CustomerProfile | null;
  accounts: BankAccount[];
  totalBalanceCents: number;
}

export interface SupportAgentItem {
  id: string;
  email: string;
  fullName: string;
  isActive: boolean;
  createdAt: string;
}

export function formatMoney(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.trunc(cents));
  const dollars = Math.floor(abs / 100);
  const rem = abs % 100;
  return `${sign}$${dollars.toLocaleString('en-US')}.${String(rem).padStart(2, '0')}`;
}
