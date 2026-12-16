import React, { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  Clock,
  Copy,
  Crown,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wallet,
  Zap,
} from 'lucide-react';
import {
  computeCompletedGrowthProof,
  computeOrderEta,
  formatInr,
  formatRelativeSyncAgo,
  getRefillCooldownRemainingMs,
  isActiveOrderStatus,
} from '../shared/catalog';
import type { LedgerEntry, OrderItem, UpiDepositItem } from '../lib/types';
import { PlatformGlyph } from './BrandMark';

interface OrdersPassbookViewProps {
  orders: OrderItem[];
  ledger: LedgerEntry[];
  deposits: UpiDepositItem[];
  loading?: boolean;
  onReorder: (order: OrderItem) => void;
  onRefreshStatus: (orderId: number) => Promise<void>;
  onRefreshActiveOrders: () => Promise<void>;
  onRequestRefill: (orderId: number) => Promise<{ ok: boolean; message?: string }>;
}

type OrderTab = 'All' | 'Active' | 'Completed' | 'Refunded';

const AUTO_REFRESH_INTERVAL_MS = 60_000;

interface OrderCardProps {
  order: OrderItem;
  idx: number;
  nowMs: number;
  isSyncing: boolean;
  isRefilling: boolean;
  isCopied: boolean;
  onSync: (orderId: number) => void;
  onRefill: (orderId: number) => void;
  onReorder: (order: OrderItem) => void;
  onCopyReceipt: (order: OrderItem) => void;
}

const OrderCard = React.memo<OrderCardProps>(
  ({
    order,
    idx,
    nowMs,
    isSyncing,
    isRefilling,
    isCopied,
    onSync,
    onRefill,
    onReorder,
    onCopyReceipt,
  }) => {
    const isCompleted = order.status === 'Completed';
    const isRefunded = order.status === 'Refunded';
    const isCanceled = order.status === 'Canceled' || order.status === 'Cancelled';
    const isStopped = isRefunded || isCanceled;
    const isPartial = order.status === 'Partial';
    const isPending = order.status === 'Pending';
    const safeQty = Math.max(1, order.quantity);

    // Strictly real delivered count: zero fake progress
    const realDelivered = isCompleted
      ? order.quantity
      : isStopped
        ? 0
        : order.deliveredCount > 0 && order.deliveredCount < order.quantity
          ? order.deliveredCount
          : 0;

    const hasMeasurableProgress = !isCompleted && !isStopped && realDelivered > 0;
    const realPct = isCompleted
      ? 100
      : isStopped
        ? 0
        : hasMeasurableProgress
          ? Math.min(99, Math.max(1, Math.round((realDelivered / safeQty) * 100)))
          : 0;

    const isLiveWaiting = !isCompleted && !isStopped && !isPartial && realDelivered === 0;
    const syncedAgoLabel = formatRelativeSyncAgo(order.updatedAt ?? order.createdAt, nowMs);
    const growthProof = computeCompletedGrowthProof({
      status: order.status,
      quantity: order.quantity,
      deliveredCount: realDelivered,
      startCount: order.startCount,
    });

    const etaLabel =
      order.estimatedCompletionLabel ??
      computeOrderEta({
        status: order.status,
        quantity: order.quantity,
        deliveredCount: realDelivered,
        createdAt: order.createdAt,
      }).estimatedCompletionLabel;

    const hasStartCount =
      typeof order.startCount === 'number' &&
      Number.isFinite(order.startCount) &&
      order.startCount > 0;

    const currentLiveCount = hasStartCount ? order.startCount! + realDelivered : realDelivered;
    const targetLiveCount = hasStartCount ? order.startCount! + order.quantity : order.quantity;

    const refillCooldownMs = getRefillCooldownRemainingMs(order.refillRequestedAt);
    const refillOnCooldown = refillCooldownMs > 0;
    const cooldownHours = refillOnCooldown
      ? Math.max(1, Math.ceil(refillCooldownMs / (60 * 60 * 1000)))
      : 0;

    const statusBadgeLabel = isRefunded
      ? 'Auto-Refunded'
      : isCanceled
        ? 'Canceled'
        : order.status;

    const progressScale = isLiveWaiting ? 0 : Math.max(0, Math.min(1, realPct / 100));

    return (
      <article
        style={
          idx < 8
            ? ({ '--stagger-delay': `${idx * 35}ms` } as React.CSSProperties)
            : undefined
        }
        className={`perf-card porcelain-card p-5 space-y-3.5 ${
          idx < 8 ? 'animate-card-enter' : ''
        }`}
      >
        {/* Top Row: Monochrome Platform Icon + Service Title + Status Pill */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <span className="mt-0.5 w-8 h-8 rounded-[10px] bg-[#F5F4F0] border border-[#E8E4DC] text-[#5B6270] flex items-center justify-center shrink-0">
              <PlatformGlyph platform={order.platform} className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold text-[#151922] leading-snug">
                {order.serviceName}
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#5B6270] mt-0.5">
                <span className="font-mono tabular-nums">#{order.orderCode}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {order.quantity.toLocaleString('en-IN')} units
                </span>
                {order.priorityTier === 'ultra' && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#FFF7ED] px-2 py-0.5 text-[10px] font-semibold text-[#C2410C] whitespace-nowrap">
                    <Zap className="w-2.5 h-2.5" strokeWidth={2} />
                    Max Speed
                  </span>
                )}
                {order.priorityTier === 'premium' && (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-semibold text-[#064E3B] whitespace-nowrap">
                    <Zap className="w-2.5 h-2.5 text-[#059669]" strokeWidth={2} />
                    Priority
                  </span>
                )}
                {order.dripFeed && (
                  <span className="text-[11px] text-[#064E3B] font-medium">
                    · Drip ({order.runs} runs)
                  </span>
                )}
              </div>
            </div>
          </div>

          <span
            className={`shrink-0 inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold whitespace-nowrap ${
              isCompleted
                ? 'bg-[#ECFDF5] text-[#064E3B]'
                : isStopped
                  ? 'bg-[#FFF7ED] text-[#C2410C]'
                  : isPending
                    ? 'bg-[#F5F4F0] text-[#5B6270]'
                    : 'bg-[#059669] text-white'
            }`}
          >
            {statusBadgeLabel}
          </span>
        </div>

        {/* Active Order Progress Block */}
        {!isCompleted && !isStopped && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] tabular-nums">
              <span className="font-semibold text-[#151922] inline-flex items-center gap-1.5">
                <span className="text-[#059669]">{realPct}%</span>
                <span className="text-[#C8C2B6]" aria-hidden="true">·</span>
                <Clock className="w-3.5 h-3.5 text-[#5B6270]" strokeWidth={1.75} />
                <span>{etaLabel}</span>
              </span>
              <span className="text-[11px] text-[#5B6270]">
                Synced {syncedAgoLabel}
              </span>
            </div>

            {/* Sleek 6px Emerald Progress Track (GPU transform) */}
            <div className="h-1.5 w-full rounded-full bg-[#E8E4DC] overflow-hidden">
              <div
                className="h-full w-full rounded-full bg-[#059669] origin-left transition-transform duration-500 ease-out"
                style={{ transform: `scaleX(${progressScale})` }}
              />
            </div>

            {/* Inner Soft Proof Strip */}
            <div className="rounded-[12px] bg-[#F5F4F0] px-3 py-2 text-[12px] text-[#5B6270] flex flex-wrap items-center justify-between gap-1.5 tabular-nums">
              {hasStartCount ? (
                <span>
                  Before: <strong className="text-[#151922]">{order.startCount!.toLocaleString('en-IN')}</strong>
                  {' → '}
                  Now: <strong className="text-[#064E3B]">{currentLiveCount.toLocaleString('en-IN')}</strong>
                  {' · '}
                  Target: <strong className="text-[#151922]">{targetLiveCount.toLocaleString('en-IN')}</strong>
                </span>
              ) : (
                <span>
                  Delivered: <strong className="text-[#064E3B]">{realDelivered.toLocaleString('en-IN')}</strong>
                  {' · '}
                  Target: <strong className="text-[#151922]">{order.quantity.toLocaleString('en-IN')}</strong>
                </span>
              )}
              {isPartial && (order.refundedPaise ?? 0) > 0 && (
                <span className="text-[11px] font-semibold text-[#064E3B]">
                  Pro-rata refunded +{formatInr(order.refundedPaise!)}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Completed Order Before -> After Proof Strip */}
        {isCompleted && (
          <div className="rounded-[12px] bg-[#F5F4F0] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] tabular-nums">
            <span className="font-medium text-[#151922] inline-flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-[#059669] shrink-0" strokeWidth={2.25} />
              <span>
                {growthProof
                  ? growthProof.label
                  : `Delivered ${order.quantity.toLocaleString('en-IN')} units`}
              </span>
            </span>
            {order.refillProtected && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#064E3B]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#059669]" strokeWidth={1.75} />
                30D Protected
              </span>
            )}
          </div>
        )}

        {/* Refunded / Canceled Order Proof Strip */}
        {isStopped && (
          <div
            role="note"
            className="rounded-[12px] bg-[#FFF7ED] border border-[#EA580C]/20 px-3.5 py-2.5 flex items-start gap-2 text-[12px] text-[#C2410C]"
          >
            <Wallet className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5" strokeWidth={1.75} />
            <div className="space-y-0.5 leading-snug">
              {isRefunded ? (
                <p className="font-semibold tabular-nums">
                  {formatInr(order.refundedPaise ?? order.chargedPaise)} returned to wallet
                </p>
              ) : (
                <p className="font-semibold">Order canceled</p>
              )}
              <p className="text-[11px] text-[#9A3412]">
                Make sure the target account is Public and the link is valid before reordering.
              </p>
            </div>
          </div>
        )}

        {order.founderNote && order.founderNote.trim().length > 0 && (
          <div
            role="note"
            className="rounded-[12px] border border-[#059669]/20 bg-[#ECFDF5]/60 px-3 py-2 text-xs text-[#151922] leading-snug"
          >
            <span className="font-semibold text-[#064E3B]">Support note:</span>{' '}
            <span>{order.founderNote}</span>
          </div>
        )}

        {/* Footer Price & Clean Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#F2EFE9]">
          <div className="font-display text-[17px] font-semibold text-[#151922] tabular-nums">
            {formatInr(order.chargedPaise)}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isCompleted && !isStopped && (
              <button
                type="button"
                onClick={() => onSync(order.id)}
                disabled={isSyncing}
                className="min-h-[40px] px-3 py-1.5 rounded-[12px] border border-[#E8E4DC] bg-white hover:border-[#059669] text-[12px] font-semibold text-[#151922] inline-flex items-center gap-1.5 cursor-pointer active:scale-[0.98] transition-colors transition-transform duration-[140ms] ease-out whitespace-nowrap"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-[#059669] ${isSyncing ? 'animate-spin' : ''}`}
                  strokeWidth={1.75}
                />
                <span>{isSyncing ? 'Syncing...' : 'Refresh'}</span>
              </button>
            )}

            {isCompleted && order.refillProtected && (
              <button
                type="button"
                disabled={refillOnCooldown || isRefilling}
                onClick={() => onRefill(order.id)}
                className="min-h-[40px] px-3 py-1.5 rounded-[12px] border border-[#059669]/30 bg-[#ECFDF5] hover:bg-[#D1FAE5] text-[12px] font-semibold text-[#064E3B] inline-flex items-center gap-1.5 cursor-pointer active:scale-[0.98] transition-colors transition-transform duration-[140ms] ease-out whitespace-nowrap disabled:opacity-65"
              >
                <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>
                  {isRefilling
                    ? 'Requesting...'
                    : refillOnCooldown
                      ? `Refill (${cooldownHours}h)`
                      : 'Refill'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onReorder(order)}
              className="min-h-[40px] px-3.5 py-1.5 rounded-[12px] border border-[#E8E4DC] bg-white hover:border-[#059669] hover:text-[#064E3B] text-[12px] font-semibold text-[#151922] inline-flex items-center gap-1.5 cursor-pointer active:scale-[0.98] whitespace-nowrap transition-colors transition-transform duration-[140ms] ease-out"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#059669]" strokeWidth={1.75} />
              <span>Reorder</span>
            </button>

            <button
              type="button"
              onClick={() => onCopyReceipt(order)}
              aria-label={`Copy receipt for order ${order.orderCode}`}
              className="min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded-[12px] border border-[#E8E4DC] bg-white hover:bg-[#F5F4F0] text-[12px] font-semibold text-[#5B6270] inline-flex items-center justify-center gap-1 cursor-pointer active:scale-[0.98] transition-colors transition-transform duration-[140ms] ease-out whitespace-nowrap"
            >
              {isCopied ? (
                <Check className="w-3.5 h-3.5 text-[#059669]" strokeWidth={2} />
              ) : (
                <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
              )}
              <span className="hidden sm:inline">
                {isCopied ? 'Copied' : 'Receipt'}
              </span>
            </button>
          </div>
        </div>
      </article>
    );
  },
);

OrderCard.displayName = 'OrderCard';

export const OrdersPassbookView: React.FC<OrdersPassbookViewProps> = ({
  orders,
  ledger,
  deposits,
  loading = false,
  onReorder,
  onRefreshStatus,
  onRefreshActiveOrders,
  onRequestRefill,
}) => {
  const [tab, setTab] = useState<OrderTab>('All');
  const [, startTabTransition] = useTransition();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<number | null>(null);
  const [refillingId, setRefillingId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasActiveOrders = useMemo(
    () => orders.some((o) => isActiveOrderStatus(o.status)),
    [orders],
  );
  const hasActiveOrdersRef = useRef(hasActiveOrders);
  hasActiveOrdersRef.current = hasActiveOrders;
  const autoRefreshingRef = useRef(false);

  // Relative timestamp ticker: paused when tab is hidden or when there are no active orders
  useEffect(() => {
    if (!hasActiveOrders) return;
    const t = window.setInterval(() => {
      if (!document.hidden) setNowMs(Date.now());
    }, 30_000);
    const onVisibilityChange = () => {
      if (!document.hidden) setNowMs(Date.now());
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [hasActiveOrders]);

  // Live auto-refresh ONLY when at least one order is actively in progress, paused when tab is hidden
  useEffect(() => {
    if (!hasActiveOrders) return;

    const runRefresh = async () => {
      if (document.hidden || !hasActiveOrdersRef.current || autoRefreshingRef.current) return;
      autoRefreshingRef.current = true;
      try {
        await onRefreshActiveOrders();
      } finally {
        autoRefreshingRef.current = false;
      }
    };

    void runRefresh();

    const timer = window.setInterval(() => {
      void runRefresh();
    }, AUTO_REFRESH_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (!document.hidden) {
        void runRefresh();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [hasActiveOrders, onRefreshActiveOrders]);

  const filteredOrders = useMemo(() => {
    if (tab === 'All') return orders;
    if (tab === 'Active') {
      return orders.filter((o) => isActiveOrderStatus(o.status) || o.status === 'Partial');
    }
    if (tab === 'Refunded') {
      return orders.filter(
        (o) =>
          o.status === 'Refunded' || o.status === 'Canceled' || o.status === 'Cancelled',
      );
    }
    return orders.filter((o) => o.status === 'Completed');
  }, [orders, tab]);

  const handleCopyReceipt = useCallback(async (order: OrderItem) => {
    const receipt = [
      `GOD PANEL Receipt`,
      `Order: #${order.orderCode}`,
      `Package: ${order.serviceName}`,
      `Quantity: ${order.quantity.toLocaleString('en-IN')}`,
      `Charged: ${formatInr(order.chargedPaise)}`,
      `Status: ${order.status}`,
      `Link: ${order.link}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(receipt);
      setCopiedId(order.orderCode);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setNotice(`Receipt #${order.orderCode} ready to save.`);
    }
  }, []);

  const handleSync = useCallback(
    async (orderId: number) => {
      setSyncingId(orderId);
      await onRefreshStatus(orderId);
      setSyncingId(null);
    },
    [onRefreshStatus],
  );

  const handleRefill = useCallback(
    async (orderId: number) => {
      setRefillingId(orderId);
      setNotice(null);
      const res = await onRequestRefill(orderId);
      setRefillingId(null);
      if (res.message) setNotice(res.message);
    },
    [onRequestRefill],
  );

  const pendingDeposits = deposits.filter((d) => d.status === 'pending');

  return (
    <div className="space-y-5 min-w-0">
      {/* In-Flow Porcelain Status Filter Pill (zero backdrop-filter cost during scroll) */}
      <div
        className="porcelain-pill rounded-full p-1.5 grid grid-cols-4 gap-1"
        role="tablist"
        aria-label="Filter orders by status"
      >
        {(['All', 'Active', 'Completed', 'Refunded'] as OrderTab[]).map((t) => {
          const active = tab === t;
          return (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => startTabTransition(() => setTab(t))}
              className={`min-h-[38px] px-2 py-1.5 rounded-full text-[12px] sm:text-[13px] font-semibold transition-colors transition-transform duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.98] cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#059669] text-white shadow-xs'
                  : 'text-[#5B6270] hover:text-[#151922]'
              }`}
            >
              {t}
            </button>
          );
        })}
      </div>

      {/* Heading */}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-[24px] sm:text-[26px] font-semibold text-[#151922] tracking-[-0.02em] leading-[1.2]">
            Your Orders
          </h1>
          <p className="text-[12px] text-[#5B6270] mt-0.5">
            Real-time delivery progress, live ETA, and automatic refund protection
          </p>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="rounded-[16px] border border-[#059669]/25 bg-[#ECFDF5] px-4 py-3 text-xs font-medium text-[#064E3B]"
        >
          {notice}
        </div>
      )}

      {/* Orders List — Layer 1 Opaque Porcelain White Cards */}
      <section className="space-y-3.5" aria-label="Orders list">
        {loading && orders.length === 0 ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading orders">
            {[0, 1, 2].map((slot) => (
              <div key={slot} className="porcelain-card p-5 space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-2 flex-1">
                    <div className="h-4 w-3/4 rounded-lg porcelain-skeleton" />
                    <div className="h-3 w-1/2 rounded-lg porcelain-skeleton" />
                  </div>
                  <div className="h-6 w-24 rounded-full porcelain-skeleton-emerald shrink-0" />
                </div>
                <div className="h-1.5 w-full rounded-full porcelain-skeleton" />
                <div className="h-9 w-full rounded-[12px] porcelain-skeleton" />
              </div>
            ))}
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="porcelain-card p-8 text-center space-y-2">
            <p className="font-display text-lg font-semibold text-[#151922]">
              {tab === 'All' ? 'No orders yet' : `No ${tab.toLowerCase()} orders`}
            </p>
            <p className="text-xs text-[#5B6270]">
              Place your first curated package in the Order tab to track live progress here.
            </p>
          </div>
        ) : (
          filteredOrders.map((order, idx) => (
            <OrderCard
              key={order.id}
              order={order}
              idx={idx}
              nowMs={nowMs}
              isSyncing={syncingId === order.id}
              isRefilling={refillingId === order.id}
              isCopied={copiedId === order.orderCode}
              onSync={handleSync}
              onRefill={handleRefill}
              onReorder={onReorder}
              onCopyReceipt={handleCopyReceipt}
            />
          ))
        )}
      </section>

      {/* Pending UPI Deposits Banner if any */}
      {pendingDeposits.length > 0 && (
        <section className="porcelain-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-[#151922]">Pending UPI Verifications</h2>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C2410C] tabular-nums">
              <span className="w-2 h-2 rounded-full bg-[#EA580C]" aria-hidden="true" />
              {pendingDeposits.length} awaiting approval
            </span>
          </div>
          <div className="divide-y divide-[#E8E4DC]">
            {pendingDeposits.map((dep) => (
              <div key={dep.utr} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-[#151922] flex flex-wrap items-center gap-1.5">
                    <span>
                      UPI Deposit · <span className="font-mono tabular-nums">{dep.utr}</span>
                    </span>
                    {dep.promoCode && (
                      <span className="rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[10px] font-semibold text-[#064E3B]">
                        Promo: {dep.promoCode}
                      </span>
                    )}
                  </div>
                  <div className="text-[#5B6270] mt-0.5 inline-flex items-center gap-1">
                    {dep.aiVerified && (
                      <>
                        <Check className="w-3 h-3 text-[#059669]" strokeWidth={2.25} />
                        <span>AI Screenshot Match ·</span>
                      </>
                    )}
                    <span>Usually credited in 2–5 mins</span>
                  </div>
                </div>
                <span className="font-display font-semibold text-sm text-[#C2410C] tabular-nums shrink-0">
                  +{formatInr(dep.amountPaise)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Wallet Passbook Card */}
      <section className="porcelain-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-[18px] font-semibold text-[#151922] tracking-[-0.01em]">
            Wallet Passbook
          </h2>
          <span className="text-xs font-medium text-[#5B6270] tabular-nums">
            {ledger.length} entries
          </span>
        </div>

        {ledger.length === 0 ? (
          <p className="text-xs text-[#5B6270] py-4 text-center">
            Your UPI deposits, Mystery GOD TOKEN rewards, orders, and auto-refunds appear here chronologically.
          </p>
        ) : (
          <div className="divide-y divide-[#E8E4DC]">
            {ledger.map((entry) => {
              const isCredit = entry.amountPaise >= 0;
              const isMembership = entry.type === 'membership_purchase';
              const isToken =
                entry.type === 'mystery_token' ||
                entry.type === 'promo_bonus' ||
                entry.type === 'welcome_bonus';
              return (
                <div
                  key={entry.id}
                  className="list-item-virtual py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-9 h-9 rounded-[12px] flex items-center justify-center shrink-0 ${
                        isMembership || isToken
                          ? 'bg-[#FFF7ED] text-[#EA580C]'
                          : isCredit
                            ? 'bg-[#ECFDF5] text-[#059669]'
                            : 'bg-[#F5F4F0] text-[#5B6270]'
                      }`}
                    >
                      {isMembership ? (
                        <Crown className="w-4 h-4" strokeWidth={1.75} />
                      ) : isToken ? (
                        <Sparkles className="w-4 h-4" strokeWidth={1.75} />
                      ) : isCredit ? (
                        <ArrowDownLeft className="w-4 h-4" strokeWidth={1.75} />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" strokeWidth={1.75} />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[#151922] truncate">
                        {entry.title}
                      </div>
                      <div className="text-[11px] text-[#5B6270] mt-0.5 tabular-nums">
                        {new Date(entry.createdAt).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                  </div>

                  <div
                    className={`font-display text-[15px] font-semibold tabular-nums shrink-0 ${
                      isCredit ? 'text-[#059669]' : 'text-[#151922]'
                    }`}
                  >
                    {isCredit ? '+' : '-'}
                    {formatInr(Math.abs(entry.amountPaise))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
