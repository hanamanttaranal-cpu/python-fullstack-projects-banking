export type UserRole = 'CUSTOMER' | 'ADMIN' | 'SUPPORT';

export type AccountType = 'CHECKING' | 'SAVINGS' | 'RESERVE';
export type AccountStatus = 'ACTIVE' | 'FROZEN';

export type TransactionType = 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER';
export type TransactionStatus = 'COMPLETED' | 'FAILED';
export type AlertStatus = 'NONE' | 'OPEN' | 'REVIEWED' | 'CLEARED' | 'ESCALATED';
export type LedgerEntryType = 'DEBIT' | 'CREDIT';

export interface User {
  id: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  isActive: boolean;
  isSandboxPersona?: boolean;
  createdAt: string;
}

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
}

export interface Transaction {
  id: string;
  txRef: string;
  idempotencyKey: string;
  type: TransactionType;
  status: TransactionStatus;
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
  entryType: LedgerEntryType;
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

export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  severity: 'INFO' | 'WARNING' | 'SUCCESS';
  isRead: boolean;
  createdAt: string;
}

export interface DatabaseState {
  users: User[];
  profiles: CustomerProfile[];
  accounts: BankAccount[];
  transactions: Transaction[];
  ledgerEntries: LedgerEntry[];
  beneficiaries: Beneficiary[];
  aiChatHistory: AIChatMessage[];
  auditLogs: AuditLog[];
  notifications: Notification[];
}

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
  iat: number;
  exp: number;
}
