import React, { useEffect, useState } from 'react';
import { Download, Share, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_KEY = 'god_panel_pwa_banner_dismissed_v1';

/**
 * Subtle, dismissible daylight porcelain PWA install pill inside the logged-in workspace.
 * - Shows 1-tap Install button when `beforeinstallprompt` fires on Android/Chrome/Desktop.
 * - Shows a compact iOS Safari "Share -> Add to Home Screen" tip on iOS devices.
 * - Automatically hides when already running in standalone mode or dismissed.
 */
export const PWAInstallBanner: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [iosTipOpen, setIosTipOpen] = useState(false);
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const ua = window.navigator.userAgent.toLowerCase();
    const iosDevice = /iphone|ipad|ipod/.test(ua);
    const isSafari = /safari/.test(ua) && !/crios|fxios|edgios/.test(ua);
    setIsIOS(iosDevice && isSafari);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isInstalled || dismissed) return null;
  if (!deferredPrompt && !isIOS) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore
    }
  };

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    } catch {
      // ignore prompt cancellation
    }
  };

  return (
    <div className="mb-4 rounded-2xl bg-white/95 border border-[#059669]/25 shadow-2xs px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="w-8 h-8 rounded-xl bg-[#ECFDF5] border border-[#059669]/20 flex items-center justify-center text-[#059669] shrink-0">
          <Smartphone className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <div className="text-xs font-bold text-[#151922] leading-tight">
            Install GOD PANEL App
          </div>
          <p className="text-[11px] text-[#5A6170] leading-snug">
            {deferredPrompt
              ? 'Launch straight from your home screen in full-screen app mode.'
              : iosTipOpen
                ? 'Tap Share in Safari toolbar, then tap "Add to Home Screen".'
                : 'Add GOD PANEL to your iPhone or iPad home screen.'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {deferredPrompt ? (
          <button
            type="button"
            onClick={() => void handleInstall()}
            className="min-h-[34px] px-3 rounded-full bg-[#059669] hover:bg-[#064E3B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Install App</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setIosTipOpen((v) => !v)}
            className="min-h-[34px] px-3 rounded-full bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[#059669]/25 text-[#064E3B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Share className="w-3.5 h-3.5" />
            <span>{iosTipOpen ? 'Hide Tip' : 'Share → Add to Home'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss install app banner"
          className="p-1.5 rounded-xl text-[#8A919E] hover:text-[#151922] hover:bg-[#F8F7F4] cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
