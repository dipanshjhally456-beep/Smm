import React, { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Clock,
  Crown,
  Flame,
  Layers,
  Link2,
  Loader2,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import {
  MASS_ORDER_MAX_LINKS,
  MASS_ORDER_MIN_LINKS,
  VAULT_MAX_ORDER_SHARE,
  VAULT_MIN_UNLOCK_ORDER_PAISE,
  buildDynamicQuantityPresets,
  calculateMaxAffordableQuantity,
  calculateOrderPricing,
  calculateSpendLadder,
  calculateVaultAccrualPaise,
  computeMinProfitFloorPaise,
  computeUltraOrderSavingsPaise,
  deriveServiceLinkType,
  deriveServiceSubCategory,
  detectPlatformFromUrl,
  findBestMatchingServiceForLink,
  formatCompactQtyLabel,
  formatCountdownShort,
  formatInr,
  formatPer1kRate,
  formatServiceDisplayTitle,
  getAvailablePlatforms,
  getEffectiveMembershipStatus,
  getEffectiveVaultStatus,
  getLinkTypeMeta,
  getPlatformPickerBucket,
  getPlatformPickerChips,
  isInstagramShareRedirectLink,
  normalizeTargetLink,
  parseMassOrderLinks,
  pickDailyFlashDeal,
  pickFirstOrderTopServices,
  supportsUsernameOrderLink,
  validateOrderLinkForPlatform,
  type CreatorBundle,
  type LinkTypeMeta,
  type Platform,
} from '../shared/catalog';
import type {
  OrderItem,
  PreOrderVerifyResult,
  PreOrderVerifyStep,
  PreOrderVerifyStepId,
  SavedProfileItem,
  ServiceCatalogItem,
  UserProfile,
} from '../lib/types';
import { PlatformGlyph } from './BrandMark';
import { MeetTheFounderSection } from './MeetTheFounderSection';

const PICKER_PAGE_SIZE = 25;

interface PickerServiceOptionCardProps {
  svc: ServiceCatalogItem;
  idx: number;
  isSelected: boolean;
  onChoose: (svc: ServiceCatalogItem) => void;
}

const PickerServiceOptionCard = React.memo<PickerServiceOptionCardProps>(
  ({ svc, idx, isSelected, onChoose }) => {
    const sub = svc.subCategory || deriveServiceSubCategory(svc.name, svc.tag);
    const svcLinkType = svc.linkType ?? deriveServiceLinkType(svc.platform, sub, svc.name, svc.tag);
    const svcLinkMeta = getLinkTypeMeta(svcLinkType);
    const badgeClass =
      svcLinkMeta.badgeTone === 'coral'
        ? 'bg-[#FFF7ED] border-[rgba(234,88,12,0.35)] text-[#9A3412]'
        : svcLinkMeta.badgeTone === 'indigo'
          ? 'bg-[#EEF2FF] border-[rgba(79,70,229,0.30)] text-[#3730A3]'
          : svcLinkMeta.badgeTone === 'amber'
            ? 'bg-[#FFFBEB] border-[rgba(217,119,6,0.35)] text-[#92400E]'
            : svcLinkMeta.badgeTone === 'emerald'
              ? 'bg-[#ECFDF5] border-[rgba(5,150,105,0.30)] text-[#064E3B]'
              : 'bg-[#F8F7F4] border-[#E5E1D8] text-[#5A6170]';

    return (
      <button
        type="button"
        role="radio"
        aria-checked={isSelected}
        onClick={() => onChoose(svc)}
        style={
          idx < 10 ? ({ '--stagger-delay': `${idx * 24}ms` } as React.CSSProperties) : undefined
        }
        className={`perf-card ${idx < 10 ? 'animate-card-enter ' : ''}w-full text-left p-4 sm:p-4.5 rounded-2xl border transition-colors transition-transform duration-[140ms] ease-out active:scale-[0.98] cursor-pointer space-y-2.5 ${
          isSelected
            ? 'bg-[rgba(236,253,245,0.80)] border-[#059669] ring-1 ring-[rgba(5,150,105,0.25)]'
            : 'bg-white border-[#E5E1D8] hover:border-[rgba(5,150,105,0.45)]'
        }`}
      >
        <div className="flex items-start gap-3 min-w-0">
          <span
            className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
              isSelected
                ? 'border-[#059669] bg-[#059669] text-white'
                : 'border-[#C8C2B6] bg-white'
            }`}
            aria-hidden="true"
          >
            {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="text-sm sm:text-[15px] font-semibold text-[#151922] leading-snug">
              {formatServiceDisplayTitle(svc.platform, svc.name)}
            </div>
            <p className="text-xs text-[#5A6170] leading-snug truncate">
              {svc.tag} · Min {svc.minQty.toLocaleString('en-IN')} · #{svc.id}
            </p>
          </div>
        </div>

        <div className="pl-7 flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold tabular-nums whitespace-nowrap ${badgeClass}`}
          >
            {svcLinkMeta.badgeLabel} · {formatPer1kRate(svc.effectiveSellPer1kPaise)}/1K
          </span>
          <span className="text-[11px] font-semibold text-[#5A6170] tabular-nums whitespace-nowrap">
            {formatInr(svc.per100Paise)} for 100
          </span>
        </div>
      </button>
    );
  },
);
PickerServiceOptionCard.displayName = 'PickerServiceOptionCard';

const VERIFY_STEP_TEMPLATES: Array<{ id: PreOrderVerifyStepId; label: string }> = [
  { id: 'link_type', label: 'Link & Service Type Check' },
  { id: 'reachability', label: 'Live Link Reachability' },
  { id: 'duplicate', label: 'Duplicate Active Order Check' },
  { id: 'readiness', label: 'Wallet & Fulfillment Readiness' },
];

const CELEBRATION_CONFETTI = [
  { left: '12%', color: '#059669', drift: '-28px', dur: '1.5s', delay: '0.05s' },
  { left: '22%', color: '#EA580C', drift: '18px', dur: '1.7s', delay: '0.12s' },
  { left: '34%', color: '#10B981', drift: '-16px', dur: '1.4s', delay: '0.02s' },
  { left: '46%', color: '#F59E0B', drift: '22px', dur: '1.65s', delay: '0.16s' },
  { left: '56%', color: '#059669', drift: '-20px', dur: '1.55s', delay: '0.08s' },
  { left: '68%', color: '#EA580C', drift: '26px', dur: '1.75s', delay: '0.1s' },
  { left: '78%', color: '#064E3B', drift: '-18px', dur: '1.45s', delay: '0.18s' },
  { left: '88%', color: '#10B981', drift: '20px', dur: '1.6s', delay: '0.04s' },
];

interface ConfirmedOrderReceipt {
  orderCode: string;
  serviceTitle: string;
  quantity: number;
  chargedPaise: number;
  etaLabel: string;
  orderCount: number;
  message?: string;
}

interface PlaceOrderViewProps {
  user: UserProfile;
  services: ServiceCatalogItem[];
  selectedPlatform: Platform;
  selectedServiceId: number;
  quantity: number;
  link: string;
  globalMarkupPct: number;
  goldVipMaxCapPct: number;
  whatsappSupport?: string;
  savedProfiles: SavedProfileItem[];
  onSelectPlatform: (platform: Platform) => void;
  onSelectService: (serviceId: number) => void;
  onQuantityChange: (qty: number) => void;
  onLinkChange: (link: string) => void;
  onOpenAddFunds: () => void;
  onOpenRewards: () => void;
  onGoToOrders: () => void;
  onSaveProfile: (label: string, url: string) => Promise<{ ok: boolean; error?: string }>;
  onDeleteProfile: (id: number) => Promise<{ ok: boolean; error?: string }>;
  onVerifyBundle?: (
    bundleId: CreatorBundle['id'],
    link: string,
  ) => Promise<PreOrderVerifyResult>;
  onPlaceBundle?: (
    bundleId: CreatorBundle['id'],
    link: string,
    idempotencyKey?: string,
  ) => Promise<{
    ok: boolean;
    orders?: OrderItem[];
    totalChargedPaise?: number;
    normalTotalPaise?: number;
    savingsPaise?: number;
    error?: string;
    insufficientBalance?: boolean;
    message?: string;
  }>;
  onVerifyOrder: (payload: {
    serviceId: number;
    quantity: number;
    mode: 'single' | 'mass';
    link?: string;
    links?: string[];
  }) => Promise<PreOrderVerifyResult>;
  onPlaceOrder: (payload: {
    serviceId: number;
    link: string;
    quantity: number;
    dripFeed: boolean;
    runs: number;
    intervalMinutes: number;
    idempotencyKey?: string;
  }) => Promise<{ ok: boolean; order?: OrderItem; error?: string; insufficientBalance?: boolean }>;
  onPlaceMassOrder: (payload: {
    serviceId: number;
    links: string[];
    quantity: number;
  }) => Promise<{
    ok: boolean;
    orders?: OrderItem[];
    error?: string;
    insufficientBalance?: boolean;
    message?: string;
  }>;
}

function stripEmoji(text: string): string {
  return text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').trim();
}

function createClientIdempotencyKey(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID()}`;
    }
  } catch {
    // fallback below
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

function getLinkTypeBadgeClass(tone: LinkTypeMeta['badgeTone']): string {
  switch (tone) {
    case 'coral':
      return 'bg-[#FFF7ED] border-[rgba(234,88,12,0.35)] text-[#9A3412]';
    case 'indigo':
      return 'bg-[#EEF2FF] border-[rgba(79,70,229,0.30)] text-[#3730A3]';
    case 'amber':
      return 'bg-[#FFFBEB] border-[rgba(217,119,6,0.35)] text-[#92400E]';
    case 'emerald':
      return 'bg-[#ECFDF5] border-[rgba(5,150,105,0.30)] text-[#064E3B]';
    default:
      return 'bg-[#F8F7F4] border-[#E5E1D8] text-[#5A6170]';
  }
}

function suggestProfileLabel(url: string): string {
  const detected = detectPlatformFromUrl(url);
  if (detected === 'Instagram') return 'My Main IG';
  if (detected === 'YouTube') return 'YouTube Channel';
  if (detected === 'Telegram') return 'Telegram Channel';
  if (detected === 'WhatsApp') return 'WhatsApp Channel';
  if (detected === 'Facebook') return 'Facebook Page';
  if (detected === 'X') return 'X Profile';
  if (detected === 'Snapchat') return 'Snapchat Profile';
  if (detected === 'Spotify') return 'Spotify Track';
  if (detected === 'Threads') return 'Threads Profile';
  if (detected === 'LinkedIn') return 'LinkedIn Profile';
  return 'Creator Link';
}

export const PlaceOrderView = React.memo<PlaceOrderViewProps>(({
  user,
  services,
  selectedPlatform,
  selectedServiceId,
  quantity,
  link,
  globalMarkupPct,
  goldVipMaxCapPct,
  whatsappSupport,
  savedProfiles,
  onSelectPlatform,
  onSelectService,
  onQuantityChange,
  onLinkChange,
  onOpenAddFunds,
  onOpenRewards,
  onGoToOrders,
  onSaveProfile,
  onDeleteProfile,
  onVerifyOrder,
  onPlaceOrder,
  onPlaceMassOrder,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [, startFilterTransition] = useTransition();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) setNowMs(Date.now());
    }, 60_000);
    const onVisibilityChange = () => {
      if (!document.hidden) setNowMs(Date.now());
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  const [dripFeed, setDripFeed] = useState(false);
  const [runs, setRuns] = useState(4);
  const [intervalMinutes, setIntervalMinutes] = useState(60);
  const [autoDetectedMsg, setAutoDetectedMsg] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmPhase, setConfirmPhase] = useState<
    'review' | 'verifying' | 'submitting' | 'failed' | 'confirmed'
  >('review');
  const [verifySteps, setVerifySteps] = useState<PreOrderVerifyStep[]>([]);
  const [verifyDetectedPlatform, setVerifyDetectedPlatform] = useState<Platform | null>(null);
  const [verifySuggestedService, setVerifySuggestedService] = useState<{
    id: number;
    name: string;
    platform: Platform;
  } | null>(null);
  const [confirmedReceipt, setConfirmedReceipt] = useState<ConfirmedOrderReceipt | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [needsFunds, setNeedsFunds] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState<string | null>(null);

  const orderFormRef = useRef<HTMLFormElement>(null);
  const step1SectionRef = useRef<HTMLElement>(null);
  const step2SectionRef = useRef<HTMLElement>(null);
  const step3SectionRef = useRef<HTMLElement>(null);
  const linkInputRef = useRef<HTMLInputElement>(null);
  const orderIdempotencyKeyRef = useRef<string>(createClientIdempotencyKey('ord'));
  const confirmLockRef = useRef(false);

  // Beginner-friendly 4-Step Visual Stepper state (1: Pick -> 2: Link -> 3: Check -> 4: Done)
  const [focusedStep, setFocusedStep] = useState<1 | 2 | 3>(1);

  // Separated Platform Sub-Category Picker state (All | Reel Views | Post & Reach | Story Views | etc.)
  const [selectedBucket, setSelectedBucket] = useState<string>('All');
  const [serviceSearch, setServiceSearch] = useState('');
  const [pickerExpanded, setPickerExpanded] = useState(false);

  // Single Link vs Mass Order (Up to 10 Links)
  const [orderMode, setOrderMode] = useState<'single' | 'mass'>('single');
  const [massLinksRaw, setMassLinksRaw] = useState('');

  // Saved Creator Profiles quick-save state
  const [saveProfileOpen, setSaveProfileOpen] = useState(false);
  const [profileLabel, setProfileLabel] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [deletingProfileId, setDeletingProfileId] = useState<number | null>(null);
  const [profileFeedback, setProfileFeedback] = useState<string | null>(null);

  // Free-typing custom quantity text synced cleanly with external preset/service updates
  const [qtyInputText, setQtyInputText] = useState<string>(() => String(quantity));
  const lastSyncedQtyRef = useRef<number>(quantity);
  useEffect(() => {
    if (quantity !== lastSyncedQtyRef.current) {
      lastSyncedQtyRef.current = quantity;
      setQtyInputText(String(quantity));
    }
  }, [quantity]);

  const applyQuantity = (nextQty: number) => {
    const safe = Math.max(0, Math.floor(Number.isFinite(nextQty) ? nextQty : 0));
    lastSyncedQtyRef.current = safe;
    setQtyInputText(String(safe));
    onQuantityChange(safe);
    setOrderError(null);
  };

  const availablePlatforms = useMemo(() => getAvailablePlatforms(services), [services]);

  const platformCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const svc of services) {
      map[svc.platform] = (map[svc.platform] ?? 0) + 1;
    }
    return map;
  }, [services]);

  const platformServices = useMemo(
    () => services.filter((s) => s.platform === selectedPlatform),
    [services, selectedPlatform],
  );

  const pickerChips = useMemo(
    () => getPlatformPickerChips(selectedPlatform, platformServices),
    [selectedPlatform, platformServices],
  );

  useEffect(() => {
    if (
      selectedBucket !== 'All' &&
      !pickerChips.some((chip) => chip.id === selectedBucket)
    ) {
      setSelectedBucket('All');
    }
  }, [pickerChips, selectedBucket]);

  const deferredServiceSearch = useDeferredValue(serviceSearch);
  const [pickerVisibleCount, setPickerVisibleCount] = useState(PICKER_PAGE_SIZE);
  const pickerScrollRef = useRef<HTMLDivElement>(null);
  const pickerSentinelRef = useRef<HTMLDivElement>(null);

  const filteredPlatformServices = useMemo(() => {
    const q = deferredServiceSearch.trim().toLowerCase();
    return platformServices.filter((svc) => {
      const bucket = getPlatformPickerBucket(svc);
      const sub = svc.subCategory || deriveServiceSubCategory(svc.name, svc.tag);
      if (selectedBucket !== 'All' && bucket !== selectedBucket) return false;
      if (!q) return true;
      return (
        svc.name.toLowerCase().includes(q) ||
        svc.tag.toLowerCase().includes(q) ||
        bucket.toLowerCase().includes(q) ||
        sub.toLowerCase().includes(q) ||
        String(svc.id).includes(q)
      );
    });
  }, [platformServices, selectedBucket, deferredServiceSearch]);

  // Reset picker pagination to 25 whenever filters/search/platform change
  useEffect(() => {
    setPickerVisibleCount(PICKER_PAGE_SIZE);
  }, [selectedPlatform, selectedBucket, deferredServiceSearch, pickerExpanded]);

  const pickerHasMore = filteredPlatformServices.length > pickerVisibleCount;

  // Seamlessly load +25 more picker items on scroll inside the bounded picker list
  useEffect(() => {
    if (!pickerExpanded || !pickerHasMore || typeof IntersectionObserver === 'undefined') return;
    const sentinel = pickerSentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setPickerVisibleCount((prev) => prev + PICKER_PAGE_SIZE);
        }
      },
      { root: pickerScrollRef.current, rootMargin: '160px 0px' },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [pickerExpanded, pickerHasMore, filteredPlatformServices.length]);

  const visiblePickerServices = useMemo(
    () => filteredPlatformServices.slice(0, pickerVisibleCount),
    [filteredPlatformServices, pickerVisibleCount],
  );

  const handleChoosePickerService = useCallback(
    (svc: ServiceCatalogItem) => {
      onSelectService(svc.id);
      if (quantity < svc.minQty) onQuantityChange(svc.minQty);
      setPickerExpanded(false);
      setFocusedStep(2);
    },
    [onSelectService, onQuantityChange, quantity],
  );

  const activeService = useMemo(() => {
    return (
      platformServices.find((s) => s.id === selectedServiceId) ||
      platformServices[0] ||
      services[0]
    );
  }, [platformServices, selectedServiceId, services]);

  const parsedMassLinks = useMemo(() => parseMassOrderLinks(massLinksRaw), [massLinksRaw]);

  const membershipStatus = useMemo(
    () => getEffectiveMembershipStatus(user.membershipTier, user.membershipExpiresAt, nowMs),
    [user.membershipTier, user.membershipExpiresAt, nowMs],
  );

  const spendLadder = useMemo(
    () => calculateSpendLadder(user.spend30dPaise ?? 0),
    [user.spend30dPaise],
  );

  const vaultStatus = useMemo(
    () => getEffectiveVaultStatus(user.vaultBalancePaise ?? 0, user.vaultExpiresAt ?? null, nowMs),
    [user.vaultBalancePaise, user.vaultExpiresAt, nowMs],
  );

  const hotStreakRemainingMs = useMemo(() => {
    if (!user.hotStreakDiscountPct || !user.hotStreakExpiresAt) return 0;
    return Math.max(0, new Date(user.hotStreakExpiresAt).getTime() - nowMs);
  }, [user.hotStreakDiscountPct, user.hotStreakExpiresAt, nowMs]);

  const effectiveHotStreakPct = hotStreakRemainingMs > 0 ? user.hotStreakDiscountPct : 0;

  const pricingQuantity = activeService
    ? Math.min(activeService.maxQty, Math.max(activeService.minQty, quantity || activeService.minQty))
    : Math.max(1, quantity);

  const pricing = useMemo(() => {
    if (!activeService) return null;
    return calculateOrderPricing({
      service: activeService,
      quantity: pricingQuantity,
      membershipDiscountPct: membershipStatus.discountPct,
      spendLadderPct: spendLadder.discountPct,
      hotStreakPct: effectiveHotStreakPct,
      vaultBalancePaise: orderMode === 'single' && vaultStatus.active ? vaultStatus.balancePaise : 0,
      globalMarkupPct,
      customSellPer1kPaise: activeService.customSellPer1kPaise,
      effectiveSellPer1kPaise: activeService.effectiveSellPer1kPaise,
    });
  }, [
    activeService,
    pricingQuantity,
    membershipStatus.discountPct,
    spendLadder.discountPct,
    effectiveHotStreakPct,
    orderMode,
    vaultStatus.active,
    vaultStatus.balancePaise,
    globalMarkupPct,
  ]);

  const massTooMany = parsedMassLinks.links.length > MASS_ORDER_MAX_LINKS;
  const effectiveLinkCount = orderMode === 'mass' ? parsedMassLinks.links.length : 1;
  const massMultiplier = orderMode === 'mass' ? Math.max(1, effectiveLinkCount) : 1;

  // Mirror server-side mass order combined vault redemption preview when total >= ₹30
  const massCombinedSummary = useMemo(() => {
    if (!pricing) {
      return {
        totalBasePaise: 0,
        totalDiscountPaise: 0,
        totalVaultRedeemedPaise: 0,
        totalPayablePaise: 0,
        totalVaultEarnedPaise: 0,
      };
    }
    if (orderMode === 'single') {
      return {
        totalBasePaise: pricing.basePricePaise,
        totalDiscountPaise: pricing.discountPaise,
        totalVaultRedeemedPaise: pricing.vaultRedeemedPaise,
        totalPayablePaise: pricing.chargedPaise,
        totalVaultEarnedPaise: pricing.vaultEarnedPaise,
      };
    }
    const totalBase = pricing.basePricePaise * massMultiplier;
    const totalDiscount = pricing.discountPaise * massMultiplier;
    const preVaultTotal = pricing.afterDiscountPaise * massMultiplier;
    const totalWholesale = pricing.wholesaleCostPaise * massMultiplier;
    const minProfitFloorTotal = computeMinProfitFloorPaise(totalWholesale);
    let totalVaultRedeemed = 0;
    if (vaultStatus.active && preVaultTotal >= VAULT_MIN_UNLOCK_ORDER_PAISE) {
      const capByRatio = Math.floor(preVaultTotal * VAULT_MAX_ORDER_SHARE);
      const capByProfit = Math.max(0, preVaultTotal - minProfitFloorTotal);
      totalVaultRedeemed = Math.max(
        0,
        Math.min(vaultStatus.balancePaise, capByRatio, capByProfit),
      );
    }
    const totalPayable = Math.max(100, preVaultTotal - totalVaultRedeemed);
    const totalVaultEarned = calculateVaultAccrualPaise({
      chargedPaise: totalPayable,
      wholesaleCostPaise: totalWholesale,
    });
    return {
      totalBasePaise: totalBase,
      totalDiscountPaise: totalDiscount,
      totalVaultRedeemedPaise: totalVaultRedeemed,
      totalPayablePaise: totalPayable,
      totalVaultEarnedPaise: totalVaultEarned,
    };
  }, [pricing, orderMode, massMultiplier, vaultStatus.active, vaultStatus.balancePaise]);

  const totalPayablePaise = massCombinedSummary.totalPayablePaise;
  const totalBasePaise = massCombinedSummary.totalBasePaise;
  const totalDiscountPaise = massCombinedSummary.totalDiscountPaise;
  const totalVaultRedeemedPaise = massCombinedSummary.totalVaultRedeemedPaise;
  const totalVaultEarnedPaise = massCombinedSummary.totalVaultEarnedPaise;

  const discountSourceLabel = useMemo(() => {
    if (!pricing || pricing.combinedDiscountPct <= 0) return '';
    if (pricing.discountSource === 'membership') {
      return `${membershipStatus.name} (${pricing.combinedDiscountPct}% OFF)`;
    }
    const parts: string[] = [];
    if (spendLadder.discountPct > 0) parts.push(`${spendLadder.tier} ${spendLadder.discountPct}%`);
    if (effectiveHotStreakPct > 0) parts.push(`Hot Streak +${effectiveHotStreakPct}%`);
    return parts.length > 0
      ? `${parts.join(' + ')} (${pricing.combinedDiscountPct}% OFF)`
      : `${pricing.combinedDiscountPct}% OFF`;
  }, [pricing, membershipStatus.name, spendLadder.discountPct, spendLadder.tier, effectiveHotStreakPct]);

  const godCrownRemainingPaise = Math.max(0, 50_000 - (user.spend30dPaise ?? 0));
  const godCrownProgressPct = Math.min(100, Math.round(((user.spend30dPaise ?? 0) / 50_000) * 100));
  const membershipBeatsLadder =
    membershipStatus.active && membershipStatus.discountPct > spendLadder.discountPct;

  const dailyFlashDeal = useMemo(() => pickDailyFlashDeal(services), [services]);
  void goldVipMaxCapPct;

  const showIgShareTip = useMemo(() => isInstagramShareRedirectLink(link), [link]);

  const activeLinkType = useMemo(
    () =>
      activeService
        ? activeService.linkType ??
          deriveServiceLinkType(
            activeService.platform,
            activeService.subCategory,
            activeService.name,
            activeService.tag,
          )
        : 'generic_platform',
    [activeService],
  );
  const activeLinkTypeMeta = useMemo(() => getLinkTypeMeta(activeLinkType), [activeLinkType]);

  // Mint a fresh idempotency key whenever the order parameters change
  useEffect(() => {
    orderIdempotencyKeyRef.current = createClientIdempotencyKey('ord');
  }, [activeService?.id, link, quantity, dripFeed, runs, intervalMinutes]);

  const firstOrderPicks = useMemo(
    () => pickFirstOrderTopServices(services, selectedPlatform, 3, selectedBucket),
    [services, selectedPlatform, selectedBucket],
  );

  const dynamicQtyPresets = useMemo(() => {
    if (!activeService) return [500, 1000, 2500, 5000];
    return buildDynamicQuantityPresets(activeService.minQty, activeService.maxQty);
  }, [activeService]);

  const maxAffordableQty = useMemo(() => {
    if (!activeService) return null;
    return calculateMaxAffordableQuantity({
      service: activeService,
      walletBalancePaise: user.walletBalancePaise,
      membershipDiscountPct: membershipStatus.discountPct,
      spendLadderPct: spendLadder.discountPct,
      hotStreakPct: effectiveHotStreakPct,
      vaultBalancePaise: vaultStatus.active ? vaultStatus.balancePaise : 0,
      globalMarkupPct,
      customSellPer1kPaise: activeService.customSellPer1kPaise,
      effectiveSellPer1kPaise: activeService.effectiveSellPer1kPaise,
      linkCount: orderMode === 'mass' ? massMultiplier : 1,
    });
  }, [
    activeService,
    user.walletBalancePaise,
    membershipStatus.discountPct,
    spendLadder.discountPct,
    effectiveHotStreakPct,
    vaultStatus.active,
    vaultStatus.balancePaise,
    globalMarkupPct,
    orderMode,
    massMultiplier,
  ]);

  const ultraSavingsPaise = useMemo(() => {
    if (!activeService || !pricing || membershipStatus.tier === 'ultra') return 0;
    const singleSavings = computeUltraOrderSavingsPaise({
      service: activeService,
      quantity: pricingQuantity,
      currentPayablePaise: pricing.chargedPaise,
      membershipTier: membershipStatus.tier,
      spendLadderPct: spendLadder.discountPct,
      hotStreakPct: effectiveHotStreakPct,
      vaultBalancePaise: orderMode === 'single' && vaultStatus.active ? vaultStatus.balancePaise : 0,
      globalMarkupPct,
      customSellPer1kPaise: activeService.customSellPer1kPaise,
      effectiveSellPer1kPaise: activeService.effectiveSellPer1kPaise,
    });
    return orderMode === 'mass' ? singleSavings * massMultiplier : singleSavings;
  }, [
    activeService,
    pricing,
    membershipStatus.tier,
    pricingQuantity,
    spendLadder.discountPct,
    effectiveHotStreakPct,
    orderMode,
    vaultStatus.active,
    vaultStatus.balancePaise,
    globalMarkupPct,
    massMultiplier,
  ]);

  const singleLinkValidation = useMemo(() => {
    if (!activeService || !link.trim()) return null;
    return validateOrderLinkForPlatform({
      rawLink: link,
      platform: activeService.platform,
      subCategory: activeService.subCategory,
      serviceName: activeService.name,
      linkType: activeLinkType,
    });
  }, [activeService, link, activeLinkType]);

  const suggestedMatchForLink = useMemo(() => {
    if (!activeService || !singleLinkValidation || singleLinkValidation.ok) return null;
    return findBestMatchingServiceForLink(link, services, activeService.id);
  }, [activeService, singleLinkValidation, link, services]);

  const massLinkValidation = useMemo(() => {
    if (!activeService || orderMode !== 'mass' || parsedMassLinks.links.length === 0) return null;
    for (let i = 0; i < parsedMassLinks.links.length; i++) {
      const check = validateOrderLinkForPlatform({
        rawLink: parsedMassLinks.links[i],
        platform: activeService.platform,
        subCategory: activeService.subCategory,
        serviceName: activeService.name,
        linkType: activeLinkType,
      });
      if (!check.ok) {
        return { lineNumber: i + 1, ...check };
      }
    }
    return null;
  }, [activeService, orderMode, parsedMassLinks.links, activeLinkType]);

  const allowUsernameHint = useMemo(
    () =>
      activeService
        ? supportsUsernameOrderLink(
            activeService.platform,
            activeService.subCategory,
            activeService.name,
            activeLinkType,
          )
        : false,
    [activeService, activeLinkType],
  );

  const handleQuickSwitchPlatform = (targetPlat: Platform) => {
    if (!availablePlatforms.includes(targetPlat)) return;
    onSelectPlatform(targetPlat);
    const firstForPlatform = services.find((s) => s.platform === targetPlat);
    if (firstForPlatform) {
      onSelectService(firstForPlatform.id);
    }
    setOrderError(null);
    setAutoDetectedMsg(`Switched to ${targetPlat}`);
  };

  const handleSwitchToMatchingService = (target: {
    id: number;
    platform: Platform;
    name: string;
    minQty?: number;
  }) => {
    const fullSvc = services.find((s) => s.id === target.id);
    const targetPlatform = fullSvc?.platform ?? target.platform;
    if (targetPlatform !== selectedPlatform && availablePlatforms.includes(targetPlatform)) {
      onSelectPlatform(targetPlatform);
    }
    onSelectService(target.id);
    const minQty = fullSvc?.minQty ?? target.minQty ?? 100;
    if (quantity < minQty) {
      onQuantityChange(minQty);
    }
    setSelectedBucket('All');
    setPickerExpanded(false);
    setConfirmOpen(false);
    setConfirmPhase('review');
    setVerifySuggestedService(null);
    setOrderError(null);
    setAutoDetectedMsg(
      `Switched to matching service: ${formatServiceDisplayTitle(targetPlatform, fullSvc?.name ?? target.name)}`,
    );
  };

  const applyDetectedPlatform = (rawUrl: string) => {
    const detected = detectPlatformFromUrl(rawUrl);
    if (detected && detected !== selectedPlatform && availablePlatforms.includes(detected)) {
      onSelectPlatform(detected);
      const bestMatch = findBestMatchingServiceForLink(rawUrl, services);
      if (bestMatch && bestMatch.platform === detected) {
        onSelectService(bestMatch.id);
      } else {
        const firstForPlatform = services.find((s) => s.platform === detected);
        if (firstForPlatform) {
          onSelectService(firstForPlatform.id);
        }
      }
      setAutoDetectedMsg(`Auto-switched to ${detected} from your link`);
    } else if (!detected) {
      setAutoDetectedMsg(null);
    }
  };

  const handleLinkInput = (raw: string) => {
    const cleaned =
      /[?#]/.test(raw) && /^https?:\/\//i.test(raw.trim())
        ? normalizeTargetLink(raw) || raw
        : raw;
    onLinkChange(cleaned);
    setOrderError(null);
    setOrderSuccess(null);
    setProfileFeedback(null);
    applyDetectedPlatform(cleaned);
  };

  const handleLinkBlur = () => {
    const normalized = normalizeTargetLink(link);
    if (normalized && normalized !== link) {
      onLinkChange(normalized);
      applyDetectedPlatform(normalized);
    }
  };

  const handleLinkPasteEvent = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (!pasted) return;
    const normalized = normalizeTargetLink(pasted);
    if (normalized) {
      e.preventDefault();
      handleLinkInput(normalized);
    }
  };

  const handlePasteLink = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        const normalized = normalizeTargetLink(text);
        handleLinkInput(normalized || text.trim());
      }
    } catch {
      setOrderError('Clipboard access blocked — paste your link directly into the field.');
    }
  };

  const handleSelectSavedProfile = (profile: SavedProfileItem) => {
    const normalized = normalizeTargetLink(profile.url) || profile.url;
    handleLinkInput(normalized);
  };

  const handleOpenSaveProfile = () => {
    const normalized = normalizeTargetLink(link);
    if (!normalized || !/^https?:\/\//i.test(normalized)) {
      setProfileFeedback('Paste a valid public link first to save it.');
      return;
    }
    if (normalized !== link) onLinkChange(normalized);
    setProfileLabel(suggestProfileLabel(normalized));
    setProfileFeedback(null);
    setSaveProfileOpen(true);
  };

  const handleConfirmSaveProfile = async () => {
    const normalized = normalizeTargetLink(link);
    const cleanLabel = profileLabel.trim();
    if (!normalized || !/^https?:\/\//i.test(normalized)) {
      setProfileFeedback('Paste a valid public link first.');
      return;
    }
    if (!cleanLabel) {
      setProfileFeedback('Give this link a short name (e.g. My Main IG).');
      return;
    }
    setSavingProfile(true);
    setProfileFeedback(null);
    const res = await onSaveProfile(cleanLabel, normalized);
    setSavingProfile(false);
    if (res.ok) {
      setSaveProfileOpen(false);
      setProfileLabel('');
      setProfileFeedback('Saved for 1-tap reuse.');
    } else {
      setProfileFeedback(res.error || 'Could not save link.');
    }
  };

  const handleDeleteSavedProfile = async (id: number) => {
    setDeletingProfileId(id);
    setProfileFeedback(null);
    await onDeleteProfile(id);
    setDeletingProfileId(null);
  };

  const handleOpenReview = (e: React.FormEvent) => {
    e.preventDefault();
    setOrderError(null);
    setOrderSuccess(null);
    setNeedsFunds(false);
    if (!activeService) return;

    if (
      qtyInputText.trim() === '' ||
      !Number.isFinite(quantity) ||
      quantity < activeService.minQty ||
      quantity > activeService.maxQty
    ) {
      setOrderError(
        `Quantity must be between ${activeService.minQty.toLocaleString('en-IN')} and ${activeService.maxQty.toLocaleString('en-IN')}.`,
      );
      return;
    }

    if (orderMode === 'mass') {
      if (massTooMany) {
        setOrderError(`Mass Order supports up to ${MASS_ORDER_MAX_LINKS} links at a time.`);
        return;
      }
      if (parsedMassLinks.links.length < MASS_ORDER_MIN_LINKS) {
        setOrderError(
          `Paste at least ${MASS_ORDER_MIN_LINKS} valid public links (one per line) for Mass Order.`,
        );
        return;
      }
      for (let i = 0; i < parsedMassLinks.links.length; i++) {
        const check = validateOrderLinkForPlatform({
          rawLink: parsedMassLinks.links[i],
          platform: activeService.platform,
          subCategory: activeService.subCategory,
          serviceName: activeService.name,
          linkType: activeLinkType,
        });
        if (!check.ok) {
          setOrderError(`Line ${i + 1}: ${check.error}`);
          return;
        }
      }
      setVerifySteps([]);
      setVerifyDetectedPlatform(null);
      setVerifySuggestedService(null);
      setConfirmedReceipt(null);
      setConfirmPhase('review');
      setConfirmOpen(true);
      return;
    }

    const linkCheck = validateOrderLinkForPlatform({
      rawLink: link,
      platform: activeService.platform,
      subCategory: activeService.subCategory,
      serviceName: activeService.name,
      linkType: activeLinkType,
    });
    if (!linkCheck.ok) {
      setOrderError(linkCheck.error);
      return;
    }
    if (linkCheck.normalizedLink !== link) {
      onLinkChange(linkCheck.normalizedLink);
    }
    setVerifySteps([]);
    setVerifyDetectedPlatform(null);
    setVerifySuggestedService(null);
    setConfirmedReceipt(null);
    setConfirmPhase('review');
    setConfirmOpen(true);
  };

  const handleCloseConfirmModal = () => {
    if (submitting || confirmLockRef.current) return;
    setConfirmOpen(false);
    setConfirmPhase('review');
    setVerifySteps([]);
    setVerifyDetectedPlatform(null);
    setVerifySuggestedService(null);
    setConfirmedReceipt(null);
  };

  const handleConfirmOrder = async () => {
    if (!activeService || confirmLockRef.current || submitting) return;
    confirmLockRef.current = true;
    setSubmitting(true);
    setOrderError(null);
    setNeedsFunds(false);
    setVerifySteps([]);
    setVerifyDetectedPlatform(null);
    setVerifySuggestedService(null);
    setConfirmPhase('verifying');
    const activeServiceTitle = formatServiceDisplayTitle(activeService.platform, activeService.name);

    try {
      if (orderMode === 'mass') {
        const normalizedMassLinks: string[] = [];
        for (let i = 0; i < parsedMassLinks.links.length; i++) {
          const check = validateOrderLinkForPlatform({
            rawLink: parsedMassLinks.links[i],
            platform: activeService.platform,
            subCategory: activeService.subCategory,
            serviceName: activeService.name,
            linkType: activeLinkType,
          });
          if (!check.ok) {
            setConfirmPhase('failed');
            setVerifySteps([
              {
                id: 'link_type',
                label: 'Link & Service Type Check',
                status: 'failed',
                detail: `Line ${i + 1}: ${check.error}`,
              },
            ]);
            setOrderError(`Line ${i + 1}: ${check.error}`);
            return;
          }
          normalizedMassLinks.push(check.normalizedLink);
        }

        const verifyRes = await onVerifyOrder({
          serviceId: activeService.id,
          quantity,
          mode: 'mass',
          links: normalizedMassLinks,
        });
        setVerifySteps(verifyRes.steps || []);
        setVerifyDetectedPlatform(verifyRes.detectedPlatform ?? null);
        if (
          verifyRes.suggestedServiceId &&
          verifyRes.suggestedServiceName &&
          verifyRes.suggestedPlatform
        ) {
          setVerifySuggestedService({
            id: verifyRes.suggestedServiceId,
            name: verifyRes.suggestedServiceName,
            platform: verifyRes.suggestedPlatform,
          });
        }

        if (!verifyRes.ok) {
          setConfirmPhase('failed');
          setOrderError(verifyRes.error || 'Pre-order verification failed. Please fix your order.');
          if (verifyRes.insufficientBalance) setNeedsFunds(true);
          return;
        }

        setConfirmPhase('submitting');
        const result = await onPlaceMassOrder({
          serviceId: activeService.id,
          links: normalizedMassLinks,
          quantity,
        });
        if (result.ok) {
          const firstOrder = result.orders?.[0];
          setMassLinksRaw('');
          setConfirmedReceipt({
            orderCode: firstOrder?.orderCode || 'GP-LIVE',
            serviceTitle: activeServiceTitle,
            quantity,
            chargedPaise: totalPayablePaise,
            etaLabel: firstOrder?.estimatedCompletionLabel || 'Waiting for first count',
            orderCount: result.orders?.length || normalizedMassLinks.length,
            message: result.message,
          });
          setConfirmPhase('confirmed');
        } else {
          setConfirmPhase('failed');
          setOrderError(result.error || 'Unable to place mass order.');
          if (result.insufficientBalance) {
            setNeedsFunds(true);
          }
        }
        return;
      }

      const linkCheck = validateOrderLinkForPlatform({
        rawLink: link,
        platform: activeService.platform,
        subCategory: activeService.subCategory,
        serviceName: activeService.name,
        linkType: activeLinkType,
      });
      if (!linkCheck.ok) {
        setConfirmPhase('failed');
        setVerifySteps([
          {
            id: 'link_type',
            label: 'Link & Service Type Check',
            status: 'failed',
            detail: linkCheck.error,
          },
        ]);
        setVerifyDetectedPlatform(linkCheck.detectedPlatform ?? null);
        const localSuggested = findBestMatchingServiceForLink(link, services, activeService.id);
        if (localSuggested) {
          setVerifySuggestedService({
            id: localSuggested.id,
            name: localSuggested.name,
            platform: localSuggested.platform,
          });
        }
        setOrderError(linkCheck.error);
        return;
      }

      // Step 1: Run 4 live server-side verification checks BEFORE deducting any wallet balance
      const verifyRes = await onVerifyOrder({
        serviceId: activeService.id,
        quantity,
        mode: 'single',
        link: linkCheck.normalizedLink,
      });
      setVerifySteps(verifyRes.steps || []);
      setVerifyDetectedPlatform(verifyRes.detectedPlatform ?? null);
      if (
        verifyRes.suggestedServiceId &&
        verifyRes.suggestedServiceName &&
        verifyRes.suggestedPlatform
      ) {
        setVerifySuggestedService({
          id: verifyRes.suggestedServiceId,
          name: verifyRes.suggestedServiceName,
          platform: verifyRes.suggestedPlatform,
        });
      }

      if (!verifyRes.ok) {
        setConfirmPhase('failed');
        setOrderError(verifyRes.error || 'Pre-order verification failed. Please fix your order.');
        if (verifyRes.insufficientBalance) {
          setNeedsFunds(true);
        }
        return;
      }

      // Step 2: All 4 checks passed — place live order with idempotency key and transition to celebratory "Order Confirmed!"
      setConfirmPhase('submitting');
      const attemptKey = orderIdempotencyKeyRef.current;
      const result = await onPlaceOrder({
        serviceId: activeService.id,
        link: verifyRes.normalizedLink || linkCheck.normalizedLink,
        quantity,
        dripFeed,
        runs,
        intervalMinutes,
        idempotencyKey: attemptKey,
      });
      if (result.ok) {
        orderIdempotencyKeyRef.current = createClientIdempotencyKey('ord');
        onLinkChange('');
        setConfirmedReceipt({
          orderCode: result.order?.orderCode || 'GP-LIVE',
          serviceTitle: activeServiceTitle,
          quantity,
          chargedPaise: result.order?.chargedPaise ?? totalPayablePaise,
          etaLabel: result.order?.estimatedCompletionLabel || 'Waiting for first count',
          orderCount: 1,
        });
        setConfirmPhase('confirmed');
      } else {
        setConfirmPhase('failed');
        setOrderError(result.error || 'Unable to place order.');
        if (result.insufficientBalance) {
          setNeedsFunds(true);
        }
      }
    } finally {
      confirmLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (!activeService || !pricing) {
    return (
      <div className="space-y-4 min-w-0" aria-busy="true" aria-label="Loading curated services">
        <div className="porcelain-card p-5 space-y-3">
          <div className="h-6 w-56 rounded-xl porcelain-skeleton" />
          <div className="h-4 w-72 max-w-full rounded-lg porcelain-skeleton" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 space-y-4">
            <div className="porcelain-card p-5 space-y-3">
              <div className="h-4 w-32 rounded-lg porcelain-skeleton" />
              <div className="grid grid-cols-3 gap-2.5">
                <div className="h-12 rounded-2xl porcelain-skeleton" />
                <div className="h-12 rounded-2xl porcelain-skeleton" />
                <div className="h-12 rounded-2xl porcelain-skeleton" />
              </div>
            </div>
            <div className="porcelain-card p-5 space-y-3">
              <div className="h-4 w-36 rounded-lg porcelain-skeleton" />
              <div className="h-16 rounded-2xl porcelain-skeleton" />
            </div>
          </div>
          <div className="lg:col-span-4">
            <div className="porcelain-card p-5 space-y-3">
              <div className="h-4 w-28 rounded-lg porcelain-skeleton" />
              <div className="h-10 w-32 rounded-xl porcelain-skeleton" />
              <div className="h-12 w-full rounded-2xl porcelain-skeleton porcelain-skeleton-emerald" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const sliderMax = Math.min(
    activeService.maxQty,
    Math.max(25_000, activeService.minQty * 10),
  );
  const sliderStep =
    sliderMax - activeService.minQty >= 100_000
      ? 1000
      : sliderMax - activeService.minQty >= 10_000
        ? 100
        : sliderMax - activeService.minQty >= 1_000
          ? 50
          : 10;

  const isQtyEmpty = qtyInputText.trim() === '';
  const isQtyBelowMin = isQtyEmpty || quantity < activeService.minQty;
  const isQtyAboveMax = !isQtyEmpty && quantity > activeService.maxQty;
  const walletTooLowForMinTooltip = `Wallet balance (${formatInr(user.walletBalancePaise)}) cannot cover the minimum order of ${activeService.minQty.toLocaleString('en-IN')} units yet.`;

  const canQuickSaveCurrentLink =
    savedProfiles.length < 5 &&
    /^https?:\/\//i.test(normalizeTargetLink(link)) &&
    !savedProfiles.some((p) => p.url.toLowerCase() === normalizeTargetLink(link).toLowerCase());

  const hasReadyOrderLink =
    orderMode === 'single'
      ? Boolean(link.trim() && (!singleLinkValidation || singleLinkValidation.ok))
      : parsedMassLinks.links.length >= MASS_ORDER_MIN_LINKS && !massTooMany && !massLinkValidation;

  const currentVisualStep: 1 | 2 | 3 | 4 =
    confirmOpen && confirmPhase === 'confirmed'
      ? 4
      : confirmOpen || (hasReadyOrderLink && focusedStep >= 3)
        ? 3
        : hasReadyOrderLink || focusedStep >= 2
          ? 2
          : 1;

  const scrollToOrderStep = (step: 1 | 2 | 3) => {
    setFocusedStep(step);
    const targetEl =
      step === 1
        ? step1SectionRef.current
        : step === 2
          ? step2SectionRef.current
          : step3SectionRef.current;
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    if (step === 2 && orderMode === 'single') {
      window.setTimeout(() => {
        linkInputRef.current?.focus({ preventScroll: true });
      }, 280);
    }
  };

  const stepperItems: Array<{ id: 1 | 2 | 3 | 4; label: string }> = [
    { id: 1, label: '1. Pick' },
    { id: 2, label: '2. Link' },
    { id: 3, label: '3. Check' },
    { id: 4, label: '4. Done' },
  ];

  return (
    <div className="space-y-4 min-w-0">
      {/* Editorial Founder Signature Card (Signed-In ONLY — Layer 1 Opaque Porcelain) */}
      <MeetTheFounderSection whatsappSupport={whatsappSupport} />

      {/* In-Flow Porcelain 4-Step Visual Stepper Pill (zero backdrop-filter cost during scroll) */}
      <nav
        aria-label="4-step order progress"
        className="porcelain-pill rounded-full px-2 py-1.5"
      >
        <ol className="flex items-center justify-between gap-0.5 text-[12px] font-medium">
          {stepperItems.map((step, idx) => {
            const isActive = currentVisualStep === step.id;
            const isCompleted = currentVisualStep > step.id;
            const canJump = step.id <= 3 && (isCompleted || step.id <= currentVisualStep + 1);
            return (
              <React.Fragment key={step.id}>
                <li className="min-w-0 flex-1">
                  <button
                    type="button"
                    disabled={!canJump}
                    aria-current={isActive ? 'step' : undefined}
                    onClick={() => {
                      if (step.id === 1 || step.id === 2 || step.id === 3) {
                        scrollToOrderStep(step.id);
                      }
                    }}
                    className={`w-full min-h-[36px] px-2 sm:px-3 py-1.5 rounded-full text-[11px] sm:text-[12px] font-semibold flex items-center justify-center gap-1 transition-colors transition-transform duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] whitespace-nowrap ${
                      isActive
                        ? 'bg-[#059669] text-white shadow-xs'
                        : isCompleted
                          ? 'text-[#064E3B] hover:bg-[#ECFDF5]/80 cursor-pointer active:scale-[0.98]'
                          : canJump
                            ? 'text-[#5B6270] hover:text-[#151922] cursor-pointer active:scale-[0.98]'
                            : 'text-[#8A919E] cursor-default'
                    }`}
                  >
                    {isCompleted && (
                      <Check className="w-3 h-3 text-[#059669] stroke-[2.75] shrink-0" />
                    )}
                    <span className="truncate">{step.label}</span>
                  </button>
                </li>
                {idx < stepperItems.length - 1 && (
                  <li aria-hidden="true" className="text-[#C8C2B6] text-xs select-none shrink-0">
                    ·
                  </li>
                )}
              </React.Fragment>
            );
          })}
        </ol>
      </nav>

      {/* Screen Title + Active GOD Pass Pill */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
        <div className="min-w-0">
          <h1 className="font-display text-[24px] sm:text-[26px] font-semibold text-[#151922] tracking-[-0.02em] leading-[1.2]">
            Place Order
          </h1>
          <p className="text-[12px] text-[#5B6270] mt-0.5 tabular-nums">
            {services.length} curated services · No password needed · Instant start
          </p>
        </div>

        {/* Active Membership / GOD Pass CTA pill */}
        <button
          type="button"
          onClick={onOpenRewards}
          className={`min-h-[36px] px-3 py-1 rounded-full text-[11px] font-semibold border inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
            membershipStatus.tier === 'ultra'
              ? 'bg-[#FFF7ED] border-[#EA580C]/35 text-[#C2410C] hover:bg-[#FFEDD5]'
              : membershipStatus.tier === 'premium'
                ? 'bg-[#ECFDF5] border-[#059669]/30 text-[#064E3B] hover:bg-[#D1FAE5]'
                : 'bg-white border-[#E8E4DC] text-[#064E3B] hover:border-[#059669]/45 hover:bg-[#ECFDF5]/60'
          }`}
        >
          <Crown className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
          <span>
            {membershipStatus.tier === 'ultra'
              ? `GOD ULTRA · 14% OFF (${membershipStatus.daysRemaining}d)`
              : membershipStatus.tier === 'premium'
                ? `GOD PREMIUM · 6% OFF (${membershipStatus.daysRemaining}d)`
                : 'GOD Pass · Up to 14% OFF'}
          </span>
        </button>
      </div>

      {/* Live Growth Perks Strip: 24h Hot-Hand Streak + Locked Cashback Vault */}
      {(effectiveHotStreakPct > 0 || vaultStatus.active) && (
        <div className="flex flex-wrap items-center gap-2">
          {effectiveHotStreakPct > 0 && hotStreakRemainingMs > 0 && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF7ED] border border-[#EA580C]/35 px-3 py-1.5 text-xs font-bold text-[#9A3412] shadow-2xs">
              <Flame className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
              <span className="tabular-nums">
                Hot Streak Active: +{effectiveHotStreakPct}% OFF for{' '}
                {formatCountdownShort(hotStreakRemainingMs)}
              </span>
            </div>
          )}

          {vaultStatus.active && (
            <button
              type="button"
              onClick={onOpenRewards}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer shadow-2xs ${
                totalVaultRedeemedPaise > 0
                  ? 'bg-[#ECFDF5] border-[#059669]/45 text-[#064E3B]'
                  : 'bg-white border-[#059669]/30 text-[#064E3B] hover:bg-[#ECFDF5]/70'
              }`}
            >
              <Lock className="w-3.5 h-3.5 text-[#059669] shrink-0" />
              <span className="tabular-nums">
                {totalVaultRedeemedPaise > 0
                  ? `Cashback Vault auto-applying −${formatInr(totalVaultRedeemedPaise)} on this order!`
                  : `${formatInr(vaultStatus.balancePaise)} in Cashback Vault · Order ₹30+ within ${vaultStatus.daysRemaining}d to spend it`}
              </span>
            </button>
          )}
        </div>
      )}

      {/* Today's Pick — Daily Flash Deal Spotlight Card (Deterministic high-margin rotation) */}
      {dailyFlashDeal && (
        <section
          aria-label="Today's Pick Spotlight"
          className="porcelain-card px-4 py-3 bg-gradient-to-r from-white via-[#ECFDF5]/55 to-[#FFF7ED]/45 border-[#059669]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-[#ECFDF5] border border-[#059669]/25 text-[#064E3B] flex items-center justify-center shrink-0">
              <PlatformGlyph platform={dailyFlashDeal.service.platform} className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#064E3B] text-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                  <Sparkles className="w-2.5 h-2.5 text-[#FDBA74]" />
                  <span>Today&apos;s Pick</span>
                </span>
                <span className="text-[11px] font-semibold text-[#059669]">
                  {dailyFlashDeal.service.platform} · {dailyFlashDeal.service.subCategory}
                </span>
                {dailyFlashDeal.service.refillProtected && (
                  <span className="text-[10px] font-semibold text-[#5A6170]">· 30D Refill</span>
                )}
              </div>
              <div className="text-sm font-bold text-[#151922] truncate mt-0.5">
                {dailyFlashDeal.service.name}
              </div>
              <div className="text-[11px] text-[#5A6170] tabular-nums">
                {formatPer1kRate(dailyFlashDeal.service.effectiveSellPer1kPaise)}/1K ·{' '}
                {formatInr(dailyFlashDeal.service.per100Paise)} for 100 · {dailyFlashDeal.service.tag}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              onSelectPlatform(dailyFlashDeal.service.platform);
              onSelectService(dailyFlashDeal.service.id);
              setSelectedBucket('All');
              setPickerExpanded(false);
              if (quantity < dailyFlashDeal.service.minQty) {
                onQuantityChange(dailyFlashDeal.service.minQty);
              }
            }}
            className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
              activeService.id === dailyFlashDeal.service.id
                ? 'bg-[#ECFDF5] border border-[#059669]/35 text-[#064E3B]'
                : 'bg-[#059669] hover:bg-[#064E3B] text-white shadow-xs'
            }`}
          >
            {activeService.id === dailyFlashDeal.service.id ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Deal Selected</span>
              </>
            ) : (
              <>
                <Zap className="w-3.5 h-3.5" />
                <span>Select Deal</span>
              </>
            )}
          </button>
        </section>
      )}

      {orderSuccess && (
        <div className="rounded-2xl border border-[#059669]/30 bg-[#059669]/10 px-4 py-3 text-sm font-medium text-[#064E3B] flex items-center justify-between gap-3">
          <span>{orderSuccess}</span>
          <button
            type="button"
            onClick={() => setOrderSuccess(null)}
            aria-label="Dismiss success notice"
            className="p-1 rounded-lg hover:bg-[#059669]/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <form
        ref={orderFormRef}
        onSubmit={handleOpenReview}
        className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
      >
        {/* Left/Main Column: Step 1 (App & Service) + Step 2 (Link & Quantity) */}
        <div className="lg:col-span-8 space-y-5 min-w-0">
          {/* Step 1: Pick App & Exact Service */}
          <section ref={step1SectionRef} className="porcelain-card p-4 sm:p-5 space-y-4 scroll-mt-20">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center justify-center rounded-full bg-[#ECFDF5] border border-[#059669]/25 px-2.5 py-0.5 text-[11px] font-bold text-[#064E3B] shrink-0">
                  Step 1
                </span>
                <h2 className="text-sm font-semibold text-[#151922] truncate">
                  Pick App &amp; Exact Service
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPickerExpanded((v) => !v);
                  setFocusedStep(1);
                }}
                className="inline-flex items-center gap-1 min-h-[36px] px-2 text-xs font-semibold text-[#064E3B] hover:text-[#059669] active:scale-[0.98] transition-transform cursor-pointer shrink-0"
              >
                <span>{pickerExpanded ? 'Done' : 'Change Service'}</span>
                {pickerExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            </div>

            {/* Segmented Platform Pill Track */}
            <div className="rounded-full bg-[#F2F0EB] p-1 flex items-center gap-1 overflow-x-auto no-scrollbar">
              {availablePlatforms.map((platform) => {
                const isSelected = platform === selectedPlatform;
                const count = platformCounts[platform] ?? 0;
                return (
                  <button
                    key={platform}
                    type="button"
                    onClick={() => {
                      startFilterTransition(() => {
                        onSelectPlatform(platform);
                        setSelectedBucket('All');
                        setServiceSearch('');
                        setPickerExpanded(true);
                        setFocusedStep(1);
                        setAutoDetectedMsg(null);
                        const first = services.find((s) => s.platform === platform);
                        if (first) onSelectService(first.id);
                      });
                    }}
                    aria-pressed={isSelected}
                    className={`min-h-[40px] flex-1 min-w-[92px] px-3 py-1.5 rounded-full text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors transition-transform duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] cursor-pointer whitespace-nowrap ${
                      isSelected
                        ? 'bg-[#059669] text-white shadow-xs'
                        : 'text-[#5B6270] hover:text-[#151922]'
                    }`}
                  >
                    <PlatformGlyph platform={platform} className="w-3.5 h-3.5 shrink-0" />
                    <span>{platform}</span>
                    <span className="sr-only">({count} services)</span>
                  </button>
                );
              })}
            </div>

            <div className="border-t border-[#E5E1D8]/80 pt-3.5 space-y-3.5">
              {/* Separated Sub-Category Filter Chips */}
              {pickerChips.length > 2 && (
                <div
                  className="flex items-center gap-1.5 overflow-x-auto pb-0.5 -mx-0.5 px-0.5"
                  role="tablist"
                  aria-label="Filter services by sub-category"
                >
                  {pickerChips.map((chip) => {
                    const active = selectedBucket === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => {
                          startFilterTransition(() => {
                            setSelectedBucket(chip.id);
                            setPickerExpanded(true);
                            setFocusedStep(1);
                            if (chip.id !== 'All' && getPlatformPickerBucket(activeService) !== chip.id) {
                              const topInBucket = pickFirstOrderTopServices(
                                services,
                                selectedPlatform,
                                1,
                                chip.id,
                              )[0];
                              const firstInBucket =
                                topInBucket ||
                                platformServices.find(
                                  (s) => getPlatformPickerBucket(s) === chip.id,
                                );
                              if (firstInBucket) {
                                onSelectService(firstInBucket.id);
                                if (quantity < firstInBucket.minQty) {
                                  onQuantityChange(firstInBucket.minQty);
                                }
                              }
                            }
                          });
                        }}
                        className={`min-h-[38px] px-3 py-1 rounded-full text-xs font-semibold border transition-colors transition-transform duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-[#064E3B] text-white border-[#064E3B]'
                            : 'bg-[#F8F7F4] text-[#5A6170] border-[#E5E1D8] hover:border-[#059669]/50'
                        }`}
                      >
                        {chip.label} ({chip.count})
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Best for First Order Quick Picks (Strictly filtered to selected sub-category, 1 clean combined pill) */}
              {firstOrderPicks.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#5A6170]">
                    <span className="inline-flex items-center gap-1 text-[#064E3B]">
                      <Star className="w-3.5 h-3.5 text-[#EA580C] fill-[#EA580C] shrink-0" />
                      <span>
                        Best for First Order ·{' '}
                        {selectedBucket === 'All' ? selectedPlatform : selectedBucket}
                      </span>
                    </span>
                    <span className="hidden sm:inline text-[#8A919E]">Fast &amp; beginner-safe</span>
                  </div>
                  <div className="flex gap-2.5 overflow-x-auto pb-1 sm:grid sm:grid-cols-3 sm:overflow-visible sm:pb-0">
                    {firstOrderPicks.map((pick, idx) => {
                      const isPicked = pick.id === activeService.id;
                      const pickLinkType =
                        pick.linkType ??
                        deriveServiceLinkType(pick.platform, pick.subCategory, pick.name, pick.tag);
                      const pickMeta = getLinkTypeMeta(pickLinkType);
                      return (
                        <button
                          key={pick.id}
                          type="button"
                          onClick={() => {
                            onSelectService(pick.id);
                            if (quantity < pick.minQty) onQuantityChange(pick.minQty);
                            setPickerExpanded(false);
                            setFocusedStep(2);
                          }}
                          style={{ '--stagger-delay': `${idx * 45}ms` } as React.CSSProperties}
                          className={`animate-card-enter shrink-0 w-[230px] sm:w-auto min-h-[84px] text-left rounded-2xl border p-3.5 transition-colors transition-transform duration-[140ms] ease-out active:scale-[0.98] cursor-pointer flex flex-col justify-between gap-2 ${
                            isPicked
                              ? 'bg-[#ECFDF5] border-[#059669] ring-1 ring-[#059669]/25'
                              : 'bg-[#F8F7F4] border-[#E5E1D8] hover:border-[#059669]/50 hover:bg-white'
                          }`}
                        >
                          <div className="text-[13px] font-semibold text-[#151922] leading-snug line-clamp-1">
                            {formatServiceDisplayTitle(pick.platform, pick.name)}
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold tabular-nums whitespace-nowrap ${getLinkTypeBadgeClass(pickMeta.badgeTone)}`}
                            >
                              {pickMeta.badgeLabel} · {formatPer1kRate(pick.effectiveSellPer1kPaise)}/1K
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Decluttered Selected Service Summary Card (Generous breathing room + ONLY ONE combined pill badge) */}
              {!pickerExpanded ? (
                <button
                  type="button"
                  onClick={() => {
                    setPickerExpanded(true);
                    setFocusedStep(1);
                  }}
                  className="w-full text-left p-4 sm:p-5 rounded-2xl border bg-[rgba(236,253,245,0.80)] border-[#059669] ring-1 ring-[rgba(5,150,105,0.20)] transition-colors transition-transform duration-[140ms] ease-out active:scale-[0.98] cursor-pointer space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <span
                        className="mt-0.5 w-5 h-5 rounded-full border-2 border-[#059669] bg-[#059669] text-white flex items-center justify-center shrink-0"
                        aria-hidden="true"
                      >
                        <Check className="w-3 h-3 stroke-[3]" />
                      </span>
                      <div className="min-w-0 space-y-1">
                        <div className="text-[15px] sm:text-base font-semibold text-[#151922] leading-snug">
                          {formatServiceDisplayTitle(activeService.platform, activeService.name)}
                        </div>
                        <p className="text-xs text-[#5A6170] leading-snug truncate">
                          {activeService.tag} · {formatInr(activeService.per100Paise)} for 100 · #{activeService.id}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="pl-8 flex flex-wrap items-center justify-between gap-2 min-w-0">
                    <span
                      className={`inline-flex items-center max-w-full rounded-full border px-3 py-1 text-xs font-bold tabular-nums leading-snug ${getLinkTypeBadgeClass(activeLinkTypeMeta.badgeTone)}`}
                    >
                      {activeLinkTypeMeta.badgeLabel} · {formatPer1kRate(activeService.effectiveSellPer1kPaise)}/1K
                    </span>
                    <span className="text-xs font-semibold text-[#064E3B] whitespace-nowrap shrink-0">
                      Tap to switch
                    </span>
                  </div>
                </button>
              ) : (
                <div className="space-y-3">
                  {/* Inline Search Input */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#8A919E] absolute left-3.5 inset-y-0 my-auto pointer-events-none" />
                    <input
                      type="search"
                      aria-label={`Search ${selectedPlatform} services`}
                      value={serviceSearch}
                      onChange={(e) => setServiceSearch(e.target.value)}
                      placeholder={`Search ${selectedPlatform} packages by name or #ID...`}
                      className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] text-xs text-[#151922] placeholder:text-[#8A919E] focus:outline-none focus:border-[#059669] focus:bg-white"
                    />
                  </div>

                  {/* Bounded Porcelain Scroll Container with Decluttered Service Cards */}
                  {filteredPlatformServices.length === 0 ? (
                    <div className="rounded-2xl border border-[#E5E1D8] bg-[#F8F7F4] p-4 text-center text-xs text-[#5A6170]">
                      No {selectedPlatform} packages match &ldquo;{serviceSearch}&rdquo;.
                    </div>
                  ) : (
                    <div
                      ref={pickerScrollRef}
                      className="max-h-[320px] overflow-y-auto pr-1 space-y-2.5"
                      role="radiogroup"
                      aria-label="Choose curated service"
                    >
                      {visiblePickerServices.map((svc, idx) => (
                        <PickerServiceOptionCard
                          key={svc.id}
                          svc={svc}
                          idx={idx}
                          isSelected={svc.id === activeService.id}
                          onChoose={handleChoosePickerService}
                        />
                      ))}

                      {pickerHasMore && (
                        <div ref={pickerSentinelRef} className="pt-1 flex justify-center">
                          <button
                            type="button"
                            onClick={() => setPickerVisibleCount((prev) => prev + PICKER_PAGE_SIZE)}
                            className="min-h-[40px] px-4 rounded-xl bg-[#F8F7F4] hover:bg-[#ECFDF5] border border-[#E5E1D8] hover:border-[#059669]/40 text-xs font-semibold text-[#064E3B] active:scale-[0.98] cursor-pointer transition-colors transition-transform duration-[140ms] ease-out"
                          >
                            Show More ({filteredPlatformServices.length - pickerVisibleCount} remaining)
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* Step 2: Paste Link & Quantity */}
          <section ref={step2SectionRef} className="porcelain-card p-4 sm:p-5 space-y-4 scroll-mt-20">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center justify-center rounded-full bg-[#ECFDF5] border border-[#059669]/25 px-2.5 py-0.5 text-[11px] font-bold text-[#064E3B] shrink-0">
                  Step 2
                </span>
                <h2 className="text-sm font-semibold text-[#151922] truncate">
                  Paste Link &amp; Quantity
                </h2>
              </div>

              {/* Single Link | Mass Order Segmented Toggle */}
              <div
                className="inline-flex rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] p-1 self-start sm:self-auto"
                role="tablist"
                aria-label="Order input mode"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={orderMode === 'single'}
                  onClick={() => {
                    setOrderMode('single');
                    setOrderError(null);
                  }}
                  className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    orderMode === 'single'
                      ? 'bg-[#064E3B] text-white shadow-2xs'
                      : 'text-[#5A6170] hover:text-[#151922]'
                  }`}
                >
                  Single Link
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={orderMode === 'mass'}
                  onClick={() => {
                    setOrderMode('mass');
                    setDripFeed(false);
                    setOrderError(null);
                  }}
                  className={`min-h-[32px] px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                    orderMode === 'mass'
                      ? 'bg-[#064E3B] text-white shadow-2xs'
                      : 'text-[#5A6170] hover:text-[#151922]'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Mass Order (Up to 10)</span>
                </button>
              </div>
            </div>

            {orderMode === 'single' ? (
              <>
                {/* Saved Creator Profiles (1-Tap Link Picker) */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#5A6170]">
                      <Bookmark className="w-3.5 h-3.5 text-[#059669]" />
                      <span>Saved Creator Links</span>
                      <span className="text-[11px] font-normal text-[#8A919E] tabular-nums">
                        ({savedProfiles.length}/5)
                      </span>
                    </div>
                    {canQuickSaveCurrentLink && !saveProfileOpen && (
                      <button
                        type="button"
                        onClick={handleOpenSaveProfile}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[#059669]/25 text-[11px] font-semibold text-[#064E3B] cursor-pointer transition-colors"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Save current link</span>
                      </button>
                    )}
                  </div>

                  {savedProfiles.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {savedProfiles.map((prof) => {
                        const isActiveLink =
                          normalizeTargetLink(link).toLowerCase() === prof.url.toLowerCase();
                        return (
                          <div
                            key={prof.id}
                            className={`inline-flex items-center rounded-full border text-xs transition-colors max-w-full ${
                              isActiveLink
                                ? 'bg-[#ECFDF5] border-[#059669] text-[#064E3B]'
                                : 'bg-[#F8F7F4] border-[#E5E1D8] text-[#151922] hover:border-[#059669]/50'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleSelectSavedProfile(prof)}
                              className="pl-2.5 pr-1.5 py-1.5 inline-flex items-center gap-1.5 font-semibold cursor-pointer min-w-0"
                              title={prof.url}
                            >
                              {prof.platform && (
                                <PlatformGlyph platform={prof.platform} className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span className="truncate max-w-[140px]">{prof.label}</span>
                            </button>
                            <button
                              type="button"
                              disabled={deletingProfileId === prof.id}
                              onClick={() => void handleDeleteSavedProfile(prof.id)}
                              aria-label={`Remove saved link ${prof.label}`}
                              className="pr-2 pl-1 py-1.5 text-[#8A919E] hover:text-[#EA580C] cursor-pointer disabled:opacity-40"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#8A919E]">
                      Save up to 5 profiles or channels for 1-tap order reuse.
                    </p>
                  )}

                  {saveProfileOpen && (
                    <div className="rounded-2xl bg-[#F8F7F4] border border-[#059669]/30 p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <input
                        type="text"
                        aria-label="Label for saved link"
                        maxLength={40}
                        value={profileLabel}
                        onChange={(e) => setProfileLabel(e.target.value)}
                        placeholder="e.g. My Main IG or YouTube Channel"
                        className="flex-1 min-w-0 min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-[#E5E1D8] text-xs text-[#151922] focus:outline-none focus:border-[#059669]"
                      />
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={savingProfile}
                          onClick={() => void handleConfirmSaveProfile()}
                          className="min-h-[38px] px-3 rounded-xl bg-[#059669] hover:bg-[#064E3B] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                        >
                          {savingProfile ? 'Saving...' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSaveProfileOpen(false)}
                          className="min-h-[38px] px-2.5 rounded-xl border border-[#E5E1D8] bg-white text-xs font-semibold text-[#5A6170] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {profileFeedback && (
                    <p className="text-[11px] font-medium text-[#064E3B]">{profileFeedback}</p>
                  )}
                </div>

                {/* Smart Link Input with Exact Accepted Format Hint + Instant Match/Auto-Switch */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <label htmlFor="order-link-input" className="block text-xs font-semibold text-[#151922]">
                      Target {activeLinkTypeMeta.shortLabel} URL
                    </label>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${getLinkTypeBadgeClass(activeLinkTypeMeta.badgeTone)}`}
                    >
                      Accepts: {activeLinkTypeMeta.badgeLabel}
                    </span>
                  </div>

                  {/* Exact Accepted Format Hint directly above link input */}
                  <p className="text-[11px] text-[#5A6170] leading-snug bg-[#F8F7F4] border border-[#E5E1D8] rounded-xl px-3 py-2">
                    {activeLinkTypeMeta.acceptedFormatHint}
                  </p>

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <Link2
                        className="w-4 h-4 text-[#5B6270] absolute left-3.5 inset-y-0 my-auto pointer-events-none"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <input
                        ref={linkInputRef}
                        id="order-link-input"
                        type="text"
                        inputMode="url"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        value={link}
                        onFocus={() => setFocusedStep(2)}
                        onChange={(e) => {
                          setFocusedStep(2);
                          handleLinkInput(e.target.value);
                        }}
                        onPaste={handleLinkPasteEvent}
                        onBlur={handleLinkBlur}
                        placeholder={
                          allowUsernameHint
                            ? `Example: ${activeLinkTypeMeta.exampleUrl} or @username`
                            : `Example: ${activeLinkTypeMeta.exampleUrl}`
                        }
                        className={`w-full min-h-[46px] pl-10 pr-3.5 py-2.5 rounded-[14px] bg-[#F8F7F4] border text-sm text-[#151922] placeholder:text-[#8A919E] focus:outline-none focus:bg-white transition-colors ${
                          singleLinkValidation && !singleLinkValidation.ok
                            ? 'border-[#EA580C] focus:border-[#EA580C]'
                            : singleLinkValidation?.ok
                              ? 'border-[#059669] focus:border-[#059669]'
                              : 'border-[#E8E4DC] focus:border-[#059669]'
                        }`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFocusedStep(2);
                        void handlePasteLink();
                      }}
                      className="min-h-[46px] px-3.5 py-2.5 rounded-[14px] border border-[#E8E4DC] bg-white hover:bg-[#F8F7F4] active:scale-[0.98] text-xs font-semibold text-[#064E3B] flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap transition-transform"
                    >
                      <ClipboardPaste className="w-4 h-4" strokeWidth={1.75} />
                      <span>Paste</span>
                    </button>
                  </div>

                  {/* Instant Inline Green Match Check */}
                  {singleLinkValidation?.ok && (
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] border border-[#059669]/30 px-3 py-1 text-[11px] font-semibold text-[#064E3B]">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#059669] shrink-0" strokeWidth={1.75} />
                      <span>Link matches {activeLinkTypeMeta.badgeLabel}</span>
                    </div>
                  )}

                  {/* Coral Mismatch Alert + 1-Tap "Switch to Matching Service" Button */}
                  {singleLinkValidation && !singleLinkValidation.ok && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[#EA580C]/40 bg-[#FFF7ED] px-3.5 py-2.5 text-xs text-[#9A3412] space-y-2"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <AlertTriangle className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5" />
                        <span className="leading-snug">{singleLinkValidation.error}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {suggestedMatchForLink ? (
                          <button
                            type="button"
                            onClick={() => handleSwitchToMatchingService(suggestedMatchForLink)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 transition-colors"
                          >
                            <Zap className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Switch to Matching Service (
                              {formatServiceDisplayTitle(
                                suggestedMatchForLink.platform,
                                suggestedMatchForLink.name,
                              )}
                              )
                            </span>
                          </button>
                        ) : (
                          singleLinkValidation.detectedPlatform &&
                          singleLinkValidation.detectedPlatform !== activeService.platform &&
                          availablePlatforms.includes(singleLinkValidation.detectedPlatform) && (
                            <button
                              type="button"
                              onClick={() =>
                                handleQuickSwitchPlatform(singleLinkValidation.detectedPlatform!)
                              }
                              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold cursor-pointer transition-colors"
                            >
                              Switch to {singleLinkValidation.detectedPlatform}
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}

                  {/* Public-Account Guardrail Reminder Pill */}
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF7ED] border border-[#EA580C]/25 px-3 py-1 text-[11px] font-semibold text-[#C2410C] max-w-full">
                    <AlertTriangle className="w-3.5 h-3.5 text-[#EA580C] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span className="leading-snug">
                      Account must be Public — Private accounts auto-cancel &amp; refund automatically.
                    </span>
                  </div>

                  {autoDetectedMsg && (!singleLinkValidation || singleLinkValidation.ok) && (
                    <p className="text-xs font-medium text-[#059669] flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 shrink-0" />
                      <span>{autoDetectedMsg}</span>
                    </p>
                  )}
                  {showIgShareTip && (
                    <div className="rounded-xl border border-[#F59E0B]/40 bg-[#FFFBEB] px-3 py-2 text-xs text-[#92400E] flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                      <span>
                        Tip: Use the direct Reel/Post link (instagram.com/reel/...) for fastest delivery.
                      </span>
                    </div>
                  )}
                </div>
              </>
            ) : (
              /* Mass Order Multi-Link Textarea */
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="mass-order-links" className="text-xs font-semibold text-[#5A6170]">
                    Paste 2 to {MASS_ORDER_MAX_LINKS} Public Links (one per line)
                  </label>
                  <span
                    className={`text-xs font-semibold tabular-nums ${
                      massTooMany
                        ? 'text-[#EA580C]'
                        : parsedMassLinks.links.length >= MASS_ORDER_MIN_LINKS
                          ? 'text-[#059669]'
                          : 'text-[#5A6170]'
                    }`}
                  >
                    {parsedMassLinks.links.length}/{MASS_ORDER_MAX_LINKS} links ready
                  </span>
                </div>
                <textarea
                  id="mass-order-links"
                  rows={5}
                  value={massLinksRaw}
                  onChange={(e) => {
                    setMassLinksRaw(e.target.value);
                    setOrderError(null);
                    setOrderSuccess(null);
                  }}
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  placeholder={`https://www.instagram.com/reel/ABC123/\nhttps://www.instagram.com/reel/DEF456/\nhttps://www.instagram.com/reel/GHI789/`}
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F8F7F4] border border-[#E5E1D8] text-xs font-mono text-[#151922] placeholder:text-[#8A919E] focus:outline-none focus:border-[#059669] focus:bg-white transition-colors"
                />
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A6170]">
                  <span>
                    Tracking params are auto-cleaned · Each link receives{' '}
                    <strong className="text-[#151922]">{quantity.toLocaleString('en-IN')}</strong> units.
                  </span>
                  {parsedMassLinks.invalidLines.length > 0 && (
                    <span className="text-[#EA580C] font-semibold">
                      {parsedMassLinks.invalidLines.length} invalid line{parsedMassLinks.invalidLines.length > 1 ? 's' : ''} ignored
                    </span>
                  )}
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFF7ED] border border-[#EA580C]/25 px-3 py-1 text-[11px] font-semibold text-[#C2410C] max-w-full">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#EA580C] shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="leading-snug">
                    Account must be Public — Private accounts auto-cancel &amp; refund automatically.
                  </span>
                </div>
                {massLinkValidation && (
                  <div
                    role="alert"
                    className="rounded-xl border border-[#EA580C]/40 bg-[#FFF7ED] px-3 py-2.5 text-xs text-[#9A3412] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5" />
                      <span>
                        Line {massLinkValidation.lineNumber}: {massLinkValidation.error}
                      </span>
                    </div>
                    {massLinkValidation.detectedPlatform &&
                      massLinkValidation.detectedPlatform !== activeService.platform &&
                      availablePlatforms.includes(massLinkValidation.detectedPlatform) && (
                        <button
                          type="button"
                          onClick={() =>
                            handleQuickSwitchPlatform(massLinkValidation.detectedPlatform!)
                          }
                          className="px-2.5 py-1 rounded-lg bg-[#EA580C] hover:bg-[#C2410C] text-white text-[11px] font-semibold cursor-pointer shrink-0 transition-colors"
                        >
                          Switch to {massLinkValidation.detectedPlatform}
                        </button>
                      )}
                  </div>
                )}
              </div>
            )}

            {/* Quantity Presets + Free Numeric Input + 1-Tap Max Service / Max My Wallet + Emerald Slider */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="order-qty-input" className="text-xs font-semibold text-[#151922]">
                    {orderMode === 'mass' ? 'Quantity per Link' : 'Quantity'}
                  </label>
                  <span className="rounded-full px-2.5 py-0.5 text-[10px] font-bold border whitespace-nowrap bg-[#ECFDF5]/60 border-[#059669]/25 text-[#064E3B]">
                    5% Cashback into Vault · Up to 15% Auto-OFF
                  </span>
                </div>
                <span className="text-xs font-semibold text-[#064E3B] tabular-nums">
                  Min: {activeService.minQty.toLocaleString('en-IN')} · Max:{' '}
                  {activeService.maxQty.toLocaleString('en-IN')}
                </span>
              </div>

              {/* Smart Dynamic 1-Tap Quantity Presets */}
              <div
                className={`grid gap-2 ${
                  dynamicQtyPresets.length === 1
                    ? 'grid-cols-1'
                    : dynamicQtyPresets.length === 2
                      ? 'grid-cols-2'
                      : dynamicQtyPresets.length === 3
                        ? 'grid-cols-3'
                        : 'grid-cols-4'
                }`}
              >
                {dynamicQtyPresets.map((preset) => {
                  const active = !isQtyEmpty && quantity === preset;
                  const chipLabel =
                    preset === activeService.minQty && preset < 1000
                      ? `Min (${preset.toLocaleString('en-IN')})`
                      : formatCompactQtyLabel(preset);
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => applyQuantity(preset)}
                      className={`min-h-[44px] px-2 rounded-xl text-xs font-bold tabular-nums border active:scale-[0.98] transition-colors transition-transform duration-[140ms] ease-out cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#059669] text-white border-[#059669] shadow-2xs'
                          : 'bg-[#F8F7F4] text-[#151922] border-[#E5E1D8] hover:border-[#059669]/50'
                      }`}
                    >
                      {chipLabel}
                    </button>
                  );
                })}
              </div>

              {/* Custom Quantity Input + Live Slider */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
                <div className="flex items-center gap-2.5 flex-1 min-w-0">
                  <input
                    id="order-qty-input"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    aria-invalid={isQtyBelowMin || isQtyAboveMax}
                    value={qtyInputText}
                    onChange={(e) => {
                      const digitsOnly = e.target.value.replace(/[^0-9]/g, '').slice(0, 10);
                      setQtyInputText(digitsOnly);
                      setOrderError(null);
                      if (digitsOnly.length > 0) {
                        const parsed = Number.parseInt(digitsOnly, 10);
                        if (Number.isFinite(parsed)) {
                          lastSyncedQtyRef.current = parsed;
                          onQuantityChange(parsed);
                        }
                      }
                    }}
                    placeholder={activeService.minQty.toLocaleString('en-IN')}
                    className={`w-36 sm:w-44 shrink-0 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F8F7F4] border text-sm font-semibold tabular-nums text-[#151922] focus:outline-none focus:bg-white transition-colors ${
                      isQtyBelowMin || isQtyAboveMax
                        ? 'border-[#EA580C] focus:border-[#EA580C]'
                        : 'border-[#E5E1D8] focus:border-[#059669]'
                    }`}
                  />
                  <input
                    type="range"
                    aria-label="Quantity slider"
                    min={activeService.minQty}
                    max={sliderMax}
                    step={sliderStep}
                    value={Math.min(sliderMax, Math.max(activeService.minQty, quantity || activeService.minQty))}
                    onChange={(e) => applyQuantity(Number(e.target.value))}
                    className="emerald-slider flex-1 min-w-0 cursor-pointer"
                  />
                </div>
              </div>

              {/* 1-Tap Porcelain Big-Order Helper Buttons: Max Service & Max My Wallet */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => applyQuantity(activeService.maxQty)}
                  title={`Fill service maximum: ${activeService.maxQty.toLocaleString('en-IN')}`}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-colors transition-transform duration-[140ms] ease-out cursor-pointer tabular-nums min-w-0 ${
                    !isQtyEmpty && quantity === activeService.maxQty
                      ? 'bg-[#064E3B] text-white border-[#064E3B] shadow-2xs'
                      : 'bg-white hover:bg-[#ECFDF5]/80 text-[#064E3B] border-[#E5E1D8] hover:border-[#059669]/45'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    Max Service ({formatCompactQtyLabel(activeService.maxQty)})
                  </span>
                </button>

                <button
                  type="button"
                  disabled={maxAffordableQty === null}
                  onClick={() => {
                    if (maxAffordableQty !== null) {
                      applyQuantity(maxAffordableQty);
                    }
                  }}
                  title={
                    maxAffordableQty !== null
                      ? `Fill highest quantity affordable with your wallet (${maxAffordableQty.toLocaleString('en-IN')})`
                      : walletTooLowForMinTooltip
                  }
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors transition-transform duration-[140ms] ease-out tabular-nums min-w-0 ${
                    maxAffordableQty === null
                      ? 'bg-[#F8F7F4] text-[#8A919E] border-[#E5E1D8] opacity-70 cursor-not-allowed'
                      : !isQtyEmpty && quantity === maxAffordableQty
                        ? 'bg-[#059669] text-white border-[#059669] shadow-2xs cursor-pointer active:scale-[0.98]'
                        : 'bg-[#ECFDF5]/70 hover:bg-[#ECFDF5] text-[#064E3B] border-[#059669]/30 cursor-pointer active:scale-[0.98]'
                  }`}
                >
                  <Wallet className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {maxAffordableQty !== null
                      ? `Max My Wallet (${formatCompactQtyLabel(maxAffordableQty)})`
                      : 'Max My Wallet'}
                  </span>
                </button>
              </div>

              {/* Instant Inline Quantity Guard + 1-Tap Set to Min / Set to Max Fix Chip */}
              {(isQtyBelowMin || isQtyAboveMax) && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#EA580C]/35 bg-[#FFF7ED] px-3 py-2 text-xs text-[#9A3412] flex flex-wrap items-center justify-between gap-2"
                >
                  <span className="font-medium tabular-nums">
                    {isQtyBelowMin
                      ? `Minimum for this service is ${activeService.minQty.toLocaleString('en-IN')}.`
                      : `Maximum for this service is ${activeService.maxQty.toLocaleString('en-IN')}.`}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      applyQuantity(isQtyBelowMin ? activeService.minQty : activeService.maxQty)
                    }
                    className="min-h-[34px] px-3 py-1 rounded-full bg-[#EA580C] hover:bg-[#C2410C] active:scale-[0.98] text-white text-xs font-bold tabular-nums cursor-pointer transition-colors transition-transform duration-[140ms] ease-out whitespace-nowrap shrink-0"
                  >
                    {isQtyBelowMin
                      ? `Set to Min (${formatCompactQtyLabel(activeService.minQty)})`
                      : `Set to Max (${formatCompactQtyLabel(activeService.maxQty)})`}
                  </button>
                </div>
              )}
            </div>

            {/* Gradual Natural Delivery (Drip-Feed) Toggle (Single Link mode only) */}
            {orderMode === 'single' && (
              <div className="pt-3 border-t border-[#E5E1D8]/80 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#151922] flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-[#059669] shrink-0" />
                      <span>Gradual Natural Delivery (Drip-Feed)</span>
                    </div>
                    <p className="text-xs text-[#5A6170] mt-0.5">
                      Spread delivery across 2–10 scheduled waves for organic pacing.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={dripFeed}
                    aria-label="Toggle Gradual Natural Delivery Drip-Feed"
                    onClick={() => setDripFeed((v) => !v)}
                    className={`w-12 h-7 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
                      dripFeed ? 'bg-[#059669]' : 'bg-[#D6D1C6]'
                    }`}
                  >
                    <span
                      className={`block w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${
                        dripFeed ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {dripFeed && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div>
                      <label htmlFor="drip-runs" className="block text-xs font-semibold text-[#5A6170] mb-1">
                        Number of Runs ({runs} waves)
                      </label>
                      <input
                        id="drip-runs"
                        type="range"
                        min={2}
                        max={10}
                        value={runs}
                        onChange={(e) => setRuns(Number(e.target.value))}
                        className="emerald-slider w-full cursor-pointer"
                      />
                    </div>
                    <div>
                      <label htmlFor="drip-interval" className="block text-xs font-semibold text-[#5A6170] mb-1">
                        Interval Between Runs (mins)
                      </label>
                      <input
                        id="drip-interval"
                        type="number"
                        min={15}
                        max={1440}
                        value={intervalMinutes}
                        onChange={(e) =>
                          setIntervalMinutes(Math.max(15, Math.min(1440, Number(e.target.value) || 60)))
                        }
                        className="w-full min-h-[40px] px-3 py-2 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] text-sm font-semibold tabular-nums text-[#151922]"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Right/Summary Column: Step 3 (Price & Live Verification Check) -> Step 4 (Place Order) */}
        <aside ref={step3SectionRef} className="lg:col-span-4 lg:sticky lg:top-20 space-y-4 min-w-0 scroll-mt-20">
          <div className="porcelain-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-flex items-center justify-center rounded-full bg-[#ECFDF5] border border-[#059669]/25 px-2 py-0.5 text-[10px] font-bold text-[#064E3B] shrink-0">
                  Step 3
                </span>
                <span className="text-xs font-semibold text-[#151922] truncate">
                  {orderMode === 'mass' ? 'Mass Price & Live Check' : 'Price & Live Check'}
                </span>
              </div>
              {pricing.combinedDiscountPct > 0 && (
                <span className="rounded-full bg-[#ECFDF5] border border-[#059669]/25 px-2.5 py-0.5 text-[11px] font-bold text-[#064E3B] whitespace-nowrap">
                  {pricing.combinedDiscountPct}% OFF SAVED
                </span>
              )}
            </div>

            <div className="flex items-baseline justify-between gap-2 pb-3 border-b border-[#E5E1D8]">
              <div className="text-sm text-[#5A6170]">
                {orderMode === 'mass'
                  ? `${effectiveLinkCount} link${effectiveLinkCount === 1 ? '' : 's'} × ${quantity.toLocaleString('en-IN')}`
                  : `${quantity.toLocaleString('en-IN')} units`}
              </div>
              <div className="flex items-baseline gap-2">
                {(totalDiscountPaise > 0 || totalVaultRedeemedPaise > 0) && (
                  <span className="text-sm text-[#8A919E] line-through tabular-nums">
                    {formatInr(totalBasePaise)}
                  </span>
                )}
                <span className="font-display text-3xl font-bold text-[#064E3B] tabular-nums">
                  {formatInr(totalPayablePaise)}
                </span>
              </div>
            </div>

            {/* Quiet, Non-Pushy Inline GOD ULTRA Savings Note (shown only when savings >= ₹2) */}
            {ultraSavingsPaise >= 200 && membershipStatus.tier !== 'ultra' && (
              <button
                type="button"
                onClick={onOpenRewards}
                className="w-full text-left text-xs font-semibold text-[#064E3B] hover:text-[#059669] flex items-center justify-between gap-2 py-0.5 cursor-pointer"
              >
                <span className="tabular-nums">
                  Save {formatInr(ultraSavingsPaise, false)} on this order with GOD ULTRA
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#059669] shrink-0" />
              </button>
            )}

            <dl className="space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#5A6170]">Selected package</dt>
                <dd className="font-semibold text-[#151922] text-right truncate max-w-[62%]">
                  {formatServiceDisplayTitle(activeService.platform, activeService.name)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#5A6170]">Rate per 1,000</dt>
                <dd className="font-semibold text-[#151922] tabular-nums">
                  {formatPer1kRate(pricing.sellPer1kPaise)} / 1K
                </dd>
              </div>
              {totalDiscountPaise > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[#064E3B] font-medium truncate">
                    {discountSourceLabel}
                  </dt>
                  <dd className="font-semibold text-[#059669] tabular-nums shrink-0">
                    −{formatInr(totalDiscountPaise)}
                  </dd>
                </div>
              )}
              {totalVaultRedeemedPaise > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[#064E3B] font-medium inline-flex items-center gap-1">
                    <Lock className="w-3 h-3 text-[#059669] shrink-0" />
                    <span>Cashback Vault Auto-Applied</span>
                  </dt>
                  <dd className="font-semibold text-[#059669] tabular-nums shrink-0">
                    −{formatInr(totalVaultRedeemedPaise)}
                  </dd>
                </div>
              )}
              {totalVaultEarnedPaise > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[#5A6170]">5% Cashback into Vault</dt>
                  <dd className="font-semibold text-[#059669] tabular-nums shrink-0">
                    +{formatInr(totalVaultEarnedPaise)}
                  </dd>
                </div>
              )}
              {membershipStatus.active && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[#5B6270]">Dispatch Priority</dt>
                  <dd
                    className={`font-semibold shrink-0 ${
                      membershipStatus.tier === 'ultra' ? 'text-[#C2410C]' : 'text-[#059669]'
                    }`}
                  >
                    {stripEmoji(membershipStatus.speedBadge ?? '')}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#5A6170]">Wallet balance</dt>
                <dd
                  className={`font-semibold tabular-nums ${
                    user.walletBalancePaise < totalPayablePaise
                      ? 'text-[#EA580C]'
                      : 'text-[#059669]'
                  }`}
                >
                  {formatInr(user.walletBalancePaise)}
                </dd>
              </div>
            </dl>

            {orderError && !confirmOpen && (
              <div
                role="alert"
                className="rounded-2xl border border-[#EA580C]/30 bg-[#EA580C]/8 px-3.5 py-2.5 text-xs text-[#9A3412]"
              >
                {orderError}
              </div>
            )}

            {/* 30-Day Rolling Micro-Spend Ladder Progress Bar right above CTA */}
            <div className="rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] px-3 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-[#064E3B] inline-flex items-center gap-1 min-w-0">
                  <Crown className="w-3.5 h-3.5 text-[#059669] shrink-0" />
                  <span className="truncate">
                    {membershipBeatsLadder
                      ? godCrownRemainingPaise > 0
                        ? `${membershipStatus.name} Active (${membershipStatus.discountPct}% OFF) · ${formatInr(godCrownRemainingPaise, false)} to GOD Crown (15%)`
                        : `${membershipStatus.name} + GOD Crown Ready (15% OFF)`
                      : spendLadder.nextTier
                        ? `${formatInr(spendLadder.remainingPaise, false)} more to unlock ${spendLadder.nextTier} (${spendLadder.nextTierDiscountPct}% OFF) · 30d tier`
                        : `GOD Crown Active · 15% OFF all orders (30-day tier)`}
                  </span>
                </span>
                <span className="font-bold text-[#059669] tabular-nums shrink-0">
                  {membershipBeatsLadder ? `${godCrownProgressPct}%` : `${spendLadder.progressPct}%`}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#E5E1D8] overflow-hidden">
                <div
                  className="h-full w-full rounded-full bg-[#059669] origin-left transition-transform duration-300 ease-out"
                  style={{
                    transform: `scaleX(${Math.max(0.04, Math.min(1, (membershipBeatsLadder ? godCrownProgressPct : spendLadder.progressPct) / 100))})`,
                  }}
                />
              </div>
            </div>

            <button
              type="submit"
              className="btn-shimmer w-full min-h-[48px] px-5 py-3 rounded-[14px] bg-[#059669] hover:bg-[#047857] active:scale-[0.98] text-white font-semibold text-[15px] flex items-center justify-center gap-2 shadow-sm transition-colors transition-transform duration-[140ms] ease-out cursor-pointer tabular-nums"
            >
              <span>
                {orderMode === 'mass'
                  ? `Review ${parsedMassLinks.links.length || 0} Orders · ${formatInr(totalPayablePaise)}`
                  : `Review Order · ${formatInr(totalPayablePaise)}`}
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            </button>

            {user.walletBalancePaise < totalPayablePaise && (
              <button
                type="button"
                onClick={onOpenAddFunds}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-[14px] border border-[#059669]/35 bg-[#ECFDF5] hover:bg-[#D1FAE5] active:scale-[0.98] text-[#064E3B] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors transition-transform duration-[140ms] ease-out cursor-pointer"
              >
                <Wallet className="w-4 h-4" strokeWidth={1.75} />
                <span>Add Funds via 0%-Fee UPI (Min ₹29)</span>
              </button>
            )}

            <div className="flex items-center justify-center gap-2 text-[11px] text-[#5B6270] pt-1">
              <ShieldCheck className="w-3.5 h-3.5 text-[#059669] shrink-0" strokeWidth={1.75} />
              <span>4-point live link check before debit · Instant auto-refund</span>
            </div>
          </div>
        </aside>
      </form>

      {/* Single / Mass Order 3-Phase Modal: Review -> Live 4-Step Verification -> Celebratory "Order Confirmed!" */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#151922]/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-order-title"
        >
          <div className="porcelain-card relative overflow-hidden w-full max-w-md p-5 sm:p-6 bg-white space-y-4">
            {confirmPhase === 'confirmed' && confirmedReceipt ? (
              <div className="relative text-center space-y-4 py-1 animate-confirm-pop">
                {/* Subtle Daylight Emerald/Coral Confetti Burst */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 -top-2 h-44 overflow-hidden"
                >
                  {CELEBRATION_CONFETTI.map((piece, idx) => (
                    <span
                      key={idx}
                      className="animate-confetti absolute top-0 w-2 h-2.5 rounded-xs"
                      style={
                        {
                          left: piece.left,
                          backgroundColor: piece.color,
                          '--drift-x': piece.drift,
                          '--fall-dur': piece.dur,
                          '--fall-delay': piece.delay,
                        } as React.CSSProperties
                      }
                    />
                  ))}
                </div>

                {/* Animated Emerald Checkmark Ring */}
                <div className="mx-auto w-20 h-20 rounded-full bg-[#ECFDF5] border border-[#059669]/25 flex items-center justify-center shadow-sm">
                  <svg
                    viewBox="0 0 72 72"
                    className="w-16 h-16"
                    aria-hidden="true"
                  >
                    <circle
                      cx="36"
                      cy="36"
                      r="32"
                      fill="none"
                      stroke="#D1FAE5"
                      strokeWidth="4"
                    />
                    <circle
                      cx="36"
                      cy="36"
                      r="32"
                      fill="none"
                      stroke="#059669"
                      strokeWidth="4"
                      strokeLinecap="round"
                      transform="rotate(-90 36 36)"
                      className="animate-check-ring"
                    />
                    <path
                      d="M23 36.5 L32 45.5 L49.5 27.5"
                      fill="none"
                      stroke="#064E3B"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="animate-check-stroke"
                    />
                  </svg>
                </div>

                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] border border-[#059669]/30 px-2.5 py-0.5 text-[11px] font-bold text-[#064E3B]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#059669]" />
                    <span>All 4 Pre-Checks Passed</span>
                  </span>
                  <h3
                    id="confirm-order-title"
                    className="font-display text-2xl font-bold text-[#151922] tracking-tight"
                  >
                    Order Confirmed!
                  </h3>
                  <p className="text-xs text-[#5A6170]">
                    {confirmedReceipt.orderCount > 1
                      ? `${confirmedReceipt.orderCount} live orders dispatched to instant fulfillment.`
                      : 'Your order is live in the instant fulfillment queue.'}
                  </p>
                </div>

                <div className="rounded-2xl bg-[#F8F7F4] border border-[#E5E1D8] p-4 space-y-2 text-xs text-left">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#5A6170]">Order ID</span>
                    <span className="font-mono font-bold text-[#064E3B]">
                      #{confirmedReceipt.orderCode}
                      {confirmedReceipt.orderCount > 1
                        ? ` (+${confirmedReceipt.orderCount - 1} more)`
                        : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#5A6170]">Package</span>
                    <span className="font-semibold text-[#151922] text-right truncate max-w-[62%]">
                      {confirmedReceipt.serviceTitle}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#5A6170]">Live ETA</span>
                    <span className="font-semibold text-[#059669] inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      <span>{confirmedReceipt.etaLabel}</span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E5E1D8]">
                    <span className="font-semibold text-[#151922]">Paid from Wallet</span>
                    <span className="font-display text-base font-bold text-[#064E3B] tabular-nums">
                      {formatInr(confirmedReceipt.chargedPaise)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmOpen(false);
                      setConfirmPhase('review');
                      setConfirmedReceipt(null);
                      onGoToOrders();
                    }}
                    className="min-h-[46px] rounded-2xl bg-[#059669] hover:bg-[#064E3B] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer"
                  >
                    <span>Track Live Order</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseConfirmModal}
                    className="min-h-[46px] rounded-2xl border border-[#E5E1D8] bg-white hover:bg-[#F8F7F4] text-sm font-semibold text-[#151922] cursor-pointer"
                  >
                    Place Another
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="liquid-glass -mx-5 sm:-mx-6 -mt-5 sm:-mt-6 px-5 sm:px-6 py-4 rounded-t-[20px] flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex items-center justify-center rounded-full bg-[#ECFDF5] border border-[#059669]/25 px-2 py-0.5 text-[10px] font-bold text-[#064E3B] shrink-0">
                      Step 4
                    </span>
                    <h3 id="confirm-order-title" className="font-display text-xl font-semibold text-[#151922] truncate">
                      {confirmPhase === 'verifying'
                        ? 'Verifying Your Order...'
                        : confirmPhase === 'submitting'
                          ? 'Dispatching Live Order...'
                          : confirmPhase === 'failed'
                            ? 'Order Check Needs Attention'
                            : orderMode === 'mass'
                              ? `Confirm ${parsedMassLinks.links.length} Mass Orders`
                              : 'Confirm & Place Order'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleCloseConfirmModal}
                    aria-label="Close confirmation modal"
                    className="p-2 rounded-full hover:bg-[#F5F4F0] text-[#5B6270] cursor-pointer disabled:opacity-40"
                  >
                    <X className="w-5 h-5" strokeWidth={1.75} />
                  </button>
                </div>

                {/* Live 4-Step Verification Checklist (shown during verifying, submitting, or failure) */}
                {(confirmPhase === 'verifying' ||
                  confirmPhase === 'submitting' ||
                  confirmPhase === 'failed') && (
                  <div className="rounded-2xl bg-[#F8F7F4] border border-[#E5E1D8] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#5A6170]">
                      <span>Live Pre-Order Safety Checks</span>
                      <span className="text-[#064E3B]">Zero debit until passed</span>
                    </div>
                    <ul className="space-y-2">
                      {VERIFY_STEP_TEMPLATES.map((tpl) => {
                        const resultStep = verifySteps.find((s) => s.id === tpl.id);
                        const failedPrior = verifySteps.some((s) => s.status === 'failed');
                        const isPassed = resultStep?.status === 'passed';
                        const isFailed = resultStep?.status === 'failed';
                        const isRunning =
                          !resultStep &&
                          !failedPrior &&
                          (confirmPhase === 'verifying' || confirmPhase === 'submitting');

                        return (
                          <li
                            key={tpl.id}
                            className={`rounded-xl px-3 py-2 border text-xs flex items-start gap-2.5 transition-colors ${
                              isFailed
                                ? 'bg-[#FFF7ED] border-[#EA580C]/45 text-[#9A3412]'
                                : isPassed
                                  ? 'bg-[#ECFDF5]/80 border-[#059669]/30 text-[#064E3B]'
                                  : 'bg-white border-[#E5E1D8] text-[#5A6170]'
                            }`}
                          >
                            <span className="mt-0.5 shrink-0">
                              {isPassed ? (
                                <span className="w-4 h-4 rounded-full bg-[#059669] text-white flex items-center justify-center">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </span>
                              ) : isFailed ? (
                                <AlertTriangle className="w-4 h-4 text-[#EA580C]" />
                              ) : isRunning ? (
                                <Loader2 className="w-4 h-4 text-[#059669] animate-spin" />
                              ) : (
                                <span className="block w-4 h-4 rounded-full border-2 border-[#D6D1C6]" />
                              )}
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold leading-snug">{tpl.label}</div>
                              {resultStep?.detail && (
                                <div className="text-[11px] mt-0.5 leading-snug opacity-90">
                                  {resultStep.detail}
                                </div>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {/* Order Summary Box (shown during Review phase) */}
                {confirmPhase === 'review' && (
                  <div className="rounded-2xl bg-[#F8F7F4] border border-[#E5E1D8] p-4 space-y-2 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-[#5A6170]">Package</span>
                      <span className="font-semibold text-[#151922] text-right">
                        {formatServiceDisplayTitle(activeService.platform, activeService.name)}
                      </span>
                    </div>

                    {orderMode === 'mass' ? (
                      <div className="space-y-1">
                        <div className="flex justify-between gap-2">
                          <span className="text-[#5A6170]">Target Links</span>
                          <span className="font-semibold text-[#064E3B] tabular-nums">
                            {parsedMassLinks.links.length} clean links
                          </span>
                        </div>
                        <div className="max-h-[110px] overflow-y-auto rounded-xl bg-white border border-[#E5E1D8] p-2 space-y-1">
                          {parsedMassLinks.links.map((u: string, idx: number) => (
                            <div key={`${u}-${idx}`} className="font-mono text-[10px] text-[#151922] truncate">
                              {idx + 1}. {u}
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="flex justify-between gap-2">
                        <span className="text-[#5A6170]">Target Link</span>
                        <span className="font-mono text-[11px] text-[#151922] truncate max-w-[200px]">
                          {link}
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between gap-2">
                      <span className="text-[#5A6170]">
                        {orderMode === 'mass' ? 'Quantity per Link' : 'Quantity'}
                      </span>
                      <span className="font-semibold text-[#151922] tabular-nums">
                        {quantity.toLocaleString('en-IN')}
                        {orderMode === 'single' && dripFeed ? ` (${runs} runs × ${intervalMinutes}m)` : ''}
                      </span>
                    </div>

                    {totalDiscountPaise > 0 && (
                      <div className="flex justify-between gap-2">
                        <span className="text-[#064E3B]">{discountSourceLabel}</span>
                        <span className="font-semibold text-[#059669] tabular-nums">
                          −{formatInr(totalDiscountPaise)}
                        </span>
                      </div>
                    )}

                    {totalVaultRedeemedPaise > 0 && (
                      <div className="flex justify-between gap-2">
                        <span className="text-[#064E3B]">Cashback Vault Applied</span>
                        <span className="font-semibold text-[#059669] tabular-nums">
                          −{formatInr(totalVaultRedeemedPaise)}
                        </span>
                      </div>
                    )}

                    {membershipStatus.active && (
                      <div className="flex justify-between gap-2">
                        <span className="text-[#5B6270]">Priority Dispatch</span>
                        <span className="font-semibold text-[#064E3B]">
                          {stripEmoji(membershipStatus.speedBadge ?? '')}
                        </span>
                      </div>
                    )}

                    <div className="flex justify-between gap-2 pt-2 border-t border-[#E5E1D8] text-sm">
                      <span className="font-semibold text-[#151922]">Total Payable</span>
                      <span className="font-display font-bold text-[#064E3B] tabular-nums">
                        {formatInr(totalPayablePaise)}
                      </span>
                    </div>

                    {totalVaultEarnedPaise > 0 && (
                      <div className="flex justify-between gap-2 text-[11px] text-[#059669] font-semibold">
                        <span>5% Cashback earned into Vault</span>
                        <span className="tabular-nums">+{formatInr(totalVaultEarnedPaise)}</span>
                      </div>
                    )}
                  </div>
                )}

                {orderError && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-[#EA580C]/35 bg-[#FFF7ED] px-4 py-3 text-xs text-[#9A3412] space-y-2"
                  >
                    <p className="font-medium leading-snug">{orderError}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {needsFunds && (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmOpen(false);
                            setConfirmPhase('review');
                            onOpenAddFunds();
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#059669] hover:bg-[#064E3B] text-white font-semibold cursor-pointer"
                        >
                          <Wallet className="w-3.5 h-3.5" />
                          <span>Open 0%-Fee UPI Add Funds</span>
                        </button>
                      )}
                      {verifySuggestedService ? (
                        <button
                          type="button"
                          onClick={() => handleSwitchToMatchingService(verifySuggestedService)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white font-semibold cursor-pointer"
                        >
                          <Zap className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Switch to{' '}
                            {formatServiceDisplayTitle(
                              verifySuggestedService.platform,
                              verifySuggestedService.name,
                            )}
                          </span>
                        </button>
                      ) : (
                        verifyDetectedPlatform &&
                        verifyDetectedPlatform !== activeService.platform &&
                        availablePlatforms.includes(verifyDetectedPlatform) && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmOpen(false);
                              setConfirmPhase('review');
                              handleQuickSwitchPlatform(verifyDetectedPlatform);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white font-semibold cursor-pointer"
                          >
                            <span>Switch to {verifyDetectedPlatform}</span>
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}

                {confirmPhase === 'failed' ? (
                  <div className="grid grid-cols-1 gap-2.5">
                    <button
                      type="button"
                      onClick={handleCloseConfirmModal}
                      className="min-h-[46px] rounded-2xl bg-[#151922] hover:bg-[#064E3B] text-white text-sm font-semibold transition-colors cursor-pointer"
                    >
                      Fix Order
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleCloseConfirmModal}
                      className="min-h-[46px] rounded-2xl border border-[#E5E1D8] bg-white hover:bg-[#F8F7F4] text-sm font-semibold text-[#5A6170] cursor-pointer disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={handleConfirmOrder}
                      className="min-h-[46px] rounded-2xl bg-[#059669] hover:bg-[#064E3B] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-70"
                    >
                      {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                      <span>
                        {confirmPhase === 'verifying'
                          ? 'Checking...'
                          : confirmPhase === 'submitting'
                            ? 'Confirming...'
                            : orderMode === 'mass'
                              ? `Confirm ${parsedMassLinks.links.length} Orders`
                              : 'Confirm Order'}
                      </span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

    </div>
  );
});

PlaceOrderView.displayName = 'PlaceOrderView';
