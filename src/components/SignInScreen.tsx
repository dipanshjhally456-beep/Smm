import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clapperboard,
  Copy,
  ExternalLink,
  Heart,
  Loader2,
  PlaySquare,
  Search,
  X,
} from 'lucide-react';
import {
  SERVICE_SUBCATEGORIES,
  deriveServiceSubCategory,
  formatInr,
  formatPer1kRate,
  formatServiceDisplayTitle,
  getAvailablePlatforms,
  isInAppSocialBrowser,
  type Platform,
  type ServiceSubCategory,
} from '../shared/catalog';
import type { PublicCatalogService } from '../lib/types';
import { BrandLogo, GoogleWhiteIcon, PlatformGlyph } from './BrandMark';

interface SignInScreenProps {
  onGoogleSignIn: () => void;
  signingIn: boolean;
  error: string | null;
}

interface StartingPriceRow {
  id: string;
  label: string;
  ratePaise: number | null;
  icon: 'reel' | 'likes' | 'shorts';
}

function deriveStartingPriceRows(services: PublicCatalogService[]): StartingPriceRow[] {
  const minRate = (predicate: (svc: PublicCatalogService) => boolean): number | null => {
    let best: number | null = null;
    for (const svc of services) {
      if (!predicate(svc)) continue;
      if (svc.effectiveSellPer1kPaise > 0 && (best === null || svc.effectiveSellPer1kPaise < best)) {
        best = svc.effectiveSellPer1kPaise;
      }
    }
    return best;
  };

  const igReelViews =
    minRate(
      (s) =>
        s.platform === 'Instagram' &&
        /reel|view/i.test(`${s.name} ${s.subCategory || ''} ${s.tag}`),
    ) ?? minRate((s) => s.platform === 'Instagram');

  const igLikes =
    minRate(
      (s) =>
        s.platform === 'Instagram' &&
        /like/i.test(`${s.name} ${s.subCategory || ''} ${s.tag}`),
    ) ?? minRate((s) => s.platform === 'Instagram');

  const ytShortsViews =
    minRate(
      (s) =>
        s.platform === 'YouTube' &&
        /short|view/i.test(`${s.name} ${s.subCategory || ''} ${s.tag}`),
    ) ?? minRate((s) => s.platform === 'YouTube');

  return [
    {
      id: 'ig-reel-views',
      label: 'Instagram Reel Views',
      ratePaise: igReelViews,
      icon: 'reel',
    },
    {
      id: 'ig-power-likes',
      label: 'Instagram Power Likes',
      ratePaise: igLikes,
      icon: 'likes',
    },
    {
      id: 'yt-shorts-views',
      label: 'YouTube Shorts Views',
      ratePaise: ytShortsViews,
      icon: 'shorts',
    },
  ];
}

/**
 * Screen 1 — Sign-In & Live Starting Prices (Apple Liquid Glass + Daylight Porcelain)
 * - 100% opaque #FFFFFF Layer 1 cards on #F8F7F4 warm alabaster canvas
 * - Consistent <BrandLogo size="lg" /> badge, Fraunces editorial title, zero emojis
 * - Live starting prices computed strictly from /api/public/catalog (never hardcoded)
 * - STRICT PRIVACY RULE: ZERO WhatsApp number, founder quote/photo, admin link, or wholesale rate.
 */
export const SignInScreen: React.FC<SignInScreenProps> = ({
  onGoogleSignIn,
  signingIn,
  error,
}) => {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [publicServices, setPublicServices] = useState<PublicCatalogService[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [selectedPlatform, setSelectedPlatform] = useState<'All' | Platform>('All');
  const [selectedSubCategory, setSelectedSubCategory] = useState<'All' | ServiceSubCategory>('All');
  const [previewQuery, setPreviewQuery] = useState('');
  const [previewVisibleLimit, setPreviewVisibleLimit] = useState(40);
  const [copiedPageUrl, setCopiedPageUrl] = useState(false);

  const inAppSocialBrowser = useMemo(
    () => (typeof navigator !== 'undefined' ? isInAppSocialBrowser(navigator.userAgent) : false),
    [],
  );

  // Fetch real live public catalog on mount for Live Starting Prices card
  useEffect(() => {
    let cancelled = false;
    setLoadingCatalog(true);
    setCatalogError(null);
    fetch('/api/public/catalog')
      .then((res) => {
        if (!res.ok) throw new Error('Unable to load live starting prices right now.');
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data?.services) ? (data.services as PublicCatalogService[]) : [];
        setPublicServices(list);
      })
      .catch((err) => {
        if (!cancelled) {
          setCatalogError(
            err instanceof Error ? err.message : 'Unable to load live starting prices right now.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingCatalog(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const startingPriceRows = useMemo(
    () => deriveStartingPriceRows(publicServices),
    [publicServices],
  );

  const handleCopyCurrentLink = async () => {
    if (typeof window === 'undefined') return;
    try {
      await navigator.clipboard.writeText(window.location.href);
    } catch {
      // restricted webview fallback
    }
    setCopiedPageUrl(true);
    window.setTimeout(() => setCopiedPageUrl(false), 2400);
  };

  const availablePlatforms = useMemo(
    () => getAvailablePlatforms(publicServices),
    [publicServices],
  );

  const platformCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const svc of publicServices) {
      map[svc.platform] = (map[svc.platform] ?? 0) + 1;
    }
    return map;
  }, [publicServices]);

  const platformFiltered = useMemo(() => {
    if (selectedPlatform === 'All') return publicServices;
    return publicServices.filter((s) => s.platform === selectedPlatform);
  }, [publicServices, selectedPlatform]);

  const availableSubCategories = useMemo(() => {
    const present = new Set<ServiceSubCategory>();
    for (const svc of platformFiltered) {
      present.add(svc.subCategory || deriveServiceSubCategory(svc.name, svc.tag));
    }
    return SERVICE_SUBCATEGORIES.filter((sub) => present.has(sub));
  }, [platformFiltered]);

  const visiblePreviewServices = useMemo(() => {
    const q = previewQuery.trim().toLowerCase();
    return platformFiltered.filter((svc) => {
      const sub = svc.subCategory || deriveServiceSubCategory(svc.name, svc.tag);
      if (selectedSubCategory !== 'All' && sub !== selectedSubCategory) return false;
      if (!q) return true;
      return (
        svc.name.toLowerCase().includes(q) ||
        svc.platform.toLowerCase().includes(q) ||
        svc.tag.toLowerCase().includes(q) ||
        sub.toLowerCase().includes(q) ||
        String(svc.id).includes(q)
      );
    });
  }, [platformFiltered, selectedSubCategory, previewQuery]);

  return (
    <div className="app-shell-x min-h-screen w-full bg-[#F8F7F4] text-[#151922] flex flex-col justify-center">
      <div className="w-full max-w-[420px] mx-auto px-5 py-10 flex flex-col">
        {inAppSocialBrowser && (
          <div
            role="region"
            aria-label="Open in browser notice"
            className="mb-5 porcelain-card px-4 py-3.5 text-left flex flex-col gap-2.5"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-[#FFF7ED] border border-[#EA580C]/25 text-[#C2410C] flex items-center justify-center shrink-0 mt-0.5">
                <ExternalLink className="w-4 h-4" strokeWidth={1.75} />
              </span>
              <p className="text-xs text-[#5B6270] leading-relaxed">
                <strong className="text-[#151922]">Opened inside a social app?</strong> Open in
                Chrome or Safari for smooth Google Sign-In.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyCurrentLink()}
              className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#F8F7F4] hover:bg-[#F5F4F0] border border-[#E8E4DC] text-[#151922] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              {copiedPageUrl ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#059669]" strokeWidth={1.75} />
                  <span>Link Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#5B6270]" strokeWidth={1.75} />
                  <span>Copy Link</span>
                </>
              )}
            </button>
          </div>
        )}

        <main className="w-full">
          {/* Hero Brand Header */}
          <div className="text-center">
            <BrandLogo size="lg" />
            <h1 className="font-display text-[32px] font-bold text-[#151922] tracking-tight leading-none mt-5">
              GOD PANEL.
            </h1>
            <p className="text-[15px] text-[#5B6270] mt-1.5">Growth, simplified.</p>
          </div>

          {/* Primary Auth Card (Layer 1 — Opaque White) */}
          <section aria-label="Sign in" className="porcelain-card p-5 mt-7">
            <button
              type="button"
              onClick={onGoogleSignIn}
              disabled={signingIn}
              className="w-full h-12 px-5 rounded-[14px] bg-[#059669] hover:bg-[#047857] active:scale-[0.98] text-white text-[15px] font-semibold flex items-center justify-center gap-2.5 transition-colors transition-transform duration-[140ms] ease-out cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#059669]"
            >
              {signingIn ? (
                <Loader2 className="w-5 h-5 animate-spin shrink-0" strokeWidth={1.75} />
              ) : (
                <GoogleWhiteIcon className="w-[18px] h-[18px] shrink-0" />
              )}
              <span className="whitespace-nowrap">
                {signingIn ? 'Connecting Google...' : 'Continue with Google'}
              </span>
            </button>

            <p className="text-[12.5px] text-[#5B6270] text-center mt-3 tabular-nums">
              Instant access · ₹5 Welcome Vault inside
            </p>

            {error && (
              <div
                role="alert"
                className="mt-3.5 rounded-[12px] border border-[#EA580C]/30 bg-[#FFF7ED] px-3.5 py-2.5 text-left text-xs text-[#C2410C]"
              >
                {error}
              </div>
            )}
          </section>

          {/* Live Starting Prices Card (Layer 1 — Opaque White) */}
          <section aria-label="Live starting prices" className="porcelain-card p-5 mt-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E8E4DC]">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full bg-[#059669] shrink-0"
                />
                <h2 className="font-semibold text-[14px] text-[#151922] leading-none">
                  Live Starting Prices
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className="text-[12px] font-semibold text-[#059669] hover:text-[#047857] cursor-pointer whitespace-nowrap min-h-[32px] px-1.5"
              >
                All prices
              </button>
            </div>

            {loadingCatalog ? (
              <div className="divide-y divide-[#E8E4DC]/80" aria-busy="true">
                {[0, 1, 2].map((slot) => (
                  <div key={slot} className="py-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-5 h-5 rounded-md porcelain-skeleton shrink-0" />
                      <div className="h-4 w-36 rounded-md porcelain-skeleton" />
                    </div>
                    <div className="h-4 w-24 rounded-md porcelain-skeleton shrink-0" />
                  </div>
                ))}
              </div>
            ) : catalogError ? (
              <div className="py-4 text-center text-xs text-[#5B6270]">{catalogError}</div>
            ) : (
              <div className="divide-y divide-[#E8E4DC]/80">
                {startingPriceRows.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => setPreviewOpen(true)}
                    className="w-full min-h-[48px] py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F8F7F4]/60 -mx-2 px-2 rounded-xl transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {row.icon === 'reel' ? (
                        <Clapperboard
                          className="w-[18px] h-[18px] text-[#151922] shrink-0"
                          strokeWidth={1.75}
                        />
                      ) : row.icon === 'likes' ? (
                        <Heart
                          className="w-[18px] h-[18px] text-[#151922] shrink-0"
                          strokeWidth={1.75}
                        />
                      ) : (
                        <PlaySquare
                          className="w-[18px] h-[18px] text-[#151922] shrink-0"
                          strokeWidth={1.75}
                        />
                      )}
                      <span className="text-[14px] font-medium text-[#151922] truncate">
                        {row.label}
                      </span>
                    </div>
                    <span className="text-[13.5px] text-[#5B6270] tabular-nums whitespace-nowrap shrink-0">
                      from{' '}
                      <strong className="font-semibold text-[#151922]">
                        {row.ratePaise !== null ? formatPer1kRate(row.ratePaise) : '—'}
                      </strong>{' '}
                      / 1K
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Minimal Trust Footer */}
          <footer className="text-[12px] text-[#5B6270] text-center mt-8 tracking-wide">
            Fast · Transparent · Secure
          </footer>
        </main>
      </div>

      {/* Pre-Login Live Price Preview Modal (Read-only, zero WhatsApp/founder/wholesale info) */}
      {previewOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#151922]/35 flex items-end sm:items-center justify-center p-2.5 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="price-preview-title"
        >
          <div className="porcelain-card w-full max-w-2xl bg-white flex flex-col max-h-[90vh] overflow-hidden">
            {/* Layer 2 Liquid Glass Modal Header */}
            <div className="liquid-glass px-5 py-4 border-b border-[#E8E4DC] flex items-center justify-between gap-3 shrink-0 rounded-t-[20px]">
              <div className="min-w-0">
                <h2
                  id="price-preview-title"
                  className="font-display text-lg sm:text-xl font-semibold text-[#151922] leading-tight"
                >
                  Live Services &amp; Prices
                </h2>
                <p className="text-xs text-[#5B6270] mt-0.5 tabular-nums">
                  {publicServices.length > 0
                    ? `${publicServices.length} curated services · Transparent INR rates`
                    : 'Curated social growth services in INR'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close price preview"
                className="min-w-[40px] min-h-[40px] rounded-full hover:bg-[#F5F4F0] text-[#5B6270] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
              >
                <X className="w-5 h-5" strokeWidth={1.75} />
              </button>
            </div>

            {/* Filters */}
            <div className="px-5 pt-3.5 pb-3 border-b border-[#E8E4DC] space-y-2.5 shrink-0 bg-[#F8F7F4]">
              <div className="relative">
                <Search
                  className="w-4 h-4 text-[#5B6270] absolute left-3.5 inset-y-0 my-auto pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  type="search"
                  aria-label="Search preview services"
                  value={previewQuery}
                  onChange={(e) => {
                    setPreviewQuery(e.target.value);
                    setPreviewVisibleLimit(40);
                  }}
                  placeholder="Search Reel views, followers, likes, YouTube..."
                  className="w-full min-h-[42px] pl-10 pr-3.5 py-2 rounded-[12px] bg-white border border-[#E8E4DC] text-xs text-[#151922] placeholder:text-[#5B6270] focus:outline-none focus:border-[#059669]"
                />
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPlatform('All');
                    setSelectedSubCategory('All');
                    setPreviewVisibleLimit(40);
                  }}
                  className={`min-h-[36px] px-3 py-1 rounded-full text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    selectedPlatform === 'All'
                      ? 'bg-[#059669] text-white border-[#059669]'
                      : 'bg-white text-[#5B6270] border-[#E8E4DC]'
                  }`}
                >
                  All ({publicServices.length})
                </button>
                {availablePlatforms.map((platform) => (
                  <button
                    key={platform}
                    type="button"
                    onClick={() => {
                      setSelectedPlatform(platform);
                      setSelectedSubCategory('All');
                      setPreviewVisibleLimit(40);
                    }}
                    className={`min-h-[36px] px-3 py-1 rounded-full text-xs font-semibold border inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      selectedPlatform === platform
                        ? 'bg-[#059669] text-white border-[#059669]'
                        : 'bg-white text-[#5B6270] border-[#E8E4DC]'
                    }`}
                  >
                    <PlatformGlyph platform={platform} className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {platform} ({platformCounts[platform] ?? 0})
                    </span>
                  </button>
                ))}
              </div>

              {availableSubCategories.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <button
                    type="button"
                    onClick={() => setSelectedSubCategory('All')}
                    className={`min-h-[32px] px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedSubCategory === 'All'
                        ? 'bg-[#ECFDF5] text-[#064E3B] border-[#059669]'
                        : 'bg-white text-[#5B6270] border-[#E8E4DC]'
                    }`}
                  >
                    All Types
                  </button>
                  {availableSubCategories.map((sub) => (
                    <button
                      key={sub}
                      type="button"
                      onClick={() => setSelectedSubCategory(sub)}
                      className={`min-h-[32px] px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedSubCategory === sub
                          ? 'bg-[#ECFDF5] text-[#064E3B] border-[#059669]'
                          : 'bg-white text-[#5B6270] border-[#E8E4DC]'
                      }`}
                    >
                      {sub}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Scrollable Service List */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5 bg-[#F8F7F4]">
              {loadingCatalog ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[#5B6270]">
                  <Loader2 className="w-5 h-5 text-[#059669] animate-spin" />
                  <span>Loading live prices...</span>
                </div>
              ) : visiblePreviewServices.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#5B6270]">
                  No packages match that filter. Try clearing your search.
                </div>
              ) : (
                <>
                  {visiblePreviewServices.slice(0, previewVisibleLimit).map((svc) => {
                    const sub = svc.subCategory || deriveServiceSubCategory(svc.name, svc.tag);
                    return (
                      <div
                        key={svc.id}
                        className="list-item-virtual rounded-[16px] bg-white border border-[#E8E4DC] p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-[10px] bg-[#F5F4F0] border border-[#E8E4DC] text-[#151922] flex items-center justify-center shrink-0 mt-0.5">
                            <PlatformGlyph platform={svc.platform} className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#151922] leading-snug">
                              {formatServiceDisplayTitle(svc.platform, svc.name)}
                            </div>
                            <div className="text-[11px] text-[#5B6270] mt-0.5 flex flex-wrap items-center gap-1.5 tabular-nums">
                              <span className="font-medium text-[#064E3B]">{sub}</span>
                              <span aria-hidden="true">·</span>
                              <span>{svc.tag}</span>
                              <span aria-hidden="true">·</span>
                              <span>Min {svc.minQty.toLocaleString('en-IN')}</span>
                            </div>
                          </div>
                        </div>
                        <div className="text-right shrink-0 flex flex-col items-end">
                          <div className="font-display text-sm sm:text-base font-bold text-[#151922] tabular-nums leading-tight">
                            {formatPer1kRate(svc.effectiveSellPer1kPaise)}{' '}
                            <span className="font-sans text-[11px] font-medium text-[#5B6270]">
                              / 1K
                            </span>
                          </div>
                          <span className="mt-1 inline-block rounded-full bg-[#ECFDF5] border border-[#059669]/20 px-2 py-0.5 text-[10px] font-semibold text-[#064E3B] tabular-nums whitespace-nowrap">
                            {formatInr(svc.per100Paise)} for 100
                          </span>
                        </div>
                      </div>
                    );
                  })}
                  {visiblePreviewServices.length > previewVisibleLimit && (
                    <div className="pt-1 flex justify-center">
                      <button
                        type="button"
                        onClick={() => setPreviewVisibleLimit((prev) => prev + 40)}
                        className="min-h-[44px] px-4 rounded-[12px] bg-white hover:bg-[#ECFDF5] border border-[#E8E4DC] text-xs font-semibold text-[#064E3B] cursor-pointer"
                      >
                        Load More ({visiblePreviewServices.length - previewVisibleLimit} more)
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Sticky Bottom Sign-In CTA */}
            <div className="px-5 py-4 border-t border-[#E8E4DC] bg-white shrink-0">
              <button
                type="button"
                disabled={signingIn}
                onClick={() => {
                  setPreviewOpen(false);
                  onGoogleSignIn();
                }}
                className="w-full h-12 px-5 rounded-[14px] bg-[#059669] hover:bg-[#047857] text-white text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors cursor-pointer disabled:opacity-60"
              >
                <GoogleWhiteIcon className="w-4 h-4 shrink-0" />
                <span>Continue with Google</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
