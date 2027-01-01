import { useEffect, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import {
  applySwUpdate,
  BeforeInstallPromptEvent,
  isIosSafariNotStandalone,
  subscribeSwUpdate,
} from '../lib/pwa';

const INSTALL_DISMISSED_KEY = 'aurivon_pwa_install_dismissed_v1';

export function PwaBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(INSTALL_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const showIosHint = !dismissed && isIosSafariNotStandalone();

  useEffect(() => {
    const unsub = subscribeSwUpdate((worker) => setWaitingWorker(worker));

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      unsub();
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const dismissInstall = () => {
    setDismissed(true);
    setDeferredPrompt(null);
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, '1');
    } catch {
      // Ignore storage error
    }
  };

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredPrompt(null);
    }
  };

  if (waitingWorker) {
    return (
      <div
        role="status"
        className="fixed right-4 bottom-20 left-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-[#B38738]/40 bg-[#722631] px-4 py-3 text-white shadow-lg md:bottom-5"
      >
        <div className="min-w-0 text-xs sm:text-sm">
          <p className="font-semibold">Update available</p>
          <p className="text-white/80">Refresh to load the latest AURIVON version.</p>
        </div>
        <button
          type="button"
          onClick={() => applySwUpdate(waitingWorker)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-[#722631] active:scale-95"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Update
        </button>
      </div>
    );
  }

  if (dismissed || (!deferredPrompt && !showIosHint)) {
    return null;
  }

  return (
    <div className="fixed right-4 bottom-20 left-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-[#B38738]/40 bg-white px-4 py-3 text-[#252525] shadow-lg md:bottom-5">
      <div className="min-w-0 text-xs">
        <p className="font-semibold text-[#722631]">Install AURIVON App</p>
        {deferredPrompt ? (
          <p className="text-neutral-600">Add AURIVON to your home screen for quick access.</p>
        ) : (
          <p className="text-neutral-600">
            Tap <strong>Share</strong> then <strong>Add to Home Screen</strong> on iOS.
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {deferredPrompt && (
          <button
            type="button"
            onClick={handleInstallClick}
            className="inline-flex items-center gap-1 rounded-full bg-[#722631] px-3 py-1.5 text-xs font-medium text-white active:scale-95"
          >
            <Download className="h-3.5 w-3.5" />
            Install
          </button>
        )}
        <button
          type="button"
          onClick={dismissInstall}
          aria-label="Dismiss install prompt"
          className="rounded-full p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
