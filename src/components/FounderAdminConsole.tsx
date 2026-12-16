import React, { Suspense, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Check,
  CheckCircle2,
  ChevronRight,
  CornerUpRight,
  CreditCard,
  Crown,
  Download,
  Eye,
  EyeOff,
  Gift,
  HeartPulse,
  KeyRound,
  Landmark,
  ListChecks,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Repeat,
  RotateCcw,
  Save,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sliders,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
  X,
  XCircle,
  Zap,
  ZoomIn,
} from 'lucide-react';
import {
  IMPORTER_QUICK_PRESETS,
  SERVICE_SUBCATEGORIES,
  calculateImportedRetailPaise,
  computeGuaranteedMinProfitPct,
  formatInr,
  formatPer1kRate,
  formatServiceDisplayTitle,
  getAvailablePlatforms,
  matchesImporterPreset,
  validatePromoCodeConfig,
  type ImporterQuickPresetId,
  type MembershipTier,
  type Platform,
  type ServiceSubCategory,
} from '../shared/catalog';
import {
  filterFounderUsers,
  isLowFulfillmentBalance,
  type FounderUserFilter,
} from '../shared/founderConsole';
import type {
  AdminOverviewData,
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
  UpiDepositItem,
  UpstreamLiveService,
} from '../lib/types';
import { BrandLogo } from './BrandMark';

const FounderUserDetailDrawer = React.lazy(() =>
  import('./FounderUserDetailDrawer').then((m) => ({ default: m.FounderUserDetailDrawer })),
);
const FounderOrdersMonitor = React.lazy(() =>
  import('./FounderOrdersMonitor').then((m) => ({ default: m.FounderOrdersMonitor })),
);

const FounderSubViewFallback: React.FC = () => (
  <div className="porcelain-card p-5 space-y-3" aria-busy="true" aria-label="Loading panel">
    <div className="h-5 w-44 rounded-lg porcelain-skeleton-emerald" />
    <div className="h-14 w-full rounded-2xl porcelain-skeleton" />
    <div className="h-14 w-full rounded-2xl porcelain-skeleton" />
  </div>
);

interface FounderAdminConsoleProps {
  data: AdminOverviewData;
  overviewKpis: FounderOverviewKpis | null;
  founderUsers: FounderUserSummary[];
  founderUsersLoading: boolean;
  founderOrders: FounderOrderItem[];
  founderOrdersLoading: boolean;
  loading: boolean;
  onRefresh: () => Promise<void>;
  onRefreshOrders: () => Promise<void>;
  onRefreshUsers: () => Promise<void>;
  onFetchUserDetail: (userId: string) => Promise<{
    ok: boolean;
    detail?: FounderUserDetailResponse;
    error?: string;
  }>;
  onAdjustUserBalance: (
    userId: string,
    payload: { mode: 'add' | 'deduct'; amountInr: number; reason: string },
  ) => Promise<{ ok: boolean; error?: string; walletBalancePaise?: number }>;
  onUpdateUserMembership: (
    userId: string,
    payload: { tier: MembershipTier; days: number; extendIfActive: boolean },
  ) => Promise<{ ok: boolean; error?: string; message?: string }>;
  onCheckOrderStatus: (orderId: number) => Promise<FounderOrderStatusCheckResult>;
  onSyncAllActiveOrders: () => Promise<FounderSyncAllOrdersResult>;
  onFounderRefundOrder: (orderId: number) => Promise<{
    ok: boolean;
    error?: string;
    refundedPaise?: number;
    order?: FounderOrderItem;
  }>;
  onFounderReorderOrder: (
    orderId: number,
    payload: FounderReorderPayload,
  ) => Promise<FounderReorderResult>;
  onFounderCancelOrder: (
    orderId: number,
    payload: FounderCancelPayload,
  ) => Promise<FounderCancelResult>;
  onFounderRefillOrder: (orderId: number) => Promise<FounderRefillResult>;
  onExit: () => void;
  onApproveDeposit: (utr: string) => Promise<{
    ok: boolean;
    error?: string;
    promoBonusPaise?: number;
    promoCodeApplied?: string | null;
    welcomeBonusPaise?: number;
  }>;
  onRejectDeposit: (utr: string) => Promise<{ ok: boolean; error?: string }>;
  onCreateToken: (payload: {
    code: string;
    mode: 'fixed' | 'random';
    minInr: number;
    maxInr: number;
    maxClaims: number;
    requireFirstDeposit: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onToggleToken: (code: string, enabled: boolean) => Promise<{ ok: boolean; error?: string }>;
  onCreatePromo: (payload: {
    code: string;
    minDepositInr: number;
    bonusInr: number;
    maxUses: number;
    expiresAt?: string | null;
  }) => Promise<{ ok: boolean; error?: string }>;
  onTogglePromo: (code: string, active: boolean) => Promise<{ ok: boolean; error?: string }>;
  onSaveGlobalMarkup: (markupPct: number) => Promise<{ ok: boolean; error?: string }>;
  onResetAllPricing: () => Promise<{ ok: boolean; error?: string }>;
  onApplyReasonableAll: () => Promise<{
    ok: boolean;
    updatedCount?: number;
    message?: string;
    error?: string;
  }>;
  onSaveServiceOverride: (payload: {
    serviceId: number;
    customSellPer1kInr: number | null;
    hidden: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onFetchUpstreamServices: (forceRefresh?: boolean) => Promise<{
    ok: boolean;
    services?: UpstreamLiveService[];
    error?: string;
  }>;
  onAutoImportTop200: () => Promise<AutoImportTopServicesResult>;
  onCleanAndReimport: () => Promise<AutoImportTopServicesResult>;
  onImportCustomService: (payload: {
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
  }) => Promise<{ ok: boolean; error?: string }>;
  onBatchImportCustomServices: (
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
  ) => Promise<{ ok: boolean; importedCount?: number; error?: string }>;
  onDeleteCustomService: (serviceId: number) => Promise<{ ok: boolean; error?: string }>;
  onGrantBonus: (uid: string, amountInr: number, note: string) => Promise<{ ok: boolean; error?: string }>;
  onBroadcastGift: (amountInr: number) => Promise<{ ok: boolean; recipients?: number; error?: string }>;
  onSuspendUser: (uid: string, suspended: boolean) => Promise<{ ok: boolean; error?: string }>;
  onRefundOrder: (orderId: number) => Promise<{ ok: boolean; error?: string }>;
  onExportCsv: () => Promise<void>;
  onSaveSettings: (payload: {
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
  }) => Promise<{ ok: boolean; error?: string }>;
}

type AdminTab = 'approvals' | 'orders' | 'users' | 'tokens' | 'pricing' | 'settings';

export const FounderAdminConsole: React.FC<FounderAdminConsoleProps> = ({
  data,
  overviewKpis,
  founderUsers,
  founderUsersLoading,
  founderOrders,
  founderOrdersLoading,
  loading,
  onRefresh,
  onRefreshOrders,
  onRefreshUsers,
  onFetchUserDetail,
  onAdjustUserBalance,
  onUpdateUserMembership,
  onCheckOrderStatus,
  onSyncAllActiveOrders,
  onFounderRefundOrder,
  onFounderReorderOrder,
  onFounderCancelOrder,
  onFounderRefillOrder,
  onExit,
  onApproveDeposit,
  onRejectDeposit,
  onCreateToken,
  onToggleToken,
  onCreatePromo,
  onTogglePromo,
  onSaveGlobalMarkup,
  onResetAllPricing,
  onApplyReasonableAll,
  onSaveServiceOverride,
  onFetchUpstreamServices,
  onAutoImportTop200,
  onCleanAndReimport,
  onImportCustomService,
  onBatchImportCustomServices,
  onDeleteCustomService,
  onBroadcastGift,
  onSuspendUser,
  onExportCsv,
  onSaveSettings,
}) => {
  const [tab, setTab] = useState<AdminTab>('approvals');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [lightboxDeposit, setLightboxDeposit] = useState<UpiDepositItem | null>(null);
  const [pricingPlatform, setPricingPlatform] = useState<'All' | Platform>('All');
  const [pricingQuery, setPricingQuery] = useState('');
  const [pricingVisibleLimit, setPricingVisibleLimit] = useState(60);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Tab 2: Token creation state
  const [tokenCode, setTokenCode] = useState('');
  const [tokenMode, setTokenMode] = useState<'fixed' | 'random'>('random');
  const [tokenMinInr, setTokenMinInr] = useState('2');
  const [tokenMaxInr, setTokenMaxInr] = useState('5');
  const [tokenMaxClaims, setTokenMaxClaims] = useState('50');
  const [tokenFirstDeposit, setTokenFirstDeposit] = useState(false);

  // Tab 2: Deposit Promo Code creation state
  const [promoCodeDraft, setPromoCodeDraft] = useState('');
  const [promoMinDepositInr, setPromoMinDepositInr] = useState('150');
  const [promoBonusInr, setPromoBonusInr] = useState('25');
  const [promoMaxUses, setPromoMaxUses] = useState('50');
  const [promoExpiresAt, setPromoExpiresAt] = useState('');

  // Tab 3: Pricing state
  const [markupDraft, setMarkupDraft] = useState<number>(data.globalMarkupPct);
  const [customPrices, setCustomPrices] = useState<Record<number, string>>(() => {
    const initial: Record<number, string> = {};
    for (const s of data.services) {
      initial[s.id] =
        s.customSellPer1kPaise !== null ? (s.customSellPer1kPaise / 100).toString() : '';
    }
    return initial;
  });

  // Tab 3: 1-Click Live Service Importer modal state
  const [importerOpen, setImporterOpen] = useState(false);
  const [upstreamServices, setUpstreamServices] = useState<UpstreamLiveService[]>([]);
  const [loadingUpstream, setLoadingUpstream] = useState(false);
  const [upstreamError, setUpstreamError] = useState<string | null>(null);
  const [importerQuery, setImporterQuery] = useState('');
  const [importerPreset, setImporterPreset] = useState<ImporterQuickPresetId>('all');
  const [importerPlatformFilter, setImporterPlatformFilter] = useState<string>('All');
  const [batchSelectedIds, setBatchSelectedIds] = useState<number[]>([]);
  const [selectedImportItem, setSelectedImportItem] = useState<UpstreamLiveService | null>(null);
  const [importDraftName, setImportDraftName] = useState('');
  const [importDraftPlatform, setImportDraftPlatform] = useState('Instagram');
  const [importDraftSubCategory, setImportDraftSubCategory] =
    useState<ServiceSubCategory>('Views');
  const [importDraftTag, setImportDraftTag] = useState('Live Curated');
  const [importDraftRetailInr, setImportDraftRetailInr] = useState('20');
  const [importDraftRefill, setImportDraftRefill] = useState(false);
  const [autoImportBanner, setAutoImportBanner] = useState<{
    ok: boolean;
    text: string;
    breakdown?: Record<string, number>;
  } | null>(null);

  // Tab 4: Users Directory & User Detail Drawer state
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<FounderUserFilter>('all');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedUserDetail, setSelectedUserDetail] = useState<FounderUserDetailResponse | null>(null);
  const [selectedUserLoading, setSelectedUserLoading] = useState(false);
  const [selectedUserError, setSelectedUserError] = useState<string | null>(null);

  // Tab 5: Settings state
  const [announcementText, setAnnouncementText] = useState(data.settings.announcementText);
  const [announcementEnabled, setAnnouncementEnabled] = useState(data.settings.announcementEnabled);
  const [minUpiInr, setMinUpiInr] = useState(String(Math.round(data.settings.minUpiDepositPaise / 100)));
  const [receivingUpiId, setReceivingUpiId] = useState(data.settings.receivingUpiId);
  const [whatsappSupport, setWhatsappSupport] = useState(data.settings.whatsappSupport);
  const [goldVipMaxCapPct, setGoldVipMaxCapPct] = useState(String(data.settings.goldVipMaxCapPct));
  const [referralPct, setReferralPct] = useState(String(data.settings.referralPct));
  const [maintenanceMode, setMaintenanceMode] = useState(data.settings.maintenanceMode);
  const [welcomeBonusEnabled, setWelcomeBonusEnabled] = useState(
    Boolean(data.settings.welcomeBonusEnabled),
  );
  const [welcomeBonusInr, setWelcomeBonusInr] = useState(
    String(Math.round((data.settings.welcomeBonusPaise ?? 1000) / 100)),
  );
  const [welcomeBonusMinDepositInr, setWelcomeBonusMinDepositInr] = useState(
    String(Math.round((data.settings.welcomeBonusMinDepositPaise ?? 10000) / 100)),
  );
  const [newFounderPin, setNewFounderPin] = useState('');

  const showToast = (kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  };

  const handleOpenUserDetail = async (userId: string) => {
    setSelectedUserId(userId);
    setSelectedUserLoading(true);
    setSelectedUserError(null);
    const res = await onFetchUserDetail(userId);
    setSelectedUserLoading(false);
    if (res.ok && res.detail) {
      setSelectedUserDetail(res.detail);
    } else {
      setSelectedUserError(res.error || 'Could not load user details.');
    }
  };

  const effectiveApiBalanceInr = overviewKpis?.apiBalanceInr ?? data.apiBalanceInr;
  const effectiveApiConfigured = overviewKpis?.apiConfigured ?? data.apiConfigured;
  const isCriticalLowBalance = isLowFulfillmentBalance(effectiveApiBalanceInr, 50);
  const isLowBalance =
    !effectiveApiConfigured || effectiveApiBalanceInr === null || effectiveApiBalanceInr < 150;
  const canceled24hMap =
    overviewKpis?.canceled24hByServiceId ?? data.canceled24hByServiceId ?? {};
  const flaggedBadServices = useMemo(
    () =>
      data.services
        .filter((svc) => (canceled24hMap[svc.id] ?? 0) >= 2)
        .sort((a, b) => (canceled24hMap[b.id] ?? 0) - (canceled24hMap[a.id] ?? 0)),
    [data.services, canceled24hMap],
  );
  const guaranteedMinProfit = computeGuaranteedMinProfitPct(
    markupDraft,
    data.settings.goldVipMaxCapPct,
  );

  const directorySource: FounderUserSummary[] = useMemo(() => {
    if (founderUsers.length > 0) return founderUsers;
    return data.users.map((u) => ({
      uid: u.uid,
      email: u.email,
      displayName: u.displayName,
      createdAt: u.createdAt,
      walletBalancePaise: u.walletBalancePaise,
      vaultBalancePaise: u.vaultBalancePaise,
      vaultExpiresAt: u.vaultExpiresAt,
      spend30dPaise: u.spend30dPaise,
      spendTier: u.spendLadderTier,
      spendDiscountPct: u.spendLadderDiscountPct,
      totalSpentPaise: u.totalSpentPaise,
      membershipTier: u.membershipTier,
      membershipExpiresAt: u.membershipExpiresAt,
      referralCode: u.referralCode,
      totalOrdersCount: 0,
      totalDepositsPaise: 0,
      isAdmin: u.isAdmin,
      isSuspended: u.isSuspended,
    }));
  }, [founderUsers, data.users]);

  const filteredDirectoryUsers = useMemo(
    () => filterFounderUsers(directorySource, userSearch, userFilter),
    [directorySource, userSearch, userFilter],
  );

  const directoryFilterCounts = useMemo(() => {
    let ultra = 0;
    let premium = 0;
    let hasBalance = 0;
    for (const u of directorySource) {
      if (u.membershipTier === 'ultra') ultra += 1;
      else if (u.membershipTier === 'premium') premium += 1;
      if (u.walletBalancePaise > 0) hasBalance += 1;
    }
    return { all: directorySource.length, ultra, premium, has_balance: hasBalance };
  }, [directorySource]);

  useEffect(() => {
    if (!lightboxDeposit) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxDeposit(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxDeposit]);

  const activeServicesCount = useMemo(
    () => data.services.filter((s) => !s.hidden).length,
    [data.services],
  );
  const hiddenServicesCount = data.services.length - activeServicesCount;

  const availablePricingPlatforms = useMemo(
    () => getAvailablePlatforms(data.services),
    [data.services],
  );

  const pricingPlatformCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of data.services) {
      map[s.platform] = (map[s.platform] ?? 0) + 1;
    }
    return map;
  }, [data.services]);

  const filteredPricingServices = useMemo(() => {
    const q = pricingQuery.trim().toLowerCase();
    return data.services.filter((svc) => {
      if (pricingPlatform !== 'All' && svc.platform !== pricingPlatform) return false;
      if (!q) return true;
      return (
        svc.name.toLowerCase().includes(q) ||
        svc.platform.toLowerCase().includes(q) ||
        String(svc.id).includes(q)
      );
    });
  }, [data.services, pricingPlatform, pricingQuery]);

  useEffect(() => {
    setCustomPrices((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const s of data.services) {
        if (next[s.id] === undefined) {
          next[s.id] =
            s.customSellPer1kPaise !== null ? (s.customSellPer1kPaise / 100).toString() : '';
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [data.services]);

  const existingServiceIds = useMemo(
    () => new Set(data.services.map((s) => s.id)),
    [data.services],
  );

  const upstreamPlatformOptions = useMemo(() => {
    const set = new Set<string>();
    for (const item of upstreamServices) {
      set.add(item.suggestedPlatform);
    }
    return Array.from(set).sort();
  }, [upstreamServices]);

  const filteredUpstreamServices = useMemo(() => {
    const q = importerQuery.trim().toLowerCase();
    return upstreamServices
      .filter((item) => {
        if (importerPreset !== 'all' && !matchesImporterPreset(item, importerPreset)) {
          return false;
        }
        if (importerPlatformFilter !== 'All' && item.suggestedPlatform !== importerPlatformFilter) {
          return false;
        }
        if (!q) return true;
        return (
          item.name.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          item.suggestedPlatform.toLowerCase().includes(q) ||
          String(item.serviceId).includes(q)
        );
      })
      .slice(0, 200);
  }, [upstreamServices, importerPreset, importerPlatformFilter, importerQuery]);

  const promoSafetyCheck = useMemo(() => {
    const codeForCheck = promoCodeDraft.trim() || 'PROMO';
    return validatePromoCodeConfig({
      code: codeForCheck,
      minDepositInr: Number(promoMinDepositInr) || 0,
      bonusInr: Number(promoBonusInr) || 0,
      maxUses: Math.max(1, Math.floor(Number(promoMaxUses) || 50)),
    });
  }, [promoCodeDraft, promoMinDepositInr, promoBonusInr, promoMaxUses]);

  const handleApprove = async (utr: string) => {
    setBusyKey(`approve-${utr}`);
    const res = await onApproveDeposit(utr);
    setBusyKey(null);
    if (res.ok) {
      setLightboxDeposit((curr) => (curr?.utr === utr ? null : curr));
      const extras: string[] = [];
      if (res.welcomeBonusPaise && res.welcomeBonusPaise > 0) {
        extras.push(`+${formatInr(res.welcomeBonusPaise, false)} Welcome Bonus`);
      }
      if (res.promoBonusPaise && res.promoBonusPaise > 0) {
        extras.push(`+${formatInr(res.promoBonusPaise, false)} ${res.promoCodeApplied ?? ''} promo`);
      }
      const bonusSuffix = extras.length > 0 ? ` (${extras.join(' & ')} credited!)` : '';
      showToast('ok', `Deposit UTR ${utr} approved and wallet credited.${bonusSuffix}`);
    } else {
      showToast('err', res.error || 'Could not approve deposit.');
    }
  };

  const handleReject = async (utr: string) => {
    setBusyKey(`reject-${utr}`);
    const res = await onRejectDeposit(utr);
    setBusyKey(null);
    if (res.ok) {
      setLightboxDeposit((curr) => (curr?.utr === utr ? null : curr));
      showToast('ok', `Deposit UTR ${utr} marked rejected.`);
    } else {
      showToast('err', res.error || 'Could not reject deposit.');
    }
  };

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = tokenCode.trim().toUpperCase();
    if (cleanCode.length < 3) {
      showToast('err', 'Enter a token code with at least 3 characters.');
      return;
    }
    const minVal = Math.max(1, Number(tokenMinInr) || 2);
    const maxVal = tokenMode === 'fixed' ? minVal : Math.max(minVal, Number(tokenMaxInr) || 5);
    const maxClaimsVal = Math.max(1, Math.floor(Number(tokenMaxClaims) || 50));

    setBusyKey('create-token');
    const res = await onCreateToken({
      code: cleanCode,
      mode: tokenMode,
      minInr: minVal,
      maxInr: maxVal,
      maxClaims: maxClaimsVal,
      requireFirstDeposit: tokenFirstDeposit,
    });
    setBusyKey(null);
    if (res.ok) {
      setTokenCode('');
      showToast('ok', `Mystery GOD TOKEN "${cleanCode}" is now live!`);
    } else {
      showToast('err', res.error || 'Could not create token.');
    }
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = promoCodeDraft.trim().toUpperCase();
    if (clean.length < 3) {
      showToast('err', 'Promo code must be at least 3 characters.');
      return;
    }
    const minDepositVal = Number(promoMinDepositInr);
    const bonusVal = Number(promoBonusInr);
    const maxUsesVal = Math.max(1, Math.floor(Number(promoMaxUses) || 50));
    const check = validatePromoCodeConfig({
      code: clean,
      minDepositInr: minDepositVal,
      bonusInr: bonusVal,
      maxUses: maxUsesVal,
    });
    if (!check.ok) {
      showToast('err', check.error);
      return;
    }
    setBusyKey('create-promo');
    const res = await onCreatePromo({
      code: clean,
      minDepositInr: minDepositVal,
      bonusInr: bonusVal,
      maxUses: maxUsesVal,
      expiresAt: promoExpiresAt.trim() ? new Date(`${promoExpiresAt}T23:59:59Z`).toISOString() : null,
    });
    setBusyKey(null);
    if (res.ok) {
      setPromoCodeDraft('');
      setPromoExpiresAt('');
      showToast('ok', `Deposit Promo "${clean}" (+₹${bonusVal} on ₹${minDepositVal}+) is now active!`);
    } else {
      showToast('err', res.error || 'Could not create promo code.');
    }
  };

  const handleOpenImporter = async (forceRefresh = false) => {
    setImporterOpen(true);
    if (upstreamServices.length > 0 && !forceRefresh) return;
    setLoadingUpstream(true);
    setUpstreamError(null);
    const res = await onFetchUpstreamServices(forceRefresh);
    setLoadingUpstream(false);
    if (res.ok && Array.isArray(res.services)) {
      setUpstreamServices(res.services);
    } else {
      setUpstreamError(res.error || 'Could not load live service list.');
    }
  };

  const handleAutoImportTop200 = async () => {
    setBusyKey('auto-import-200');
    setAutoImportBanner(null);
    const res = await onAutoImportTop200();
    setBusyKey(null);
    if (res.ok) {
      const summary =
        res.message ||
        `Imported ${res.importedCount ?? 0} real services · ${res.totalActiveCount ?? activeServicesCount} total active`;
      setAutoImportBanner({
        ok: true,
        text: summary,
        breakdown: res.platformBreakdown,
      });
      showToast('ok', summary);
    } else {
      const errMsg =
        res.error ||
        'Could not auto-import live services. Check your SMM_API_URL and SMM_API_KEY secrets.';
      setAutoImportBanner({ ok: false, text: errMsg });
      showToast('err', errMsg);
    }
  };

  const handleCleanAndReimport = async () => {
    setBusyKey('clean-reimport-200');
    setAutoImportBanner(null);
    const res = await onCleanAndReimport();
    setBusyKey(null);
    if (res.ok) {
      const summary =
        res.message ||
        `Cleaned ${res.removedCount ?? 0} misclassified & imported ${res.importedCount ?? 0} verified services · ${res.totalActiveCount ?? activeServicesCount} total active`;
      setAutoImportBanner({
        ok: true,
        text: summary,
        breakdown: res.platformBreakdown,
      });
      showToast('ok', summary);
    } else {
      const errMsg =
        res.error ||
        'Could not clean & re-import verified services. Check your SMM_API_URL and SMM_API_KEY secrets.';
      setAutoImportBanner({ ok: false, text: errMsg });
      showToast('err', errMsg);
    }
  };

  const handleSelectForImport = (item: UpstreamLiveService) => {
    const cleanDefaultName = (item.suggestedCleanName || item.name)
      .replace(/https?:\/\/\S+/gi, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 80);
    const suggestedRetailPaise =
      item.suggestedSellPer1kPaise ||
      calculateImportedRetailPaise(item.wholesalePer1kPaise, data.globalMarkupPct);
    setSelectedImportItem(item);
    setImportDraftName(cleanDefaultName || `Service #${item.serviceId}`);
    setImportDraftPlatform(item.suggestedPlatform);
    setImportDraftSubCategory(item.suggestedSubCategory);
    setImportDraftTag(item.refill ? '30D Refill · Fast' : 'Instant Start');
    setImportDraftRetailInr(String(Math.max(1, Math.round(suggestedRetailPaise / 100))));
    setImportDraftRefill(item.refill);
  };

  const handleConfirmImportService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedImportItem) return;
    const retailNum = Number(importDraftRetailInr);
    if (!Number.isFinite(retailNum) || retailNum < 1) {
      showToast('err', 'Enter a valid retail price in ₹ per 1,000.');
      return;
    }
    setBusyKey(`import-${selectedImportItem.serviceId}`);
    const res = await onImportCustomService({
      serviceId: selectedImportItem.serviceId,
      platform: importDraftPlatform.trim() || selectedImportItem.suggestedPlatform,
      subCategory: importDraftSubCategory,
      name: importDraftName.trim() || selectedImportItem.suggestedCleanName || selectedImportItem.name.slice(0, 80),
      tag: importDraftTag.trim() || 'Live Curated',
      apiPer1kPaise: selectedImportItem.wholesalePer1kPaise,
      retailPer1kPaise: Math.round(retailNum * 100),
      minQty: selectedImportItem.minQty,
      maxQty: selectedImportItem.maxQty,
      refillProtected: importDraftRefill,
    });
    setBusyKey(null);
    if (res.ok) {
      showToast(
        'ok',
        `Imported "${importDraftPlatform} ${importDraftName}" (#${selectedImportItem.serviceId}) into GOD PANEL!`,
      );
      setSelectedImportItem(null);
    } else {
      showToast('err', res.error || 'Could not import service.');
    }
  };

  const handleToggleBatchSelect = (serviceId: number) => {
    setBatchSelectedIds((prev) =>
      prev.includes(serviceId)
        ? prev.filter((id) => id !== serviceId)
        : prev.length >= 250
          ? prev
          : [...prev, serviceId],
    );
  };

  const handleSelectTopBatch = (limit = 25) => {
    const candidates = filteredUpstreamServices
      .filter((item) => !(item.alreadyAdded || existingServiceIds.has(item.serviceId)))
      .slice(0, limit)
      .map((item) => item.serviceId);
    setBatchSelectedIds((prev) => {
      const merged = new Set(prev);
      for (const id of candidates) {
        if (merged.size >= 250) break;
        merged.add(id);
      }
      return Array.from(merged);
    });
  };

  const handleBatchImportSelected = async () => {
    if (batchSelectedIds.length === 0) return;
    const selectedItems = upstreamServices.filter(
      (item) => batchSelectedIds.includes(item.serviceId) && !existingServiceIds.has(item.serviceId),
    );
    if (selectedItems.length === 0) return;
    setBusyKey('batch-import');
    const payload = selectedItems.map((item) => {
      const cleanName = (item.suggestedCleanName || item.name)
        .replace(/https?:\/\/\S+/gi, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 80);
      const sellPer1kPaise =
        item.suggestedSellPer1kPaise ||
        calculateImportedRetailPaise(item.wholesalePer1kPaise, Math.max(75, data.globalMarkupPct));
      return {
        serviceId: item.serviceId,
        platform: item.suggestedPlatform,
        subCategory: item.suggestedSubCategory,
        name: cleanName || `Service #${item.serviceId}`,
        tag: item.refill ? '30D Refill · Fast' : 'Instant · Live',
        apiPer1kPaise: item.wholesalePer1kPaise,
        sellPer1kPaise,
        minQty: item.minQty,
        maxQty: item.maxQty,
        refillProtected: item.refill,
      };
    });
    const res = await onBatchImportCustomServices(payload);
    setBusyKey(null);
    if (res.ok) {
      setBatchSelectedIds([]);
      showToast(
        'ok',
        `Batch imported ${res.importedCount ?? payload.length} live services with +75% profit retail pricing!`,
      );
    } else {
      showToast('err', res.error || 'Batch import failed.');
    }
  };

  const handleDeleteCustom = async (serviceId: number, name: string) => {
    setBusyKey(`del-svc-${serviceId}`);
    const res = await onDeleteCustomService(serviceId);
    setBusyKey(null);
    if (res.ok) {
      showToast('ok', `Removed imported service "${name}" (#${serviceId}).`);
    } else {
      showToast('err', res.error || 'Could not remove imported service.');
    }
  };

  const handleSaveMarkup = async () => {
    setBusyKey('save-markup');
    const res = await onSaveGlobalMarkup(markupDraft);
    setBusyKey(null);
    if (res.ok) showToast('ok', `Global profit markup updated to +${markupDraft}%.`);
    else showToast('err', res.error || 'Could not save markup.');
  };

  const handleResetPricing = async () => {
    setBusyKey('reset-pricing');
    const res = await onResetAllPricing();
    setBusyKey(null);
    if (res.ok) {
      setMarkupDraft(75);
      const cleared: Record<number, string> = {};
      for (const s of data.services) {
        cleared[s.id] = '';
      }
      setCustomPrices(cleared);
      showToast('ok', 'All curated services reset to default smart reasonable pricing.');
    } else {
      showToast('err', res.error || 'Could not reset pricing.');
    }
  };

  const handleApplyReasonableAll = async () => {
    setBusyKey('apply-reasonable-all');
    const res = await onApplyReasonableAll();
    setBusyKey(null);
    if (res.ok) {
      setMarkupDraft(75);
      const cleared: Record<number, string> = {};
      for (const s of data.services) {
        cleared[s.id] = '';
      }
      setCustomPrices(cleared);
      showToast(
        'ok',
        res.message ||
          `Applied High-Trust Reasonable Pricing to ${res.updatedCount ?? data.services.length} services (+35% profit floor protected).`,
      );
    } else {
      showToast('err', res.error || 'Could not apply reasonable pricing to all services.');
    }
  };

  const handleSaveService = async (serviceId: number, hidden: boolean) => {
    setBusyKey(`svc-${serviceId}`);
    const raw = (customPrices[serviceId] ?? '').trim();
    const parsed = raw === '' ? null : Number(raw);
    const res = await onSaveServiceOverride({
      serviceId,
      customSellPer1kInr: parsed !== null && Number.isFinite(parsed) && parsed > 0 ? parsed : null,
      hidden,
    });
    setBusyKey(null);
    if (res.ok) showToast('ok', `Service #${serviceId} pricing updated.`);
    else showToast('err', res.error || 'Could not update service.');
  };

  const handleBroadcast = async () => {
    setBusyKey('broadcast');
    const res = await onBroadcastGift(2);
    setBusyKey(null);
    if (res.ok) {
      showToast('ok', `Broadcasted ₹2 gift to ${res.recipients ?? data.activeUsersCount} active accounts.`);
    } else {
      showToast('err', res.error || 'Broadcast failed.');
    }
  };

  const handleSaveAllSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyKey('save-settings');
    const res = await onSaveSettings({
      announcementText,
      announcementEnabled,
      minUpiDepositInr: Number(minUpiInr) || 29,
      receivingUpiId,
      whatsappSupport,
      goldVipMaxCapPct: Math.min(15, Math.max(0, Number(goldVipMaxCapPct) || 10)),
      referralPct: Math.min(5, Math.max(0, Number(referralPct) || 5)),
      maintenanceMode,
      welcomeBonusEnabled,
      welcomeBonusInr: Math.max(0, Math.min(250, Number(welcomeBonusInr) || 0)),
      welcomeBonusMinDepositInr: Math.max(29, Number(welcomeBonusMinDepositInr) || 100),
      newFounderPin: newFounderPin.trim() || undefined,
    });
    setBusyKey(null);
    if (res.ok) {
      setNewFounderPin('');
      showToast('ok', 'Global GOD PANEL settings saved.');
    } else {
      showToast('err', res.error || 'Could not save settings.');
    }
  };

  const livePendingCount = overviewKpis?.pendingDepositsCount ?? data.pendingUpiCount;
  const liveActiveOrdersCount = overviewKpis?.activeOrdersCount ?? 0;
  const liveTotalUsers = overviewKpis?.totalUsers ?? data.activeUsersCount;
  const liveTodayRevenuePaise = overviewKpis?.todayRevenuePaise ?? 0;
  const liveTodayProfitPaise = overviewKpis?.todayProfitPaise ?? data.todayProfitPaise;
  const liveProfitMarginPct =
    liveTodayRevenuePaise > 0
      ? Math.max(0, Math.round((liveTodayProfitPaise / liveTodayRevenuePaise) * 100))
      : Math.max(35, guaranteedMinProfit);

  const completedOrActiveOrders = founderOrders.length;
  const failedOrRefundedOrders = founderOrders.filter(
    (o) => o.status === 'Refunded' || o.status === 'Canceled' || o.status === 'Cancelled',
  ).length;
  const serviceHealthPct =
    completedOrActiveOrders > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round(((completedOrActiveOrders - failedOrRefundedOrders) / completedOrActiveOrders) * 1000) /
              10,
          ),
        )
      : 99.8;

  const handleQuickSyncAll = async () => {
    if (busyKey === 'sync-all-active') return;
    setBusyKey('sync-all-active');
    const res = await onSyncAllActiveOrders();
    setBusyKey(null);
    if (res.ok) {
      showToast(
        'ok',
        res.summary ||
          `Synced ${res.syncedCount ?? 0} active orders (${res.completedCount ?? 0} completed, ${res.refundedCount ?? 0} refunded).`,
      );
      void onRefresh();
    } else {
      showToast('err', res.error || 'Could not sync active orders right now.');
    }
  };

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ReactNode; badge?: number }> = [
    {
      id: 'approvals',
      label: 'Approvals',
      icon: <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />,
      badge: livePendingCount,
    },
    {
      id: 'orders',
      label: 'Orders',
      icon: <ListChecks className="w-4 h-4 shrink-0" strokeWidth={1.75} />,
      badge: liveActiveOrdersCount,
    },
    {
      id: 'users',
      label: 'Users',
      icon: <Users className="w-4 h-4 shrink-0" strokeWidth={1.75} />,
      badge: liveTotalUsers,
    },
    { id: 'tokens', label: 'Tokens', icon: <Gift className="w-4 h-4 shrink-0" strokeWidth={1.75} /> },
    { id: 'pricing', label: 'Pricing', icon: <Sliders className="w-4 h-4 shrink-0" strokeWidth={1.75} /> },
    { id: 'settings', label: 'Settings', icon: <Settings className="w-4 h-4 shrink-0" strokeWidth={1.75} /> },
  ];

  return (
    <div className="app-shell-x min-h-screen w-full bg-[#F8F7F4] text-[#151922] pb-16">
      {/* Subtle Top Scroll-Edge Fade Mask */}
      <div className="scroll-edge-top" aria-hidden="true" />

      {/* Layer 2 Floating Liquid Glass Founder Header Pill */}
      <div className="sticky top-3 z-40 px-3 sm:px-6 pointer-events-none">
        <header className="pointer-events-auto liquid-glass rounded-full max-w-6xl mx-auto px-3 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo size="sm" />
            <span className="font-semibold text-[15px] tracking-[-0.01em] text-[#151922] truncate">
              GOD PANEL
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#151922] text-white text-[11px] font-semibold tracking-[0.06em] uppercase whitespace-nowrap">
              <Crown className="w-3.5 h-3.5 text-white shrink-0" strokeWidth={1.75} />
              <span>FOUNDER</span>
            </span>

            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={loading}
              aria-label="Refresh Founder Console"
              className="min-h-[38px] min-w-[38px] px-2.5 rounded-full bg-white/85 hover:bg-[#ECFDF5] border border-[#E8E4DC] text-xs font-semibold text-[#151922] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              onClick={onExit}
              aria-label="Exit Founder Console"
              className="min-h-[38px] px-3 rounded-full bg-white/85 hover:bg-[#FFF7ED] border border-[#E8E4DC] hover:border-[#EA580C]/35 text-[#151922] hover:text-[#C2410C] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Exit</span>
            </button>
          </div>
        </header>
      </div>

      <main className="max-w-6xl mx-auto px-3 sm:px-6 pt-5 space-y-5 min-w-0">
        {/* Heading */}
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="font-display text-[24px] sm:text-[28px] font-semibold text-[#151922] tracking-[-0.02em] leading-[1.2]">
              Command Center
            </h1>
            <p className="text-[12px] text-[#5B6270] mt-0.5 tabular-nums">
              {liveTotalUsers.toLocaleString('en-IN')} users · {overviewKpis?.ultraMembersCount ?? 0} ULTRA · {overviewKpis?.premiumMembersCount ?? 0} PREMIUM ·{' '}
              Supplier:{' '}
              <strong className={isLowBalance ? 'text-[#C2410C]' : 'text-[#064E3B]'}>
                {effectiveApiBalanceInr !== null ? `₹${effectiveApiBalanceInr.toFixed(2)}` : 'Set Secret'}
              </strong>
            </p>
          </div>
        </div>

        {/* Prominent Founder-Only Low Fulfillment Balance Alert Banner (< ₹50) */}
        {isCriticalLowBalance && effectiveApiBalanceInr !== null && (
          <div
            role="alert"
            className="rounded-[18px] border border-[#EA580C]/35 bg-[#FFF7ED] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-[#C2410C]"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <AlertTriangle className="w-5 h-5 text-[#EA580C] shrink-0 mt-0.5" strokeWidth={1.75} />
              <div className="min-w-0">
                <span className="font-semibold tabular-nums">
                  Low Fulfillment Balance (₹{effectiveApiBalanceInr.toFixed(2)})
                </span>{' '}
                — Top up soon so live orders do not pause.
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onRefresh()}
              className="min-h-[36px] px-3.5 rounded-[12px] bg-white hover:bg-[#FFEDD5] border border-[#EA580C]/30 text-xs font-semibold text-[#C2410C] shrink-0 cursor-pointer"
            >
              Re-check Balance
            </button>
          </div>
        )}

        {/* Toast feedback */}
        {toast && (
          <div
            role="status"
            className={`rounded-[16px] border px-4 py-3 text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
              toast.kind === 'ok'
                ? 'bg-[#ECFDF5] border-[#059669]/25 text-[#064E3B]'
                : 'bg-[#FFF7ED] border-[#EA580C]/30 text-[#C2410C]'
            }`}
          >
            <span className="min-w-0 break-words">{toast.text}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="p-1 rounded-full hover:bg-black/5 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        )}

        {/* 2x2 KPI Grid (Layer 1 Opaque Porcelain Cards) */}
        <section aria-label="Live Business KPIs" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {/* KPI 1: Today Revenue */}
          <div className="bg-white border border-[#E8E4DC] rounded-[18px] p-4 shadow-[0_8px_24px_-12px_rgba(21,25,34,0.06)] space-y-2.5 min-w-0">
            <Banknote className="w-5 h-5 text-[#151922]" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <div className="text-[12px] font-medium text-[#5B6270]">Today Revenue</div>
              <div className="font-display text-[22px] sm:text-[26px] font-bold text-[#151922] tabular-nums leading-tight mt-0.5 truncate">
                {formatInr(liveTodayRevenuePaise, false)}
              </div>
            </div>
          </div>

          {/* KPI 2: Net Profit */}
          <div className="bg-white border border-[#E8E4DC] rounded-[18px] p-4 shadow-[0_8px_24px_-12px_rgba(21,25,34,0.06)] space-y-2.5 min-w-0">
            <TrendingUp className="w-5 h-5 text-[#151922]" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <div className="text-[12px] font-medium text-[#5B6270] tabular-nums">
                Net Profit <span className="text-[#059669] font-semibold">(+{liveProfitMarginPct}%)</span>
              </div>
              <div className="font-display text-[22px] sm:text-[26px] font-bold text-[#059669] tabular-nums leading-tight mt-0.5 truncate">
                {formatInr(liveTodayProfitPaise, false)}
              </div>
            </div>
          </div>

          {/* KPI 3: Active Orders */}
          <button
            type="button"
            onClick={() => setTab('orders')}
            className="text-left bg-white border border-[#E8E4DC] hover:border-[#059669]/45 rounded-[18px] p-4 shadow-[0_8px_24px_-12px_rgba(21,25,34,0.06)] space-y-2.5 transition-colors cursor-pointer min-w-0"
          >
            <ShoppingBag className="w-5 h-5 text-[#151922]" strokeWidth={1.75} aria-hidden="true" />
            <div>
              <div className="text-[12px] font-medium text-[#5B6270]">Active Orders</div>
              <div className="font-display text-[22px] sm:text-[26px] font-bold text-[#151922] tabular-nums leading-tight mt-0.5">
                {liveActiveOrdersCount}
              </div>
            </div>
          </button>

          {/* KPI 4: Pending UPI (with 8px Coral Spark dot when > 0) */}
          <button
            type="button"
            onClick={() => setTab('approvals')}
            className="relative text-left bg-white border border-[#E8E4DC] hover:border-[#059669]/45 rounded-[18px] p-4 shadow-[0_8px_24px_-12px_rgba(21,25,34,0.06)] space-y-2.5 transition-colors cursor-pointer min-w-0"
          >
            <div className="flex items-center justify-between gap-2">
              <CreditCard className="w-5 h-5 text-[#151922]" strokeWidth={1.75} aria-hidden="true" />
              {livePendingCount > 0 && (
                <span
                  className="w-2.5 h-2.5 rounded-full bg-[#EA580C] shrink-0"
                  aria-label="Pending UPI approvals require attention"
                />
              )}
            </div>
            <div>
              <div className="text-[12px] font-medium text-[#5B6270]">Pending UPI</div>
              <div className="font-display text-[22px] sm:text-[26px] font-bold text-[#151922] tabular-nums leading-tight mt-0.5">
                {livePendingCount}
              </div>
            </div>
          </button>
        </section>

        {/* In-Flow Porcelain 6-Tab Bar (zero scroll backdrop-filter overhead) */}
        <nav
          aria-label="Founder Console Tabs"
          className="porcelain-pill rounded-full p-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar"
        >
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`min-h-[40px] px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors transition-transform duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer ${
                  active
                    ? 'bg-[#059669] text-white shadow-xs'
                    : 'text-[#5B6270] hover:text-[#151922]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                {typeof t.badge === 'number' && t.badge > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-[#FFF7ED] text-[#C2410C]'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* TAB: ALL-USERS LIVE ORDERS MONITOR */}
        {tab === 'orders' && (
          <Suspense fallback={<FounderSubViewFallback />}>
            <FounderOrdersMonitor
              orders={founderOrders}
              services={data.services}
              loading={founderOrdersLoading}
              onRefresh={onRefreshOrders}
              onSyncAllActive={onSyncAllActiveOrders}
              onCheckOrderStatus={onCheckOrderStatus}
              onRefundOrder={onFounderRefundOrder}
              onReorderOrder={onFounderReorderOrder}
              onCancelOrder={onFounderCancelOrder}
              onRefillOrder={onFounderRefillOrder}
              onSelectUser={(uid) => void handleOpenUserDetail(uid)}
              onToast={showToast}
            />
          </Suspense>
        )}

        {/* TAB 1: PENDING UPI APPROVALS + ORDER RECOVERY & HEALTH */}
        {tab === 'approvals' && (
          <section className="space-y-4">
            {/* Pending UPI Approvals Card */}
            <div className="porcelain-card p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Landmark className="w-5 h-5 text-[#151922] shrink-0" strokeWidth={1.75} />
                  <h2 className="text-[17px] font-semibold text-[#151922]">
                    Pending UPI Approvals
                  </h2>
                </div>
                <span className="text-[11px] font-mono font-semibold text-[#064E3B] bg-[#ECFDF5] px-3 py-1 rounded-full">
                  {data.settings.receivingUpiId}
                </span>
              </div>

              {data.pendingDeposits.length === 0 ? (
                <div className="rounded-[16px] border border-dashed border-[#E8E4DC] bg-[#F5F4F0]/60 p-6 text-center">
                  <CheckCircle2 className="w-7 h-7 text-[#059669] mx-auto mb-1.5" strokeWidth={1.75} />
                  <p className="text-sm font-semibold text-[#151922]">All caught up</p>
                  <p className="text-xs text-[#5B6270] mt-0.5">
                    No pending UPI top-ups awaiting verification right now.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {data.pendingDeposits.map((dep) => {
                    const hasValidThumb =
                      typeof dep.screenshotDataUrl === 'string' &&
                      /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(dep.screenshotDataUrl);
                    const isUltraDep = dep.userMembershipTier === 'ultra';
                    const isPremiumDep = dep.userMembershipTier === 'premium';
                    return (
                      <div
                        key={dep.utr}
                        className={`rounded-[16px] border p-4 space-y-3 ${
                          isUltraDep
                            ? 'border-[#059669] bg-white'
                            : 'border-[#E8E4DC] bg-[#F8F7F4]/60'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 tabular-nums">
                              <span className="font-display text-[19px] font-bold text-[#151922]">
                                {formatInr(dep.amountPaise)}
                              </span>
                              <span className="text-[#C8C2B6]" aria-hidden="true">·</span>
                              <span className="font-mono text-[13px] font-medium text-[#5B6270]">
                                UTR {dep.utr}
                              </span>
                              {isUltraDep && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.04em] px-2 py-0.5 rounded-full bg-[#FFF7ED] text-[#C2410C]">
                                  <Crown className="w-3 h-3" strokeWidth={1.75} />
                                  ULTRA Priority
                                </span>
                              )}
                              {isPremiumDep && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.04em] px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#064E3B]">
                                  <Zap className="w-3 h-3 text-[#059669]" strokeWidth={1.75} />
                                  PREMIUM
                                </span>
                              )}
                              {dep.aiVerified && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#064E3B]">
                                  <Check className="w-3 h-3 text-[#059669]" strokeWidth={2.25} />
                                  AI Receipt Match
                                </span>
                              )}
                              {dep.promoCode && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#FFF7ED] text-[#C2410C]">
                                  <Tag className="w-3 h-3" strokeWidth={1.75} />
                                  Promo: {dep.promoCode}
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-[#151922] font-medium truncate">
                              {dep.userName} · <span className="text-[#5B6270]">{dep.userEmail}</span>
                            </div>
                            {dep.aiSummary && (
                              <div className="text-[11px] text-[#5B6270] break-words">{dep.aiSummary}</div>
                            )}
                          </div>

                          {hasValidThumb && (
                            <button
                              type="button"
                              onClick={() => setLightboxDeposit(dep)}
                              aria-label={`View full-size payment screenshot for UTR ${dep.utr}`}
                              className="group relative w-20 h-20 rounded-[12px] overflow-hidden border border-[#E8E4DC] bg-white shrink-0 cursor-pointer"
                            >
                              <img
                                src={dep.screenshotDataUrl!}
                                alt={`Payment receipt for UTR ${dep.utr}`}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                              <span className="absolute inset-x-0 bottom-0 bg-[#151922]/75 text-white text-[10px] font-semibold py-0.5 px-1 inline-flex items-center justify-center gap-0.5">
                                <ZoomIn className="w-2.5 h-2.5" strokeWidth={1.75} />
                                <span>Receipt</span>
                              </span>
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 pt-1">
                          <button
                            type="button"
                            onClick={() => void handleApprove(dep.utr)}
                            disabled={busyKey === `approve-${dep.utr}`}
                            className="min-h-[44px] px-4 rounded-[12px] bg-[#059669] hover:bg-[#047857] active:scale-[0.98] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 transition-colors transition-transform duration-[140ms] ease-out"
                          >
                            <span>
                              {busyKey === `approve-${dep.utr}` ? 'Crediting...' : 'Approve'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReject(dep.utr)}
                            disabled={busyKey === `reject-${dep.utr}`}
                            className="min-h-[44px] px-4 rounded-[12px] bg-white hover:bg-[#FFF7ED] border border-[#E8E4DC] hover:border-[#EA580C]/40 text-[#151922] hover:text-[#C2410C] text-[13px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60 transition-colors transition-transform duration-[140ms] ease-out"
                          >
                            <span>Reject</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Order Recovery & Health Card (Matching Screen 7 Reference Mockup) */}
            <div className="porcelain-card p-5 space-y-3.5">
              <div className="flex items-center gap-2">
                <HeartPulse className="w-5 h-5 text-[#151922] shrink-0" strokeWidth={1.75} />
                <h2 className="text-[17px] font-semibold text-[#151922]">
                  Order Recovery &amp; Health
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busyKey === 'sync-all-active'}
                  onClick={() => void handleQuickSyncAll()}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-white hover:bg-[#ECFDF5] border border-[#E8E4DC] hover:border-[#059669]/40 text-[12px] font-semibold text-[#151922] inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-[#5B6270] ${busyKey === 'sync-all-active' ? 'animate-spin' : ''}`}
                    strokeWidth={1.75}
                  />
                  <span>{busyKey === 'sync-all-active' ? 'Syncing...' : 'Sync All'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('orders')}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-white hover:bg-[#ECFDF5] border border-[#E8E4DC] hover:border-[#059669]/40 text-[12px] font-semibold text-[#151922] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Repeat className="w-3.5 h-3.5 text-[#5B6270]" strokeWidth={1.75} />
                  <span>Refill</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('orders')}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-white hover:bg-[#ECFDF5] border border-[#E8E4DC] hover:border-[#059669]/40 text-[12px] font-semibold text-[#151922] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <CornerUpRight className="w-3.5 h-3.5 text-[#5B6270]" strokeWidth={1.75} />
                  <span>Reorder</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('orders')}
                  className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-white hover:bg-[#FFF7ED] border border-[#E8E4DC] hover:border-[#EA580C]/35 text-[12px] font-semibold text-[#151922] hover:text-[#C2410C] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <XCircle className="w-3.5 h-3.5 text-[#5B6270]" strokeWidth={1.75} />
                  <span>Cancel</span>
                </button>
              </div>

              {/* Bottom Health Status Strip */}
              <div
                className={`rounded-[12px] px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-[12px] font-medium tabular-nums ${
                  isCriticalLowBalance || isLowBalance
                    ? 'bg-[#FFF7ED] text-[#C2410C]'
                    : 'bg-[#ECFDF5] text-[#064E3B]'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isCriticalLowBalance || isLowBalance ? 'bg-[#EA580C]' : 'bg-[#059669]'
                  }`}
                  aria-hidden="true"
                />
                <span>
                  Service Health: {serviceHealthPct.toFixed(1)}% OK ·{' '}
                  {effectiveApiBalanceInr === null
                    ? 'Supplier Secret Unconfigured'
                    : isCriticalLowBalance
                      ? `Low Balance (₹${effectiveApiBalanceInr.toFixed(2)})`
                      : `Balance Healthy (₹${effectiveApiBalanceInr.toFixed(2)})`}
                </span>
              </div>
            </div>

            {/* Recent Processed Deposits */}
            {data.recentDeposits.length > 0 && (
              <div className="porcelain-card p-4 sm:p-6 space-y-3">
                <h3 className="font-display text-lg font-bold text-[#151922]">
                  Recent UPI Audit Log
                </h3>
                <div className="space-y-2">
                  {data.recentDeposits.slice(0, 8).map((dep) => (
                    <div
                      key={dep.utr}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5 border-b border-[#E5E1D8]/70 last:border-b-0 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-[#151922]">{dep.userName}</span>{' '}
                        <span className="font-mono text-[#5A6170]">· {dep.utr}</span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="font-display font-bold text-[#151922]">
                          {formatInr(dep.amountPaise)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            dep.status === 'approved'
                              ? 'bg-[#ECFDF5] text-[#064E3B]'
                              : dep.status === 'rejected'
                                ? 'bg-[#FFF7ED] text-[#9A3412]'
                                : 'bg-[#F8F7F4] text-[#5A6170]'
                          }`}
                        >
                          {dep.status}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* TAB 2: MYSTERY GOD TOKEN DROPS */}
        {tab === 'tokens' && (
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <form onSubmit={handleCreateToken} className="porcelain-card p-4 sm:p-6 space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold text-[#151922]">
                  Create Mystery GOD TOKEN Drop
                </h2>
                <p className="text-xs text-[#5A6170]">
                  Launch fixed or random surprise cash drops with strict 1-claim-per-account caps.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                  Token Code
                </label>
                <input
                  type="text"
                  value={tokenCode}
                  onChange={(e) => setTokenCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
                  placeholder="e.g. DIPANSH-FEST"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-sm font-bold text-[#151922] focus:outline-none focus:border-[#059669] focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setTokenMode('random')}
                  className={`min-h-[42px] rounded-xl border text-xs font-semibold cursor-pointer ${
                    tokenMode === 'random'
                      ? 'bg-[#ECFDF5] border-[#059669] text-[#064E3B]'
                      : 'bg-white border-[#E5E1D8] text-[#5A6170]'
                  }`}
                >
                  Random Range (₹Min–₹Max)
                </button>
                <button
                  type="button"
                  onClick={() => setTokenMode('fixed')}
                  className={`min-h-[42px] rounded-xl border text-xs font-semibold cursor-pointer ${
                    tokenMode === 'fixed'
                      ? 'bg-[#ECFDF5] border-[#059669] text-[#064E3B]'
                      : 'bg-white border-[#E5E1D8] text-[#5A6170]'
                  }`}
                >
                  Fixed Cash (₹Exact)
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                    {tokenMode === 'fixed' ? 'Amount (₹)' : 'Min (₹)'}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={tokenMinInr}
                    onChange={(e) => setTokenMinInr(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-sm font-bold text-[#151922]"
                  />
                </div>
                {tokenMode === 'random' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                      Max (₹)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={tokenMaxInr}
                      onChange={(e) => setTokenMaxInr(e.target.value)}
                      className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-sm font-bold text-[#151922]"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                    Max Claims Cap
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={tokenMaxClaims}
                    onChange={(e) => setTokenMaxClaims(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-sm font-bold text-[#151922]"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs font-medium text-[#151922] cursor-pointer">
                <input
                  type="checkbox"
                  checked={tokenFirstDeposit}
                  onChange={(e) => setTokenFirstDeposit(e.target.checked)}
                  className="w-4 h-4 accent-[#059669]"
                />
                <span>Require at least one ₹29+ UPI deposit before claiming</span>
              </label>

              <button
                type="submit"
                disabled={busyKey === 'create-token'}
                className="w-full min-h-[46px] rounded-2xl bg-[#059669] hover:bg-[#064E3B] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                <span>{busyKey === 'create-token' ? 'Publishing Drop...' : 'Launch Mystery Token Drop'}</span>
              </button>
            </form>

            <div className="porcelain-card p-4 sm:p-6 space-y-3">
              <h3 className="font-display text-xl font-bold text-[#151922]">
                Active & Past Drops ({data.tokens.length})
              </h3>
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {data.tokens.map((tok) => (
                  <div
                    key={tok.code}
                    className="rounded-2xl border border-[#E5E1D8] bg-[#F8F7F4]/70 p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-sm font-bold text-[#151922]">{tok.code}</span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#FFF7ED] text-[#EA580C]">
                          {tok.mode === 'fixed'
                            ? formatInr(tok.minPaise)
                            : `${formatInr(tok.minPaise)}–${formatInr(tok.maxPaise)}`}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#5A6170] mt-1">
                        Claimed {tok.claimedCount} / {tok.maxClaims}
                        {tok.requireFirstDeposit ? ' · Requires 1st Deposit' : ''}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void onToggleToken(tok.code, !tok.enabled)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border cursor-pointer shrink-0 ${
                        tok.enabled
                          ? 'bg-[#ECFDF5] border-[#059669]/30 text-[#064E3B]'
                          : 'bg-white border-[#E5E1D8] text-[#5A6170]'
                      }`}
                    >
                      {tok.enabled ? 'Enabled' : 'Paused'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Deposit Promo & Festival Codes Manager */}
            <form onSubmit={handleCreatePromo} className="porcelain-card p-4 sm:p-6 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#151922] flex items-center gap-2">
                    <Tag className="w-5 h-5 text-[#059669]" />
                    <span>Create Deposit Promo Code</span>
                  </h2>
                  <p className="text-xs text-[#5A6170] mt-0.5">
                    Profit-Safe: Bonus auto-capped at ≤ 20% of min deposit &amp; max ₹500 · 1 use per user.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                  Promo Code
                </label>
                <input
                  type="text"
                  maxLength={24}
                  value={promoCodeDraft}
                  onChange={(e) =>
                    setPromoCodeDraft(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))
                  }
                  placeholder="e.g. DIWALI25 or WELCOME20"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-sm font-bold text-[#151922] focus:outline-none focus:border-[#059669] focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                    Min Deposit (₹)
                  </label>
                  <input
                    type="number"
                    min={29}
                    max={50000}
                    value={promoMinDepositInr}
                    onChange={(e) => setPromoMinDepositInr(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-sm font-bold text-[#151922]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                    Bonus Cash (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={promoBonusInr}
                    onChange={(e) => setPromoBonusInr(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-sm font-bold text-[#151922]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                    Max Uses
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={promoMaxUses}
                    onChange={(e) => setPromoMaxUses(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-sm font-bold text-[#151922]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                  Expiry Date (Optional)
                </label>
                <input
                  type="date"
                  value={promoExpiresAt}
                  onChange={(e) => setPromoExpiresAt(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] text-xs font-semibold text-[#151922]"
                />
              </div>

              <div
                className={`rounded-xl px-3 py-2 text-xs font-medium border ${
                  promoSafetyCheck.ok
                    ? 'bg-[#ECFDF5] border-[#059669]/25 text-[#064E3B]'
                    : 'bg-[#FFF7ED] border-[#EA580C]/35 text-[#9A3412]'
                }`}
              >
                {promoSafetyCheck.ok
                  ? `Profit-Safe — ₹${promoBonusInr || 0} bonus on ₹${promoMinDepositInr || 0}+ deposit`
                  : promoSafetyCheck.error}
              </div>

              <button
                type="submit"
                disabled={busyKey === 'create-promo' || !promoSafetyCheck.ok}
                className="w-full min-h-[46px] rounded-2xl bg-[#059669] hover:bg-[#064E3B] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-4 h-4" />
                <span>{busyKey === 'create-promo' ? 'Publishing Promo...' : 'Publish Deposit Promo Code'}</span>
              </button>
            </form>

            <div className="porcelain-card p-4 sm:p-6 space-y-3">
              <h3 className="font-display text-xl font-bold text-[#151922]">
                Deposit Promo Codes ({(data.promos ?? []).length})
              </h3>
              {(data.promos ?? []).length === 0 ? (
                <p className="text-xs text-[#5A6170] py-4">
                  No deposit promo codes yet. Create a festival or welcome bonus on the left!
                </p>
              ) : (
                <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {(data.promos ?? []).map((promo) => (
                    <div
                      key={promo.code}
                      className="rounded-2xl border border-[#E5E1D8] bg-[#F8F7F4]/70 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-sm font-bold text-[#151922]">
                            {promo.code}
                          </span>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#064E3B]">
                            +{formatInr(promo.bonusPaise, false)} on {formatInr(promo.minDepositPaise, false)}+
                          </span>
                        </div>
                        <div className="text-[11px] text-[#5A6170] mt-1">
                          Used {promo.usedCount} / {promo.maxUses}
                          {promo.expiresAt
                            ? ` · Ends ${new Date(promo.expiresAt).toLocaleDateString('en-IN')}`
                            : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onTogglePromo(promo.code, !promo.active)}
                        className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border cursor-pointer shrink-0 ${
                          promo.active
                            ? 'bg-[#ECFDF5] border-[#059669]/30 text-[#064E3B]'
                            : 'bg-white border-[#E5E1D8] text-[#5A6170]'
                        }`}
                      >
                        {promo.active ? 'Active' : 'Paused'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* TAB 3: PRICING & PROFIT MARKUP */}
        {tab === 'pricing' && (
          <section className="space-y-5">
            {/* Live Catalog Scale & 1-Click Auto-Import Header Card */}
            <div className="porcelain-card p-4 sm:p-6 space-y-4 border-[#059669]/25 bg-gradient-to-br from-white via-[#ECFDF5]/35 to-white">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] border border-[#059669]/30 px-3 py-1 text-xs font-bold text-[#064E3B] tabular-nums">
                      <Sparkles className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                      <span>Active Services: {activeServicesCount}</span>
                    </span>
                    {hiddenServicesCount > 0 && (
                      <span className="inline-flex items-center rounded-full bg-[#FFF7ED] border border-[#EA580C]/25 px-2.5 py-1 text-[11px] font-semibold text-[#9A3412] tabular-nums">
                        {hiddenServicesCount} Hidden
                      </span>
                    )}
                    <span className="text-[11px] font-medium text-[#5A6170]">
                      High-Trust Reasonable 3-Tier Markup · +35% Profit Floor Protected
                    </span>
                  </div>
                  <h2 className="font-display text-xl font-bold text-[#151922]">
                    Live Service Catalog &amp; 1-Click Auto-Importer
                  </h2>
                  <p className="text-xs text-[#5A6170]">
                    Automatically fetch up to 200 balanced, real verified services across platforms with clean white-label titles and profit-safe whole-₹ pricing.
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleAutoImportTop200()}
                  disabled={busyKey === 'auto-import-200' || busyKey === 'clean-reimport-200'}
                  className="min-h-[46px] px-5 rounded-2xl bg-[#059669] hover:bg-[#064E3B] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-65 shadow-xs transition-colors"
                >
                  {busyKey === 'auto-import-200' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>Auto-Importing Top 200 Real Services...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-4 h-4 shrink-0" />
                      <span>Auto-Import Top 200 Real Services</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleCleanAndReimport()}
                  disabled={busyKey === 'auto-import-200' || busyKey === 'clean-reimport-200'}
                  className="min-h-[46px] px-4 rounded-2xl bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#EA580C]/35 text-[#9A3412] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-65 transition-colors"
                >
                  {busyKey === 'clean-reimport-200' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>Cleaning &amp; Re-Importing...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-4 h-4 text-[#EA580C] shrink-0" />
                      <span>Clean &amp; Re-Import Verified Services</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleOpenImporter(false)}
                  disabled={busyKey === 'auto-import-200' || busyKey === 'clean-reimport-200'}
                  className="min-h-[46px] px-4 rounded-2xl bg-white hover:bg-[#ECFDF5] border border-[#E5E1D8] hover:border-[#059669]/45 text-[#064E3B] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
                >
                  <Search className="w-4 h-4 text-[#059669] shrink-0" />
                  <span>Browse &amp; Pick Live Services</span>
                </button>
              </div>

              {autoImportBanner && (
                <div
                  role="status"
                  className={`rounded-2xl border px-4 py-3 text-xs space-y-2 ${
                    autoImportBanner.ok
                      ? 'bg-[#ECFDF5] border-[#059669]/30 text-[#064E3B]'
                      : 'bg-[#FFF7ED] border-[#EA580C]/35 text-[#9A3412]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold flex items-center gap-1.5">
                      {autoImportBanner.ok ? (
                        <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-[#EA580C] shrink-0" />
                      )}
                      <span>{autoImportBanner.text}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAutoImportBanner(null)}
                      aria-label="Dismiss auto-import notice"
                      className="p-0.5 rounded-lg hover:bg-black/5 cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {autoImportBanner.ok &&
                    autoImportBanner.breakdown &&
                    Object.keys(autoImportBanner.breakdown).length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(autoImportBanner.breakdown).map(([plat, count]) => (
                          <span
                            key={plat}
                            className="rounded-full bg-white border border-[#059669]/25 px-2.5 py-0.5 text-[11px] font-semibold text-[#064E3B] tabular-nums"
                          >
                            {plat} +{count}
                          </span>
                        ))}
                      </div>
                    )}
                </div>
              )}
            </div>

            {/* High-Trust Reasonable Pricing 1-Tap Recalculator Card */}
            <div className="porcelain-card p-4 sm:p-6 bg-gradient-to-br from-white via-[#ECFDF5]/45 to-[#FFF7ED]/35 border-[#059669]/30 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] border border-[#059669]/25 px-2.5 py-0.5 text-[11px] font-bold text-[#064E3B]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                    <span>+35% Hard Profit Floor Guaranteed</span>
                  </div>
                  <h2 className="font-display text-xl font-bold text-[#151922]">
                    High-Trust Reasonable Pricing Engine
                  </h2>
                  <p className="text-xs text-[#5A6170]">
                    Recalculates all {data.services.length} curated &amp; imported services from live wholesale rates with clean whole-₹ rounding and clears stale high overrides (keeps hidden flags).
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs tabular-nums">
                <div className="rounded-xl bg-white/90 border border-[#E5E1D8] p-3">
                  <div className="font-bold text-[#064E3B]">Micro (≤ ₹5 / 1K)</div>
                  <div className="text-[#5A6170] mt-0.5">2.0x–2.2x → ₹3–₹10 / 1K</div>
                </div>
                <div className="rounded-xl bg-white/90 border border-[#E5E1D8] p-3">
                  <div className="font-bold text-[#064E3B]">Mid (₹5.01–₹50 / 1K)</div>
                  <div className="text-[#5A6170] mt-0.5">1.55x–1.65x → e.g. ₹30 → ₹49</div>
                </div>
                <div className="rounded-xl bg-white/90 border border-[#E5E1D8] p-3">
                  <div className="font-bold text-[#064E3B]">Premium (&gt; ₹50 / 1K)</div>
                  <div className="text-[#5A6170] mt-0.5">1.45x–1.50x → e.g. ₹100 → ₹149</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleApplyReasonableAll()}
                  disabled={
                    busyKey === 'apply-reasonable-all' ||
                    busyKey === 'save-markup' ||
                    busyKey === 'reset-pricing'
                  }
                  className="min-h-[46px] px-5 rounded-2xl bg-[#059669] hover:bg-[#064E3B] text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-65 shadow-xs transition-colors"
                >
                  {busyKey === 'apply-reasonable-all' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>Recalculating All Services...</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-4 h-4 shrink-0" />
                      <span>Apply Reasonable Prices to All Services</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div className="porcelain-card p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#151922]">
                    Global Profit Markup Engine
                  </h2>
                  <p className="text-xs text-[#5A6170]">
                    Profit-Floor Guard automatically protects your +35% minimum net profit even at max 15% discount or Cashback Vault redemption.
                  </p>
                </div>
                <div className="text-right">
                  <div className="font-display text-3xl font-bold text-[#059669]">+{markupDraft}%</div>
                  <div className="text-xs font-semibold text-[#064E3B]">
                    Guaranteed Min Profit: +{Math.max(35, guaranteedMinProfit)}%
                  </div>
                </div>
              </div>

              <input
                type="range"
                min={35}
                max={150}
                step={5}
                value={markupDraft}
                onChange={(e) => setMarkupDraft(Number(e.target.value))}
                aria-label="Global Profit Markup Percentage"
                className="w-full"
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A6170]">
                <span>+35% (Floor)</span>
                <span className="font-semibold text-[#064E3B]">+75% (Smart 3-Tier Reasonable Default)</span>
                <span>+150% (Max Margin)</span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void handleSaveMarkup()}
                  disabled={
                    busyKey === 'save-markup' ||
                    busyKey === 'reset-pricing' ||
                    busyKey === 'apply-reasonable-all'
                  }
                  className="min-h-[44px] px-5 rounded-2xl bg-[#059669] hover:bg-[#064E3B] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-4 h-4" />
                  <span>{busyKey === 'save-markup' ? 'Updating Catalog...' : 'Apply Global Markup'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleResetPricing()}
                  disabled={
                    busyKey === 'reset-pricing' ||
                    busyKey === 'save-markup' ||
                    busyKey === 'apply-reasonable-all'
                  }
                  className="min-h-[44px] px-4 rounded-2xl bg-white hover:bg-[#FFF7ED] border border-[#E5E1D8] hover:border-[#EA580C]/40 text-[#9A3412] text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>
                    {busyKey === 'reset-pricing'
                      ? 'Resetting...'
                      : 'Reset All Overrides to Smart Default'}
                  </span>
                </button>
              </div>
            </div>

            <div className="porcelain-card p-4 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg font-bold text-[#151922]">
                    Per-Service Custom Price &amp; Visibility ({activeServicesCount} Active · {data.services.length} Total)
                  </h3>
                  <p className="text-xs text-[#5A6170]">
                    Enable/disable or adjust retail prices on any curated or imported service.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative flex-1 sm:flex-none sm:w-64">
                    <Search className="w-4 h-4 text-[#5A6170] absolute left-3 inset-y-0 my-auto pointer-events-none" />
                    <input
                      type="search"
                      aria-label="Filter pricing services"
                      value={pricingQuery}
                      onChange={(e) => {
                        setPricingQuery(e.target.value);
                        setPricingVisibleLimit(60);
                      }}
                      placeholder="Search ID, platform, or service..."
                      className="w-full min-h-[38px] pl-9 pr-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] text-xs text-[#151922] focus:outline-none focus:border-[#059669] focus:bg-white"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                <button
                  type="button"
                  onClick={() => {
                    setPricingPlatform('All');
                    setPricingVisibleLimit(60);
                  }}
                  className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                    pricingPlatform === 'All'
                      ? 'bg-[#064E3B] text-white border-[#064E3B]'
                      : 'bg-white text-[#5A6170] border-[#E5E1D8]'
                  }`}
                >
                  All ({data.services.length})
                </button>
                {availablePricingPlatforms.map((p) => {
                  const count = pricingPlatformCounts[p] ?? 0;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        setPricingPlatform(p);
                        setPricingVisibleLimit(60);
                      }}
                      className={`min-h-[34px] px-3 py-1 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                        pricingPlatform === p
                          ? 'bg-[#064E3B] text-white border-[#064E3B]'
                          : 'bg-white text-[#5A6170] border-[#E5E1D8]'
                      }`}
                    >
                      {p} ({count})
                    </button>
                  );
                })}
              </div>

              {/* Bad Service Auto-Detector Alert Summary */}
              {flaggedBadServices.length > 0 && (
                <div className="rounded-2xl border border-[#EA580C]/40 bg-[#FFF7ED] p-3.5 space-y-2.5">
                  <div className="flex items-start gap-2 text-xs text-[#9A3412]">
                    <AlertTriangle className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold">
                        Bad Service Auto-Detector: {flaggedBadServices.length} service
                        {flaggedBadServices.length === 1 ? '' : 's'} had 2+ cancellations in the last 24h
                      </div>
                      <p className="text-[11px] mt-0.5">
                        Disable unstable services in 1 tap so customers don&apos;t hit failed orders.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {flaggedBadServices.map((badSvc) => {
                      const count24h = canceled24hMap[badSvc.id] ?? 0;
                      return (
                        <div
                          key={badSvc.id}
                          className="rounded-xl bg-white border border-[#EA580C]/30 px-3 py-1.5 flex items-center gap-2 text-xs"
                        >
                          <span className="font-mono font-bold text-[#9A3412]">#{badSvc.id}</span>
                          <span className="font-semibold text-[#151922] truncate max-w-[180px]">
                            {formatServiceDisplayTitle(badSvc.platform, badSvc.name)}
                          </span>
                          <span className="font-bold text-[#EA580C] tabular-nums">
                            {count24h} cancels
                          </span>
                          {!badSvc.hidden ? (
                            <button
                              type="button"
                              disabled={busyKey === `svc-${badSvc.id}`}
                              onClick={() => void handleSaveService(badSvc.id, true)}
                              className="min-h-[28px] px-2.5 rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                            >
                              Disable Service
                            </button>
                          ) : (
                            <span className="text-[11px] font-semibold text-[#5A6170]">Disabled</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                {filteredPricingServices.slice(0, pricingVisibleLimit).map((svc) => {
                  const cancels24h = canceled24hMap[svc.id] ?? 0;
                  const isFlaggedBad = cancels24h >= 2;
                  return (
                    <div
                      key={svc.id}
                      className={`rounded-2xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isFlaggedBad
                          ? 'border-[#EA580C]/45 bg-[#FFF7ED]/70'
                          : 'border-[#E5E1D8] bg-[#F8F7F4]/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[11px] font-bold text-[#5A6170]">
                            #{svc.id}
                          </span>
                          <span className="text-sm font-semibold text-[#151922] break-words">
                            {formatServiceDisplayTitle(svc.platform, svc.name)}
                          </span>
                          {isFlaggedBad && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FEF2F2] border border-[#DC2626]/30 text-[#991B1B] inline-flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3 text-[#EA580C]" />
                              <span>{cancels24h} cancels in 24h</span>
                            </span>
                          )}
                          {svc.isCustom && (
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#ECFDF5] border border-[#059669]/25 text-[#064E3B]">
                              Imported
                            </span>
                          )}
                          {svc.hidden && (
                            <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-[#FFF7ED] text-[#9A3412]">
                              Hidden
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#5A6170] mt-0.5">
                          Wholesale ₹{(svc.apiPer1kPaise / 100).toFixed(2)}/1K · Live Sell:{' '}
                          <strong className="text-[#064E3B]">
                            {formatPer1kRate(svc.effectiveSellPer1kPaise)}
                          </strong>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto flex-wrap">
                        {isFlaggedBad && !svc.hidden && (
                          <button
                            type="button"
                            disabled={busyKey === `svc-${svc.id}`}
                            onClick={() => void handleSaveService(svc.id, true)}
                            className="min-h-[38px] px-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-60"
                          >
                            Disable Service
                          </button>
                        )}
                        <input
                          type="number"
                          step="0.5"
                          placeholder="Auto ₹/1K"
                          value={customPrices[svc.id] ?? ''}
                          onChange={(e) =>
                            setCustomPrices((prev) => ({ ...prev, [svc.id]: e.target.value }))
                          }
                          className="flex-1 sm:flex-none min-w-0 sm:w-28 min-h-[38px] px-2.5 rounded-xl bg-white border border-[#E5E1D8] font-mono text-xs text-[#151922]"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveService(svc.id, svc.hidden)}
                          disabled={busyKey === `svc-${svc.id}`}
                          className="min-h-[38px] px-3 rounded-xl bg-[#059669] hover:bg-[#064E3B] text-white text-xs font-semibold cursor-pointer shrink-0"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleSaveService(svc.id, !svc.hidden)}
                          aria-label={svc.hidden ? `Unhide ${svc.name}` : `Hide ${svc.name}`}
                          className="min-h-[38px] px-2.5 rounded-xl bg-white border border-[#E5E1D8] text-[#5A6170] hover:text-[#151922] inline-flex items-center gap-1 text-xs font-semibold cursor-pointer shrink-0"
                        >
                          {svc.hidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                          <span>{svc.hidden ? 'Show' : 'Hide'}</span>
                        </button>
                        {svc.isCustom && (
                          <button
                            type="button"
                            disabled={busyKey === `del-svc-${svc.id}`}
                            onClick={() => void handleDeleteCustom(svc.id, svc.name)}
                            aria-label={`Remove imported service ${svc.name}`}
                            className="min-h-[38px] px-2.5 rounded-xl bg-white border border-[#E5E1D8] hover:border-[#EA580C]/40 text-[#9A3412] cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {filteredPricingServices.length > pricingVisibleLimit && (
                  <div className="pt-2 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setPricingVisibleLimit((prev) => prev + 60)}
                      className="min-h-[40px] px-4 rounded-xl bg-white hover:bg-[#ECFDF5] border border-[#E5E1D8] text-xs font-semibold text-[#064E3B] cursor-pointer"
                    >
                      Show More Services ({filteredPricingServices.length - pricingVisibleLimit} remaining)
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* TAB 4: TAPPABLE USERS DIRECTORY + BROADCAST + CSV */}
        {tab === 'users' && (
          <section className="space-y-4">
            <div className="porcelain-card p-4 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-xl font-bold text-[#151922]">
                    Users Directory
                  </h2>
                  <p className="text-xs text-[#5A6170] mt-0.5">
                    Tap any user row to open full order history, deposits, wallet adjustments, and membership controls.
                  </p>
                </div>
                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  <button
                    type="button"
                    onClick={() => void onRefreshUsers()}
                    disabled={founderUsersLoading}
                    className="min-h-[40px] px-3 rounded-xl bg-[#F8F7F4] hover:bg-[#ECFDF5] border border-[#E5E1D8] text-xs font-semibold text-[#151922] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${founderUsersLoading ? 'animate-spin' : ''}`} />
                    <span>Reload</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleBroadcast()}
                    disabled={busyKey === 'broadcast'}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Gift className="w-3.5 h-3.5" />
                    <span>{busyKey === 'broadcast' ? 'Sending...' : 'Broadcast ₹2 Gift'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onExportCsv()}
                    className="min-h-[40px] px-3.5 rounded-xl bg-white hover:bg-[#ECFDF5] border border-[#E5E1D8] text-[#151922] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#059669]" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>

              {/* Search + Segmented Filters */}
              <div className="space-y-2.5">
                <div className="relative">
                  <Search className="w-4 h-4 text-[#5A6170] absolute left-3.5 inset-y-0 my-auto pointer-events-none" />
                  <input
                    type="search"
                    aria-label="Search users by name, email, or referral code"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Search user name, email, or referral code..."
                    className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] text-xs sm:text-sm text-[#151922] focus:outline-none focus:border-[#059669] focus:bg-white"
                  />
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {(
                    [
                      { id: 'all', label: `All (${directoryFilterCounts.all})` },
                      { id: 'ultra', label: `GOD ULTRA (${directoryFilterCounts.ultra})` },
                      { id: 'premium', label: `GOD PREMIUM (${directoryFilterCounts.premium})` },
                      { id: 'has_balance', label: `Has Balance (${directoryFilterCounts.has_balance})` },
                    ] as Array<{ id: FounderUserFilter; label: string }>
                  ).map((f) => {
                    const active = userFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setUserFilter(f.id)}
                        className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border cursor-pointer transition-colors ${
                          active
                            ? 'bg-[#064E3B] text-white border-[#064E3B]'
                            : 'bg-white text-[#5A6170] border-[#E5E1D8] hover:text-[#151922] hover:bg-[#F8F7F4]'
                        }`}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tappable Directory Rows */}
              {founderUsersLoading && directorySource.length === 0 ? (
                <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-[#5A6170]">
                  <Loader2 className="w-5 h-5 text-[#059669] animate-spin" />
                  <span>Loading user directory...</span>
                </div>
              ) : filteredDirectoryUsers.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#E5E1D8] bg-[#F8F7F4] p-8 text-center">
                  <p className="text-sm font-semibold text-[#151922]">No matching users</p>
                  <p className="text-xs text-[#5A6170] mt-1">
                    Try adjusting your search or filter selection above.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#E5E1D8]/80 rounded-2xl border border-[#E5E1D8] bg-white overflow-hidden">
                  {filteredDirectoryUsers.map((u) => {
                    const initials =
                      (u.displayName || u.email || 'U')
                        .trim()
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((p) => p[0]?.toUpperCase() ?? '')
                        .join('') || 'U';
                    const joinedDate = new Date(u.createdAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: '2-digit',
                    });
                    const membershipExpLabel = u.membershipExpiresAt
                      ? new Date(u.membershipExpiresAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                        })
                      : null;

                    return (
                      <button
                        key={u.uid}
                        type="button"
                        onClick={() => void handleOpenUserDetail(u.uid)}
                        className="w-full text-left p-3.5 sm:p-4 hover:bg-[#F8F7F4] transition-colors flex items-center justify-between gap-3 cursor-pointer min-w-0"
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] border border-[#059669]/25 text-[#064E3B] font-display font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                            {initials}
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-bold text-[#151922] truncate">
                                {u.displayName}
                              </span>
                              {u.membershipTier === 'ultra' && (
                                <span className="text-[11px] font-bold text-[#EA580C]">
                                  GOD ULTRA{membershipExpLabel ? ` · exp ${membershipExpLabel}` : ''}
                                </span>
                              )}
                              {u.membershipTier === 'premium' && (
                                <span className="text-[11px] font-bold text-[#059669]">
                                  GOD PREMIUM{membershipExpLabel ? ` · exp ${membershipExpLabel}` : ''}
                                </span>
                              )}
                              {u.isAdmin && (
                                <span className="text-[10px] font-bold uppercase text-[#064E3B]">
                                  Founder
                                </span>
                              )}
                              {u.isSuspended && (
                                <span className="text-[10px] font-bold uppercase text-[#991B1B]">
                                  Suspended
                                </span>
                              )}
                            </div>

                            <div className="text-xs text-[#5A6170] truncate">
                              {u.email} · Joined {joinedDate}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5A6170] tabular-nums pt-0.5">
                              <span>
                                Wallet:{' '}
                                <strong className="font-mono text-[#059669]">
                                  {formatInr(u.walletBalancePaise)}
                                </strong>
                              </span>
                              {u.vaultBalancePaise > 0 && (
                                <span>
                                  Vault:{' '}
                                  <strong className="font-mono text-[#EA580C]">
                                    {formatInr(u.vaultBalancePaise)}
                                  </strong>
                                </span>
                              )}
                              <span>
                                30d Spend:{' '}
                                <strong className="font-mono text-[#151922]">
                                  {formatInr(u.spend30dPaise)}
                                </strong>{' '}
                                ({u.spendTier})
                              </span>
                              <span>
                                {u.totalOrdersCount} order{u.totalOrdersCount === 1 ? '' : 's'} ·{' '}
                                {formatInr(u.totalDepositsPaise)} deposited
                              </span>
                            </div>
                          </div>
                        </div>

                        <ChevronRight className="w-4 h-4 text-[#8A919E] shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* TAB 5: GLOBAL SETTINGS & FOUNDER PIN */}
        {tab === 'settings' && (
          <div className="space-y-4">
            {data.launchReadiness && (
              <div className="porcelain-card p-4 sm:p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#151922]">
                      Pre-Launch Readiness
                    </h2>
                    <p className="text-xs text-[#5A6170]">
                      Quick check before promoting live — run one ₹29 UPI deposit &rarr; Approve &rarr; small test order.
                    </p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#ECFDF5] border border-[#059669]/25 text-[#064E3B]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#059669]" />
                    Rate Limits Active
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                      data.launchReadiness.wholesaleApiConfigured
                        ? 'bg-[#ECFDF5]/60 border-[#059669]/25 text-[#064E3B]'
                        : 'bg-[#FFF7ED] border-[#EA580C]/35 text-[#9A3412]'
                    }`}
                  >
                    <span className="font-semibold">Wholesale API Key</span>
                    <span className="font-bold">
                      {data.launchReadiness.wholesaleApiConfigured ? 'Ready' : 'Set Secret'}
                    </span>
                  </div>
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                      data.launchReadiness.customFounderPasswordSet
                        ? 'bg-[#ECFDF5]/60 border-[#059669]/25 text-[#064E3B]'
                        : 'bg-[#FFF7ED] border-[#EA580C]/35 text-[#9A3412]'
                    }`}
                  >
                    <span className="font-semibold">Private Founder Password</span>
                    <span className="font-bold">
                      {data.launchReadiness.customFounderPasswordSet ? 'Custom' : 'Using Default'}
                    </span>
                  </div>
                  <div
                    className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-2 ${
                      data.launchReadiness.receivingUpiConfigured
                        ? 'bg-[#ECFDF5]/60 border-[#059669]/25 text-[#064E3B]'
                        : 'bg-[#FFF7ED] border-[#EA580C]/35 text-[#9A3412]'
                    }`}
                  >
                    <span className="font-semibold">UPI Receiving ID</span>
                    <span className="font-bold font-mono truncate max-w-[140px]">
                      {data.settings.receivingUpiId}
                    </span>
                  </div>
                </div>
              </div>
            )}

          <form onSubmit={handleSaveAllSettings} className="porcelain-card p-4 sm:p-6 space-y-5">
            <div>
              <h2 className="font-display text-xl font-bold text-[#151922]">
                Global Platform Settings
              </h2>
              <p className="text-xs text-[#5A6170]">
                Changes update live across the entire GOD PANEL storefront.
              </p>
            </div>

            <div className="rounded-2xl border border-[#E5E1D8] bg-[#F8F7F4]/80 p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-[#151922]">
                  Live Announcement Banner
                </span>
                <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={announcementEnabled}
                    onChange={(e) => setAnnouncementEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[#059669]"
                  />
                  <span>{announcementEnabled ? 'Visible' : 'Hidden'}</span>
                </label>
              </div>
              <input
                type="text"
                value={announcementText}
                onChange={(e) => setAnnouncementText(e.target.value)}
                placeholder="e.g. Launch Offer: Use Mystery Token DIPANSH-LAUNCH in Rewards Hub!"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-white border border-[#E5E1D8] text-sm text-[#151922]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                  Receiving UPI ID (0% Fee)
                </label>
                <input
                  type="text"
                  value={receivingUpiId}
                  onChange={(e) => setReceivingUpiId(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-sm text-[#151922]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                  Minimum UPI Deposit (₹)
                </label>
                <input
                  type="number"
                  min={10}
                  max={10000}
                  value={minUpiInr}
                  onChange={(e) => setMinUpiInr(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-sm text-[#151922]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                  Post-Login WhatsApp Support Number
                </label>
                <input
                  type="text"
                  value={whatsappSupport}
                  onChange={(e) => setWhatsappSupport(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-sm text-[#151922]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                    Gold VIP Cap (≤15%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={15}
                    value={goldVipMaxCapPct}
                    onChange={(e) => setGoldVipMaxCapPct(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-sm text-[#151922]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                    Referral % (≤5%)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    value={referralPct}
                    onChange={(e) => setReferralPct(e.target.value)}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-sm text-[#151922]"
                  />
                </div>
              </div>
            </div>

            {/* Abuse-Proof First-Deposit Welcome Bonus Settings */}
            <div className="rounded-2xl border border-[#059669]/25 bg-[#ECFDF5]/45 p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-[#064E3B] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#059669]" />
                    <span>First-Deposit Welcome Bonus (Abuse-Proof)</span>
                  </div>
                  <p className="text-[11px] text-[#5A6170] mt-0.5">
                    Automatically credited once per user inside the row-locked approval transaction.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#064E3B] cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={welcomeBonusEnabled}
                    onChange={(e) => setWelcomeBonusEnabled(e.target.checked)}
                    className="w-4 h-4 accent-[#059669]"
                  />
                  <span>{welcomeBonusEnabled ? 'Active' : 'Paused'}</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                    Welcome Bonus Credit (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={250}
                    value={welcomeBonusInr}
                    onChange={(e) => setWelcomeBonusInr(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#E5E1D8] font-mono text-sm font-semibold text-[#064E3B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                    Minimum Qualifying 1st Deposit (₹)
                  </label>
                  <input
                    type="number"
                    min={29}
                    max={10000}
                    value={welcomeBonusMinDepositInr}
                    onChange={(e) => setWelcomeBonusMinDepositInr(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-[#E5E1D8] font-mono text-sm font-semibold text-[#151922]"
                  />
                </div>
              </div>
              <div className="text-[11px] text-[#064E3B] font-medium">
                Live banner preview:{' '}
                <strong>
                  &ldquo;First ₹{Math.max(29, Number(welcomeBonusMinDepositInr) || 100)}+ UPI
                  deposit gets +₹{Math.max(0, Number(welcomeBonusInr) || 0)} free bonus credit!&rdquo;
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#E5E1D8]">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-[#5A6170] mb-1">
                  <KeyRound className="w-3.5 h-3.5 text-[#EA580C]" />
                  <span>Update Founder Admin Password (4–32 chars, optional)</span>
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  maxLength={32}
                  value={newFounderPin}
                  onChange={(e) => setNewFounderPin(e.target.value.slice(0, 32))}
                  placeholder="Leave blank to keep current password"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] text-sm text-[#151922]"
                />
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-[#E5E1D8] bg-[#F8F7F4] px-4 py-3">
                <div>
                  <div className="text-xs font-bold text-[#151922]">Maintenance Mode</div>
                  <div className="text-[11px] text-[#5A6170]">Pause new non-admin orders</div>
                </div>
                <input
                  type="checkbox"
                  checked={maintenanceMode}
                  onChange={(e) => setMaintenanceMode(e.target.checked)}
                  className="w-4 h-4 accent-[#EA580C]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="inline-flex items-center gap-1.5 text-xs text-[#064E3B]">
                <ShieldCheck className="w-4 h-4 text-[#059669]" />
                <span>WhatsApp number remains hidden on Screen 1 Sign-In automatically.</span>
              </div>
              <button
                type="submit"
                disabled={busyKey === 'save-settings'}
                className="min-h-[46px] px-6 rounded-2xl bg-[#059669] hover:bg-[#064E3B] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4" />
                <span>{busyKey === 'save-settings' ? 'Saving...' : 'Save Global Settings'}</span>
              </button>
            </div>
          </form>
          </div>
        )}
      </main>

      {/* Full-Size Payment Screenshot Lightbox Modal */}
      {lightboxDeposit && lightboxDeposit.screenshotDataUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Payment screenshot for UTR ${lightboxDeposit.utr}`}
          onClick={() => setLightboxDeposit(null)}
          className="fixed inset-0 z-[60] bg-[#151922]/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="porcelain-card w-full max-w-lg bg-white p-4 sm:p-5 space-y-4 my-auto max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-display text-xl font-bold text-[#059669]">
                    {formatInr(lightboxDeposit.amountPaise)}
                  </span>
                  <span className="font-mono text-xs font-semibold px-2.5 py-0.5 rounded-lg bg-[#F8F7F4] border border-[#E5E1D8] text-[#151922]">
                    UTR {lightboxDeposit.utr}
                  </span>
                </div>
                <p className="text-xs text-[#5A6170] mt-0.5 truncate">
                  {lightboxDeposit.userName} · {lightboxDeposit.userEmail}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxDeposit(null)}
                aria-label="Close screenshot preview"
                className="p-2 rounded-xl hover:bg-[#F8F7F4] text-[#5A6170] cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl border border-[#E5E1D8] bg-[#F8F7F4] p-2 flex items-center justify-center">
              <img
                src={lightboxDeposit.screenshotDataUrl}
                alt={`Full-size UPI receipt for UTR ${lightboxDeposit.utr}`}
                className="max-h-[60vh] w-auto max-w-full rounded-xl object-contain bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {lightboxDeposit.status === 'pending' ? (
                <>
                  <button
                    type="button"
                    onClick={() => void handleReject(lightboxDeposit.utr)}
                    disabled={busyKey === `reject-${lightboxDeposit.utr}`}
                    className="min-h-[42px] px-4 rounded-xl bg-white hover:bg-[#FFF7ED] border border-[#E5E1D8] hover:border-[#EA580C]/40 text-[#9A3412] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <X className="w-4 h-4" />
                    <span>Reject</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleApprove(lightboxDeposit.utr)}
                    disabled={busyKey === `approve-${lightboxDeposit.utr}`}
                    className="min-h-[42px] px-5 rounded-xl bg-[#059669] hover:bg-[#064E3B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Check className="w-4 h-4" />
                    <span>
                      {busyKey === `approve-${lightboxDeposit.utr}`
                        ? 'Crediting...'
                        : `Approve ${formatInr(lightboxDeposit.amountPaise)}`}
                    </span>
                  </button>
                </>
              ) : (
                <div className="flex items-center justify-between w-full gap-2">
                  <span className="text-xs font-semibold text-[#5A6170] uppercase">
                    Status: <strong className="text-[#151922]">{lightboxDeposit.status}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setLightboxDeposit(null)}
                    className="min-h-[40px] px-4 rounded-xl bg-[#151922] text-white text-xs font-semibold cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {/* 1-Click Live Service Importer Modal */}
      {importerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="importer-modal-title"
          className="fixed inset-0 z-50 bg-[#151922]/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-2.5 sm:p-4"
        >
          <div className="porcelain-card w-full max-w-3xl bg-white flex flex-col max-h-[90vh] overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E5E1D8] flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h2 id="importer-modal-title" className="font-display text-lg sm:text-xl font-bold text-[#151922]">
                  Add More Live Services (Up to 250 / Batch)
                </h2>
                <p className="text-xs text-[#5A6170] mt-0.5">
                  Smart 3-Tier Markup (Micro 2.5x–3x · Mid 1.8x–2.2x · Premium 1.5x–1.7x) · Rounded whole ₹ · 100% white-label
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={loadingUpstream}
                  onClick={() => void handleOpenImporter(true)}
                  className="min-h-[36px] px-3 rounded-xl bg-[#F8F7F4] hover:bg-[#ECFDF5] border border-[#E5E1D8] text-xs font-semibold text-[#064E3B] inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingUpstream ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Reload</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImporterOpen(false);
                    setSelectedImportItem(null);
                  }}
                  aria-label="Close live service importer"
                  className="p-2 rounded-xl hover:bg-[#F8F7F4] text-[#5A6170] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Customize Selected Service Panel */}
            {selectedImportItem ? (
              <form
                onSubmit={handleConfirmImportService}
                className="p-5 space-y-4 overflow-y-auto"
              >
                <div className="rounded-2xl bg-[#ECFDF5]/70 border border-[#059669]/25 p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <span className="font-mono font-bold text-[#064E3B]">
                      Service #{selectedImportItem.serviceId}
                    </span>{' '}
                    · Wholesale{' '}
                    <strong>₹{(selectedImportItem.wholesalePer1kPaise / 100).toFixed(2)}/1K</strong> ·
                    Min {selectedImportItem.minQty.toLocaleString('en-IN')} / Max{' '}
                    {selectedImportItem.maxQty.toLocaleString('en-IN')}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedImportItem(null)}
                    className="text-xs font-semibold text-[#064E3B] underline cursor-pointer"
                  >
                    Back to list
                  </button>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                      Clean White-Label Display Name
                    </label>
                    <input
                      type="text"
                      maxLength={90}
                      required
                      value={importDraftName}
                      onChange={(e) => setImportDraftName(e.target.value)}
                      className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] text-sm font-semibold text-[#151922] focus:outline-none focus:border-[#059669] focus:bg-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                        Platform
                      </label>
                      <input
                        type="text"
                        maxLength={32}
                        required
                        value={importDraftPlatform}
                        onChange={(e) => setImportDraftPlatform(e.target.value)}
                        placeholder="Instagram, Threads, Spotify..."
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] text-xs font-semibold text-[#151922]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                        Sub-Category
                      </label>
                      <select
                        value={importDraftSubCategory}
                        onChange={(e) =>
                          setImportDraftSubCategory(e.target.value as ServiceSubCategory)
                        }
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] text-xs font-semibold text-[#151922]"
                      >
                        {SERVICE_SUBCATEGORIES.map((sub) => (
                          <option key={sub} value={sub}>
                            {sub}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                        Retail Sell Price (₹ / 1K)
                      </label>
                      <input
                        type="number"
                        min={1}
                        step={1}
                        required
                        value={importDraftRetailInr}
                        onChange={(e) => setImportDraftRetailInr(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-sm font-bold text-[#064E3B]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <div>
                      <label className="block text-xs font-semibold text-[#5A6170] mb-1">
                        Short Highlight Tag
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={importDraftTag}
                        onChange={(e) => setImportDraftTag(e.target.value)}
                        placeholder="e.g. Fast · 30D Refill"
                        className="w-full min-h-[40px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] text-xs font-semibold text-[#151922]"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs font-semibold text-[#151922] pt-4 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={importDraftRefill}
                        onChange={(e) => setImportDraftRefill(e.target.checked)}
                        className="w-4 h-4 accent-[#059669]"
                      />
                      <span>30-Day Refill Protected</span>
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E5E1D8]">
                  <button
                    type="button"
                    onClick={() => setSelectedImportItem(null)}
                    className="min-h-[42px] px-4 rounded-xl border border-[#E5E1D8] bg-white text-xs font-semibold text-[#5A6170] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyKey === `import-${selectedImportItem.serviceId}`}
                    className="min-h-[42px] px-5 rounded-xl bg-[#059669] hover:bg-[#064E3B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <Plus className="w-4 h-4" />
                    <span>
                      {busyKey === `import-${selectedImportItem.serviceId}`
                        ? 'Importing...'
                        : '+ Add to GOD PANEL'}
                    </span>
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="px-5 py-3 border-b border-[#E5E1D8]/70 bg-[#F8F7F4]/60 space-y-2.5 shrink-0">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#8A919E] absolute left-3.5 inset-y-0 my-auto pointer-events-none" />
                    <input
                      type="search"
                      aria-label="Search live wholesale services"
                      value={importerQuery}
                      onChange={(e) => setImporterQuery(e.target.value)}
                      placeholder="Search by platform, keyword (e.g. Snapchat, Spotify, Threads, LinkedIn, Shorts), or #ID..."
                      className="w-full min-h-[40px] pl-10 pr-3.5 rounded-xl bg-white border border-[#E5E1D8] text-xs text-[#151922] focus:outline-none focus:border-[#059669]"
                    />
                  </div>

                  {/* Quick-Filter Expansion Presets */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                    {IMPORTER_QUICK_PRESETS.map((preset) => {
                      const active = importerPreset === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setImporterPreset(preset.id);
                            setImporterPlatformFilter('All');
                          }}
                          className={`min-h-[30px] px-3 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                            active
                              ? 'bg-[#059669] text-white border-[#059669]'
                              : 'bg-[#ECFDF5]/60 text-[#064E3B] border-[#059669]/25 hover:bg-[#ECFDF5]'
                          }`}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Secondary All-Platform Chips + 1-Click Batch Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 max-w-full sm:max-w-[58%]">
                      <button
                        type="button"
                        onClick={() => {
                          setImporterPreset('all');
                          setImporterPlatformFilter('All');
                        }}
                        className={`min-h-[28px] px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                          importerPlatformFilter === 'All' && importerPreset === 'all'
                            ? 'bg-[#064E3B] text-white border-[#064E3B]'
                            : 'bg-white text-[#5A6170] border-[#E5E1D8]'
                        }`}
                      >
                        All ({upstreamServices.length})
                      </button>
                      {upstreamPlatformOptions.map((plat) => (
                        <button
                          key={plat}
                          type="button"
                          onClick={() => {
                            setImporterPreset('all');
                            setImporterPlatformFilter(plat);
                          }}
                          className={`min-h-[28px] px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                            importerPlatformFilter === plat
                              ? 'bg-[#064E3B] text-white border-[#064E3B]'
                              : 'bg-white text-[#5A6170] border-[#E5E1D8]'
                          }`}
                        >
                          {plat}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleSelectTopBatch(25)}
                        disabled={filteredUpstreamServices.length === 0}
                        className="min-h-[30px] px-2.5 rounded-lg bg-white border border-[#E5E1D8] hover:border-[#059669]/40 text-[11px] font-semibold text-[#064E3B] cursor-pointer disabled:opacity-50"
                      >
                        Select Top 25
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSelectTopBatch(200)}
                        disabled={filteredUpstreamServices.length === 0}
                        className="min-h-[30px] px-2.5 rounded-lg bg-[#ECFDF5] border border-[#059669]/30 hover:bg-[#D1FAE5] text-[11px] font-semibold text-[#064E3B] cursor-pointer disabled:opacity-50"
                      >
                        Select Filtered ({Math.min(200, filteredUpstreamServices.length)})
                      </button>
                      {batchSelectedIds.length > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => setBatchSelectedIds([])}
                            className="min-h-[30px] px-2 rounded-lg text-[11px] font-semibold text-[#5A6170] hover:text-[#151922] cursor-pointer"
                          >
                            Clear
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleBatchImportSelected()}
                            disabled={busyKey === 'batch-import'}
                            className="min-h-[30px] px-3 rounded-lg bg-[#059669] hover:bg-[#064E3B] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>
                              {busyKey === 'batch-import'
                                ? 'Importing...'
                                : `Batch Import (${batchSelectedIds.length})`}
                            </span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2 bg-[#F8F7F4]/30">
                  {loadingUpstream ? (
                    <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[#5A6170]">
                      <Loader2 className="w-5 h-5 text-[#059669] animate-spin" />
                      <span>Loading live wholesale catalog...</span>
                    </div>
                  ) : upstreamError ? (
                    <div className="rounded-2xl border border-[#EA580C]/30 bg-[#EA580C]/8 p-4 text-center text-xs text-[#9A3412]">
                      {upstreamError}
                    </div>
                  ) : filteredUpstreamServices.length === 0 ? (
                    <div className="py-10 text-center text-xs text-[#5A6170]">
                      No live services match your filter right now.
                    </div>
                  ) : (
                    filteredUpstreamServices.map((item) => {
                      const alreadyAdded = item.alreadyAdded || existingServiceIds.has(item.serviceId);
                      const isBatchChecked = batchSelectedIds.includes(item.serviceId);
                      const autoRetailPaise =
                        item.suggestedSellPer1kPaise ||
                        calculateImportedRetailPaise(
                          item.wholesalePer1kPaise,
                          Math.max(75, data.globalMarkupPct),
                        );
                      return (
                        <div
                          key={item.serviceId}
                          className={`rounded-2xl bg-white border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 transition-colors ${
                            isBatchChecked ? 'border-[#059669] bg-[#ECFDF5]/25' : 'border-[#E5E1D8]'
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            {!alreadyAdded && (
                              <input
                                type="checkbox"
                                aria-label={`Select service #${item.serviceId} for batch import`}
                                checked={isBatchChecked}
                                onChange={() => handleToggleBatchSelect(item.serviceId)}
                                className="mt-1 w-4 h-4 accent-[#059669] shrink-0 cursor-pointer"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono text-[11px] font-bold text-[#5A6170]">
                                  #{item.serviceId}
                                </span>
                                <span className="rounded-full bg-[#F8F7F4] border border-[#E5E1D8] px-2 py-0.5 text-[10px] font-semibold text-[#064E3B]">
                                  {item.suggestedPlatform} · {item.suggestedSubCategory}
                                </span>
                                {item.markupLabel && (
                                  <span
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                                      item.markupTier === 'Micro'
                                        ? 'bg-[#FFF7ED] border-[#EA580C]/30 text-[#EA580C]'
                                        : item.markupTier === 'Premium'
                                          ? 'bg-[#ECFDF5] border-[#059669]/30 text-[#064E3B]'
                                          : 'bg-white border-[#E5E1D8] text-[#5A6170]'
                                    }`}
                                  >
                                    {item.markupLabel}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs sm:text-sm font-semibold text-[#151922] mt-0.5 leading-snug">
                                {item.name}
                              </div>
                              <div className="text-[11px] text-[#5A6170] mt-0.5 tabular-nums">
                                Wholesale ₹{(item.wholesalePer1kPaise / 100).toFixed(2)}/1K → Smart Retail{' '}
                                <strong className="text-[#064E3B]">
                                  {formatPer1kRate(autoRetailPaise)}/1K
                                </strong>{' '}
                                · Min {item.minQty.toLocaleString('en-IN')}
                              </div>
                            </div>
                          </div>

                          {alreadyAdded ? (
                            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#ECFDF5] border border-[#059669]/25 text-xs font-bold text-[#064E3B] shrink-0 self-start sm:self-center">
                              <Check className="w-3.5 h-3.5" />
                              <span>Live</span>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSelectForImport(item)}
                              className="min-h-[36px] px-3.5 rounded-xl bg-[#059669] hover:bg-[#064E3B] text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0 self-start sm:self-center cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Edit &amp; Add</span>
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {/* Full User Detail Drawer (lazy-loaded on demand) */}
      {selectedUserId && (
        <Suspense fallback={null}>
          <FounderUserDetailDrawer
            userId={selectedUserId}
            detail={selectedUserDetail}
            services={data.services}
            loading={selectedUserLoading}
            error={selectedUserError}
            onClose={() => {
              setSelectedUserId(null);
              setSelectedUserDetail(null);
              setSelectedUserError(null);
            }}
            onReload={handleOpenUserDetail}
            onAdjustBalance={onAdjustUserBalance}
            onUpdateMembership={onUpdateUserMembership}
            onSuspendUser={onSuspendUser}
            onCheckOrderStatus={onCheckOrderStatus}
            onRefundOrder={onFounderRefundOrder}
            onReorderOrder={onFounderReorderOrder}
            onCancelOrder={onFounderCancelOrder}
            onRefillOrder={onFounderRefillOrder}
            onOpenScreenshot={(dep) => setLightboxDeposit(dep)}
            onToast={showToast}
          />
        </Suspense>
      )}
    </div>
  );
};
