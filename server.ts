import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { jsPDF } from 'jspdf';
import { askBankingAssistant } from './server/aiService.ts';
import {
  createDemoAccount,
  executeDeposit,
  executeTransfer,
  executeWithdrawal,
  toggleAccountFreeze,
  updateAlertResolution,
} from './server/bankingEngine.ts';
import { formatCents } from './server/money.ts';
import { hashPassword, signJwt, SlidingRateLimiter, verifyJwt, verifyPassword } from './server/security.ts';
import { bankStore } from './server/store.ts';
import type { AccountType, AlertStatus, JwtPayload, Transaction, UserRole } from './server/types.ts';

interface AuthenticatedRequest extends Request {
  auth?: JwtPayload;
}

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '256kb' }));

// Sliding window rate limiters
const authLimiter = new SlidingRateLimiter(60_000, 25);
const txLimiter = new SlidingRateLimiter(60_000, 40);
const aiLimiter = new SlidingRateLimiter(60_000, 15);

function clientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress ?? '127.0.0.1';
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifyJwt(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }

  const db = bankStore.getSnapshot();
  const user = db.users.find((u) => u.id === payload.sub);
  if (!user || !user.isActive) {
    res.status(403).json({ error: 'Account is inactive or suspended.' });
    return;
  }

  req.auth = payload;
  next();
}

function requireRole(roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.auth || !roles.includes(req.auth.role)) {
      res.status(403).json({ error: 'Insufficient role permissions for this resource.' });
      return;
    }
    next();
  };
}

function filterUserTransactions(
  userId: string,
  query: {
    search?: string;
    type?: string;
    category?: string;
    accountId?: string;
    startDate?: string;
    endDate?: string;
  }
): Transaction[] {
  const db = bankStore.getSnapshot();
  const ownedIds = new Set(db.accounts.filter((a) => a.userId === userId).map((a) => a.id));

  let list = db.transactions.filter(
    (t) =>
      (t.fromAccountId && ownedIds.has(t.fromAccountId)) ||
      (t.toAccountId && ownedIds.has(t.toAccountId))
  );

  if (query.accountId && query.accountId !== 'ALL') {
    list = list.filter(
      (t) => t.fromAccountId === query.accountId || t.toAccountId === query.accountId
    );
  }
  if (query.type && query.type !== 'ALL') {
    list = list.filter((t) => t.type === query.type);
  }
  if (query.category && query.category !== 'ALL') {
    list = list.filter((t) => t.category.toLowerCase() === query.category!.toLowerCase());
  }
  if (query.startDate) {
    const startMs = new Date(query.startDate).getTime();
    if (!Number.isNaN(startMs)) {
      list = list.filter((t) => new Date(t.createdAt).getTime() >= startMs);
    }
  }
  if (query.endDate) {
    const endMs = new Date(`${query.endDate}T23:59:59.999Z`).getTime();
    if (!Number.isNaN(endMs)) {
      list = list.filter((t) => new Date(t.createdAt).getTime() <= endMs);
    }
  }
  if (query.search && query.search.trim()) {
    const q = query.search.trim().toLowerCase();
    list = list.filter(
      (t) =>
        t.txRef.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        (t.fromAccountNumber && t.fromAccountNumber.includes(q)) ||
        (t.toAccountNumber && t.toAccountNumber.includes(q))
    );
  }

  return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

function buildPublicUserSession(userId: string) {
  const db = bankStore.getSnapshot();
  const user = db.users.find((u) => u.id === userId);
  if (!user) return null;
  const profile = db.profiles.find((p) => p.userId === userId) ?? null;
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    profile,
  };
}

// ==========================================
// AUTHENTICATION & PROFILE ROUTES
// ==========================================

app.post('/api/auth/register', async (req: Request, res: Response) => {
  const rate = authLimiter.check(clientIp(req));
  if (!rate.allowed) {
    res.status(429).json({ error: `Too many requests. Retry in ${rate.retryAfterSeconds}s.` });
    return;
  }

  try {
    const { email, password, fullName, phone, address } = req.body as {
      email?: string;
      password?: string;
      fullName?: string;
      phone?: string;
      address?: string;
    };

    const cleanEmail = String(email ?? '').trim().toLowerCase();
    const cleanName = String(fullName ?? '').trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      res.status(400).json({ error: 'Valid email address is required.' });
      return;
    }
    if (!cleanName || cleanName.length < 2) {
      res.status(400).json({ error: 'Full name is required.' });
      return;
    }
    if (!password || password.length < 8) {
      res.status(400).json({ error: 'Password must be at least 8 characters.' });
      return;
    }

    const passwordHash = hashPassword(password);
    const ip = clientIp(req);

    const createdUser = await bankStore.runAtomic((draft) => {
      if (draft.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
        throw new Error('An account with this email already exists.');
      }

      const now = new Date().toISOString();
      const userId = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const user = {
        id: userId,
        email: cleanEmail,
        passwordHash,
        role: 'CUSTOMER' as UserRole,
        isActive: true,
        isSandboxPersona: false,
        createdAt: now,
      };
      draft.users.push(user);

      draft.profiles.push({
        id: `prof_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
        userId,
        fullName: cleanName.slice(0, 80),
        phone: String(phone ?? '+1 (555) 010-0000').trim().slice(0, 30),
        address: String(address ?? 'San Francisco, CA').trim().slice(0, 160),
        kycStatus: 'VERIFIED',
        monthlyBudgetCents: 350000,
        updatedAt: now,
      });

      // Open initial checking account with $5,000.00 sandbox welcome credit (double-entry balanced)
      const takenNumbers = new Set(draft.accounts.map((a) => a.accountNumber));
      let accNum = `8849${crypto.randomInt(100000, 999999)}`;
      while (takenNumbers.has(accNum)) {
        accNum = `8849${crypto.randomInt(100000, 999999)}`;
      }
      const accountId = `acc_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const welcomeCents = 500000; // $5,000.00

      draft.accounts.push({
        id: accountId,
        userId,
        accountNumber: accNum,
        routingNumber: '021000021',
        nickname: 'Primary Demo Checking',
        accountType: 'CHECKING',
        status: 'ACTIVE',
        balanceCents: welcomeCents,
        currency: 'USD',
        createdAt: now,
      });

      const txId = `txn_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
      const txRef = `TXN-${new Date().getUTCFullYear()}-REG-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      draft.transactions.unshift({
        id: txId,
        txRef,
        idempotencyKey: `welcome_${userId}`,
        type: 'DEPOSIT',
        status: 'COMPLETED',
        amountCents: welcomeCents,
        category: 'Opening Bonus',
        description: 'Sandbox Welcome Deposit',
        fromAccountId: null,
        toAccountId: accountId,
        fromAccountNumber: null,
        toAccountNumber: accNum,
        initiatedByUserId: userId,
        flagged: false,
        flaggedReason: null,
        alertStatus: 'NONE',
        alertNotes: null,
        createdAt: now,
      });

      draft.ledgerEntries.push(
        {
          id: `led_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          transactionId: txId,
          accountId: null,
          glCode: 'GL-1001-VAULT',
          entryType: 'DEBIT',
          amountCents: welcomeCents,
          balanceAfterCents: null,
          createdAt: now,
        },
        {
          id: `led_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          transactionId: txId,
          accountId,
          glCode: `ACCT-${accNum}`,
          entryType: 'CREDIT',
          amountCents: welcomeCents,
          balanceAfterCents: welcomeCents,
          createdAt: now,
        }
      );

      draft.auditLogs.unshift({
        id: `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
        actorUserId: userId,
        actorEmail: cleanEmail,
        actorRole: 'CUSTOMER',
        action: 'CUSTOMER_REGISTERED',
        targetType: 'User',
        targetId: userId,
        details: `Registered new customer and provisioned checking account ${accNum}.`,
        ipAddress: ip,
        createdAt: now,
      });

      draft.notifications.unshift({
        id: `not_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
        userId,
        title: 'Welcome to Veridian Bank',
        message: `Your demo checking account ${accNum} has been credited with $5,000.00.`,
        severity: 'SUCCESS',
        isRead: false,
        createdAt: now,
      });

      return user;
    });

    const token = signJwt(createdUser);
    res.status(201).json({ token, user: buildPublicUserSession(createdUser.id) });
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const rate = authLimiter.check(clientIp(req));
  if (!rate.allowed) {
    res.status(429).json({ error: `Too many login attempts. Retry in ${rate.retryAfterSeconds}s.` });
    return;
  }

  const { email, password } = req.body as { email?: string; password?: string };
  const cleanEmail = String(email ?? '').trim().toLowerCase();
  if (!cleanEmail || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const db = bankStore.getSnapshot();
  const user = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
  if (!user || user.isSandboxPersona || !verifyPassword(password, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }
  if (!user.isActive) {
    res.status(403).json({ error: 'This account is suspended. Contact an administrator.' });
    return;
  }

  const ip = clientIp(req);
  await bankStore.runAtomic((draft) => {
    draft.auditLogs.unshift({
      id: `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      actorUserId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: 'USER_LOGIN',
      targetType: 'Session',
      targetId: user.id,
      details: `Authenticated via password login (${user.role}).`,
      ipAddress: ip,
      createdAt: new Date().toISOString(),
    });
  });

  const token = signJwt(user);
  res.json({ token, user: buildPublicUserSession(user.id) });
});

// Dedicated sandbox persona switcher (explicitly simulated demo accounts; zero hardcoded credentials)
app.post('/api/auth/sandbox-login', async (req: Request, res: Response) => {
  const rate = authLimiter.check(clientIp(req));
  if (!rate.allowed) {
    res.status(429).json({ error: `Rate limit reached. Retry in ${rate.retryAfterSeconds}s.` });
    return;
  }

  const { personaRole } = req.body as { personaRole?: UserRole };
  const db = bankStore.getSnapshot();
  const target = db.users.find((u) => u.isSandboxPersona && u.role === personaRole && u.isActive);
  if (!target) {
    res.status(404).json({ error: 'Sandbox persona not found or inactive.' });
    return;
  }

  const ip = clientIp(req);
  await bankStore.runAtomic((draft) => {
    draft.auditLogs.unshift({
      id: `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
      actorUserId: target.id,
      actorEmail: target.email,
      actorRole: target.role,
      action: 'SANDBOX_SESSION_STARTED',
      targetType: 'Session',
      targetId: target.id,
      details: `Started simulated ${target.role} sandbox session.`,
      ipAddress: ip,
      createdAt: new Date().toISOString(),
    });
  });

  const token = signJwt(target);
  res.json({ token, user: buildPublicUserSession(target.id) });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const session = buildPublicUserSession(req.auth!.sub);
  if (!session) {
    res.status(404).json({ error: 'User profile not found.' });
    return;
  }
  res.json({ user: session });
});

app.patch('/api/profile', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { fullName, phone, address, monthlyBudget } = req.body as {
      fullName?: string;
      phone?: string;
      address?: string;
      monthlyBudget?: number | string;
    };

    const updated = await bankStore.runAtomic((draft) => {
      const profile = draft.profiles.find((p) => p.userId === req.auth!.sub);
      if (!profile) throw new Error('Profile not found.');

      if (fullName && fullName.trim().length >= 2) {
        profile.fullName = fullName.trim().slice(0, 80);
      }
      if (phone !== undefined) {
        profile.phone = String(phone).trim().slice(0, 30);
      }
      if (address !== undefined) {
        profile.address = String(address).trim().slice(0, 160);
      }
      if (monthlyBudget !== undefined && monthlyBudget !== '') {
        const num = Number(monthlyBudget);
        if (!Number.isFinite(num) || num < 0 || num > 1_000_000) {
          throw new Error('Monthly budget must be between $0 and $1,000,000.');
        }
        profile.monthlyBudgetCents = Math.round(num * 100);
      }
      profile.updatedAt = new Date().toISOString();

      draft.auditLogs.unshift({
        id: `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
        actorUserId: req.auth!.sub,
        actorEmail: req.auth!.email,
        actorRole: req.auth!.role,
        action: 'PROFILE_UPDATED',
        targetType: 'CustomerProfile',
        targetId: profile.id,
        details: 'Updated profile details and budgeting preferences.',
        ipAddress: clientIp(req),
        createdAt: profile.updatedAt,
      });

      return profile;
    });

    res.json({ profile: updated });
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

// ==========================================
// CUSTOMER BANKING & TRANSACTION ROUTES
// ==========================================

app.get('/api/accounts', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = bankStore.getSnapshot();
  const accounts = db.accounts.filter((a) => a.userId === req.auth!.sub);
  const totalBalanceCents = accounts.reduce((acc, a) => acc + a.balanceCents, 0);
  res.json({ accounts, totalBalanceCents });
});

app.post('/api/accounts', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { accountType, nickname } = req.body as { accountType?: AccountType; nickname?: string };
    const allowedTypes: AccountType[] = ['CHECKING', 'SAVINGS', 'RESERVE'];
    const selectedType = allowedTypes.includes(accountType as AccountType)
      ? (accountType as AccountType)
      : 'CHECKING';
    const account = await createDemoAccount({
      userId: req.auth!.sub,
      accountType: selectedType,
      nickname: nickname ?? `${selectedType} Account`,
      ipAddress: clientIp(req),
    });
    res.status(201).json({ account });
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/transactions/deposit', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const rate = txLimiter.check(req.auth!.sub);
  if (!rate.allowed) {
    res.status(429).json({ error: `Transaction rate limit reached. Retry in ${rate.retryAfterSeconds}s.` });
    return;
  }

  try {
    const { accountId, amount, category, description, idempotencyKey } = req.body as {
      accountId: string;
      amount: string | number;
      category?: string;
      description?: string;
      idempotencyKey?: string;
    };
    const result = await executeDeposit({
      userId: req.auth!.sub,
      accountId,
      amount,
      category: category ?? 'Deposit',
      description: description ?? 'ACH / Direct Deposit',
      idempotencyKey: idempotencyKey ?? crypto.randomUUID(),
      ipAddress: clientIp(req),
    });
    res.status(result.deduplicated ? 200 : 201).json(result);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/transactions/withdraw', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const rate = txLimiter.check(req.auth!.sub);
  if (!rate.allowed) {
    res.status(429).json({ error: `Transaction rate limit reached. Retry in ${rate.retryAfterSeconds}s.` });
    return;
  }

  try {
    const { accountId, amount, category, description, idempotencyKey } = req.body as {
      accountId: string;
      amount: string | number;
      category?: string;
      description?: string;
      idempotencyKey?: string;
    };
    const result = await executeWithdrawal({
      userId: req.auth!.sub,
      accountId,
      amount,
      category: category ?? 'General Expense',
      description: description ?? 'Cash / Merchant Withdrawal',
      idempotencyKey: idempotencyKey ?? crypto.randomUUID(),
      ipAddress: clientIp(req),
    });
    res.status(result.deduplicated ? 200 : 201).json(result);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/transactions/transfer', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const rate = txLimiter.check(req.auth!.sub);
  if (!rate.allowed) {
    res.status(429).json({ error: `Transaction rate limit reached. Retry in ${rate.retryAfterSeconds}s.` });
    return;
  }

  try {
    const { fromAccountId, toAccountNumber, amount, category, description, idempotencyKey } = req.body as {
      fromAccountId: string;
      toAccountNumber: string;
      amount: string | number;
      category?: string;
      description?: string;
      idempotencyKey?: string;
    };
    const result = await executeTransfer({
      userId: req.auth!.sub,
      fromAccountId,
      toAccountNumber,
      amount,
      category: category ?? 'Internal Transfer',
      description: description ?? '',
      idempotencyKey: idempotencyKey ?? crypto.randomUUID(),
      ipAddress: clientIp(req),
    });
    res.status(result.deduplicated ? 200 : 201).json(result);
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get('/api/transactions', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const transactions = filterUserTransactions(req.auth!.sub, {
    search: req.query.search as string | undefined,
    type: req.query.type as string | undefined,
    category: req.query.category as string | undefined,
    accountId: req.query.accountId as string | undefined,
    startDate: req.query.startDate as string | undefined,
    endDate: req.query.endDate as string | undefined,
  });
  res.json({ transactions });
});

app.get('/api/transactions/:id/ledger', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = bankStore.getSnapshot();
  const tx = db.transactions.find((t) => t.id === req.params.id);
  if (!tx) {
    res.status(404).json({ error: 'Transaction not found.' });
    return;
  }

  const isStaff = req.auth!.role === 'ADMIN' || req.auth!.role === 'SUPPORT';
  if (!isStaff) {
    const ownedIds = new Set(db.accounts.filter((a) => a.userId === req.auth!.sub).map((a) => a.id));
    const hasAccess =
      (tx.fromAccountId && ownedIds.has(tx.fromAccountId)) ||
      (tx.toAccountId && ownedIds.has(tx.toAccountId));
    if (!hasAccess) {
      res.status(403).json({ error: 'Unauthorized to view this ledger entry.' });
      return;
    }
  }

  const ledgerEntries = db.ledgerEntries.filter((l) => l.transactionId === tx.id);
  res.json({ transaction: tx, ledgerEntries });
});

app.get('/api/transactions/export/csv', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const transactions = filterUserTransactions(req.auth!.sub, {
    search: req.query.search as string | undefined,
    type: req.query.type as string | undefined,
    category: req.query.category as string | undefined,
    accountId: req.query.accountId as string | undefined,
    startDate: req.query.startDate as string | undefined,
    endDate: req.query.endDate as string | undefined,
  });

  const escapeCsv = (val: string | null | undefined) => {
    const s = String(val ?? '');
    return `"${s.replace(/"/g, '""')}"`;
  };

  const rows = [
    ['Reference', 'Timestamp (UTC)', 'Type', 'Category', 'Description', 'From Account', 'To Account', 'Amount (USD)', 'Status'].join(','),
    ...transactions.map((t) =>
      [
        escapeCsv(t.txRef),
        escapeCsv(t.createdAt),
        escapeCsv(t.type),
        escapeCsv(t.category),
        escapeCsv(t.description),
        escapeCsv(t.fromAccountNumber ?? 'VAULT-GL'),
        escapeCsv(t.toAccountNumber ?? 'VAULT-GL'),
        escapeCsv((t.amountCents / 100).toFixed(2)),
        escapeCsv(t.flagged ? 'FLAGGED' : t.status),
      ].join(',')
    ),
  ];

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="veridian-statement.csv"');
  res.send(rows.join('\n'));
});

app.get('/api/transactions/export/pdf', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = bankStore.getSnapshot();
  const profile = db.profiles.find((p) => p.userId === req.auth!.sub);
  const accounts = db.accounts.filter((a) => a.userId === req.auth!.sub);
  const transactions = filterUserTransactions(req.auth!.sub, {
    search: req.query.search as string | undefined,
    type: req.query.type as string | undefined,
    category: req.query.category as string | undefined,
    accountId: req.query.accountId as string | undefined,
    startDate: req.query.startDate as string | undefined,
    endDate: req.query.endDate as string | undefined,
  });

  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('VERIDIAN BANK — ACCOUNT STATEMENT', 40, 48);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`Account Holder: ${profile?.fullName ?? req.auth!.email}`, 40, 72);
  doc.text(`Generated: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC`, 40, 86);
  const totalCents = accounts.reduce((acc, a) => acc + a.balanceCents, 0);
  doc.text(`Consolidated Balance: ${formatCents(totalCents)} (${accounts.length} active accounts)`, 40, 100);

  let y = 132;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Date', 40, y);
  doc.text('Reference', 105, y);
  doc.text('Type', 215, y);
  doc.text('Category', 275, y);
  doc.text('Description', 360, y);
  doc.text('Amount', 525, y);
  doc.line(40, y + 4, 572, y + 4);
  y += 18;

  doc.setFont('helvetica', 'normal');
  for (const t of transactions.slice(0, 40)) {
    if (y > 740) {
      doc.addPage();
      y = 48;
    }
    doc.text(t.createdAt.slice(0, 10), 40, y);
    doc.text(t.txRef.slice(0, 18), 105, y);
    doc.text(t.type, 215, y);
    doc.text(t.category.slice(0, 15), 275, y);
    doc.text(t.description.slice(0, 28), 360, y);
    doc.text(formatCents(t.amountCents), 525, y);
    y += 16;
  }

  const pdfBytes = Buffer.from(doc.output('arraybuffer'));
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="veridian-statement.pdf"');
  res.send(pdfBytes);
});

app.get('/api/analytics/summary', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = bankStore.getSnapshot();
  const accounts = db.accounts.filter((a) => a.userId === req.auth!.sub);
  const ownedIds = new Set(accounts.map((a) => a.id));

  const userTx = db.transactions.filter(
    (t) =>
      (t.fromAccountId && ownedIds.has(t.fromAccountId)) ||
      (t.toAccountId && ownedIds.has(t.toAccountId))
  );

  const totalBalanceCents = accounts.reduce((acc, a) => acc + a.balanceCents, 0);
  let totalDepositsCents = 0;
  let totalWithdrawalsCents = 0;

  const now = new Date();
  const currentMonthKey = now.toISOString().slice(0, 7);
  let monthlyExpenditureCents = 0;

  const categoryTotals = new Map<string, number>();
  const monthlyMap = new Map<string, { depositsCents: number; spendingCents: number }>();

  // Prepare last 5 months keys chronologically
  for (let i = 4; i >= 0; i--) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const key = d.toISOString().slice(0, 7);
    monthlyMap.set(key, { depositsCents: 0, spendingCents: 0 });
  }

  for (const tx of userTx) {
    const monthKey = tx.createdAt.slice(0, 7);
    const bucket = monthlyMap.get(monthKey);

    const isOutgoing =
      (tx.type === 'WITHDRAWAL' && tx.fromAccountId && ownedIds.has(tx.fromAccountId)) ||
      (tx.type === 'TRANSFER' &&
        tx.fromAccountId &&
        ownedIds.has(tx.fromAccountId) &&
        !(tx.toAccountId && ownedIds.has(tx.toAccountId)));

    const isIncoming =
      (tx.type === 'DEPOSIT' && tx.toAccountId && ownedIds.has(tx.toAccountId)) ||
      (tx.type === 'TRANSFER' &&
        tx.toAccountId &&
        ownedIds.has(tx.toAccountId) &&
        !(tx.fromAccountId && ownedIds.has(tx.fromAccountId)));

    if (isIncoming) {
      totalDepositsCents += tx.amountCents;
      if (bucket) bucket.depositsCents += tx.amountCents;
    }
    if (isOutgoing) {
      totalWithdrawalsCents += tx.amountCents;
      if (bucket) bucket.spendingCents += tx.amountCents;
      if (monthKey === currentMonthKey) {
        monthlyExpenditureCents += tx.amountCents;
      }
      categoryTotals.set(tx.category, (categoryTotals.get(tx.category) ?? 0) + tx.amountCents);
    }
  }

  const categoryBreakdown = Array.from(categoryTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([category, amountCents]) => ({ category, amountCents }));

  const monthlySeries = Array.from(monthlyMap.entries()).map(([month, vals]) => ({
    month,
    depositsCents: vals.depositsCents,
    spendingCents: vals.spendingCents,
  }));

  res.json({
    totalBalanceCents,
    totalDepositsCents,
    totalWithdrawalsCents,
    monthlyExpenditureCents,
    transactionCount: userTx.length,
    categoryBreakdown,
    monthlySeries,
  });
});

// ==========================================
// BENEFICIARIES & NOTIFICATIONS
// ==========================================

app.get('/api/beneficiaries', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = bankStore.getSnapshot();
  const beneficiaries = db.beneficiaries.filter((b) => b.userId === req.auth!.sub);
  res.json({ beneficiaries });
});

app.post('/api/beneficiaries', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const { name, accountNumber, nickname } = req.body as {
      name?: string;
      accountNumber?: string;
      nickname?: string;
    };
    const cleanName = String(name ?? '').trim();
    const cleanAcc = String(accountNumber ?? '').trim();
    if (!cleanName || !cleanAcc) {
      res.status(400).json({ error: 'Beneficiary name and account number are required.' });
      return;
    }

    const beneficiary = await bankStore.runAtomic((draft) => {
      const targetAcc = draft.accounts.find((a) => a.accountNumber === cleanAcc);
      if (!targetAcc) {
        throw new Error(`Account ${cleanAcc} does not exist in Veridian Bank.`);
      }
      const item = {
        id: `ben_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
        userId: req.auth!.sub,
        name: cleanName.slice(0, 60),
        accountNumber: cleanAcc,
        bankName: 'Veridian Bank',
        nickname: String(nickname ?? cleanName).trim().slice(0, 60),
        createdAt: new Date().toISOString(),
      };
      draft.beneficiaries.push(item);
      return item;
    });

    res.status(201).json({ beneficiary });
  } catch (err: unknown) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.delete('/api/beneficiaries/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  await bankStore.runAtomic((draft) => {
    draft.beneficiaries = draft.beneficiaries.filter(
      (b) => !(b.id === req.params.id && b.userId === req.auth!.sub)
    );
  });
  res.json({ ok: true });
});

app.get('/api/notifications', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = bankStore.getSnapshot();
  const notifications = db.notifications
    .filter((n) => n.userId === req.auth!.sub)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  res.json({ notifications });
});

app.post('/api/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  await bankStore.runAtomic((draft) => {
    const item = draft.notifications.find(
      (n) => n.id === req.params.id && n.userId === req.auth!.sub
    );
    if (item) item.isRead = true;
  });
  res.json({ ok: true });
});

// ==========================================
// AI BANKING ASSISTANT (READ-ONLY)
// ==========================================

app.get('/api/ai/history', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const db = bankStore.getSnapshot();
  const messages = db.aiChatHistory.filter((m) => m.userId === req.auth!.sub);
  res.json({ messages });
});

app.delete('/api/ai/history', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  await bankStore.runAtomic((draft) => {
    draft.aiChatHistory = draft.aiChatHistory.filter((m) => m.userId !== req.auth!.sub);
  });
  res.json({ ok: true });
});

app.post('/api/ai/chat', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const rate = aiLimiter.check(req.auth!.sub);
  if (!rate.allowed) {
    res.status(429).json({ error: `AI assistant rate limit reached. Retry in ${rate.retryAfterSeconds}s.` });
    return;
  }

  try {
    const { message } = req.body as { message?: string };
    const result = await askBankingAssistant({
      userId: req.auth!.sub,
      message: message ?? '',
    });
    res.json(result);
  } catch (err: unknown) {
    const e = err as Error & { statusCode?: number };
    res.status(e.statusCode ?? 500).json({ error: e.message });
  }
});

// ==========================================
// BANK ADMIN ROUTES (RBAC: ADMIN ONLY)
// ==========================================

app.get(
  '/api/admin/overview',
  requireAuth,
  requireRole(['ADMIN']),
  (_req: AuthenticatedRequest, res: Response) => {
    const db = bankStore.getSnapshot();
    const totalCustodyCents = db.accounts.reduce((acc, a) => acc + a.balanceCents, 0);
    const totalVolumeCents = db.transactions.reduce((acc, t) => acc + t.amountCents, 0);
    const openAlerts = db.transactions.filter((t) => t.flagged && t.alertStatus === 'OPEN').length;
    const frozenAccounts = db.accounts.filter((a) => a.status === 'FROZEN').length;
    const customerCount = db.users.filter((u) => u.role === 'CUSTOMER').length;
    const supportAgentCount = db.users.filter((u) => u.role === 'SUPPORT').length;

    res.json({
      stats: {
        totalCustodyCents,
        totalVolumeCents,
        totalTransactions: db.transactions.length,
        totalAccounts: db.accounts.length,
        frozenAccounts,
        openAlerts,
        customerCount,
        supportAgentCount,
      },
    });
  }
);

app.get(
  '/api/admin/customers',
  requireAuth,
  requireRole(['ADMIN', 'SUPPORT']),
  (_req: AuthenticatedRequest, res: Response) => {
    const db = bankStore.getSnapshot();
    const customers = db.users
      .filter((u) => u.role === 'CUSTOMER')
      .map((u) => {
        const profile = db.profiles.find((p) => p.userId === u.id) ?? null;
        const accounts = db.accounts.filter((a) => a.userId === u.id);
        const totalBalanceCents = accounts.reduce((acc, a) => acc + a.balanceCents, 0);
        return {
          id: u.id,
          email: u.email,
          isActive: u.isActive,
          createdAt: u.createdAt,
          profile,
          accounts,
          totalBalanceCents,
        };
      });
    res.json({ customers });
  }
);

app.get(
  '/api/admin/accounts',
  requireAuth,
  requireRole(['ADMIN', 'SUPPORT']),
  (_req: AuthenticatedRequest, res: Response) => {
    const db = bankStore.getSnapshot();
    const accounts = db.accounts.map((a) => {
      const owner = db.users.find((u) => u.id === a.userId);
      const profile = db.profiles.find((p) => p.userId === a.userId);
      return {
        ...a,
        ownerEmail: owner?.email ?? 'unknown',
        ownerName: profile?.fullName ?? owner?.email ?? 'Unknown',
      };
    });
    res.json({ accounts });
  }
);

app.post(
  '/api/admin/accounts/:id/freeze',
  requireAuth,
  requireRole(['ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { reason } = req.body as { reason?: string };
      const account = await toggleAccountFreeze({
        adminUserId: req.auth!.sub,
        accountId: req.params.id,
        targetStatus: 'FROZEN',
        reason: reason ?? 'Compliance hold',
        ipAddress: clientIp(req),
      });
      res.json({ account });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  }
);

app.post(
  '/api/admin/accounts/:id/unfreeze',
  requireAuth,
  requireRole(['ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { reason } = req.body as { reason?: string };
      const account = await toggleAccountFreeze({
        adminUserId: req.auth!.sub,
        accountId: req.params.id,
        targetStatus: 'ACTIVE',
        reason: reason ?? 'Verified and restored',
        ipAddress: clientIp(req),
      });
      res.json({ account });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  }
);

app.get(
  '/api/admin/transactions',
  requireAuth,
  requireRole(['ADMIN', 'SUPPORT']),
  (_req: AuthenticatedRequest, res: Response) => {
    const db = bankStore.getSnapshot();
    const transactions = [...db.transactions].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    res.json({ transactions });
  }
);

app.get(
  '/api/admin/alerts',
  requireAuth,
  requireRole(['ADMIN', 'SUPPORT']),
  (_req: AuthenticatedRequest, res: Response) => {
    const db = bankStore.getSnapshot();
    const alerts = db.transactions
      .filter((t) => t.flagged)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    res.json({ alerts });
  }
);

app.post(
  '/api/admin/alerts/:id/resolve',
  requireAuth,
  requireRole(['ADMIN', 'SUPPORT']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { alertStatus, notes } = req.body as { alertStatus?: AlertStatus; notes?: string };
      const allowed: AlertStatus[] = ['OPEN', 'REVIEWED', 'CLEARED', 'ESCALATED'];
      const nextStatus = allowed.includes(alertStatus as AlertStatus)
        ? (alertStatus as AlertStatus)
        : 'REVIEWED';
      const transaction = await updateAlertResolution({
        actorUserId: req.auth!.sub,
        transactionId: req.params.id,
        alertStatus: nextStatus,
        notes: notes ?? '',
        ipAddress: clientIp(req),
      });
      res.json({ transaction });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  }
);

app.get(
  '/api/admin/audit-logs',
  requireAuth,
  requireRole(['ADMIN']),
  (_req: AuthenticatedRequest, res: Response) => {
    const db = bankStore.getSnapshot();
    res.json({ auditLogs: db.auditLogs.slice(0, 150) });
  }
);

app.get(
  '/api/admin/support-agents',
  requireAuth,
  requireRole(['ADMIN']),
  (_req: AuthenticatedRequest, res: Response) => {
    const db = bankStore.getSnapshot();
    const agents = db.users
      .filter((u) => u.role === 'SUPPORT')
      .map((u) => ({
        id: u.id,
        email: u.email,
        isActive: u.isActive,
        createdAt: u.createdAt,
        fullName: db.profiles.find((p) => p.userId === u.id)?.fullName ?? u.email,
      }));
    res.json({ agents });
  }
);

app.post(
  '/api/admin/support-agents',
  requireAuth,
  requireRole(['ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { email, fullName, password } = req.body as {
        email?: string;
        fullName?: string;
        password?: string;
      };
      const cleanEmail = String(email ?? '').trim().toLowerCase();
      const cleanName = String(fullName ?? '').trim();
      if (!cleanEmail || !cleanEmail.includes('@') || !cleanName || !password || password.length < 8) {
        res.status(400).json({ error: 'Valid email, full name, and 8+ character password required.' });
        return;
      }

      const passwordHash = hashPassword(password);
      const created = await bankStore.runAtomic((draft) => {
        if (draft.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
          throw new Error('User with this email already exists.');
        }
        const now = new Date().toISOString();
        const userId = `usr_supp_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`;
        draft.users.push({
          id: userId,
          email: cleanEmail,
          passwordHash,
          role: 'SUPPORT',
          isActive: true,
          isSandboxPersona: false,
          createdAt: now,
        });
        draft.profiles.push({
          id: `prof_${crypto.randomUUID().replace(/-/g, '').slice(0, 10)}`,
          userId,
          fullName: cleanName.slice(0, 80),
          phone: '+1 (415) 555-0199',
          address: '1 Veridian Plaza, San Francisco, CA 94105',
          kycStatus: 'VERIFIED',
          monthlyBudgetCents: 0,
          updatedAt: now,
        });
        draft.auditLogs.unshift({
          id: `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          actorUserId: req.auth!.sub,
          actorEmail: req.auth!.email,
          actorRole: 'ADMIN',
          action: 'SUPPORT_AGENT_CREATED',
          targetType: 'User',
          targetId: cleanEmail,
          details: `Onboarded new Support Agent ${cleanName} (${cleanEmail}).`,
          ipAddress: clientIp(req),
          createdAt: now,
        });
        return { id: userId, email: cleanEmail, fullName: cleanName, isActive: true, createdAt: now };
      });
      res.status(201).json({ agent: created });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  }
);

app.post(
  '/api/admin/support-agents/:id/toggle',
  requireAuth,
  requireRole(['ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const updated = await bankStore.runAtomic((draft) => {
        const agent = draft.users.find((u) => u.id === req.params.id && u.role === 'SUPPORT');
        if (!agent) throw new Error('Support agent not found.');
        agent.isActive = !agent.isActive;
        draft.auditLogs.unshift({
          id: `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          actorUserId: req.auth!.sub,
          actorEmail: req.auth!.email,
          actorRole: 'ADMIN',
          action: agent.isActive ? 'SUPPORT_AGENT_ACTIVATED' : 'SUPPORT_AGENT_SUSPENDED',
          targetType: 'User',
          targetId: agent.email,
          details: `${agent.isActive ? 'Activated' : 'Suspended'} support agent ${agent.email}.`,
          ipAddress: clientIp(req),
          createdAt: new Date().toISOString(),
        });
        return { id: agent.id, isActive: agent.isActive };
      });
      res.json({ agent: updated });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  }
);

// Support agent customer advisory notification
app.post(
  '/api/support/notify',
  requireAuth,
  requireRole(['SUPPORT', 'ADMIN']),
  async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { userId, title, message } = req.body as {
        userId?: string;
        title?: string;
        message?: string;
      };
      if (!userId || !title?.trim() || !message?.trim()) {
        res.status(400).json({ error: 'Customer ID, subject title, and message are required.' });
        return;
      }

      const notif = await bankStore.runAtomic((draft) => {
        const target = draft.users.find((u) => u.id === userId && u.role === 'CUSTOMER');
        if (!target) throw new Error('Target customer not found.');
        const now = new Date().toISOString();
        const item = {
          id: `not_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          userId: target.id,
          title: title.trim().slice(0, 80),
          message: message.trim().slice(0, 300),
          severity: 'INFO' as const,
          isRead: false,
          createdAt: now,
        };
        draft.notifications.unshift(item);
        draft.auditLogs.unshift({
          id: `aud_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
          actorUserId: req.auth!.sub,
          actorEmail: req.auth!.email,
          actorRole: req.auth!.role,
          action: 'SUPPORT_NOTIFICATION_SENT',
          targetType: 'User',
          targetId: target.email,
          details: `Dispatched support message "${item.title}" to ${target.email}.`,
          ipAddress: clientIp(req),
          createdAt: now,
        });
        return item;
      });
      res.status(201).json({ notification: notif });
    } catch (err: unknown) {
      res.status(400).json({ error: (err as Error).message });
    }
  }
);

// Health endpoint
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'veridian-bank' });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Veridian Bank server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
