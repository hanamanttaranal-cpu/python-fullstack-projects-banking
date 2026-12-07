import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import crypto from 'node:crypto';
import { formatCents } from './money.ts';
import { bankStore } from './store.ts';
import type { AIChatMessage } from './types.ts';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    const err = new Error(
      'AI assistant is unavailable because GEMINI_API_KEY is not configured in Settings > Secrets.'
    ) as Error & { statusCode?: number };
    err.statusCode = 503;
    throw err;
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildAuthorizedCustomerContext(userId: string) {
  const db = bankStore.getSnapshot();
  const user = db.users.find((u) => u.id === userId);
  const profile = db.profiles.find((p) => p.userId === userId);
  const accounts = db.accounts.filter((a) => a.userId === userId);
  const ownedIds = new Set(accounts.map((a) => a.id));

  // Strictly filter transactions belonging to accounts owned by this user
  const userTransactions = db.transactions
    .filter(
      (t) =>
        (t.fromAccountId && ownedIds.has(t.fromAccountId)) ||
        (t.toAccountId && ownedIds.has(t.toAccountId))
    )
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const totalBalanceCents = accounts.reduce((acc, a) => acc + a.balanceCents, 0);

  const now = new Date();
  const currentMonthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

  let monthlyDepositsCents = 0;
  let monthlySpendCents = 0;
  const categorySpendMap = new Map<string, number>();

  for (const tx of userTransactions) {
    const txDate = new Date(tx.createdAt);
    if (txDate < currentMonthStart) continue;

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
      monthlyDepositsCents += tx.amountCents;
    }
    if (isOutgoing) {
      monthlySpendCents += tx.amountCents;
      categorySpendMap.set(
        tx.category,
        (categorySpendMap.get(tx.category) ?? 0) + tx.amountCents
      );
    }
  }

  const topCategories = Array.from(categorySpendMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([category, cents]) => ({
      category,
      amount: formatCents(cents),
    }));

  const recentTransactions = userTransactions.slice(0, 20).map((t) => ({
    txRef: t.txRef,
    date: t.createdAt.slice(0, 10),
    type: t.type,
    amount: formatCents(t.amountCents),
    category: t.category,
    description: t.description,
    fromAccount: t.fromAccountNumber,
    toAccount: t.toAccountNumber,
    flagged: t.flagged,
    flaggedReason: t.flaggedReason,
  }));

  const priorHistory = db.aiChatHistory
    .filter((m) => m.userId === userId)
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'Customer' : 'Assistant'}: ${m.content}`);

  return {
    customerName: profile?.fullName ?? user?.email ?? 'Customer',
    role: user?.role ?? 'CUSTOMER',
    monthlyBudget: profile?.monthlyBudgetCents ? formatCents(profile.monthlyBudgetCents) : 'Not set',
    totalBalance: formatCents(totalBalanceCents),
    accounts: accounts.map((a) => ({
      accountNumber: a.accountNumber,
      nickname: a.nickname,
      accountType: a.accountType,
      status: a.status,
      balance: formatCents(a.balanceCents),
    })),
    currentMonthSummary: {
      monthLabel: currentMonthStart.toISOString().slice(0, 7),
      totalDeposits: formatCents(monthlyDepositsCents),
      totalExpenditure: formatCents(monthlySpendCents),
      categoryBreakdown: topCategories,
    },
    recentTransactions,
    recentConversation: priorHistory,
  };
}

export async function askBankingAssistant(params: {
  userId: string;
  message: string;
}): Promise<{ userMessage: AIChatMessage; assistantMessage: AIChatMessage }> {
  const cleanPrompt = params.message.trim();
  if (!cleanPrompt) {
    throw new Error('Please enter a question for the banking assistant.');
  }
  if (cleanPrompt.length > 1000) {
    throw new Error('Question is too long (maximum 1,000 characters).');
  }

  const ai = getGeminiClient();
  const context = buildAuthorizedCustomerContext(params.userId);

  const systemInstruction = [
    'You are the Veridian Bank Read-Only AI Banking Assistant.',
    'Rules:',
    '1. Answer using ONLY the authorized customer account and transaction data provided below. Never reference or reveal any other customer.',
    '2. You are strictly READ-ONLY. You cannot execute transfers, deposits, withdrawals, freezes, or profile changes. If the customer asks you to perform a transaction, explain that you are read-only and guide them to use the Transfer, Deposit, or Withdraw tab.',
    '3. Be concise, accurate, and grounded in exact numbers from the context. Format monetary amounts clearly.',
    '4. If asked about unusual spending or budgeting, compare categories and transactions directly against the customer monthly budget and transaction history.',
    '5. Never invent transactions, account numbers, or balances that are not in the context.',
  ].join('\n');

  const promptBody = `Authorized Customer Data (JSON):\n${JSON.stringify(context, null, 2)}\n\nCustomer Question: ${cleanPrompt}`;

  let replyText: string;
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: promptBody,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });
    replyText = (response.text ?? '').trim();
    if (!replyText) {
      throw new Error('Empty response received from AI service.');
    }
  } catch (err: unknown) {
    const e = err as { status?: number; message?: string };
    const status = e.status ?? 502;
    const wrapped = new Error(
      status === 401 || status === 403
        ? 'Gemini API authentication failed. Please check GEMINI_API_KEY in Settings > Secrets.'
        : status === 429
          ? 'AI rate limit reached. Please wait a moment and try again.'
          : e.message || 'AI banking assistant encountered an upstream error.'
    ) as Error & { statusCode?: number };
    wrapped.statusCode = status;
    throw wrapped;
  }

  const now = new Date().toISOString();
  const userMessage: AIChatMessage = {
    id: `chat_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    userId: params.userId,
    role: 'user',
    content: cleanPrompt,
    createdAt: now,
  };
  const assistantMessage: AIChatMessage = {
    id: `chat_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`,
    userId: params.userId,
    role: 'assistant',
    content: replyText,
    createdAt: new Date(Date.now() + 10).toISOString(),
  };

  await bankStore.runAtomic((draft) => {
    draft.aiChatHistory.push(userMessage, assistantMessage);
  });

  return { userMessage, assistantMessage };
}
