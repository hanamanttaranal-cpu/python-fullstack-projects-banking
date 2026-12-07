import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Bell,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  ShieldAlert,
  Sun,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, setAuthToken } from './api.ts';
import { AIAssistantDrawer } from './components/AIAssistantDrawer.tsx';
import { AdminWorkspace, type AdminTab } from './components/AdminWorkspace.tsx';
import { AuthScreen } from './components/AuthScreen.tsx';
import { CustomerWorkspace, type CustomerTab } from './components/CustomerWorkspace.tsx';
import { SupportWorkspace, type SupportTab } from './components/SupportWorkspace.tsx';
import type { BankNotification, SessionUser } from './types.ts';

export default function App() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [darkMode, setDarkMode] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [customerTab, setCustomerTab] = useState<CustomerTab>('overview');
  const [adminTab, setAdminTab] = useState<AdminTab>('overview');
  const [supportTab, setSupportTab] = useState<SupportTab>('customers');

  const [aiOpen, setAiOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState<BankNotification[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  const loadNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiRequest<{ notifications: BankNotification[] }>('/api/notifications');
      setNotifications(res.notifications);
    } catch {
      // Ignore transient errors
    }
  }, [user]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  async function markNotificationRead(id: string) {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'POST' });
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  }

  function handleSignOut() {
    setAuthToken(null);
    setUser(null);
    setAiOpen(false);
    setNotifOpen(false);
    setCustomerTab('overview');
    setAdminTab('overview');
    setSupportTab('customers');
  }

  if (!user) {
    return (
      <AuthScreen
        onAuthenticated={(u) => setUser(u)}
        darkMode={darkMode}
        onToggleTheme={() => setDarkMode((d) => !d)}
      />
    );
  }

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const navItems =
    user.role === 'CUSTOMER'
      ? [
          { id: 'overview' as const, label: 'Overview & Analytics', icon: LayoutDashboard },
          { id: 'move-money' as const, label: 'Move Money', icon: ArrowLeftRight },
          { id: 'transactions' as const, label: 'Statements & Ledger', icon: FileSpreadsheet },
          { id: 'profile' as const, label: 'Profile & Budget', icon: UserCog },
        ]
      : user.role === 'ADMIN'
        ? [
            { id: 'overview' as const, label: 'Operations Overview', icon: LayoutDashboard },
            { id: 'accounts' as const, label: 'Accounts & Freeze', icon: Users },
            { id: 'alerts' as const, label: 'Suspicious Alerts', icon: ShieldAlert },
            { id: 'team' as const, label: 'Support Agents', icon: UserCog },
            { id: 'audit' as const, label: 'Audit Logs', icon: Activity },
          ]
        : [
            { id: 'customers' as const, label: 'Customer Lookup', icon: Users },
            { id: 'alerts' as const, label: 'Alert Triage Queue', icon: ShieldAlert },
          ];

  const activeTabId =
    user.role === 'CUSTOMER'
      ? customerTab
      : user.role === 'ADMIN'
        ? adminTab
        : supportTab;

  const currentBreadcrumbLabel =
    navItems.find((i) => i.id === activeTabId)?.label ?? 'Dashboard';

  function selectNav(id: string) {
    if (user?.role === 'CUSTOMER') setCustomerTab(id as CustomerTab);
    if (user?.role === 'ADMIN') setAdminTab(id as AdminTab);
    if (user?.role === 'SUPPORT') setSupportTab(id as SupportTab);
    setMobileMenuOpen(false);
  }

  const roleLabel =
    user.role === 'CUSTOMER'
      ? 'Personal Banking'
      : user.role === 'ADMIN'
        ? 'Bank Operations Admin'
        : 'Customer Support Desk';

  const displayName = user.profile?.fullName ?? user.email;
  const initials = displayName
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-200 bg-white p-5 lg:flex dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-6">
          <div className="px-2">
            <div className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
              Veridian Bank
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{roleLabel}</div>
          </div>

          <nav className="space-y-1" aria-label="Workspace navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = item.id === activeTabId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectNav(item.id)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-slate-900 text-white dark:bg-teal-600 dark:text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="flex items-center gap-3 px-1">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-900 font-display text-xs font-bold text-white dark:bg-slate-800">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                {displayName}
              </div>
              <div className="truncate text-xs text-slate-500 dark:text-slate-400">{user.email}</div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{darkMode ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 flex-col justify-between bg-white p-5 dark:bg-slate-900">
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="font-display text-lg font-bold">Veridian Bank</div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="rounded-lg p-1.5 text-slate-500"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <nav className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectNav(item.id)}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium ${
                        item.id === activeTabId
                          ? 'bg-slate-900 text-white dark:bg-teal-600'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 py-2.5 text-sm font-medium dark:border-slate-700"
            >
              <LogOut className="h-4 w-4" />
              <span>Sign Out</span>
            </button>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="truncate text-sm text-slate-500 dark:text-slate-400">
              <span>{roleLabel}</span>
              <span className="mx-2" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {currentBreadcrumbLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => {
                setNotifOpen((o) => !o);
                loadNotifications();
              }}
              className="relative inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>Inbox ({unreadCount})</span>
            </button>

            {user.role === 'CUSTOMER' && (
              <button
                type="button"
                onClick={() => setCustomerTab('move-money')}
                className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0 dark:bg-teal-600 dark:hover:bg-teal-500"
              >
                New Transfer
              </button>
            )}
          </div>
        </header>

        {notifOpen && (
          <div className="border-b border-slate-200 bg-slate-100/70 px-6 py-4 dark:border-slate-800 dark:bg-slate-900/70">
            <div className="mx-auto max-w-6xl space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Notifications
                </h3>
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  className="text-xs underline text-slate-600 dark:text-slate-400"
                >
                  Close
                </button>
              </div>
              {notifications.length === 0 ? (
                <p className="text-xs text-slate-500">No notifications.</p>
              ) : (
                <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                  {notifications.slice(0, 6).map((n) => (
                    <div
                      key={n.id}
                      className={`flex items-start justify-between gap-3 rounded-lg border bg-white p-3 text-xs dark:bg-slate-950 ${
                        n.isRead
                          ? 'border-slate-200 opacity-75 dark:border-slate-800'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {n.title}
                        </div>
                        <div className="mt-0.5 text-slate-600 dark:text-slate-400">{n.message}</div>
                      </div>
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => markNotificationRead(n.id)}
                          className="shrink-0 font-medium text-teal-700 underline dark:text-teal-400"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8">
          {user.role === 'CUSTOMER' && (
            <CustomerWorkspace
              user={user}
              activeTab={customerTab}
              onChangeTab={setCustomerTab}
              onUserUpdated={setUser}
              darkMode={darkMode}
            />
          )}
          {user.role === 'ADMIN' && <AdminWorkspace activeTab={adminTab} />}
          {user.role === 'SUPPORT' && <SupportWorkspace activeTab={supportTab} />}
        </main>
      </div>

      {user.role === 'CUSTOMER' && (
        <AIAssistantDrawer isOpen={aiOpen} onToggle={setAiOpen} />
      )}
    </div>
  );
}
