import { Suspense, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Header } from '@/components/layout/header';
import { syncManager, type SyncEngineStatus } from '@/lib/sync';
import { hasActiveFlashcardSession } from '@/lib/requeue-cache';
import { Analytics } from '@vercel/analytics/react';

export function App() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const checkedResumeRef = useRef(false);
  const isFullScreenFyp = pathname === '/fyp';
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // Auto-resume sesi flashcard sebelumnya saat cold launch dari icon PWA
  useEffect(() => {
    if (checkedResumeRef.current) return;
    checkedResumeRef.current = true;

    const isStandalone =
      (typeof window !== 'undefined' &&
        window.matchMedia?.('(display-mode: standalone)').matches) ||
      Boolean((navigator as unknown as { standalone?: boolean }).standalone);

    if (isStandalone && pathname === '/' && hasActiveFlashcardSession()) {
      navigate('/flashcard', { replace: true });
    }
  }, [navigate, pathname]);

  useEffect(() => {
    syncManager.init().catch(console.error);

    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = syncManager.subscribe((status: SyncEngineStatus) => {
      if (status.state === 'syncing') {
        if (timer) clearTimeout(timer);
        setSyncNotice(status.message || 'Menyinkronkan data offline...');
      } else if (status.state === 'ready' && status.updatedTables.length > 0) {
        if (timer) clearTimeout(timer);
        setSyncNotice(`✅ ${status.message}`);
        timer = setTimeout(() => setSyncNotice(null), 2800);
      } else if (status.state === 'ready' || status.state === 'offline' || status.state === 'error') {
        if (!timer) setSyncNotice(null);
      }
    });

    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (isFullScreenFyp) {
    return (
      <>
        <Suspense fallback={<div className="h-[100dvh] w-full bg-[#09090b]" />}>
          <Outlet />
        </Suspense>
        <Analytics />
      </>
    );
  }

  return (
    <>
      <Suspense fallback={<div className="h-16" />}>
        <Header />
      </Suspense>
      <main className="flex-1 overflow-y-auto pt-8 pb-8">
        <Outlet />
        
        <footer className="mt-20 pb-8 text-center text-sm font-bold w-full">
          <div className="max-w-4xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-3">
            <span className="text-[var(--color-text-muted)]">Created with <span className="text-red-500 animate-pulse inline-block">❤</span> by</span>
            <span className="text-[var(--color-btn-text)] bg-[var(--color-accent)] px-4 py-1.5 rounded-[var(--radius-sm)] shadow-[3px_3px_0px_var(--color-shadow-main)] border-[2px] border-[var(--color-border-main)] transition-transform hover:-translate-y-1 hover:shadow-[4px_4px_0px_var(--color-shadow-main)] cursor-default">
              Aditya Rasya Dafa Putra
            </span>
          </div>
        </footer>
      </main>
      {syncNotice && (
        <div className="fixed bottom-4 right-4 z-[60] px-3.5 py-2 rounded-full bg-[var(--color-bg-card)] text-[var(--color-text-main)] text-xs font-bold border-2 border-[var(--color-border-main)] shadow-[3px_3px_0px_var(--color-shadow-main)] animate-fade-in-up pointer-events-none">
          {syncNotice}
        </div>
      )}
      <Analytics />
    </>
  );
}
