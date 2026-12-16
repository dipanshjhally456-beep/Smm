import React, { useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { ArrowRight, Search, Star } from 'lucide-react';
import {
  SERVICE_SUBCATEGORIES,
  deriveServiceLinkType,
  deriveServiceSubCategory,
  formatInr,
  formatPer1kRate,
  formatServiceDisplayTitle,
  getAvailablePlatforms,
  getLinkTypeMeta,
  type LinkTypeMeta,
  type Platform,
  type ServiceSubCategory,
} from '../shared/catalog';
import type { ServiceCatalogItem } from '../lib/types';
import { PlatformGlyph } from './BrandMark';

const CATALOG_PAGE_SIZE = 25;

function getLinkTypeBadgeClass(tone: LinkTypeMeta['badgeTone']): string {
  switch (tone) {
    case 'coral':
      return 'bg-[#FFF7ED] border-[#EA580C]/35 text-[#9A3412]';
    case 'indigo':
      return 'bg-[#EEF2FF] border-[#4F46E5]/30 text-[#3730A3]';
    case 'amber':
      return 'bg-[#FFFBEB] border-[#D97706]/35 text-[#92400E]';
    case 'emerald':
      return 'bg-[#ECFDF5] border-[#059669]/30 text-[#064E3B]';
    default:
      return 'bg-[#F8F7F4] border-[#E5E1D8] text-[#5A6170]';
  }
}

interface ServiceCatalogCardProps {
  svc: ServiceCatalogItem;
  idx: number;
  isFav: boolean;
  onToggleFavorite: (serviceId: number) => void;
  onSelectForOrder: (service: ServiceCatalogItem) => void;
}

const ServiceCatalogCard = React.memo<ServiceCatalogCardProps>(
  ({ svc, idx, isFav, onToggleFavorite, onSelectForOrder }) => {
    const sub = svc.subCategory || deriveServiceSubCategory(svc.name, svc.tag);
    const linkType = svc.linkType ?? deriveServiceLinkType(svc.platform, sub, svc.name, svc.tag);
    const linkMeta = getLinkTypeMeta(linkType);

    return (
      <article
        style={
          idx < 10 ? ({ '--stagger-delay': `${idx * 24}ms` } as React.CSSProperties) : undefined
        }
        className={`perf-card list-item-virtual porcelain-card p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0 hover:border-[#059669]/40 transition-colors ${
          idx < 10 ? 'animate-card-enter' : ''
        }`}
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-[#ECFDF5] border border-[#059669]/20 flex items-center justify-center shrink-0">
                <PlatformGlyph platform={svc.platform} className="w-4 h-4" />
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold tabular-nums whitespace-nowrap truncate ${getLinkTypeBadgeClass(linkMeta.badgeTone)}`}
              >
                {linkMeta.badgeLabel} · {formatPer1kRate(svc.effectiveSellPer1kPaise)}/1K
              </span>
            </div>
            <button
              type="button"
              onClick={() => onToggleFavorite(svc.id)}
              aria-label={isFav ? `Remove ${svc.name} from favorites` : `Favorite ${svc.name}`}
              className={`min-w-[38px] min-h-[38px] flex items-center justify-center rounded-xl border active:scale-[0.98] transition-colors transition-transform duration-[140ms] ease-out cursor-pointer shrink-0 ${
                isFav
                  ? 'bg-[#FFF7ED] border-[#EA580C]/30 text-[#EA580C]'
                  : 'bg-[#F8F7F4] border-[#E5E1D8] text-[#8A919E] hover:text-[#EA580C]'
              }`}
            >
              <Star className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`} />
            </button>
          </div>

          <div className="space-y-1">
            <h2 className="text-[15px] sm:text-base font-bold text-[#151922] leading-snug">
              {formatServiceDisplayTitle(svc.platform, svc.name)}
            </h2>
            <p className="text-xs text-[#5A6170] truncate">
              {svc.tag} · Min {svc.minQty.toLocaleString('en-IN')} · #{svc.id}
            </p>
          </div>

          <div className="flex items-baseline justify-between gap-2 pt-0.5">
            <div className="font-display text-xl font-bold text-[#151922] tabular-nums leading-tight">
              {formatPer1kRate(svc.effectiveSellPer1kPaise)}{' '}
              <span className="font-sans text-xs font-medium text-[#5A6170]">/ 1K</span>
            </div>
            <span className="text-xs font-semibold text-[#064E3B] tabular-nums whitespace-nowrap">
              {formatInr(svc.per100Paise)} for 100
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onSelectForOrder(svc)}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-[#059669] hover:bg-[#064E3B] active:scale-[0.98] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors transition-transform duration-[140ms] ease-out cursor-pointer"
        >
          <span>Select Package</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </article>
    );
  },
);
ServiceCatalogCard.displayName = 'ServiceCatalogCard';

interface ServicesCatalogViewProps {
  services: ServiceCatalogItem[];
  favorites: number[];
  loading?: boolean;
  onToggleFavorite: (serviceId: number) => void;
  onSelectForOrder: (service: ServiceCatalogItem) => void;
}

type CatalogFilter = 'All' | 'Favorites' | Platform;

export const ServicesCatalogView: React.FC<ServicesCatalogViewProps> = ({
  services,
  favorites,
  loading = false,
  onToggleFavorite,
  onSelectForOrder,
}) => {
  const [, startTransition] = useTransition();
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [filter, setFilter] = useState<CatalogFilter>('All');
  const [subCategory, setSubCategory] = useState<'All' | ServiceSubCategory>('All');
  const [visibleLimit, setVisibleLimit] = useState(CATALOG_PAGE_SIZE);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);

  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);
  const availablePlatforms = useMemo(() => getAvailablePlatforms(services), [services]);

  const platformCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const svc of services) {
      map[svc.platform] = (map[svc.platform] ?? 0) + 1;
    }
    return map;
  }, [services]);

  const basePlatformFiltered = useMemo(() => {
    return services.filter((svc) => {
      if (filter === 'Favorites' && !favoriteSet.has(svc.id)) return false;
      if (filter !== 'All' && filter !== 'Favorites' && svc.platform !== filter) return false;
      return true;
    });
  }, [services, favoriteSet, filter]);

  const availableSubCategories = useMemo(() => {
    const present = new Set<ServiceSubCategory>();
    for (const svc of basePlatformFiltered) {
      present.add(svc.subCategory || deriveServiceSubCategory(svc.name, svc.tag));
    }
    return SERVICE_SUBCATEGORIES.filter((s) => present.has(s));
  }, [basePlatformFiltered]);

  const filteredServices = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return basePlatformFiltered.filter((svc) => {
      const sub = svc.subCategory || deriveServiceSubCategory(svc.name, svc.tag);
      if (subCategory !== 'All' && sub !== subCategory) return false;
      if (!q) return true;
      return (
        svc.name.toLowerCase().includes(q) ||
        svc.platform.toLowerCase().includes(q) ||
        svc.tag.toLowerCase().includes(q) ||
        sub.toLowerCase().includes(q) ||
        String(svc.id).includes(q)
      );
    });
  }, [basePlatformFiltered, subCategory, deferredQuery]);

  // Reset pagination to 25 whenever search or filters change
  useEffect(() => {
    setVisibleLimit(CATALOG_PAGE_SIZE);
  }, [deferredQuery, filter, subCategory]);

  const hasMore = filteredServices.length > visibleLimit;

  // Seamlessly load +25 more cards when scrolling near bottom sentinel
  useEffect(() => {
    if (!hasMore || typeof IntersectionObserver === 'undefined') return;
    const node = loadMoreSentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleLimit((prev) => prev + CATALOG_PAGE_SIZE);
        }
      },
      { rootMargin: '260px 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, filteredServices.length]);

  const visibleServices = useMemo(
    () => filteredServices.slice(0, visibleLimit),
    [filteredServices, visibleLimit],
  );

  return (
    <div className="space-y-5 min-w-0">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#151922] tracking-tight">
          Curated Growth Packages
        </h1>
        <p className="text-sm text-[#5A6170] mt-0.5">
          {services.length} curated services · No password needed
        </p>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#8A919E] absolute left-4 inset-y-0 my-auto pointer-events-none" />
        <input
          type="search"
          aria-label="Search curated services"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search reels, Indian likes, WhatsApp, YouTube..."
          className="w-full min-h-[48px] pl-11 pr-4 py-3 rounded-2xl bg-white border border-[#E5E1D8] text-sm text-[#151922] placeholder:text-[#8A919E] focus:outline-none focus:border-[#059669] shadow-2xs"
        />
      </div>

      {/* Platform Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        <button
          type="button"
          onClick={() => {
            startTransition(() => {
              setFilter('All');
              setSubCategory('All');
            });
          }}
          className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold border active:scale-[0.98] transition-colors transition-transform duration-[140ms] ease-out whitespace-nowrap shrink-0 cursor-pointer ${
            filter === 'All'
              ? 'bg-[#064E3B] text-white border-[#064E3B]'
              : 'bg-white text-[#5A6170] border-[#E5E1D8] hover:border-[#059669]/50'
          }`}
        >
          All ({services.length})
        </button>

        {availablePlatforms.map((platform) => (
          <button
            key={platform}
            type="button"
            onClick={() => {
              startTransition(() => {
                setFilter(platform);
                setSubCategory('All');
              });
            }}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold border flex items-center gap-1.5 active:scale-[0.98] transition-colors transition-transform duration-[140ms] ease-out whitespace-nowrap shrink-0 cursor-pointer ${
              filter === platform
                ? 'bg-[#064E3B] text-white border-[#064E3B]'
                : 'bg-white text-[#5A6170] border-[#E5E1D8] hover:border-[#059669]/50'
            }`}
          >
            <PlatformGlyph platform={platform} className="w-3.5 h-3.5 shrink-0" />
            <span>
              {platform} ({platformCounts[platform] ?? 0})
            </span>
          </button>
        ))}

        <button
          type="button"
          onClick={() => {
            startTransition(() => {
              setFilter('Favorites');
              setSubCategory('All');
            });
          }}
          className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold border flex items-center gap-1.5 active:scale-[0.98] transition-colors transition-transform duration-[140ms] ease-out whitespace-nowrap shrink-0 cursor-pointer ${
            filter === 'Favorites'
              ? 'bg-[#EA580C] text-white border-[#EA580C]'
              : 'bg-white text-[#5A6170] border-[#E5E1D8] hover:border-[#EA580C]/50'
          }`}
        >
          <Star className="w-3.5 h-3.5" />
          <span>Favorites ({favorites.length})</span>
        </button>
      </div>

      {/* Sub-Category Filter Chips */}
      {availableSubCategories.length > 1 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1">
          <button
            type="button"
            onClick={() => startTransition(() => setSubCategory('All'))}
            className={`min-h-[32px] px-3 py-1 rounded-full text-[11px] font-semibold border active:scale-[0.98] transition-colors transition-transform duration-[140ms] ease-out whitespace-nowrap shrink-0 cursor-pointer ${
              subCategory === 'All'
                ? 'bg-[#ECFDF5] text-[#064E3B] border-[#059669]'
                : 'bg-[#F8F7F4] text-[#5A6170] border-[#E5E1D8] hover:border-[#059669]/40'
            }`}
          >
            All Categories
          </button>
          {availableSubCategories.map((sub) => (
            <button
              key={sub}
              type="button"
              onClick={() => startTransition(() => setSubCategory(sub))}
              className={`min-h-[32px] px-3 py-1 rounded-full text-[11px] font-semibold border active:scale-[0.98] transition-colors transition-transform duration-[140ms] ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                subCategory === sub
                  ? 'bg-[#ECFDF5] text-[#064E3B] border-[#059669]'
                  : 'bg-[#F8F7F4] text-[#5A6170] border-[#E5E1D8] hover:border-[#059669]/40'
              }`}
            >
              {sub}
            </button>
          ))}
        </div>
      )}

      {/* 2-Column Responsive Catalog Grid (Progressive 25-item rendering + IntersectionObserver) */}
      {loading && services.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5" aria-busy="true" aria-label="Loading packages">
          {[0, 1, 2, 3].map((slot) => (
            <div key={slot} className="porcelain-card p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl porcelain-skeleton-emerald" />
                  <div className="h-6 w-36 rounded-full porcelain-skeleton" />
                </div>
                <div className="w-8 h-8 rounded-xl porcelain-skeleton" />
              </div>
              <div className="space-y-2">
                <div className="h-5 w-4/5 rounded-lg porcelain-skeleton" />
                <div className="h-3.5 w-2/3 rounded-lg porcelain-skeleton" />
              </div>
              <div className="h-11 w-full rounded-2xl porcelain-skeleton-emerald" />
            </div>
          ))}
        </div>
      ) : filteredServices.length === 0 ? (
        <div className="porcelain-card p-8 text-center space-y-2">
          <p className="font-display text-lg font-bold text-[#151922]">No matching packages</p>
          <p className="text-xs text-[#5A6170]">
            Try another search keyword or switch back to All ({services.length}).
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {visibleServices.map((svc, idx) => (
              <ServiceCatalogCard
                key={svc.id}
                svc={svc}
                idx={idx}
                isFav={favoriteSet.has(svc.id)}
                onToggleFavorite={onToggleFavorite}
                onSelectForOrder={onSelectForOrder}
              />
            ))}
          </div>

          {hasMore && (
            <div ref={loadMoreSentinelRef} className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + CATALOG_PAGE_SIZE)}
                className="min-h-[44px] px-5 rounded-2xl bg-white hover:bg-[#ECFDF5] border border-[#E5E1D8] hover:border-[#059669]/40 text-xs font-semibold text-[#064E3B] active:scale-[0.98] cursor-pointer transition-colors transition-transform duration-[140ms] ease-out"
              >
                Show More ({filteredServices.length - visibleLimit} remaining)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
