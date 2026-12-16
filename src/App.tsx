import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  BookOpen,
  Clock,
  Crown,
  LogOut,
  Megaphone,
  Package,
  ReceiptText,
  RefreshCw,
  ShoppingCart,
  Sparkles,
  User,
  Wallet,
} from 'lucide-react';
import {
  CURATED_SERVICES,
  DEFAULT_UPI_ID,
  DEFAULT_WHATSAPP,
  MIN_UPI_DEPOSIT_PAISE,
  computeEffectiveSellPer1kPaise,
  deriveServiceLinkType,
  deriveServiceSubCategory,
  formatInr,
  isFounderEmail,
  validateDepositAmountInr,
  validateUtr,
  type CreatorBundle,
  type Platform,
  type ServiceSubCategory,
} from './shared/catalog';
import { stripPrefillTags } from './shared/assistantParser';
import {
  auth,
  authFetch,
  ensureFirestoreUserProfile,
  logOutFirebase,
  mirrorDepositToFirestore,
  mirrorOrderToFirestore,
  signInWithGoogle,
  testFirestoreConnection,
} from './lib/firebase';
import type {
  AdminOverviewData,
  AssistantActionCard,
  AssistantMessage,
  AutoImportTopServicesResult,
  FounderCancelPayload,
  FounderCancelResult,
  FounderOrderItem,
  FounderOrderStatusCheckResult,
  FounderOverviewKpis,
  FounderRefillResult,
  FounderReorderPayload,
  FounderReorderResult,
  FounderSyncAllOrdersResult,
  FounderUserDetailResponse,
  FounderUserSummary,
  LedgerEntry,
  OrderItem,
  PreOrderVerifyResult,
  PublicSettings,
  SavedProfileItem,
  ServiceCatalogItem,
  UpiDepositItem,
  UpstreamLiveService,
  UserProfile,
  WeeklyStreakStatus,
} from './lib/types';
import { BrandLogo } from './components/BrandMark';
import { SignInScreen } from './components/SignInScreen';
import { PWAInstallBanner } from './components/PWAInstallBanner';
import { readCachedCatalog, writeCachedCatalog } from './shared/catalogCache';

// Code-split PlaceOrderView & heavy non-critical tabs, modals, and Founder-only console
const loadPlaceOrderView = () => import('./components/PlaceOrderView');
const PlaceOrderView = React.lazy(() =>
  loadPlaceOrderView().then((m) => ({ default: m.PlaceOrderView })),
);
const ViralPacksView = React.lazy(() =>
  import('./components/ViralPacksView').then((m) => ({ default: m.ViralPacksView })),
);
const OrdersPassbookView = React.lazy(() =>
  import('./components/OrdersPassbookView').then((m) => ({ default: m.OrdersPassbookView })),
);
const WalletView = React.lazy(() =>
  import('./components/WalletView').then((m) => ({ default: m.WalletView })),
);
const RewardsHubView = React.lazy(() =>
  import('./components/RewardsHubView').then((m) => ({ default: m.RewardsHubView })),
);
const GuideFaqView = React.lazy(() =>
  import('./components/GuideFaqView').then((m) => ({ default: m.GuideFaqView })),
);
const AddFundsModal = React.lazy(() =>
  import('./components/AddFundsModal').then((m) => ({ default: m.AddFundsModal })),
);
const AssistantDrawer = React.lazy(() =>
  import('./components/AssistantDrawer').then((m) => ({ default: m.AssistantDrawer })),
);
const FounderPinModal = React.lazy(() =>
  import('./components/FounderPinModal').then((m) => ({ default: m.FounderPinModal })),
);
const FounderAdminConsole = React.lazy(() =>
  import('./components/FounderAdminConsole').then((m) => ({ default: m.FounderAdminConsole })),
);

const TabSuspenseFallback: React.FC = () => (
  <div className="space-y-4 min-w-0" aria-busy="true" aria-label="Loading view">
    <div className="space-y-2">
      <div className="h-7 w-52 rounded-xl porcelain-skeleton" />
      <div className="h-4 w-72 max-w-full rounded-lg porcelain-skeleton" />
    </div>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {[0, 1, 2, 3].map((slot) => (
        <div key={slot} className="porcelain-card p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="h-6 w-36 rounded-full porcelain-skeleton-emerald" />
            <div className="h-6 w-14 rounded-lg porcelain-skeleton" />
          </div>
          <div className="h-5 w-4/5 rounded-lg porcelain-skeleton" />
          <div className="h-10 w-full rounded-2xl porcelain-skeleton-emerald" />
        </div>
      ))}
    </div>
  </div>
);

const FounderConsoleFallback: React.FC = () => (
  <div className="min-h-screen w-full bg-[#F8F7F4] p-4 sm:p-6" aria-busy="true" aria-label="Loading Founder Console">
    <div className="max-w-7xl mx-auto space-y-5">
      <div className="porcelain-card p-4 flex items-center justify-between gap-3">
        <div className="h-6 w-48 rounded-xl porcelain-skeleton-emerald" />
        <div className="h-9 w-24 rounded-xl porcelain-skeleton" />
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((slot) => (
          <div key={slot} className="porcelain-card p-4 space-y-2.5">
            <div className="h-3.5 w-24 rounded-lg porcelain-skeleton" />
            <div className="h-7 w-28 rounded-xl porcelain-skeleton-emerald" />
          </div>
        ))}
      </div>
      <div className="porcelain-card p-6 space-y-3">
        <div className="h-5 w-40 rounded-lg porcelain-skeleton" />
        <div className="h-16 w-full rounded-2xl porcelain-skeleton" />
        <div className="h-16 w-full rounded-2xl porcelain-skeleton" />
      </div>
    </div>
  </div>
);

const ModalSuspenseFallback: React.FC = () => (
  <div
    className="fixed inset-0 z-50 bg-[#151922]/30 flex items-center justify-center p-4"
    aria-busy="true"
    aria-label="Loading dialog"
  >
    <div className="porcelain-card w-full max-w-md p-6 space-y-4">
      <div className="h-6 w-44 rounded-xl porcelain-skeleton-emerald" />
      <div className="h-24 w-full rounded-2xl porcelain-skeleton" />
      <div className="h-11 w-full rounded-2xl porcelain-skeleton-emerald" />
    </div>
  </div>
);

type MainTab = 'order' | 'packs' | 'orders' | 'wallet' | 'rewards' | 'guide';

const FAVORITES_KEY = 'god_panel_favorite_services_v1';
const CACHED_USER_KEY = 'god_panel_cached_profile_v1';
const CACHED_USER_TTL_MS = 10 * 60 * 1000;

function readCachedUserProfile(uid: string): UserProfile | null {
  try {
    const raw = localStorage.getItem(CACHED_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; user?: UserProfile };
    if (
      !parsed ||
      typeof parsed.savedAt !== 'number' ||
      Date.now() - parsed.savedAt > CACHED_USER_TTL_MS ||
      !parsed.user ||
      parsed.user.uid !== uid
    ) {
      return null;
    }
    return parsed.user;
  } catch {
    return null;
  }
}

function writeCachedUserProfile(user: UserProfile | null): void {
  try {
    if (!user) {
      localStorage.removeItem(CACHED_USER_KEY);
      return;
    }
    localStorage.setItem(
      CACHED_USER_KEY,
      JSON.stringify({ savedAt: Date.now(), user }),
    );
  } catch {
    // ignore storage quota errors
  }
}

const DEFAULT_SETTINGS: PublicSettings = {
  globalMarkupPct: 75,
  announcementText: '',
  announcementEnabled: false,
  minUpiDepositPaise: MIN_UPI_DEPOSIT_PAISE,
  receivingUpiId: DEFAULT_UPI_ID,
  whatsappSupport: DEFAULT_WHATSAPP,
  goldVipMaxCapPct: 10,
  referralPct: 5,
  maintenanceMode: false,
  welcomeBonusEnabled: true,
  welcomeBonusPaise: 1000,
  welcomeBonusMinDepositPaise: 10000,
};

function buildDefaultCatalog(globalMarkupPct = 75): ServiceCatalogItem[] {
  return CURATED_SERVICES.map((svc) => {
    const effective = computeEffectiveSellPer1kPaise(svc, globalMarkupPct, null, null);
    const subCategory = deriveServiceSubCategory(svc.name, svc.tag, svc.subCategory, svc.platform);
    return {
      ...svc,
      subCategory,
      linkType: deriveServiceLinkType(svc.platform, subCategory, svc.name, svc.tag),
      effectiveSellPer1kPaise: effective,
      per100Paise: Math.round(effective / 10),
      customSellPer1kPaise: null,
      hidden: false,
      isCustom: false,
    };
  });
}

export default function App() {
  // Real Firebase Auth & Boot state (strictly requires Google Sign-In)
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);

  // Live backend state
  const [liveUser, setLiveUser] = useState<UserProfile | null>(null);
  const [liveSettings, setLiveSettings] = useState<PublicSettings>(DEFAULT_SETTINGS);
  const [liveServices, setLiveServices] = useState<ServiceCatalogItem[]>(() => {
    const cached = readCachedCatalog();
    return cached && cached.length > 0 ? cached : buildDefaultCatalog(75);
  });
  const [liveOrders, setLiveOrders] = useState<OrderItem[]>([]);
  const [liveLedger, setLiveLedger] = useState<LedgerEntry[]>([]);
  const [liveDeposits, setLiveDeposits] = useState<UpiDepositItem[]>([]);
  const [liveSavedProfiles, setLiveSavedProfiles] = useState<SavedProfileItem[]>([]);
  const [liveWeeklyStreak, setLiveWeeklyStreak] = useState<WeeklyStreakStatus | null>(null);

  // Account popover state
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [workspaceHydrating, setWorkspaceHydrating] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);

  // Navigation & Builder state
  const [, startTransition] = useTransition();
  const [activeTab, setActiveTabState] = useState<MainTab>('order');
  const setActiveTab = useCallback(
    (next: MainTab) => {
      startTransition(() => {
        setActiveTabState(next);
      });
    },
    [startTransition],
  );
  const [selectedPlatform, setSelectedPlatform] = useState<Platform>('Instagram');
  const [selectedServiceId, setSelectedServiceId] = useState<number>(4588);
  const [orderQuantity, setOrderQuantity] = useState<number>(1000);
  const [orderLink, setOrderLink] = useState<string>('');
  const [favorites, setFavorites] = useState<number[]>(() => {
    try {
      const raw = localStorage.getItem(FAVORITES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === 'number');
      }
    } catch {
      // ignore storage errors
    }
    return [4588, 8700, 7870];
  });

  // Modals & Drawers
  const [addFundsOpen, setAddFundsOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantMessages, setAssistantMessages] = useState<AssistantMessage[]>([]);
  const [assistantLoading, setAssistantLoading] = useState(false);

  // Founder Console state
  const [founderPinOpen, setFounderPinOpen] = useState(false);
  const [founderSessionToken, setFounderSessionToken] = useState<string | null>(null);
  const [founderConsoleOpen, setFounderConsoleOpen] = useState(false);
  const [liveAdminData, setLiveAdminData] = useState<AdminOverviewData | null>(null);
  const [founderOverviewKpis, setFounderOverviewKpis] = useState<FounderOverviewKpis | null>(null);
  const [founderUsersDirectory, setFounderUsersDirectory] = useState<FounderUserSummary[]>([]);
  const [founderUsersLoading, setFounderUsersLoading] = useState(false);
  const [founderOrdersList, setFounderOrdersList] = useState<FounderOrderItem[]>([]);
  const [founderOrdersLoading, setFounderOrdersLoading] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);

  // 5x Rapid Logo Tap counter
  const logoTapsRef = useRef<number[]>([]);

  // Capture ?ref= code on mount for referral attribution
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const ref = new URLSearchParams(window.location.search).get('ref');
    if (ref && /^[A-Z0-9]{4,16}$/i.test(ref.trim())) {
      try {
        localStorage.setItem('god_panel_pending_ref', ref.trim().toUpperCase());
      } catch {
        // ignore
      }
    }
  }, []);

  // Verify Firestore connection silently on boot
  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  const activeUser = liveUser;
  const canAccessFounderConsole = Boolean(
    activeUser && activeUser.isAdmin && isFounderEmail(activeUser.email),
  );
  const activeSettings = liveSettings;
  const activeServices = useMemo(
    () => liveServices.filter((s) => !s.hidden),
    [liveServices],
  );
  const activeOrders = liveOrders;
  const activeLedger = liveLedger;
  const activeDeposits = liveDeposits;

  const clearWorkspaceState = useCallback(() => {
    writeCachedUserProfile(null);
    setLiveUser(null);
    setLiveOrders([]);
    setLiveLedger([]);
    setLiveDeposits([]);
    setLiveSavedProfiles([]);
    setLiveWeeklyStreak(null);
    setFounderConsoleOpen(false);
    setFounderPinOpen(false);
    setFounderSessionToken(null);
    setLiveAdminData(null);
    setAssistantMessages([]);
    setAssistantOpen(false);
    setAddFundsOpen(false);
    setOrderLink('');
    setAccountMenuOpen(false);
  }, []);

  const hydrateLiveData = useCallback(async (user: FirebaseUser) => {
    setWorkspaceHydrating(true);
    try {
      let pendingRef: string | undefined;
      try {
        pendingRef = localStorage.getItem('god_panel_pending_ref') || undefined;
      } catch {
        // ignore
      }

      const [syncRes, servicesRes, ordersRes] = await Promise.all([
        authFetch('/api/auth/sync', {
          method: 'POST',
          body: JSON.stringify({ referralCode: pendingRef }),
        }),
        authFetch('/api/services').catch(() => null),
        authFetch('/api/orders').catch(() => null),
      ]);

      if (syncRes.ok) {
        const bundle = await syncRes.json();
        setLiveUser(bundle.user);
        writeCachedUserProfile(bundle.user);
        setLiveSettings(bundle.settings);
        if (Array.isArray(bundle.services) && bundle.services.length > 0) {
          setLiveServices(bundle.services);
          writeCachedCatalog(bundle.services);
        }
        setLiveOrders(bundle.orders ?? []);
        setLiveLedger(bundle.ledger ?? []);
        setLiveDeposits(bundle.deposits ?? []);
        setLiveSavedProfiles(bundle.savedProfiles ?? []);
        setLiveWeeklyStreak(bundle.weeklyStreak ?? null);
        void ensureFirestoreUserProfile(user);
      }

      if (servicesRes && servicesRes.ok) {
        const svcData = await servicesRes.json().catch(() => null);
        if (Array.isArray(svcData?.services) && svcData.services.length > 0) {
          setLiveServices(svcData.services);
          writeCachedCatalog(svcData.services);
        }
      }

      if (ordersRes && ordersRes.ok) {
        const ordData = await ordersRes.json().catch(() => null);
        if (Array.isArray(ordData?.orders)) {
          setLiveOrders(ordData.orders);
        }
      }
    } catch (err) {
      console.error('Hydration error:', err);
    } finally {
      setWorkspaceHydrating(false);
    }
  }, []);

  // Firebase Auth listener (live mode only) — unblocks initial render immediately while live APIs hydrate in background
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      if (user) {
        // Background prefetch PlaceOrderView chunk immediately as auth resolves
        void loadPlaceOrderView();
        const cachedProfile = readCachedUserProfile(user.uid);
        if (cachedProfile) {
          setLiveUser(cachedProfile);
        } else {
          setLiveUser((prev) =>
            prev && prev.uid === user.uid
              ? prev
              : {
                  uid: user.uid,
                  email: user.email || '',
                  displayName: user.displayName || user.email?.split('@')[0] || 'Creator',
                  walletBalancePaise: 0,
                  totalSpentPaise: 0,
                  spend30dPaise: 0,
                  spendLadderTier: 'Starter',
                  spendLadderDiscountPct: 0,
                  hotStreakOrders24h: 0,
                  hotStreakDiscountPct: 0,
                  hotStreakExpiresAt: null,
                  membershipTier: 'none',
                  membershipExpiresAt: null,
                  membershipDiscountPct: 0,
                  vaultBalancePaise: 0,
                  vaultExpiresAt: null,
                  vipTier: 'Starter',
                  vipDiscountPct: 0,
                  referralCode: '',
                  referredBy: null,
                  welcomeBonusClaimed: false,
                  isAdmin: false,
                  isSuspended: false,
                },
          );
        }
        setAuthReady(true);
        void hydrateLiveData(user);
      } else {
        clearWorkspaceState();
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [hydrateLiveData, clearWorkspaceState]);

  // Tab-return auto-refresh (silently refreshes wallet, pending deposits, and live orders on return from GPay/PhonePe/Instagram)
  const lastFocusRefreshRef = useRef<number>(0);
  useEffect(() => {
    if (!fbUser) return;
    const triggerRefresh = () => {
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastFocusRefreshRef.current < 5_000) return;
      lastFocusRefreshRef.current = now;
      void hydrateLiveData(fbUser);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerRefresh();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', triggerRefresh);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', triggerRefresh);
    };
  }, [fbUser, hydrateLiveData]);

  // Close Account Menu on outside click or Escape
  useEffect(() => {
    if (!accountMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountMenuOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [accountMenuOpen]);

  // Keyboard shortcut: Ctrl+Shift+A opens Founder Admin Password modal ONLY for verified FOUNDER_EMAILS
  useEffect(() => {
    if (!canAccessFounderConsole) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setFounderPinOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canAccessFounderConsole]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setSignInError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to complete Google Sign-In. Please try again.';
      setSignInError(
        msg.includes('popup-closed')
          ? 'Sign-in window was closed. Tap Continue with Google to try again.'
          : msg,
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    clearWorkspaceState();
    setSignInError(null);
    await logOutFirebase();
  };

  const handleSwitchGoogleAccount = async () => {
    if (switchingAccount) return;
    setSwitchingAccount(true);
    setSignInError(null);
    clearWorkspaceState();
    try {
      await logOutFirebase();
      await signInWithGoogle();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Unable to switch Google account. Please try again.';
      setSignInError(
        msg.includes('popup-closed')
          ? 'Account picker was closed. Tap Continue with Google to sign in.'
          : msg,
      );
    } finally {
      setSwitchingAccount(false);
    }
  };

  const handleLogoTap = () => {
    if (!canAccessFounderConsole) return;
    const now = Date.now();
    logoTapsRef.current = [...logoTapsRef.current.filter((t) => now - t < 2500), now];
    if (logoTapsRef.current.length >= 5) {
      logoTapsRef.current = [];
      setFounderPinOpen(true);
    }
  };

  const handleSelectPlatform = (platform: Platform) => {
    setSelectedPlatform(platform);
    const first = activeServices.find((s) => s.platform === platform);
    if (first) {
      setSelectedServiceId(first.id);
      if (orderQuantity < first.minQty) setOrderQuantity(first.minQty);
      else if (orderQuantity > first.maxQty) setOrderQuantity(first.maxQty);
    }
  };

  const handleToggleFavorite = (serviceId: number) => {
    setFavorites((prev) => {
      const next = prev.includes(serviceId)
        ? prev.filter((id) => id !== serviceId)
        : [...prev, serviceId];
      try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleSelectServiceFromCatalog = (service: ServiceCatalogItem) => {
    setSelectedPlatform(service.platform);
    setSelectedServiceId(service.id);
    setOrderQuantity(Math.max(service.minQty, Math.min(1000, service.maxQty)));
    setActiveTab('order');
  };

  // Pre-Confirm Live Order Verification (4 real checks before any wallet debit)
  const handleVerifyOrder = async (payload: {
    serviceId: number;
    quantity: number;
    mode: 'single' | 'mass';
    link?: string;
    links?: string[];
  }): Promise<PreOrderVerifyResult> => {
    try {
      const res = await authFetch('/api/order/verify', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (Array.isArray(data?.steps)) {
        return data as PreOrderVerifyResult;
      }
      return {
        ok: false,
        steps: [
          {
            id: 'readiness',
            label: 'Wallet & Fulfillment Readiness',
            status: 'failed',
            detail: data?.error || 'Could not verify order right now.',
          },
        ],
        failedStepId: 'readiness',
        error: data?.error || 'Could not verify order right now.',
      };
    } catch {
      return {
        ok: false,
        steps: [
          {
            id: 'readiness',
            label: 'Wallet & Fulfillment Readiness',
            status: 'failed',
            detail: 'Network error during pre-order check. Please try again.',
          },
        ],
        failedStepId: 'readiness',
        error: 'Network error during pre-order check. Please try again.',
      };
    }
  };

  // Phase 4: Place Order
  const handlePlaceOrder = async (payload: {
    serviceId: number;
    link: string;
    quantity: number;
    dripFeed: boolean;
    runs: number;
    intervalMinutes: number;
    idempotencyKey?: string;
  }): Promise<{ ok: boolean; order?: OrderItem; error?: string; insufficientBalance?: boolean }> => {
    try {
      const res = await authFetch('/api/order', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.user) setLiveUser(data.user);
      if (!res.ok) {
        if (fbUser) void hydrateLiveData(fbUser);
        return {
          ok: false,
          error: data.error || 'Could not place order.',
          insufficientBalance: data.code === 'INSUFFICIENT_BALANCE',
        };
      }
      const createdOrder = data.order as OrderItem | undefined;
      if (createdOrder && fbUser) {
        void mirrorOrderToFirestore({
          orderCode: createdOrder.orderCode,
          userUid: fbUser.uid,
          serviceId: createdOrder.serviceId,
          serviceName: createdOrder.serviceName,
          platform: createdOrder.platform,
          link: createdOrder.link,
          quantity: createdOrder.quantity,
          chargedPaise: createdOrder.chargedPaise,
          status: createdOrder.status,
          deliveredCount: Number(createdOrder.deliveredCount ?? 0),
          refillProtected: Boolean(createdOrder.refillProtected),
        });
        await hydrateLiveData(fbUser);
      }
      setOrderLink('');
      return { ok: true, order: createdOrder };
    } catch {
      return { ok: false, error: 'Network error placing order. Please try again.' };
    }
  };

  // Mass Order (2 to 10 links in one click)
  const handlePlaceMassOrder = async (payload: {
    serviceId: number;
    links: string[];
    quantity: number;
  }): Promise<{
    ok: boolean;
    orders?: OrderItem[];
    error?: string;
    insufficientBalance?: boolean;
    message?: string;
  }> => {
    try {
      const res = await authFetch('/api/orders/mass', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.user) setLiveUser(data.user);
      if (!res.ok) {
        if (fbUser) void hydrateLiveData(fbUser);
        return {
          ok: false,
          error: data.error || 'Could not place mass order.',
          insufficientBalance: data.code === 'INSUFFICIENT_BALANCE',
        };
      }
      const createdOrders = Array.isArray(data.orders) ? (data.orders as OrderItem[]) : [];
      if (createdOrders.length > 0 && fbUser) {
        for (const ord of createdOrders) {
          if (ord.status !== 'Refunded') {
            void mirrorOrderToFirestore({
              orderCode: ord.orderCode,
              userUid: fbUser.uid,
              serviceId: ord.serviceId,
              serviceName: ord.serviceName,
              platform: ord.platform,
              link: ord.link,
              quantity: ord.quantity,
              chargedPaise: ord.chargedPaise,
              status: ord.status,
              deliveredCount: Number(ord.deliveredCount ?? 0),
              refillProtected: Boolean(ord.refillProtected),
            });
          }
        }
        await hydrateLiveData(fbUser);
      }
      return { ok: true, orders: createdOrders, message: data.message };
    } catch {
      return { ok: false, error: 'Network error placing mass order. Please try again.' };
    }
  };

  // Saved Creator Profiles (up to 5 per user)
  const handleSaveProfile = async (
    label: string,
    url: string,
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await authFetch('/api/saved-profiles', {
        method: 'POST',
        body: JSON.stringify({ label, url }),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Could not save link.' };
      if (Array.isArray(data.savedProfiles)) {
        setLiveSavedProfiles(data.savedProfiles);
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error saving link.' };
    }
  };

  const handleDeleteProfile = async (id: number): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await authFetch(`/api/saved-profiles/${id}`, {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Could not delete link.' };
      if (Array.isArray(data.savedProfiles)) {
        setLiveSavedProfiles(data.savedProfiles);
      } else {
        setLiveSavedProfiles((prev) => prev.filter((p) => p.id !== id));
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error deleting link.' };
    }
  };

  // Pre-Confirm Live Verification for Viral & Creator Packs (zero debit)
  const handleVerifyBundle = async (
    bundleId: CreatorBundle['id'],
    link: string,
  ): Promise<PreOrderVerifyResult> => {
    try {
      const res = await authFetch('/api/order-bundle/verify', {
        method: 'POST',
        body: JSON.stringify({ bundleId, link }),
      });
      const data = await res.json();
      return {
        ok: Boolean(res.ok && data.ok),
        steps: Array.isArray(data.steps) ? data.steps : [],
        error: data.error,
        insufficientBalance: data.code === 'INSUFFICIENT_BALANCE',
        detectedPlatform: data.detectedPlatform,
        normalizedLink: data.normalizedLink,
      };
    } catch {
      return {
        ok: false,
        steps: [
          {
            id: 'readiness',
            label: 'Pack & Wallet Readiness',
            status: 'failed',
            detail: 'Network error while verifying pack. Please try again.',
          },
        ],
        error: 'Network error while verifying pack. Please try again.',
      };
    }
  };

  // Viral & Creator Packs (Multi-Leg Idempotent Launch with Per-Leg Auto-Refund Guard)
  const handlePlaceBundle = async (
    bundleId: CreatorBundle['id'],
    link: string,
    idempotencyKey?: string,
  ): Promise<{
    ok: boolean;
    orders?: OrderItem[];
    totalChargedPaise?: number;
    normalTotalPaise?: number;
    savingsPaise?: number;
    error?: string;
    insufficientBalance?: boolean;
    message?: string;
  }> => {
    try {
      const res = await authFetch('/api/order-bundle', {
        method: 'POST',
        body: JSON.stringify({ bundleId, link, idempotencyKey }),
      });
      const data = await res.json();
      if (data.user) setLiveUser(data.user);
      if (!res.ok) {
        if (fbUser) void hydrateLiveData(fbUser);
        return {
          ok: false,
          error: data.error || 'Could not launch pack.',
          insufficientBalance: data.code === 'INSUFFICIENT_BALANCE',
        };
      }
      const createdOrders = Array.isArray(data.orders) ? (data.orders as OrderItem[]) : [];
      if (createdOrders.length > 0 && fbUser) {
        for (const ord of createdOrders) {
          if (ord.status !== 'Refunded') {
            void mirrorOrderToFirestore({
              orderCode: ord.orderCode,
              userUid: fbUser.uid,
              serviceId: ord.serviceId,
              serviceName: ord.serviceName,
              platform: ord.platform,
              link: ord.link,
              quantity: ord.quantity,
              chargedPaise: ord.chargedPaise,
              status: ord.status,
              deliveredCount: Number(ord.deliveredCount ?? 0),
              refillProtected: Boolean(ord.refillProtected),
            });
          }
        }
        await hydrateLiveData(fbUser);
      }
      return {
        ok: true,
        orders: createdOrders,
        totalChargedPaise: typeof data.totalChargedPaise === 'number' ? data.totalChargedPaise : undefined,
        normalTotalPaise: typeof data.normalTotalPaise === 'number' ? data.normalTotalPaise : undefined,
        savingsPaise: typeof data.savingsPaise === 'number' ? data.savingsPaise : undefined,
        message: data.message,
      };
    } catch {
      return { ok: false, error: 'Network error launching pack. Please try again.' };
    }
  };

  // Weekly Order Streak -> Mystery GOD TOKEN Claim
  const handleClaimWeeklyStreak = async (): Promise<{
    ok: boolean;
    awardedPaise?: number;
    error?: string;
  }> => {
    try {
      const res = await authFetch('/api/weekly-streak/claim', {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Could not claim weekly bonus.' };
      if (data.user) setLiveUser(data.user);
      if (data.ledgerEntry) setLiveLedger((prev) => [data.ledgerEntry, ...prev]);
      if (data.weeklyStreak) setLiveWeeklyStreak(data.weeklyStreak);
      return { ok: true, awardedPaise: data.awardedPaise };
    } catch {
      return { ok: false, error: 'Network error claiming weekly bonus.' };
    }
  };

  // Phase 3: Gemini Vision UPI Screenshot Verify
  const handleVerifyScreenshot = async (imageBase64: string, mimeType: string) => {
    const res = await authFetch('/api/verify-screenshot', {
      method: 'POST',
      body: JSON.stringify({ imageBase64, mimeType }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Verification failed');
    return data;
  };

  // Deposit Promo Code live validation
  const handleValidatePromo = async (
    code: string,
    amountInr: number,
  ): Promise<{
    ok: boolean;
    code?: string;
    bonusPaise?: number;
    minDepositPaise?: number;
    error?: string;
  }> => {
    try {
      const res = await authFetch('/api/promos/validate', {
        method: 'POST',
        body: JSON.stringify({ code, amountInr }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Promo code is not valid.' };
      }
      return {
        ok: true,
        code: data.code,
        bonusPaise: data.bonusPaise,
        minDepositPaise: data.minDepositPaise,
      };
    } catch {
      return { ok: false, error: 'Network error checking promo code.' };
    }
  };

  // Phase 3: Submit UPI Deposit
  const handleSubmitDeposit = async (payload: {
    amountInr: number;
    utr: string;
    aiVerified: boolean;
    aiSummary?: string;
    screenshotDataUrl?: string | null;
    promoCode?: string;
    idempotencyKey?: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    const amountCheck = validateDepositAmountInr(
      payload.amountInr,
      activeSettings.minUpiDepositPaise,
    );
    if (!amountCheck.ok) {
      return { ok: false, error: amountCheck.error };
    }
    if (!validateUtr(payload.utr)) {
      return { ok: false, error: 'Enter a valid 12-digit numeric UTR reference number.' };
    }

    try {
      const res = await authFetch('/api/deposits', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Could not submit deposit.' };
      }
      if (fbUser) {
        void mirrorDepositToFirestore({
          utr: payload.utr,
          userUid: fbUser.uid,
          amountPaise: Math.round(payload.amountInr * 100),
          aiVerified: payload.aiVerified,
        });
        await hydrateLiveData(fbUser);
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error submitting deposit.' };
    }
  };

  // Phase 4: Refresh Order Status, Auto-Refresh Active Orders & 1-Tap Refill
  const handleRefreshOrderStatus = async (orderId: number) => {
    const res = await authFetch('/api/order-status', {
      method: 'POST',
      body: JSON.stringify({ orderId }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.order) {
        setLiveOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
      }
      if (data.user) setLiveUser(data.user);
      if (Array.isArray(data.ledger)) setLiveLedger(data.ledger);
    }
  };

  const handleRefreshActiveOrders = useCallback(async () => {
    try {
      const res = await authFetch('/api/orders?refresh=1');
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.orders)) {
          setLiveOrders(data.orders);
        }
        if (data.user) setLiveUser(data.user);
        if (Array.isArray(data.ledger)) setLiveLedger(data.ledger);
      }
    } catch {
      // ignore transient background refresh errors
    }
  }, []);

  const handleRequestRefill = async (orderId: number) => {
    const res = await authFetch('/api/refill', {
      method: 'POST',
      body: JSON.stringify({ orderId }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, message: data.error || 'Refill could not be requested.' };
    if (data.order) {
      setLiveOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
    }
    return { ok: true, message: data.message || 'Refill request submitted.' };
  };

  const handleReorder = (order: OrderItem) => {
    setSelectedPlatform(order.platform);
    setSelectedServiceId(order.serviceId);
    setOrderQuantity(order.quantity);
    setOrderLink(order.link);
    setActiveTab('order');
  };

  // Paid GOD Membership (GOD PREMIUM ₹30 / GOD ULTRA ₹50)
  const handlePurchaseMembership = async (
    plan: 'premium' | 'ultra',
  ): Promise<{
    ok: boolean;
    error?: string;
    message?: string;
    insufficientBalance?: boolean;
  }> => {
    try {
      const res = await authFetch('/api/membership/purchase', {
        method: 'POST',
        body: JSON.stringify({ plan }),
      });
      const data = await res.json();
      if (!res.ok) {
        return {
          ok: false,
          error: data.error || 'Could not activate GOD Membership.',
          insufficientBalance: data.code === 'INSUFFICIENT_BALANCE',
        };
      }
      if (data.user) setLiveUser(data.user);
      if (data.ledgerEntry) setLiveLedger((prev) => [data.ledgerEntry, ...prev]);
      return { ok: true, message: data.message };
    } catch {
      return { ok: false, error: 'Network error activating GOD Membership.' };
    }
  };

  // Phase 5: Mystery GOD TOKEN Redeem
  const handleRedeemToken = async (
    rawCode: string,
  ): Promise<{ ok: boolean; awardedPaise?: number; error?: string }> => {
    const code = rawCode.trim().toUpperCase();
    try {
      const res = await authFetch('/api/redeem-token', {
        method: 'POST',
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Could not redeem token.' };
      if (data.user) setLiveUser(data.user);
      if (data.ledgerEntry) setLiveLedger((prev) => [data.ledgerEntry, ...prev]);
      return { ok: true, awardedPaise: data.awardedPaise };
    } catch {
      return { ok: false, error: 'Network error redeeming token.' };
    }
  };

  // Phase 5: Ultra-Fast Streaming Gemini Growth Assistant
  const handleSendAssistantMessage = async (text: string, deepThinking: boolean) => {
    const userMsg: AssistantMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text,
    };
    const assistantId = `a-${Date.now() + 1}`;
    const nextHistory = [...assistantMessages, userMsg];
    setAssistantMessages([
      ...nextHistory,
      {
        id: assistantId,
        role: 'assistant',
        text: '',
        thinkingMode: deepThinking ? 'deep' : 'fast',
      },
    ]);
    setAssistantLoading(true);

    try {
      const res = await authFetch('/api/assistant/stream', {
        method: 'POST',
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, text: m.text })),
          deepThinking,
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({}));
        setAssistantMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  text:
                    (errData as { error?: string }).error ||
                    'The Growth Assistant is momentarily busy. Please try again.',
                }
              : m,
          ),
        );
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';
      let rawAccum = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });

        const frames = sseBuffer.split('\n\n');
        sseBuffer = frames.pop() ?? '';

        for (const frame of frames) {
          const line = frame.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          try {
            const evt = JSON.parse(jsonStr) as {
              type: 'delta' | 'done' | 'error';
              text?: string;
              replyText?: string;
              actionCards?: AssistantActionCard[];
              error?: string;
            };
            if (evt.type === 'delta' && evt.text) {
              rawAccum += evt.text;
              const liveClean = stripPrefillTags(rawAccum);
              setAssistantMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, text: liveClean } : m)),
              );
            } else if (evt.type === 'done') {
              const finalText = evt.replyText || stripPrefillTags(rawAccum);
              setAssistantMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, text: finalText, actionCards: evt.actionCards ?? [] }
                    : m,
                ),
              );
            } else if (evt.type === 'error') {
              setAssistantMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        text:
                          evt.error || 'The Growth Assistant is momentarily busy. Please try again.',
                      }
                    : m,
                ),
              );
            }
          } catch {
            // ignore malformed SSE chunk
          }
        }
      }
    } catch {
      setAssistantMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                text: 'Connection issue reaching the Growth Assistant. Please try again.',
              }
            : m,
        ),
      );
    } finally {
      setAssistantLoading(false);
    }
  };

  const handleLoadActionCard = (card: AssistantActionCard) => {
    setSelectedPlatform(card.platform);
    setSelectedServiceId(card.serviceId);
    setOrderQuantity(card.quantity);
    setActiveTab('order');
    setAssistantOpen(false);
  };

  // Phase 6: Founder Console Unlock & Admin Actions
  const fetchFounderOverviewKpis = useCallback(async (token: string) => {
    try {
      const res = await authFetch('/api/founder/overview', {
        headers: { 'x-founder-session': token },
      });
      if (res.ok) {
        const kpis: FounderOverviewKpis = await res.json();
        setFounderOverviewKpis(kpis);
      }
    } catch {
      // non-fatal, overview fallback remains intact
    }
  }, []);

  const fetchFounderUsersDirectory = useCallback(async (token: string) => {
    setFounderUsersLoading(true);
    try {
      const res = await authFetch('/api/founder/users', {
        headers: { 'x-founder-session': token },
      });
      if (res.ok) {
        const data = await res.json();
        setFounderUsersDirectory(Array.isArray(data.users) ? data.users : []);
      }
    } finally {
      setFounderUsersLoading(false);
    }
  }, []);

  const fetchFounderOrdersList = useCallback(async (token: string) => {
    setFounderOrdersLoading(true);
    try {
      const res = await authFetch('/api/founder/orders', {
        headers: { 'x-founder-session': token },
      });
      if (res.ok) {
        const data = await res.json();
        setFounderOrdersList(Array.isArray(data.orders) ? data.orders : []);
      }
    } finally {
      setFounderOrdersLoading(false);
    }
  }, []);

  const fetchLiveAdminOverview = useCallback(
    async (token: string) => {
      setAdminLoading(true);
      try {
        const [overviewRes] = await Promise.all([
          authFetch('/api/admin/overview', {
            headers: { 'x-founder-session': token },
          }),
          fetchFounderOverviewKpis(token),
          fetchFounderUsersDirectory(token),
          fetchFounderOrdersList(token),
        ]);
        if (overviewRes.ok) {
          const data = await overviewRes.json();
          setLiveAdminData(data);
          if (data.settings) setLiveSettings(data.settings);
          if (Array.isArray(data.services)) setLiveServices(data.services);
        }
      } finally {
        setAdminLoading(false);
      }
    },
    [fetchFounderOverviewKpis, fetchFounderUsersDirectory, fetchFounderOrdersList],
  );

  const handleUnlockFounder = async (password: string): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await authFetch('/api/admin/unlock', {
        method: 'POST',
        body: JSON.stringify({ pin: password }),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Incorrect Founder Admin Password.' };
      setFounderSessionToken(data.sessionToken);
      setFounderPinOpen(false);
      setFounderConsoleOpen(true);
      await fetchLiveAdminOverview(data.sessionToken);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error verifying Founder Admin Password.' };
    }
  };

  const adminFetch = async (url: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (founderSessionToken) headers.set('x-founder-session', founderSessionToken);
    return authFetch(url, { ...init, headers });
  };

  const handleFounderFetchUserDetail = async (
    userId: string,
  ): Promise<{ ok: boolean; detail?: FounderUserDetailResponse; error?: string }> => {
    try {
      const res = await adminFetch(`/api/founder/users/${encodeURIComponent(userId)}`);
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Could not load user details.' };
      return { ok: true, detail: data as FounderUserDetailResponse };
    } catch {
      return { ok: false, error: 'Network error loading user details.' };
    }
  };

  const handleFounderAdjustBalance = async (
    userId: string,
    payload: { mode: 'add' | 'deduct'; amountInr: number; reason: string },
  ) => {
    const res = await adminFetch(`/api/founder/users/${encodeURIComponent(userId)}/adjust-balance`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error || 'Could not adjust wallet balance.' };
    if (founderSessionToken) {
      void Promise.all([
        fetchFounderOverviewKpis(founderSessionToken),
        fetchFounderUsersDirectory(founderSessionToken),
      ]);
    }
    if (fbUser && fbUser.uid === userId) void hydrateLiveData(fbUser);
    return { ok: true, walletBalancePaise: data.walletBalancePaise };
  };

  const handleFounderUpdateMembership = async (
    userId: string,
    payload: { tier: 'none' | 'premium' | 'ultra'; days: number; extendIfActive: boolean },
  ) => {
    const res = await adminFetch(`/api/founder/users/${encodeURIComponent(userId)}/membership`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error || 'Could not update membership.' };
    if (founderSessionToken) {
      void Promise.all([
        fetchFounderOverviewKpis(founderSessionToken),
        fetchFounderUsersDirectory(founderSessionToken),
        fetchFounderOrdersList(founderSessionToken),
      ]);
    }
    if (fbUser && fbUser.uid === userId) void hydrateLiveData(fbUser);
    return { ok: true, message: data.message };
  };

  const handleFounderCheckOrderStatus = async (
    orderId: number,
  ): Promise<FounderOrderStatusCheckResult> => {
    try {
      const res = await adminFetch(`/api/founder/orders/${orderId}/check-status`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Could not check live supplier status.' };
      }
      if (data.order) {
        setFounderOrdersList((prev) =>
          prev.map((o) => (o.id === orderId ? (data.order as FounderOrderItem) : o)),
        );
      }
      if (founderSessionToken) {
        void Promise.all([
          fetchFounderOverviewKpis(founderSessionToken),
          fetchFounderUsersDirectory(founderSessionToken),
        ]);
      }
      if (fbUser) void hydrateLiveData(fbUser);
      return {
        ok: true,
        order: data.order,
        autoRefunded: Boolean(data.autoRefunded),
        refundedPaise: data.refundedPaise ?? 0,
        message: data.message,
      };
    } catch {
      return { ok: false, error: 'Network error checking live order status.' };
    }
  };

  const handleFounderSyncAllOrders = async (): Promise<FounderSyncAllOrdersResult> => {
    try {
      const res = await adminFetch('/api/founder/orders/sync-all', {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Could not sync active orders.' };
      }
      if (founderSessionToken) {
        await Promise.all([
          fetchFounderOrdersList(founderSessionToken),
          fetchFounderOverviewKpis(founderSessionToken),
          fetchFounderUsersDirectory(founderSessionToken),
        ]);
      }
      if (fbUser) void hydrateLiveData(fbUser);
      return {
        ok: true,
        syncedCount: data.syncedCount ?? 0,
        completedCount: data.completedCount ?? 0,
        refundedCount: data.refundedCount ?? 0,
        partialCount: data.partialCount ?? 0,
        failedCount: data.failedCount ?? 0,
        summary: data.summary,
      };
    } catch {
      return { ok: false, error: 'Network error syncing active orders.' };
    }
  };

  const handleFounderManualRefundOrder = async (orderId: number) => {
    const res = await adminFetch(`/api/founder/orders/${orderId}/refund`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error || 'Could not refund order.' };
    if (data.order) {
      setFounderOrdersList((prev) =>
        prev.map((o) => (o.id === orderId ? (data.order as FounderOrderItem) : o)),
      );
    }
    if (founderSessionToken) {
      void Promise.all([
        fetchFounderOverviewKpis(founderSessionToken),
        fetchFounderUsersDirectory(founderSessionToken),
      ]);
    }
    if (fbUser) void hydrateLiveData(fbUser);
    return {
      ok: true,
      refundedPaise: data.refundedPaise ?? 0,
      order: data.order as FounderOrderItem | undefined,
    };
  };

  const handleFounderReorderOrder = async (
    orderId: number,
    payload: FounderReorderPayload,
  ): Promise<FounderReorderResult> => {
    try {
      const res = await adminFetch(`/api/founder/orders/${orderId}/reorder`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Could not re-order right now.' };
      if (data.order) {
        setFounderOrdersList((prev) =>
          prev.map((o) => (o.id === orderId ? (data.order as FounderOrderItem) : o)),
        );
      }
      if (founderSessionToken) {
        void Promise.all([
          fetchFounderOverviewKpis(founderSessionToken),
          fetchFounderUsersDirectory(founderSessionToken),
        ]);
      }
      if (fbUser) void hydrateLiveData(fbUser);
      return {
        ok: true,
        order: data.order,
        billingModeUsed: data.billingModeUsed,
        deductedPaise: data.deductedPaise ?? 0,
        message: data.message,
      };
    } catch {
      return { ok: false, error: 'Network error submitting re-order.' };
    }
  };

  const handleFounderCancelOrder = async (
    orderId: number,
    payload: FounderCancelPayload,
  ): Promise<FounderCancelResult> => {
    try {
      const res = await adminFetch(`/api/founder/orders/${orderId}/cancel`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Could not cancel order.' };
      if (data.order) {
        setFounderOrdersList((prev) =>
          prev.map((o) => (o.id === orderId ? (data.order as FounderOrderItem) : o)),
        );
      }
      if (founderSessionToken) {
        void Promise.all([
          fetchFounderOverviewKpis(founderSessionToken),
          fetchFounderUsersDirectory(founderSessionToken),
        ]);
      }
      if (fbUser) void hydrateLiveData(fbUser);
      return {
        ok: true,
        order: data.order,
        refundedPaise: data.refundedPaise ?? 0,
        upstreamCancelAttempted: Boolean(data.upstreamCancelAttempted),
        upstreamCancelDetail: data.upstreamCancelDetail,
        message: data.message,
      };
    } catch {
      return { ok: false, error: 'Network error canceling order.' };
    }
  };

  const handleFounderRefillOrder = async (orderId: number): Promise<FounderRefillResult> => {
    try {
      const res = await adminFetch(`/api/founder/orders/${orderId}/refill`, {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) return { ok: false, error: data.error || 'Could not trigger refill.' };
      if (data.order) {
        setFounderOrdersList((prev) =>
          prev.map((o) => (o.id === orderId ? (data.order as FounderOrderItem) : o)),
        );
      }
      if (fbUser) void hydrateLiveData(fbUser);
      return {
        ok: true,
        order: data.order,
        refillId: data.refillId,
        message: data.message,
      };
    } catch {
      return { ok: false, error: 'Network error triggering refill.' };
    }
  };

  const handleAdminApproveDeposit = async (utr: string) => {
    const res = await adminFetch(`/api/admin/deposits/${encodeURIComponent(utr)}/approve`, {
      method: 'POST',
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
    if (fbUser) void hydrateLiveData(fbUser);
    return {
      ok: true,
      promoBonusPaise: data.promoBonusPaise ?? 0,
      promoCodeApplied: data.promoCodeApplied ?? null,
      welcomeBonusPaise: data.welcomeBonusPaise ?? 0,
    };
  };

  const handleAdminRejectDeposit = async (utr: string) => {
    const res = await adminFetch(`/api/admin/deposits/${encodeURIComponent(utr)}/reject`, {
      method: 'POST',
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
    return { ok: true };
  };

  const handleAdminCreateToken = async (payload: {
    code: string;
    mode: 'fixed' | 'random';
    minInr: number;
    maxInr: number;
    maxClaims: number;
    requireFirstDeposit: boolean;
  }) => {
    const res = await adminFetch('/api/admin/tokens', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
    return { ok: true };
  };

  const handleAdminToggleToken = async (code: string, enabled: boolean) => {
    const res = await adminFetch(`/api/admin/tokens/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      body: JSON.stringify({ enabled }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
    return { ok: true };
  };

  const handleAdminCreatePromo = async (payload: {
    code: string;
    minDepositInr: number;
    bonusInr: number;
    maxUses: number;
    expiresAt?: string | null;
  }) => {
    const res = await adminFetch('/api/admin/promos', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
    return { ok: true };
  };

  const handleAdminTogglePromo = async (code: string, active: boolean) => {
    const res = await adminFetch(`/api/admin/promos/${encodeURIComponent(code)}`, {
      method: 'PATCH',
      body: JSON.stringify({ active }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
    return { ok: true };
  };

  const handleAdminFetchUpstreamServices = async (
    forceRefresh = false,
  ): Promise<{ ok: boolean; services?: UpstreamLiveService[]; error?: string }> => {
    const res = await adminFetch(
      `/api/founder/services/supplier-catalog${forceRefresh ? '?refresh=1' : ''}`,
    );
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error || 'Could not load live services.' };
    return { ok: true, services: data.services ?? [] };
  };

  const handleAdminAutoImportTop200 = async (): Promise<AutoImportTopServicesResult> => {
    try {
      const res = await adminFetch('/api/founder/services/auto-import', {
        method: 'POST',
        body: JSON.stringify({ targetCount: 200 }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Could not auto-import live services.' };
      }
      if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
      if (fbUser) void hydrateLiveData(fbUser);
      return {
        ok: true,
        importedCount: data.importedCount ?? 0,
        totalActiveCount: data.totalActiveCount ?? 0,
        platformBreakdown: data.platformBreakdown ?? {},
        message: data.message,
      };
    } catch {
      return { ok: false, error: 'Network error while auto-importing live services.' };
    }
  };

  const handleAdminCleanAndReimport = async (): Promise<AutoImportTopServicesResult> => {
    try {
      const res = await adminFetch('/api/founder/services/clean-and-reimport', {
        method: 'POST',
        body: JSON.stringify({ targetCount: 200 }),
      });
      const data = await res.json();
      if (!res.ok) {
        return {
          ok: false,
          error: data.error || 'Could not clean and re-import verified services.',
        };
      }
      if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
      if (fbUser) void hydrateLiveData(fbUser);
      return {
        ok: true,
        removedCount: data.removedCount ?? 0,
        importedCount: data.importedCount ?? 0,
        totalActiveCount: data.totalActiveCount ?? 0,
        platformBreakdown: data.platformBreakdown ?? {},
        message: data.message,
      };
    } catch {
      return { ok: false, error: 'Network error while cleaning & re-importing live services.' };
    }
  };

  const handleAdminImportCustomService = async (payload: {
    serviceId: number;
    platform: string;
    subCategory: ServiceSubCategory;
    name: string;
    tag: string;
    apiPer1kPaise: number;
    retailPer1kPaise: number;
    minQty: number;
    maxQty: number;
    refillProtected: boolean;
  }) => {
    const res = await adminFetch('/api/admin/custom-services', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        sellPer1kPaise: payload.retailPer1kPaise,
      }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
    if (fbUser) void hydrateLiveData(fbUser);
    return { ok: true };
  };

  const handleAdminBatchImportCustomServices = async (
    items: Array<{
      serviceId: number;
      platform: string;
      subCategory: ServiceSubCategory;
      name: string;
      tag: string;
      apiPer1kPaise: number;
      sellPer1kPaise: number;
      minQty: number;
      maxQty: number;
      refillProtected: boolean;
    }>,
  ) => {
    const res = await adminFetch('/api/admin/custom-services/batch', {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
    if (fbUser) void hydrateLiveData(fbUser);
    return { ok: true, importedCount: data.importedCount ?? items.length };
  };

  const handleAdminDeleteCustomService = async (serviceId: number) => {
    const res = await adminFetch(`/api/admin/custom-services/${serviceId}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
    if (fbUser) void hydrateLiveData(fbUser);
    return { ok: true };
  };

  const handleAdminSaveMarkup = async (markupPct: number) => {
    const res = await adminFetch('/api/admin/pricing', {
      method: 'PUT',
      body: JSON.stringify({ globalMarkupPct: markupPct }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
    if (fbUser) void hydrateLiveData(fbUser);
    return { ok: true };
  };

  const handleAdminResetPricing = async () => {
    const res = await adminFetch('/api/admin/pricing/reset', {
      method: 'POST',
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
    if (fbUser) void hydrateLiveData(fbUser);
    return { ok: true };
  };

  const handleAdminApplyReasonableAll = async (): Promise<{
    ok: boolean;
    updatedCount?: number;
    message?: string;
    error?: string;
  }> => {
    try {
      const res = await adminFetch('/api/founder/pricing/apply-reasonable-all', {
        method: 'POST',
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Could not apply reasonable pricing.' };
      }
      if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
      if (fbUser) void hydrateLiveData(fbUser);
      return {
        ok: true,
        updatedCount: typeof data.updatedCount === 'number' ? data.updatedCount : undefined,
        message: data.message,
      };
    } catch {
      return { ok: false, error: 'Network error applying reasonable pricing.' };
    }
  };

  const handleAdminSaveServiceOverride = async (payload: {
    serviceId: number;
    customSellPer1kInr: number | null;
    hidden: boolean;
  }) => {
    const res = await adminFetch('/api/admin/pricing', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
    if (fbUser) void hydrateLiveData(fbUser);
    return { ok: true };
  };

  const handleAdminGrantBonus = async (uid: string, amountInr: number, note: string) => {
    const res = await adminFetch(`/api/admin/users/${encodeURIComponent(uid)}/grant`, {
      method: 'POST',
      body: JSON.stringify({ amountInr, note }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
    if (fbUser) void hydrateLiveData(fbUser);
    return { ok: true };
  };

  const handleAdminBroadcastGift = async (amountInr: number) => {
    const res = await adminFetch('/api/admin/users/broadcast', {
      method: 'POST',
      body: JSON.stringify({ amountInr }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
    if (fbUser) void hydrateLiveData(fbUser);
    return { ok: true, recipients: data.recipients };
  };

  const handleAdminSuspendUser = async (uid: string, suspended: boolean) => {
    const res = await adminFetch(`/api/admin/users/${encodeURIComponent(uid)}/suspend`, {
      method: 'POST',
      body: JSON.stringify({ suspended }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
    return { ok: true };
  };

  const handleAdminRefundOrder = async (orderId: number) => {
    const res = await adminFetch(`/api/admin/orders/${orderId}/refund`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
    return { ok: true };
  };

  const handleAdminExportCsv = async () => {
    const res = await adminFetch('/api/admin/users/export.csv');
    if (res.ok) {
      const text = await res.text();
      const blob = new Blob([text], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'god-panel-users.csv';
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const handleAdminSaveSettings = async (payload: {
    announcementText: string;
    announcementEnabled: boolean;
    minUpiDepositInr: number;
    receivingUpiId: string;
    whatsappSupport: string;
    goldVipMaxCapPct: number;
    referralPct: number;
    maintenanceMode: boolean;
    welcomeBonusEnabled: boolean;
    welcomeBonusInr: number;
    welcomeBonusMinDepositInr: number;
    newFounderPin?: string;
  }) => {
    const res = await adminFetch('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: data.error };
    if (data.settings) setLiveSettings(data.settings);
    if (founderSessionToken) await fetchLiveAdminOverview(founderSessionToken);
    return { ok: true };
  };

  // Loading state while Firebase Auth initializes — warm-alabaster porcelain shimmer skeleton
  if (!authReady) {
    return (
      <div className="min-h-screen w-full bg-[#F8F7F4] flex flex-col">
        <div className="max-w-5xl w-full mx-auto px-3 pt-3">
          <div className="liquid-glass rounded-full px-3 py-2 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <BrandLogo size="sm" />
              <div className="font-bold text-[15px] tracking-tight text-[#151922]">GOD PANEL</div>
            </div>
            <div className="h-9 w-24 rounded-full porcelain-skeleton-emerald" />
          </div>
        </div>
        <div className="max-w-3xl w-full mx-auto px-4 py-6 space-y-5">
          <div className="porcelain-card p-5 space-y-3">
            <div className="h-3 w-36 rounded-full porcelain-skeleton" />
            <div className="h-4 w-full max-w-lg rounded-lg porcelain-skeleton" />
            <div className="h-4 w-3/4 max-w-md rounded-lg porcelain-skeleton" />
          </div>
          <div className="liquid-glass rounded-full p-2 grid grid-cols-4 gap-2">
            <div className="h-8 rounded-full porcelain-skeleton-emerald" />
            <div className="h-8 rounded-full porcelain-skeleton" />
            <div className="h-8 rounded-full porcelain-skeleton" />
            <div className="h-8 rounded-full porcelain-skeleton" />
          </div>
          <div className="porcelain-card p-5 space-y-4">
            <div className="h-6 w-36 rounded-lg porcelain-skeleton" />
            <div className="h-11 w-full rounded-full porcelain-skeleton" />
            <div className="h-12 w-full rounded-[12px] porcelain-skeleton" />
            <div className="h-12 w-full rounded-[14px] porcelain-skeleton-emerald" />
          </div>
        </div>
      </div>
    );
  }

  // Screen 1 — Google Sign-In Gate (ZERO WhatsApp number anywhere, strictly real Firebase Auth)
  if (!activeUser) {
    return (
      <SignInScreen
        onGoogleSignIn={() => void handleGoogleSignIn()}
        signingIn={signingIn}
        error={signInError}
      />
    );
  }

  // Screen 7 — Dedicated Daylight Founder Admin Console (strictly FOUNDER_EMAILS only, lazy-loaded)
  if (canAccessFounderConsole && founderConsoleOpen && liveAdminData) {
    return (
      <Suspense fallback={<FounderConsoleFallback />}>
        <FounderAdminConsole
          data={liveAdminData}
          overviewKpis={founderOverviewKpis}
          founderUsers={founderUsersDirectory}
          founderUsersLoading={founderUsersLoading}
          founderOrders={founderOrdersList}
          founderOrdersLoading={founderOrdersLoading}
          loading={adminLoading}
          onRefresh={async () => {
            if (founderSessionToken) {
              await fetchLiveAdminOverview(founderSessionToken);
            }
          }}
          onRefreshOrders={async () => {
            if (founderSessionToken) {
              await Promise.all([
                fetchFounderOrdersList(founderSessionToken),
                fetchFounderOverviewKpis(founderSessionToken),
              ]);
            }
          }}
          onRefreshUsers={async () => {
            if (founderSessionToken) {
              await Promise.all([
                fetchFounderUsersDirectory(founderSessionToken),
                fetchFounderOverviewKpis(founderSessionToken),
              ]);
            }
          }}
          onFetchUserDetail={handleFounderFetchUserDetail}
          onAdjustUserBalance={handleFounderAdjustBalance}
          onUpdateUserMembership={handleFounderUpdateMembership}
          onCheckOrderStatus={handleFounderCheckOrderStatus}
          onSyncAllActiveOrders={handleFounderSyncAllOrders}
          onFounderRefundOrder={handleFounderManualRefundOrder}
          onFounderReorderOrder={handleFounderReorderOrder}
          onFounderCancelOrder={handleFounderCancelOrder}
          onFounderRefillOrder={handleFounderRefillOrder}
          onExit={() => setFounderConsoleOpen(false)}
          onApproveDeposit={handleAdminApproveDeposit}
          onRejectDeposit={handleAdminRejectDeposit}
          onCreateToken={handleAdminCreateToken}
          onToggleToken={handleAdminToggleToken}
          onCreatePromo={handleAdminCreatePromo}
          onTogglePromo={handleAdminTogglePromo}
          onSaveGlobalMarkup={handleAdminSaveMarkup}
          onResetAllPricing={handleAdminResetPricing}
          onApplyReasonableAll={handleAdminApplyReasonableAll}
          onSaveServiceOverride={handleAdminSaveServiceOverride}
          onFetchUpstreamServices={handleAdminFetchUpstreamServices}
          onAutoImportTop200={handleAdminAutoImportTop200}
          onCleanAndReimport={handleAdminCleanAndReimport}
          onImportCustomService={handleAdminImportCustomService}
          onBatchImportCustomServices={handleAdminBatchImportCustomServices}
          onDeleteCustomService={handleAdminDeleteCustomService}
          onGrantBonus={handleAdminGrantBonus}
          onBroadcastGift={handleAdminBroadcastGift}
          onSuspendUser={handleAdminSuspendUser}
          onRefundOrder={handleAdminRefundOrder}
          onExportCsv={handleAdminExportCsv}
          onSaveSettings={handleAdminSaveSettings}
        />
      </Suspense>
    );
  }

  const primaryBottomTabs: Array<{
    id: 'order' | 'packs' | 'orders' | 'wallet';
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'order',
      label: 'Order',
      icon: <ShoppingCart className="w-[20px] h-[20px] shrink-0" strokeWidth={1.75} />,
    },
    {
      id: 'packs',
      label: 'Packs',
      icon: <Package className="w-[20px] h-[20px] shrink-0" strokeWidth={1.75} />,
    },
    {
      id: 'orders',
      label: 'Orders',
      icon: <ReceiptText className="w-[20px] h-[20px] shrink-0" strokeWidth={1.75} />,
    },
    {
      id: 'wallet',
      label: 'Wallet',
      icon: <Wallet className="w-[20px] h-[20px] shrink-0" strokeWidth={1.75} />,
    },
  ];

  const desktopNavItems: Array<{ id: MainTab; label: string; icon: React.ReactNode }> = [
    {
      id: 'order',
      label: 'Place Order',
      icon: <ShoppingCart className="w-4 h-4 shrink-0" strokeWidth={1.75} />,
    },
    {
      id: 'packs',
      label: 'Viral Packs',
      icon: <Package className="w-4 h-4 shrink-0" strokeWidth={1.75} />,
    },
    {
      id: 'orders',
      label: 'Your Orders',
      icon: <ReceiptText className="w-4 h-4 shrink-0" strokeWidth={1.75} />,
    },
    {
      id: 'wallet',
      label: 'Wallet & UPI',
      icon: <Wallet className="w-4 h-4 shrink-0" strokeWidth={1.75} />,
    },
    {
      id: 'rewards',
      label: 'GOD Membership',
      icon: <Crown className="w-4 h-4 shrink-0" strokeWidth={1.75} />,
    },
    {
      id: 'guide',
      label: 'Guide & Support',
      icon: <BookOpen className="w-4 h-4 shrink-0" strokeWidth={1.75} />,
    },
  ];

  const pendingDeposits = activeDeposits.filter((d) => d.status === 'pending');
  const totalPendingPaise = pendingDeposits.reduce((acc, d) => acc + d.amountPaise, 0);

  return (
    <div className="app-shell-x min-h-screen w-full bg-[#F8F7F4] text-[#151922] flex flex-col">
      {/* Live Founder Announcement Banner */}
      {activeSettings.announcementEnabled && activeSettings.announcementText && (
        <div className="bg-[#064E3B] text-white px-3 sm:px-6 py-2 text-center text-xs font-medium flex items-center justify-center gap-2">
          <Megaphone className="w-3.5 h-3.5 text-[#ECFDF5] shrink-0" strokeWidth={1.75} />
          <span className="truncate">{activeSettings.announcementText}</span>
        </div>
      )}

      {/* Subtle Top Porcelain Scroll-Edge Fade Mask behind Floating Liquid Glass Header */}
      <div
        aria-hidden="true"
        className="scroll-edge-top pointer-events-none fixed top-0 inset-x-0 h-20 z-30"
      />

      {/* LAYER 2 — Floating Liquid Glass Top Header Pill */}
      <header className="sticky top-3 z-40 w-full max-w-7xl mx-auto px-3 sm:px-6">
        <div className="liquid-glass rounded-full px-3 py-2 flex items-center justify-between gap-2">
          {/* Left: Consistent <BrandLogo size="sm" /> + GOD PANEL (5x rapid tap -> Founder PIN for allowlisted emails) */}
          <button
            type="button"
            onClick={handleLogoTap}
            aria-label="GOD PANEL Home"
            className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer select-none"
          >
            <BrandLogo size="sm" />
            <span className="font-bold text-[15px] tracking-tight text-[#151922] truncate">
              GOD PANEL
            </span>
          </button>

          {/* Right: Emerald-tinted Wallet Pill + Compact Account Menu Trigger */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('wallet')}
              aria-label="Open Wallet and Add Funds"
              className="rounded-full bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[rgba(5,150,105,0.20)] px-3 py-1.5 flex items-center gap-1.5 text-[#064E3B] font-semibold text-[13px] tabular-nums min-h-[36px] active:scale-[0.98] transition-colors transition-transform duration-[140ms] ease-out cursor-pointer"
            >
              <Wallet className="w-4 h-4 text-[#059669] shrink-0" strokeWidth={1.75} />
              <span>{formatInr(activeUser.walletBalancePaise)}</span>
            </button>

            <div ref={accountMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((o) => !o)}
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                aria-label="Account and menu options"
                className="w-9 h-9 rounded-full bg-white/90 hover:bg-white border border-[#E8E4DC] flex items-center justify-center cursor-pointer active:scale-[0.98] transition-colors transition-transform duration-[140ms] ease-out shrink-0 overflow-hidden"
              >
                {fbUser?.photoURL ? (
                  <img
                    src={fbUser.photoURL}
                    alt={activeUser.displayName}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <User className="w-4 h-4 text-[#5B6270]" strokeWidth={1.75} />
                )}
              </button>

              {accountMenuOpen && (
                <div
                  role="menu"
                  aria-label="Account options"
                  className="absolute right-0 mt-2.5 w-64 max-w-[calc(100vw-24px)] porcelain-card p-3.5 space-y-3 z-50"
                >
                  <div className="flex items-center gap-2.5 pb-2.5 border-b border-[#E8E4DC]">
                    {fbUser?.photoURL ? (
                      <img
                        src={fbUser.photoURL}
                        alt={activeUser.displayName}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-10 h-10 rounded-full object-cover border border-[#E8E4DC] shrink-0"
                      />
                    ) : (
                      <span className="w-10 h-10 rounded-full bg-[#ECFDF5] text-[#064E3B] text-sm font-bold flex items-center justify-center shrink-0">
                        {(activeUser.displayName || activeUser.email || 'G').slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-[#151922] truncate">
                        {activeUser.displayName}
                      </div>
                      <div className="text-[11px] text-[#5B6270] truncate">
                        {activeUser.email}
                      </div>
                      <span
                        className={`mt-1 inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          activeUser.membershipTier === 'ultra'
                            ? 'bg-[#FFF7ED] border-[rgba(234,88,12,0.30)] text-[#C2410C]'
                            : 'bg-[#ECFDF5] border-[rgba(5,150,105,0.25)] text-[#064E3B]'
                        }`}
                      >
                        {activeUser.membershipTier === 'ultra'
                          ? 'GOD ULTRA · 14% OFF'
                          : activeUser.membershipTier === 'premium'
                            ? 'GOD PREMIUM · 6% OFF'
                            : `${activeUser.spendLadderTier || activeUser.vipTier}${
                                (activeUser.spendLadderDiscountPct ?? activeUser.vipDiscountPct) > 0
                                  ? ` · ${activeUser.spendLadderDiscountPct ?? activeUser.vipDiscountPct}% OFF`
                                  : ''
                              }`}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setActiveTab('rewards');
                      }}
                      className="w-full min-h-[40px] px-3 py-2 rounded-[12px] hover:bg-[#F5F4F0] text-[#151922] text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <Crown className="w-4 h-4 text-[#059669] shrink-0" strokeWidth={1.75} />
                      <span>GOD Membership &amp; Rewards</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setAssistantOpen(true);
                      }}
                      className="w-full min-h-[40px] px-3 py-2 rounded-[12px] hover:bg-[#F5F4F0] text-[#151922] text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <Sparkles className="w-4 h-4 text-[#059669] shrink-0" strokeWidth={1.75} />
                      <span>AI Growth Guide</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAccountMenuOpen(false);
                        setActiveTab('guide');
                      }}
                      className="w-full min-h-[40px] px-3 py-2 rounded-[12px] hover:bg-[#F5F4F0] text-[#151922] text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <BookOpen className="w-4 h-4 text-[#5B6270] shrink-0" strokeWidth={1.75} />
                      <span>Guide &amp; Support</span>
                    </button>
                  </div>

                  <div className="pt-2 border-t border-[#E8E4DC] space-y-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={switchingAccount}
                      onClick={() => void handleSwitchGoogleAccount()}
                      className="w-full min-h-[40px] px-3 py-2 rounded-[12px] bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#064E3B] text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 shrink-0 ${switchingAccount ? 'animate-spin' : ''}`}
                        strokeWidth={1.75}
                      />
                      <span>{switchingAccount ? 'Switching Account...' : 'Switch Google Account'}</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => void handleSignOut()}
                      className="w-full min-h-[40px] px-3 py-2 rounded-[12px] border border-[#E8E4DC] hover:bg-[#FFF7ED] hover:border-[#EA580C]/35 hover:text-[#C2410C] text-[#5B6270] text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                      <span>Log Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Live Pending Deposit Under Review Banner (disappears automatically on approval) */}
      {pendingDeposits.length > 0 && (
        <div className="max-w-7xl w-full mx-auto px-3 sm:px-6 pt-3 relative z-20">
          <div className="rounded-[14px] border border-[rgba(234,88,12,0.25)] bg-[#FFF7ED] px-3.5 py-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('wallet')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C2410C] cursor-pointer min-w-0 truncate"
            >
              <Clock className="w-3.5 h-3.5 text-[#EA580C] shrink-0" strokeWidth={1.75} />
              <span className="truncate tabular-nums">
                Deposit Under Review · {formatInr(totalPendingPaise, false)} · Usually 2–5 min
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (fbUser) void hydrateLiveData(fbUser);
              }}
              className="text-[11px] font-bold text-[#064E3B] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Check Now
            </button>
          </div>
        </div>
      )}

      {/* Main Layout: Desktop Left Sidebar + Content */}
      <div
        className="max-w-7xl w-full mx-auto px-3 sm:px-6 pt-5 pb-28 lg:pb-12 flex-1 grid grid-cols-1 lg:grid-cols-[236px_minmax(0,1fr)] gap-6 items-start"
        style={{ paddingBottom: 'calc(7rem + env(safe-area-inset-bottom, 0px))' }}
      >
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex flex-col gap-3 sticky top-20">
          <nav aria-label="Main Navigation" className="porcelain-card p-2 space-y-1">
            {desktopNavItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-[12px] text-[13.5px] font-semibold flex items-center gap-2.5 whitespace-nowrap active:scale-[0.98] transition-colors transition-transform duration-[140ms] ease-out cursor-pointer ${
                    active
                      ? 'bg-[#059669] text-white'
                      : 'text-[#5B6270] hover:bg-[#F5F4F0] hover:text-[#151922]'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Creator Profile Card */}
          <div className="porcelain-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-bold text-[#151922] truncate">
                  {activeUser.displayName}
                </div>
                <div className="text-[11px] text-[#5B6270] truncate">{activeUser.email}</div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 border ${
                  activeUser.membershipTier === 'ultra'
                    ? 'bg-[#FFF7ED] border-[rgba(234,88,12,0.30)] text-[#C2410C]'
                    : 'bg-[#ECFDF5] border-[rgba(5,150,105,0.25)] text-[#064E3B]'
                }`}
              >
                {activeUser.membershipTier === 'ultra'
                  ? 'ULTRA'
                  : activeUser.membershipTier === 'premium'
                    ? 'PREMIUM'
                    : activeUser.spendLadderTier || activeUser.vipTier}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('wallet')}
              className="w-full min-h-[40px] rounded-[12px] bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[#064E3B] text-xs font-semibold cursor-pointer transition-colors tabular-nums"
            >
              Add Funds (0% UPI · Min ₹{Math.round(activeSettings.minUpiDepositPaise / 100)})
            </button>

            <button
              type="button"
              onClick={() => setAssistantOpen(true)}
              className="w-full min-h-[40px] rounded-[12px] border border-[#E8E4DC] bg-white hover:border-[#059669] text-[#151922] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#059669]" strokeWidth={1.75} />
              <span>AI Growth Guide</span>
            </button>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={switchingAccount}
                onClick={() => void handleSwitchGoogleAccount()}
                className="min-h-[36px] px-2 rounded-[10px] border border-[#E8E4DC] hover:bg-[#F5F4F0] text-[#151922] text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3 h-3 text-[#5B6270] ${switchingAccount ? 'animate-spin' : ''}`}
                  strokeWidth={1.75}
                />
                <span>Switch</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="min-h-[36px] px-2 rounded-[10px] border border-[#E8E4DC] hover:bg-[#F5F4F0] text-[#5B6270] text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <LogOut className="w-3 h-3" strokeWidth={1.75} />
                <span>Log Out</span>
              </button>
            </div>
          </div>

          <div className="px-2 flex items-center gap-2 text-[11px] text-[#5B6270]">
            <BrandLogo size="sm" className="w-6 h-6 rounded-[7px] p-1" />
            <span>
              Crafted by <span className="font-semibold text-[#151922]">D!PANSH</span>
            </span>
          </div>
        </aside>

        {/* Active Screen Viewport */}
        <main className="min-w-0 w-full space-y-4">
          <PWAInstallBanner />
          <div key={activeTab} className="animate-tab-enter min-w-0">
            {activeTab === 'order' && (
              <Suspense fallback={<TabSuspenseFallback />}>
                <PlaceOrderView
                  user={activeUser}
                  services={activeServices.length > 0 ? activeServices : buildDefaultCatalog(75)}
                  selectedPlatform={selectedPlatform}
                  selectedServiceId={selectedServiceId}
                  quantity={orderQuantity}
                  link={orderLink}
                  globalMarkupPct={activeSettings.globalMarkupPct}
                  goldVipMaxCapPct={activeSettings.goldVipMaxCapPct}
                  whatsappSupport={activeSettings.whatsappSupport}
                  savedProfiles={liveSavedProfiles}
                  onSelectPlatform={handleSelectPlatform}
                  onSelectService={setSelectedServiceId}
                  onQuantityChange={setOrderQuantity}
                  onLinkChange={setOrderLink}
                  onOpenAddFunds={() => setActiveTab('wallet')}
                  onOpenRewards={() => setActiveTab('rewards')}
                  onGoToOrders={() => setActiveTab('orders')}
                  onSaveProfile={handleSaveProfile}
                  onDeleteProfile={handleDeleteProfile}
                  onVerifyBundle={handleVerifyBundle}
                  onPlaceBundle={handlePlaceBundle}
                  onVerifyOrder={handleVerifyOrder}
                  onPlaceOrder={handlePlaceOrder}
                  onPlaceMassOrder={handlePlaceMassOrder}
                />
              </Suspense>
            )}

            {activeTab === 'packs' && (
              <Suspense fallback={<TabSuspenseFallback />}>
                <ViralPacksView
                  user={activeUser}
                  services={activeServices.length > 0 ? activeServices : buildDefaultCatalog(75)}
                  favorites={favorites}
                  loading={workspaceHydrating && activeServices.length === 0}
                  onToggleFavorite={handleToggleFavorite}
                  onSelectForOrder={handleSelectServiceFromCatalog}
                  onOpenWallet={() => setActiveTab('wallet')}
                  onGoToOrders={() => setActiveTab('orders')}
                  onVerifyBundle={handleVerifyBundle}
                  onPlaceBundle={handlePlaceBundle}
                />
              </Suspense>
            )}

            {activeTab === 'orders' && (
              <Suspense fallback={<TabSuspenseFallback />}>
                <OrdersPassbookView
                  orders={activeOrders}
                  ledger={activeLedger}
                  deposits={activeDeposits}
                  loading={workspaceHydrating && activeOrders.length === 0}
                  onReorder={handleReorder}
                  onRefreshStatus={handleRefreshOrderStatus}
                  onRefreshActiveOrders={handleRefreshActiveOrders}
                  onRequestRefill={handleRequestRefill}
                />
              </Suspense>
            )}

            {activeTab === 'wallet' && (
              <Suspense fallback={<TabSuspenseFallback />}>
                <WalletView
                  user={activeUser}
                  settings={activeSettings}
                  ledger={activeLedger}
                  deposits={activeDeposits}
                  onOpenRewards={() => setActiveTab('rewards')}
                  onVerifyScreenshot={handleVerifyScreenshot}
                  onValidatePromo={handleValidatePromo}
                  onSubmitDeposit={handleSubmitDeposit}
                />
              </Suspense>
            )}

            {activeTab === 'rewards' && (
              <Suspense fallback={<TabSuspenseFallback />}>
                <RewardsHubView
                  user={activeUser}
                  settings={activeSettings}
                  weeklyStreak={liveWeeklyStreak}
                  onRedeemToken={handleRedeemToken}
                  onClaimWeeklyStreak={handleClaimWeeklyStreak}
                  onPurchaseMembership={handlePurchaseMembership}
                  onOpenAddFunds={() => setActiveTab('wallet')}
                />
              </Suspense>
            )}

            {activeTab === 'guide' && (
              <Suspense fallback={<TabSuspenseFallback />}>
                <GuideFaqView
                  user={activeUser}
                  settings={activeSettings}
                  onOpenFounderPin={() => setFounderPinOpen(true)}
                  onOpenAssistant={() => setAssistantOpen(true)}
                />
              </Suspense>
            )}
          </div>
        </main>
      </div>

      {/* Subtle Bottom Porcelain Scroll-Edge Fade Mask behind Floating Bottom Pill Nav */}
      <div
        aria-hidden="true"
        className="lg:hidden scroll-edge-bottom pointer-events-none fixed bottom-0 inset-x-0 h-24 z-30"
      />

      {/* LAYER 2 — Floating Liquid Glass 4-Tab Bottom Pill Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden liquid-glass rounded-[28px] fixed left-3 right-3 mx-auto max-w-[440px] z-40 px-2 py-1.5 grid grid-cols-4 gap-1"
        style={{ bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))' }}
      >
        {primaryBottomTabs.map((item) => {
          const active =
            activeTab === item.id || (item.id === 'wallet' && activeTab === 'rewards');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative min-h-[48px] rounded-[20px] flex flex-col items-center justify-center gap-0.5 text-[11px] active:scale-[0.98] transition-colors transition-transform duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                active
                  ? 'text-[#059669] font-bold'
                  : 'text-[#5B6270] font-medium hover:text-[#151922]'
              }`}
            >
              {item.icon}
              <span className="leading-none mt-0.5">{item.label}</span>
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0.5 inset-x-0 mx-auto w-7 h-[2px] rounded-full bg-[#059669]"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Screen 3: Add Funds 0%-Fee UPI + Gemini Vision Modal (Lazy-loaded on demand) */}
      {addFundsOpen && (
        <Suspense fallback={<ModalSuspenseFallback />}>
          <AddFundsModal
            open={addFundsOpen}
            user={activeUser}
            settings={activeSettings}
            onClose={() => setAddFundsOpen(false)}
            onVerifyScreenshot={handleVerifyScreenshot}
            onValidatePromo={handleValidatePromo}
            onSubmitDeposit={handleSubmitDeposit}
          />
        </Suspense>
      )}

      {/* Phase 5: Ultra-Fast Streaming Growth Assistant Drawer (Lazy-loaded on demand) */}
      {assistantOpen && (
        <Suspense fallback={<ModalSuspenseFallback />}>
          <AssistantDrawer
            open={assistantOpen}
            messages={assistantMessages}
            loading={assistantLoading}
            onClose={() => setAssistantOpen(false)}
            onSendMessage={handleSendAssistantMessage}
            onLoadActionCard={handleLoadActionCard}
          />
        </Suspense>
      )}

      {/* Phase 6: Founder Admin Password Modal (Second lock strictly for FOUNDER_EMAILS, lazy-loaded) */}
      {canAccessFounderConsole && founderPinOpen && (
        <Suspense fallback={null}>
          <FounderPinModal
            open={founderPinOpen}
            onClose={() => setFounderPinOpen(false)}
            onUnlock={handleUnlockFounder}
          />
        </Suspense>
      )}
    </div>
  );
}
