import { MutationCache, QueryClient, useIsRestoring, useQueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { Menu, Search } from 'lucide-react';
import type { ErrorInfo, ReactNode } from 'react';
import { Component, lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';

import { OfflineBanner } from '@/components/OfflineBanner';
import { Sidebar } from '@/components/Sidebar';
import { Card, showToast, Skeleton, Toast } from '@/components/ui';
import { APP_CONFIG } from '@/constants.ts';
import { CommandPalette } from '@/features/search/components/CommandPalette';
import { useAppVersion } from '@/hooks/useAppVersion.ts';
import { useMe, useSetupStatus } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import i18n from '@/i18n';
import { isMacPlatform } from '@/lib/platform';
import {
  claimCacheOwner,
  PERSIST_BUSTER,
  queryPersister,
  shouldPersistQuery,
} from '@/lib/queryPersister';
import { routeChunk } from '@/lib/routeChunks';

// Recharge la page si un chunk hashé n'existe plus (déploiement PWA)
function lazyLoad<T extends { default: React.ComponentType }>(factory: () => Promise<T>) {
  return lazy(() =>
    factory().catch(() => {
      globalThis.location.reload();
      return new Promise<T>(() => {});
    }),
  );
}

const DashboardPage = lazyLoad(routeChunk['/']);
const TransactionsPage = lazyLoad(routeChunk['/transactions']);
const AccountsPage = lazyLoad(routeChunk['/accounts']);
const AccountDetailPage = lazyLoad(routeChunk['/accounts/:id']);
const SettingsPage = lazyLoad(routeChunk['/settings']);
const ScheduledPage = lazyLoad(routeChunk['/scheduled']);
const ReportsPage = lazyLoad(routeChunk['/reports']);
const BrokerSummaryPage = lazyLoad(routeChunk['/reports/summary']);
const LoanSimulatorPage = lazyLoad(routeChunk['/reports/loan-simulator']);
const AdminPage = lazyLoad(routeChunk['/admin']);
const LoginPage = lazyLoad(() =>
  import('@/pages/LoginPage').then((m) => ({ default: m.LoginPage })),
);
const SetupPage = lazyLoad(() =>
  import('@/pages/SetupPage').then((m) => ({ default: m.SetupPage })),
);
const ResetPasswordPage = lazyLoad(() =>
  import('@/pages/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })),
);

const isMac = isMacPlatform();

class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  override componentDidCatch(error: Error, info: ErrorInfo) {
    // eslint-disable-next-line no-console
    console.error('App render error:', error, info);
  }
  override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex items-center justify-center min-h-screen bg-canvas">
          <button
            type="button"
            className="text-sm text-content-muted underline"
            onClick={() => globalThis.location.reload()}
          >
            {i18n.t('error_boundary_reload', { ns: 'common' })}
          </button>
        </div>
      );
    }
    return <>{this.props.children}</>;
  }
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function RoutedErrorBoundary({ children }: Readonly<{ children: ReactNode }>) {
  const { pathname } = useLocation();
  return <ErrorBoundary key={pathname}>{children}</ErrorBoundary>;
}

// Écrans hors session : installation initiale si aucun compte n'existe, sinon connexion
function SignedOutScreen() {
  const { t: tc } = useTranslation('common');
  const { data: setup, isLoading } = useSetupStatus(true);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center">
        <p className="text-sm text-content-subtle">{tc('loading_text')}</p>
      </div>
    );
  }

  return <Suspense fallback={null}>{setup?.required ? <SetupPage /> : <LoginPage />}</Suspense>;
}

function AppShell() {
  const { pathname } = useLocation();
  const { t } = useTranslation('sidebar');
  const { t: tc } = useTranslation('common');
  const { t: ts } = useTranslation('search');
  // Ajoute (dev) au titre si on est hors production
  const { isDev } = useAppVersion();
  useEffect(() => {
    document.title = APP_CONFIG.name + (isDev ? ' (dev)' : '');
  }, [isDev]);

  const isRestoring = useIsRestoring();
  const { data: me, isLoading } = useMe();
  const qc = useQueryClient();
  const username = me?.username;
  useEffect(() => {
    if (username) claimCacheOwner(qc, username);
  }, [qc, username]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const closePalette = useCallback(() => setPaletteOpen(false), []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      let isModifierMatch: boolean;
      if (isMac) {
        isModifierMatch = e.metaKey && !e.ctrlKey;
      } else {
        isModifierMatch = e.ctrlKey && !e.metaKey;
      }
      const isShortcut = isModifierMatch && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k';
      if (!isShortcut) return;
      e.preventDefault();
      setPaletteOpen((v) => !v);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  if (isLoading || isRestoring) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center">
        <p className="text-sm text-content-subtle">{tc('loading_text')}</p>
      </div>
    );
  }

  // Accessible avec ou sans session (le lien arrive par e-mail ou depuis les logs)
  if (pathname === '/reset-password')
    return (
      <Suspense fallback={null}>
        <ResetPasswordPage />
      </Suspense>
    );

  if (!me) return <SignedOutScreen />;

  return (
    <div className="flex min-h-screen bg-canvas overflow-x-clip print:min-h-0 print:overflow-visible print:bg-white">
      <ScrollToTop />
      <OfflineBanner />
      <Sidebar
        username={me.username}
        isAdmin={me.isAdmin}
        mobileOpen={sidebarOpen}
        onMobileClose={closeSidebar}
        onOpenSearch={() => setPaletteOpen(true)}
      />
      {paletteOpen && <CommandPalette onClose={closePalette} />}
      <main className="md:ml-72 flex-1 min-w-0 p-4 md:p-9 md:max-w-[calc(100vw-18rem)] print:ml-0! print:p-[12mm]! print:box-decoration-clone print:max-w-none!">
        <div className="flex items-center gap-3 mb-4 md:hidden print:hidden">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="p-2 rounded-md hover:bg-surface-strong transition-colors"
            aria-label={t('open_menu')}
          >
            <Menu className="h-5 w-5 text-content-secondary" />
          </button>
          <span className="text-lg font-bold text-content flex-1">{APP_CONFIG.name}</span>
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="p-2 rounded-md hover:bg-surface-strong transition-colors"
            aria-label={ts('aria_open_mobile')}
          >
            <Search className="h-5 w-5 text-content-secondary" />
          </button>
        </div>
        <RoutedErrorBoundary>
          <Suspense
            fallback={
              <div className="space-y-5 animate-pulse">
                <div className="space-y-1.5">
                  <Skeleton className="h-7 w-48" />
                  <Skeleton className="h-4 w-64" />
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {[0, 1, 2, 3].map((i) => (
                    <Card key={i} size="sm">
                      <Skeleton className="h-3 w-20 mb-3" />
                      <Skeleton className="h-7 w-28" />
                    </Card>
                  ))}
                </div>
                <Card>
                  <Skeleton className="h-3 w-40 mb-4" />
                  <div className="space-y-3">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <Skeleton key={i} className="h-11" />
                    ))}
                  </div>
                </Card>
              </div>
            }
          >
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/transactions" element={<TransactionsPage />} />
              <Route path="/accounts" element={<AccountsPage />} />
              <Route path="/accounts/:id" element={<AccountDetailPage />} />
              <Route path="/scheduled" element={<ScheduledPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/reports/summary" element={<BrokerSummaryPage />} />
              <Route path="/reports/loan-simulator" element={<LoanSimulatorPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route
                path="/admin"
                element={me.isAdmin ? <AdminPage /> : <Navigate to="/" replace />}
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </RoutedErrorBoundary>
      </main>
    </div>
  );
}

export default function App() {
  // Charge le module thème dès le premier rendu, quelle que soit la route : sinon
  // en mode "système" la classe .dark et l'écoute des changements OS ne s'activent
  // qu'en visitant une page qui importe useTheme (graphiques, Réglages), ce qui
  // laisse le thème figé sur la valeur (parfois erronée) du script anti-FOUC après un F5.
  useTheme();
  const [queryClient] = useState(
    () =>
      new QueryClient({
        mutationCache: new MutationCache({
          onError: (err, _vars, _ctx, mutation) => {
            if (mutation.meta?.suppressGlobalError) return;
            showToast(err.message);
          },
        }),
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            gcTime: 24 * 60 * 60_000,
            retry: false,
          },
          mutations: {
            networkMode: 'always',
          },
        },
      }),
  );
  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister: queryPersister,
        maxAge: 24 * 60 * 60_000,
        buster: PERSIST_BUSTER,
        dehydrateOptions: { shouldDehydrateQuery: shouldPersistQuery },
      }}
    >
      <BrowserRouter>
        <Suspense fallback={null}>
          <AppShell />
        </Suspense>
        <Toast />
      </BrowserRouter>
    </PersistQueryClientProvider>
  );
}
