import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { registerSW } from 'virtual:pwa-register';

const UPDATE_CHECK_INTERVAL_MS = 60_000;
const AUTO_RELOAD_DELAY_MS = 1_500;
const LAST_RELOADED_BUILD_KEY = 'bizpos:last_reloaded_build';

async function clearAppCaches() {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const keys = await window.caches.keys();
    await Promise.all(keys.map((key) => window.caches.delete(key)));
  } catch {
    // Ignore cache cleanup errors in restricted browsers.
  }
}

function canReloadForBuild(targetBuildId: string): boolean {
  try {
    const prev = window.sessionStorage.getItem(LAST_RELOADED_BUILD_KEY);
    if (prev === targetBuildId) {
      return false;
    }
    window.sessionStorage.setItem(LAST_RELOADED_BUILD_KEY, targetBuildId);
    return true;
  } catch {
    return true;
  }
}

export function AppUpdateManager() {
  const [updating, setUpdating] = useState(false);
  const updatingRef = useRef(false);
  const reloadTimerRef = useRef<number | null>(null);
  const updateSWRef = useRef<((reloadPage?: boolean) => Promise<void>) | null>(null);
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);

  const performReload = useCallback(async (reasonBuildId?: string) => {
    if (updatingRef.current) return;
    if (reasonBuildId && !canReloadForBuild(reasonBuildId)) return;

    updatingRef.current = true;
    setUpdating(true);

    const run = async () => {
      try {
        await clearAppCaches();
        if (updateSWRef.current) {
          await updateSWRef.current(true);
        }
      } catch {
        // Fallback to direct reload below.
      }
      window.location.reload();
    };

    reloadTimerRef.current = window.setTimeout(() => {
      void run();
    }, AUTO_RELOAD_DELAY_MS);
  }, []);

  const triggerManualReload = useCallback(async () => {
    if (reloadTimerRef.current !== null) {
      window.clearTimeout(reloadTimerRef.current);
      reloadTimerRef.current = null;
    }
    await clearAppCaches();
    try {
      if (updateSWRef.current) {
        await updateSWRef.current(true);
      }
    } catch {
      // Fallback to direct reload below.
    }
    window.location.reload();
  }, []);

  const checkServerVersion = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    if (__APP_BUILD_ID__ === 'dev') return;

    try {
      const res = await fetch(`/api/version?t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { buildId?: string };
      if (
        data &&
        typeof data.buildId === 'string' &&
        data.buildId !== 'unknown' &&
        data.buildId !== 'dev' &&
        data.buildId !== __APP_BUILD_ID__
      ) {
        // Force SW to fetch the latest script first, then reload into the new build.
        try {
          await registrationRef.current?.update();
        } catch {
          // Proceed with cache-cleared reload even if SW update check fails.
        }
        await performReload(data.buildId);
      }
    } catch {
      // Network hiccup — next check will retry automatically.
    }
  }, [performReload]);

  useEffect(() => {
    let hadController =
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      Boolean(navigator.serviceWorker.controller);

    const handleControllerChange = () => {
      if (!hadController) {
        // First-time install takes control — no reload needed.
        hadController = true;
        return;
      }
      if (__APP_BUILD_ID__ === 'dev') return;
      void performReload(`sw-${Date.now()}`);
    };

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    }

    const updateSW = registerSW({
      immediate: true,
      onNeedRefresh() {
        if (__APP_BUILD_ID__ === 'dev') return;
        void performReload(`refresh-${__APP_BUILD_ID__}`);
      },
      onRegisteredSW(_swUrl, registration) {
        registrationRef.current = registration || null;
        if (registration && __APP_BUILD_ID__ !== 'dev') {
          void registration.update();
        }
      },
      onRegisterError() {
        // Service worker registration may fail in restricted previews or private tabs.
      },
    });
    updateSWRef.current = updateSW;

    const runCheck = () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      void registrationRef.current?.update().catch(() => {});
      void checkServerVersion();
    };

    // Initial check + periodic polling + wake/focus/online listeners
    runCheck();
    const intervalId = window.setInterval(runCheck, UPDATE_CHECK_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        runCheck();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', runCheck);
    window.addEventListener('online', runCheck);

    return () => {
      window.clearInterval(intervalId);
      if (reloadTimerRef.current !== null) {
        window.clearTimeout(reloadTimerRef.current);
      }
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', runCheck);
      window.removeEventListener('online', runCheck);
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      }
    };
  }, [checkServerVersion, performReload]);

  if (!updating) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 max-w-xs sm:max-w-sm rounded-2xl bg-[#00704A] text-white border border-white/20 p-3.5 shadow-2xl flex items-center gap-3"
    >
      <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
        <RefreshCw className="w-4 h-4 animate-spin" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold leading-snug">Pembaruan tersedia</p>
        <p className="text-[11px] text-white/85 leading-snug">
          Memperbarui aplikasi ke versi terbaru...
        </p>
      </div>
      <button
        type="button"
        onClick={() => void triggerManualReload()}
        className="shrink-0 min-h-[32px] px-3 rounded-lg bg-white text-[#00704A] text-[11px] font-bold hover:bg-[#EAF4EF] transition-colors"
      >
        Muat ulang
      </button>
    </div>
  );
}
