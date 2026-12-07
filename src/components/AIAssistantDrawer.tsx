import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Send, Trash2, X } from 'lucide-react';
import { apiRequest } from '../api.ts';
import type { AIChatMessage } from '../types.ts';

interface AIAssistantDrawerProps {
  isOpen: boolean;
  onToggle: (open: boolean) => void;
}

const STARTER_PROMPTS = [
  'What is my current account balance?',
  'How much did I spend this month?',
  'What are my top spending categories?',
  'Summarize my monthly expenses',
  'Show my recent transactions',
];

export function AIAssistantDrawer({ isOpen, onToggle }: AIAssistantDrawerProps) {
  const [messages, setMessages] = useState<AIChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    apiRequest<{ messages: AIChatMessage[] }>('/api/ai/history')
      .then((res) => setMessages(res.messages))
      .catch(() => {});
  }, [isOpen]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading]);

  async function sendQuestion(text: string) {
    const clean = text.trim();
    if (!clean || loading) return;
    setError(null);
    setInput('');
    setLoading(true);

    const optimisticUser: AIChatMessage = {
      id: `tmp_${Date.now()}`,
      userId: '',
      role: 'user',
      content: clean,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await apiRequest<{ userMessage: AIChatMessage; assistantMessage: AIChatMessage }>(
        '/api/ai/chat',
        {
          method: 'POST',
          body: JSON.stringify({ message: clean }),
        }
      );
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimisticUser.id),
        res.userMessage,
        res.assistantMessage,
      ]);
    } catch (err: unknown) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function handleClearHistory() {
    try {
      await apiRequest('/api/ai/history', { method: 'DELETE' });
      setMessages([]);
      setError(null);
    } catch (err: unknown) {
      setError((err as Error).message);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    sendQuestion(input);
  }

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          onClick={() => onToggle(true)}
          className="fixed right-6 bottom-6 z-40 flex items-center gap-2.5 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-lg transition-transform hover:scale-[1.02] hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-slate-900 dark:bg-teal-600 dark:hover:bg-teal-500"
        >
          <MessageSquare className="h-4 w-4" />
          <span className="whitespace-nowrap">AI Banking Assistant</span>
        </button>
      )}

      {isOpen && (
        <aside
          aria-label="AI Banking Assistant"
          className="fixed right-4 bottom-4 z-50 flex h-[min(620px,85vh)] w-[min(420px,calc(100vw-2rem))] flex-col rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Veridian AI Banking Assistant
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Read-only advisory · Scoped to your accounts
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleClearHistory}
                title="Clear chat history"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                aria-label="Clear chat history"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onToggle(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                aria-label="Close AI Banking Assistant"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto p-4 text-sm">
            {messages.length === 0 && (
              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
                <p>
                  Ask questions about your balances, monthly expenditure, top categories, or specific transactions.
                </p>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3.5 py-2.5 leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-slate-900 text-white dark:bg-teal-600'
                      : 'border border-slate-200 bg-slate-50 text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200'
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                  Analyzing your account ledger...
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
                {error}
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 px-3 pt-2.5 pb-3 dark:border-slate-800">
            <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1">
              {STARTER_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={loading}
                  onClick={() => sendQuestion(q)}
                  className="shrink-0 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {q}
                </button>
              ))}
            </div>

            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about balances, spending, or statements..."
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="rounded-lg bg-slate-900 p-2.5 text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-teal-600 dark:hover:bg-teal-500"
                aria-label="Send question"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </aside>
      )}
    </>
  );
}
