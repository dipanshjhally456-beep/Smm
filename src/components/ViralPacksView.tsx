import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Clapperboard,
  ClipboardPaste,
  Heart,
  Link2,
  Loader2,
  PlaySquare,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import {
  CREATOR_BUNDLES,
  calculatePackPricing,
  calculateSpendLadder,
  formatInr,
  getEffectiveMembershipStatus,
  getLinkTypeMeta,
  normalizeTargetLink,
  validateOrderLinkForPlatform,
  type CreatorBundle,
  type Platform,
} from '../shared/catalog';
import type {
  OrderItem,
  PreOrderVerifyResult,
  ServiceCatalogItem,
  UserProfile,
} from '../lib/types';
import { ServicesCatalogView } from './ServicesCatalogView';

interface ViralPacksViewProps {
  user: UserProfile;
  services: ServiceCatalogItem[];
  favorites: number[];
  loading?: boolean;
  onToggleFavorite: (serviceId: number) => void;
  onSelectForOrder: (service: ServiceCatalogItem) => void;
  onOpenWallet: () => void;
  onGoToOrders: () => void;
  onVerifyBundle: (
    bundleId: CreatorBundle['id'],
    link: string,
  ) => Promise<PreOrderVerifyResult>;
  onPlaceBundle: (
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
}

type PackPlatformFilter = 'All' | 'Instagram' | 'YouTube' | 'Facebook';

function createClientIdempotencyKey(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID()}`;
    }
  } catch {
    // fallback
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

function renderLegIcon(label: string) {
  const lower = label.toLowerCase();
  if (lower.includes('like')) {
    return <Heart className="w-4 h-4 text-[#5B6270] shrink-0" strokeWidth={1.75} />;
  }
  if (lower.includes('follower') || lower.includes('subscriber')) {
    return <Users className="w-4 h-4 text-[#5B6270] shrink-0" strokeWidth={1.75} />;
  }
  if (lower.includes('short') || lower.includes('youtube')) {
    return <PlaySquare className="w-4 h-4 text-[#5B6270] shrink-0" strokeWidth={1.75} />;
  }
  return <Clapperboard className="w-4 h-4 text-[#5B6270] shrink-0" strokeWidth={1.75} />;
}

/**
 * Screen 3 — Viral Packs (`Packs` Tab)
 * - Layer 2 Floating Liquid Glass Platform Filter Pill
 * - Layer 1 Opaque #FFFFFF Pack Cards (1.5px solid #059669 featured Mega Viral Pack)
 * - Real dynamic pricing bound strictly to verified active services + +35% profit floor
 * - Expandable All Curated Services catalog below for full 842+ service access
 * - ZERO emojis anywhere
 */
export const ViralPacksView: React.FC<ViralPacksViewProps> = ({
  user,
  services,
  favorites,
  loading = false,
  onToggleFavorite,
  onSelectForOrder,
  onOpenWallet,
  onGoToOrders,
  onVerifyBundle,
  onPlaceBundle,
}) => {
  const [platformFilter, setPlatformFilter] = useState<PackPlatformFilter>('All');
  const [showAllCatalog, setShowAllCatalog] = useState(false);

  // Bundle checkout modal state
  const [activePack, setActivePack] = useState<CreatorBundle | null>(null);
  const [packLink, setPackLink] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<PreOrderVerifyResult | null>(null);
  const [placing, setPlacing] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [insufficientFunds, setInsufficientFunds] = useState(false);
  const [launchedSummary, setLaunchedSummary] = useState<{
    ordersCount: number;
    chargedPaise: number;
    savingsPaise: number;
  } | null>(null);
  const idempotencyKeyRef = useRef<string>(createClientIdempotencyKey('pack'));
  const submitLockRef = useRef(false);

  const membershipStatus = useMemo(
    () =>
      getEffectiveMembershipStatus(user.membershipTier, user.membershipExpiresAt),
    [user.membershipTier, user.membershipExpiresAt],
  );

  const spendLadder = useMemo(
    () => calculateSpendLadder(user.spend30dPaise ?? 0),
    [user.spend30dPaise],
  );

  const userDiscountPct = Math.max(
    membershipStatus.active ? membershipStatus.discountPct : 0,
    spendLadder.discountPct,
  );

  const packPricingsById = useMemo(() => {
    const record: Record<string, ReturnType<typeof calculatePackPricing> | null> = {};
    for (const pack of CREATOR_BUNDLES) {
      try {
        record[pack.id] = calculatePackPricing({
          bundle: pack,
          catalogServices: services,
          extraUserDiscountPct: userDiscountPct,
        });
      } catch {
        record[pack.id] = null;
      }
    }
    return record;
  }, [services, userDiscountPct]);

  const filteredPacks = useMemo(() => {
    if (platformFilter === 'All') return CREATOR_BUNDLES;
    return CREATOR_BUNDLES.filter((p) => p.platform === platformFilter);
  }, [platformFilter]);

  const openPackModal = (pack: CreatorBundle) => {
    setActivePack(pack);
    setPackLink('');
    setVerifyResult(null);
    setPlaceError(null);
    setInsufficientFunds(false);
    setLaunchedSummary(null);
    idempotencyKeyRef.current = createClientIdempotencyKey('pack');
  };

  const closePackModal = () => {
    if (placing) return;
    setActivePack(null);
  };

  const activePackMeta = activePack ? getLinkTypeMeta(activePack.linkType) : null;
  const activePackPricing = activePack ? packPricingsById[activePack.id] : null;

  const packLinkValidation = useMemo(() => {
    if (!activePack || !packLink.trim()) return null;
    return validateOrderLinkForPlatform({
      rawLink: packLink,
      platform: activePack.platform as Platform,
      linkType: activePack.linkType,
    });
  }, [activePack, packLink]);

  const handlePastePackLink = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setPackLink(normalizeTargetLink(text));
        setVerifyResult(null);
        setPlaceError(null);
      }
    } catch {
      // clipboard permission not available
    }
  };

  const handleVerifyAndLaunch = async () => {
    if (!activePack || submitLockRef.current || placing || verifying) return;
    setPlaceError(null);
    setInsufficientFunds(false);

    const cleaned = normalizeTargetLink(packLink);
    const localCheck = validateOrderLinkForPlatform({
      rawLink: cleaned,
      platform: activePack.platform as Platform,
      linkType: activePack.linkType,
    });
    if (!localCheck.ok) {
      setPlaceError(localCheck.error || 'Please paste a valid public link for this pack.');
      return;
    }

    // Step 1: Verify first if not yet verified for this link
    if (!verifyResult || !verifyResult.ok) {
      setVerifying(true);
      const check = await onVerifyBundle(activePack.id, cleaned);
      setVerifying(false);
      setVerifyResult(check);
      if (!check.ok) {
        setPlaceError(check.error || 'Pre-order verification failed. Please check your link.');
        setInsufficientFunds(Boolean(check.insufficientBalance));
      }
      return;
    }

    // Step 2: Launch pack idempotently
    submitLockRef.current = true;
    setPlacing(true);
    try {
      const res = await onPlaceBundle(activePack.id, cleaned, idempotencyKeyRef.current);
      if (res.ok) {
        idempotencyKeyRef.current = createClientIdempotencyKey('pack');
        setLaunchedSummary({
          ordersCount: res.orders?.length ?? activePack.legs.length,
          chargedPaise: res.totalChargedPaise ?? activePackPricing?.bundlePricePaise ?? 0,
          savingsPaise: res.savingsPaise ?? activePackPricing?.savingsPaise ?? 0,
        });
      } else {
        setPlaceError(res.error || 'Could not launch pack right now.');
        setInsufficientFunds(Boolean(res.insufficientBalance));
      }
    } finally {
      submitLockRef.current = false;
      setPlacing(false);
    }
  };

  return (
    <div className="space-y-5 min-w-0">
      {/* Layer 2 — Floating Liquid Glass Platform Filter Pill */}
      <nav
        aria-label="Filter viral packs by platform"
        className="liquid-glass rounded-full p-1.5 flex items-center gap-1 overflow-x-auto"
      >
        {(['All', 'Instagram', 'YouTube', 'Facebook'] as PackPlatformFilter[]).map((plat) => {
          const active = platformFilter === plat;
          return (
            <button
              key={plat}
              type="button"
              onClick={() => setPlatformFilter(plat)}
              className={`min-h-[38px] flex-1 px-3.5 py-1.5 rounded-full text-[13px] font-medium whitespace-nowrap shrink-0 cursor-pointer active:scale-[0.98] transition-all duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                active
                  ? 'bg-[#059669] text-white font-semibold shadow-xs'
                  : 'text-[#5B6270] hover:text-[#151922]'
              }`}
            >
              {plat}
            </button>
          );
        })}
      </nav>

      {/* Section Heading */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <h1 className="font-display text-[24px] font-semibold text-[#151922] tracking-tight leading-tight">
            Viral Packs
          </h1>
          <span className="bg-[#FFF7ED] text-[#C2410C] text-[11px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wide whitespace-nowrap">
            POPULAR
          </span>
        </div>
      </div>

      {/* Pack Cards (Layer 1 — 100% Opaque White) */}
      {filteredPacks.length === 0 ? (
        <div className="porcelain-card p-6 text-center space-y-2">
          <p className="font-display text-lg font-semibold text-[#151922]">
            No packs for {platformFilter} yet
          </p>
          <p className="text-xs text-[#5B6270]">
            Switch to All packs or browse individual {platformFilter} services below.
          </p>
          <button
            type="button"
            onClick={() => setShowAllCatalog(true)}
            className="mt-2 min-h-[42px] px-4 rounded-[12px] border border-[#E8E4DC] bg-white hover:border-[#059669] text-xs font-semibold text-[#151922] cursor-pointer"
          >
            Browse Individual Services
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredPacks.map((pack) => {
            const pricing = packPricingsById[pack.id];
            const isFeatured = Boolean(pack.featured);
            const isAvailable = pricing ? !pricing.outOfRangeError && !pricing.isBelowProfitFloor : true;

            return (
              <article
                key={pack.id}
                className={`porcelain-card p-5 flex flex-col justify-between gap-4 min-w-0 transition-colors ${
                  isFeatured ? '!border-[1.5px] !border-[#059669]' : ''
                }`}
              >
                <div className="space-y-3 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="text-[18px] font-bold text-[#151922] leading-snug">
                      {pack.name}
                    </h2>
                    {pricing && pricing.savingsPct > 0 && (
                      <span className="rounded-full bg-[#ECFDF5] text-[#064E3B] px-2.5 py-0.5 text-[11px] font-semibold tabular-nums whitespace-nowrap shrink-0">
                        Save {pricing.savingsPct}%
                      </span>
                    )}
                  </div>

                  {/* Monochrome Lucide icons for included items */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[14px] text-[#151922]">
                    {pack.legs.map((leg, legIdx) => (
                      <React.Fragment key={`${pack.id}-${leg.serviceId}`}>
                        {legIdx > 0 && (
                          <span aria-hidden="true" className="text-[#E8E4DC] font-bold">
                            ·
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          {renderLegIcon(leg.label)}
                          <span>
                            {legIdx > 0 ? `+ ${leg.label}` : leg.label}
                          </span>
                        </span>
                      </React.Fragment>
                    ))}
                  </div>
                </div>

                {/* Divider + Price & CTA */}
                <div className="pt-3.5 border-t border-[#E8E4DC] flex items-center justify-between gap-3">
                  <div className="flex items-baseline gap-2 min-w-0 tabular-nums">
                    <span className="text-[24px] font-bold text-[#151922] leading-none">
                      {pricing ? formatInr(pricing.bundlePricePaise, false) : '—'}
                    </span>
                    {pricing && pricing.savingsPaise > 0 && (
                      <span className="text-xs text-[#5B6270] line-through">
                        {formatInr(pricing.normalTotalPaise, false)}
                      </span>
                    )}
                  </div>

                  {isFeatured ? (
                    <button
                      type="button"
                      disabled={!isAvailable}
                      onClick={() => openPackModal(pack)}
                      className="min-h-[44px] px-5 rounded-[12px] bg-[#059669] hover:bg-[#047857] active:scale-[0.98] text-white text-[14px] font-semibold transition-all duration-[140ms] ease-out cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      Order Pack
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!isAvailable}
                      onClick={() => openPackModal(pack)}
                      className="min-h-[40px] px-4 rounded-[12px] bg-white border border-[#E8E4DC] hover:border-[#059669] active:scale-[0.98] text-[#151922] text-[14px] font-semibold transition-all duration-[140ms] ease-out cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      Select
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Clean Expandable All Curated Services Catalog (preserves full 842+ catalog browsing) */}
      <section className="pt-2 space-y-4">
        <button
          type="button"
          onClick={() => setShowAllCatalog((v) => !v)}
          aria-expanded={showAllCatalog}
          className="porcelain-card w-full min-h-[52px] px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:border-[#059669]/45 cursor-pointer transition-colors"
        >
          <div className="min-w-0">
            <div className="text-[14px] font-semibold text-[#151922]">
              Browse All Individual Services ({services.length})
            </div>
            <div className="text-[12px] text-[#5B6270] mt-0.5">
              Search followers, views, likes, comments, and subscribers across all platforms
            </div>
          </div>
          <ChevronDown
            className={`w-5 h-5 text-[#5B6270] shrink-0 transition-transform duration-200 ${
              showAllCatalog ? 'rotate-180 text-[#059669]' : ''
            }`}
            strokeWidth={1.75}
          />
        </button>

        {showAllCatalog && (
          <ServicesCatalogView
            services={services}
            favorites={favorites}
            loading={loading}
            onToggleFavorite={onToggleFavorite}
            onSelectForOrder={onSelectForOrder}
          />
        )}
      </section>

      {/* Pack Checkout Modal (Layer 2 Liquid Glass Header + Layer 1 Opaque White Body) */}
      {activePack && (
        <div
          className="fixed inset-0 z-50 bg-[#151922]/35 flex items-end sm:items-center justify-center p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pack-modal-title"
        >
          <div className="porcelain-card w-full max-w-md bg-white overflow-hidden flex flex-col max-h-[90vh]">
            {/* Liquid Glass Header */}
            <div className="liquid-glass px-5 py-4 border-b border-[#E8E4DC] flex items-center justify-between gap-3 rounded-t-[20px]">
              <div className="min-w-0">
                <h2
                  id="pack-modal-title"
                  className="font-display text-lg font-semibold text-[#151922] leading-tight truncate"
                >
                  {activePack.name}
                </h2>
                <p className="text-xs text-[#5B6270] mt-0.5">{activePack.tagline}</p>
              </div>
              <button
                type="button"
                onClick={closePackModal}
                aria-label="Close pack order modal"
                className="min-w-[40px] min-h-[40px] rounded-full hover:bg-[#F5F4F0] text-[#5B6270] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>

            <div className="p-5 space-y-4 overflow-y-auto">
              {launchedSummary ? (
                <div className="py-4 text-center space-y-4">
                  <div className="w-14 h-14 rounded-full bg-[#ECFDF5] border border-[#059669]/25 text-[#059669] flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-7 h-7" strokeWidth={1.75} />
                  </div>
                  <div className="space-y-1">
                    <h3 className="font-display text-xl font-semibold text-[#151922]">
                      Pack Launched
                    </h3>
                    <p className="text-xs text-[#5B6270] tabular-nums">
                      {launchedSummary.ordersCount} verified orders started · Charged{' '}
                      <strong className="text-[#151922]">
                        {formatInr(launchedSummary.chargedPaise)}
                      </strong>
                      {launchedSummary.savingsPaise > 0
                        ? ` (saved ${formatInr(launchedSummary.savingsPaise)})`
                        : ''}
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        closePackModal();
                        onGoToOrders();
                      }}
                      className="h-11 rounded-[12px] bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold cursor-pointer"
                    >
                      Track Orders
                    </button>
                    <button
                      type="button"
                      onClick={closePackModal}
                      className="h-11 rounded-[12px] border border-[#E8E4DC] bg-white text-[#151922] text-xs font-semibold cursor-pointer"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Included Services Well */}
                  <div className="rounded-[14px] bg-[#F5F4F0] border border-[#E8E4DC] p-3.5 space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#5B6270]">
                      Included in this Pack
                    </div>
                    <ul className="space-y-1.5">
                      {activePack.legs.map((leg) => (
                        <li
                          key={leg.serviceId}
                          className="flex items-center justify-between gap-2 text-[13px] font-medium text-[#151922]"
                        >
                          <span className="inline-flex items-center gap-2">
                            {renderLegIcon(leg.label)}
                            <span>{leg.label}</span>
                          </span>
                          <Check className="w-4 h-4 text-[#059669] shrink-0" strokeWidth={2} />
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Target Link Input */}
                  <div>
                    <label
                      htmlFor="pack-link-input"
                      className="block text-[12.5px] font-semibold text-[#151922] mb-1.5"
                    >
                      {activePackMeta ? `${activePackMeta.shortLabel} Link` : 'Public Link'}
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1 min-w-0">
                        <Link2
                          className="w-4 h-4 text-[#5B6270] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                          strokeWidth={1.75}
                        />
                        <input
                          id="pack-link-input"
                          type="url"
                          value={packLink}
                          onChange={(e) => {
                            setPackLink(e.target.value);
                            setVerifyResult(null);
                            setPlaceError(null);
                          }}
                          placeholder={
                            activePackMeta
                              ? `Paste ${activePackMeta.shortLabel} link`
                              : 'Paste public link'
                          }
                          className="w-full h-11 pl-10 pr-3 rounded-[12px] bg-white border border-[#E8E4DC] text-sm text-[#151922] placeholder:text-[#5B6270] focus:outline-none focus:border-[#059669]"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => void handlePastePackLink()}
                        aria-label="Paste link from clipboard"
                        className="h-11 px-3 rounded-[12px] border border-[#E8E4DC] bg-white hover:bg-[#F8F7F4] text-[#151922] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <ClipboardPaste className="w-4 h-4 text-[#5B6270]" strokeWidth={1.75} />
                        <span>Paste</span>
                      </button>
                    </div>
                    {packLinkValidation && !packLinkValidation.ok && (
                      <p className="mt-1.5 text-xs text-[#C2410C]">{packLinkValidation.error}</p>
                    )}
                  </div>

                  {/* Verification Steps */}
                  {verifyResult && verifyResult.steps.length > 0 && (
                    <div className="rounded-[14px] bg-[#F5F4F0] border border-[#E8E4DC] p-3 space-y-1.5">
                      {verifyResult.steps.map((step) => (
                        <div
                          key={step.id}
                          className="flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-[#151922] font-medium">{step.label}</span>
                          <span
                            className={`font-semibold ${
                              step.status === 'passed' ? 'text-[#059669]' : 'text-[#C2410C]'
                            }`}
                          >
                            {step.status === 'passed' ? 'Verified' : 'Check failed'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {placeError && (
                    <div
                      role="alert"
                      className="rounded-[12px] border border-[#EA580C]/30 bg-[#FFF7ED] px-3.5 py-2.5 text-xs text-[#C2410C] flex items-start gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                      <div className="space-y-1.5 min-w-0">
                        <p>{placeError}</p>
                        {insufficientFunds && (
                          <button
                            type="button"
                            onClick={() => {
                              closePackModal();
                              onOpenWallet();
                            }}
                            className="inline-flex items-center gap-1 font-semibold text-[#064E3B] underline cursor-pointer"
                          >
                            <span>Add Funds via UPI</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Pricing Summary + Single Solid Emerald CTA */}
                  <div className="pt-2 border-t border-[#E8E4DC] space-y-3">
                    <div className="flex items-center justify-between text-xs text-[#5B6270] tabular-nums">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-[#059669]" strokeWidth={1.75} />
                        <span>Auto-Refund Guard Included</span>
                      </span>
                      <span className="font-semibold text-[#151922]">
                        Total:{' '}
                        {activePackPricing
                          ? formatInr(activePackPricing.bundlePricePaise)
                          : '—'}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={verifying || placing || !packLink.trim()}
                      onClick={() => void handleVerifyAndLaunch()}
                      className="w-full h-12 rounded-[14px] bg-[#059669] hover:bg-[#047857] active:scale-[0.98] text-white text-[14px] font-semibold flex items-center justify-center gap-2 transition-all duration-[140ms] ease-out cursor-pointer disabled:opacity-55 tabular-nums"
                    >
                      {verifying || placing ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : null}
                      <span>
                        {verifying
                          ? 'Verifying Public Link...'
                          : placing
                            ? 'Launching Pack...'
                            : verifyResult?.ok
                              ? `Confirm & Pay · ${activePackPricing ? formatInr(activePackPricing.bundlePricePaise) : ''}`
                              : `Verify & Order · ${activePackPricing ? formatInr(activePackPricing.bundlePricePaise) : ''}`}
                      </span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
