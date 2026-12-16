import React, { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MessageSquare,
  RefreshCw,
  Repeat2,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import {
  computeCompletedGrowthProof,
  formatInr,
  formatRelativeSyncAgo,
  isActiveOrderStatus,
} from '../shared/catalog';
import {
  filterFounderOrders,
  sanitizeExternalHref,
  type FounderOrderStatusFilter,
} from '../shared/founderConsole';
import type {
  FounderCancelPayload,
  FounderCancelResult,
  FounderOrderItem,
  FounderOrderStatusCheckResult,
  FounderRefillResult,
  FounderReorderPayload,
  FounderReorderResult,
  FounderSyncAllOrdersResult,
  ServiceCatalogItem,
} from '../lib/types';
import { FounderCancelModal, FounderReorderModal } from './FounderOrderActionModals';

interface FounderOrdersMonitorProps {
  orders: FounderOrderItem[];
  services: ServiceCatalogItem[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onSyncAllActive: () => Promise<FounderSyncAllOrdersResult>;
  onCheckOrderStatus: (orderId: number) => Promise<FounderOrderStatusCheckResult>;
  onRefundOrder: (orderId: number) => Promise<{
    ok: boolean;
    error?: string;
    refundedPaise?: number;
    order?: FounderOrderItem;
  }>;
  onReorderOrder: (orderId: number, payload: FounderReorderPayload) => Promise<FounderReorderResult>;
  onCancelOrder: (orderId: number, payload: FounderCancelPayload) => Promise<FounderCancelResult>;
  onRefillOrder: (orderId: number) => Promise<FounderRefillResult>;
  onSelectUser: (userId: string) => void;
  onToast: (kind: 'ok' | 'err', text: string) => void;
}

const STATUS_TABS: Array<{ id: FounderOrderStatusFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Pending / In Progress' },
  { id: 'completed', label: 'Completed' },
  { id: 'partial', label: 'Partial' },
  { id: 'refunded', label: 'Canceled / Refunded' },
];

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStatusPillClass(status: string): string {
  const s = status.trim().toLowerCase();
  if (s === 'completed') return 'bg-[#ECFDF5] border-[#059669]/30 text-[#064E3B]';
  if (s === 'refunded' || s === 'canceled' || s === 'cancelled' || s === 'failed') {
    return 'bg-[#FEF2F2] border-[#DC2626]/30 text-[#991B1B]';
  }
  if (s === 'partial') return 'bg-[#FFF7ED] border-[#EA580C]/35 text-[#9A3412]';
  return 'bg-[#F8F7F4] border-[#E5E1D8] text-[#151922]';
}

export const FounderOrdersMonitor: React.FC<FounderOrdersMonitorProps> = ({
  orders,
  services,
  loading,
  onRefresh,
  onSyncAllActive,
  onCheckOrderStatus,
  onRefundOrder,
  onReorderOrder,
  onCancelOrder,
  onRefillOrder,
  onSelectUser,
  onToast,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<FounderOrderStatusFilter>('all');
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncSummary, setSyncSummary] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmRefundId, setConfirmRefundId] = useState<number | null>(null);
  const [reorderTarget, setReorderTarget] = useState<FounderOrderItem | null>(null);
  const [cancelTarget, setCancelTarget] = useState<FounderOrderItem | null>(null);
  const [liveResponses, setLiveResponses] = useState<Record<number, string>>({});
  const [visibleLimit, setVisibleLimit] = useState(40);
  const [nowMs, setNowMs] = useState(() => Date.now());

  React.useEffect(() => {
    const t = window.setInterval(() => {
      if (!document.hidden) {
        setNowMs(Date.now());
      }
    }, 30_000);
    return () => window.clearInterval(t);
  }, []);

  const counts = useMemo(() => {
    let active = 0;
    let completed = 0;
    let partial = 0;
    let refunded = 0;
    for (const o of orders) {
      const s = o.status.trim().toLowerCase();
      if (isActiveOrderStatus(o.status)) active += 1;
      else if (s === 'completed') completed += 1;
      else if (s === 'partial') partial += 1;
      else if (s === 'refunded' || s === 'canceled' || s === 'cancelled' || s === 'failed') {
        refunded += 1;
      }
    }
    return { all: orders.length, active, completed, partial, refunded };
  }, [orders]);

  const filteredOrders = useMemo(
    () => filterFounderOrders(orders, search, statusFilter),
    [orders, search, statusFilter],
  );

  const handleSyncAll = async () => {
    setSyncingAll(true);
    setSyncSummary(null);
    const res = await onSyncAllActive();
    setSyncingAll(false);
    if (res.ok) {
      const msg = res.summary || `Synced ${res.syncedCount ?? 0} active orders.`;
      setSyncSummary(msg);
      onToast('ok', msg);
    } else {
      onToast('err', res.error || 'Could not sync active orders.');
    }
  };

  const handleCheckStatus = async (orderId: number) => {
    setBusyKey(`check-${orderId}`);
    const res = await onCheckOrderStatus(orderId);
    setBusyKey(null);
    if (res.ok) {
      const msg = res.message || 'Live order status refreshed.';
      setLiveResponses((prev) => ({ ...prev, [orderId]: msg }));
      onToast('ok', msg);
    } else {
      onToast('err', res.error || 'Could not query live supplier status.');
    }
  };

  const handleRefund = async (order: FounderOrderItem) => {
    setBusyKey(`refund-${order.id}`);
    const res = await onRefundOrder(order.id);
    setBusyKey(null);
    setConfirmRefundId(null);
    if (res.ok) {
      const amt = res.refundedPaise ?? Math.max(0, order.chargedPaise - (order.refundedPaise ?? 0));
      const msg = `Founder Refund credited ${formatInr(amt)} for #${order.orderCode}.`;
      setLiveResponses((prev) => ({ ...prev, [order.id]: msg }));
      onToast('ok', msg);
    } else {
      onToast('err', res.error || 'Could not process manual refund.');
    }
  };

  const handleTriggerRefill = async (order: FounderOrderItem) => {
    setBusyKey(`refill-${order.id}`);
    const res = await onRefillOrder(order.id);
    setBusyKey(null);
    if (res.ok) {
      const msg = res.message || `Refill triggered for #${order.orderCode}.`;
      setLiveResponses((prev) => ({ ...prev, [order.id]: msg }));
      onToast('ok', msg);
    } else {
      onToast('err', res.error || 'Could not trigger refill.');
    }
  };

  return (
    <section className="space-y-4">
      <div className="porcelain-card p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-bold text-[#151922]">
              All-Users Live Orders Monitor
            </h2>
            <p className="text-xs text-[#5A6170] mt-0.5">
              Real-time supplier status sync, Founder profit visibility, and idempotent auto/manual refunds.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={loading}
              className="min-h-[40px] px-3 rounded-xl bg-[#F8F7F4] hover:bg-[#ECFDF5] border border-[#E5E1D8] text-xs font-semibold text-[#151922] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Reload</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSyncAll()}
              disabled={syncingAll}
              className="min-h-[40px] px-4 rounded-xl bg-[#059669] hover:bg-[#064E3B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {syncingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>
                {syncingAll
                  ? 'Syncing Active Orders...'
                  : `Sync All Active (${counts.active})`}
              </span>
            </button>
          </div>
        </div>

        {syncSummary && (
          <div className="rounded-xl bg-[#ECFDF5] border border-[#059669]/30 px-3.5 py-2.5 text-xs font-semibold text-[#064E3B] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" />
            <span>{syncSummary}</span>
          </div>
        )}

        {/* Search + Filter Controls */}
        <div className="space-y-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[#5A6170] absolute left-3.5 inset-y-0 my-auto pointer-events-none" />
            <input
              type="search"
              aria-label="Search orders by order ID, user email, service name, or link"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleLimit(40);
              }}
              placeholder="Search #GP-XXXX, user email, service name, target link, or supplier ID..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] text-xs sm:text-sm text-[#151922] focus:outline-none focus:border-[#059669] focus:bg-white"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {STATUS_TABS.map((t) => {
              const active = statusFilter === t.id;
              const count = counts[t.id];
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(t.id);
                    setVisibleLimit(40);
                  }}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#064E3B] text-white border-[#064E3B]'
                      : 'bg-white text-[#5A6170] border-[#E5E1D8] hover:text-[#151922] hover:bg-[#F8F7F4]'
                  }`}
                >
                  {t.label} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {/* Orders List */}
        {loading && orders.length === 0 ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[#5A6170]">
            <Loader2 className="w-5 h-5 text-[#059669] animate-spin" />
            <span>Loading live orders across all users...</span>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#E5E1D8] bg-[#F8F7F4] p-8 text-center">
            <p className="text-sm font-semibold text-[#151922]">No matching orders</p>
            <p className="text-xs text-[#5A6170] mt-1">
              Try clearing your search or switching the status filter above.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredOrders.slice(0, visibleLimit).map((ord) => {
              const safeHref = sanitizeExternalHref(ord.link);
              const pct =
                ord.quantity > 0
                  ? Math.min(100, Math.round((ord.deliveredCount / ord.quantity) * 100))
                  : 0;
              const isChecking = busyKey === `check-${ord.id}`;
              const isRefunding = busyKey === `refund-${ord.id}`;
              const isRefilling = busyKey === `refill-${ord.id}`;
              const remainingRefundPaise = Math.max(0, ord.chargedPaise - (ord.refundedPaise ?? 0));
              const canManualRefund = ord.status !== 'Refunded' && remainingRefundPaise > 0;
              const canCancel = ord.status !== 'Completed';
              const canFounderRefill =
                ord.status === 'Completed' && ord.refillProtected && Boolean(ord.upstreamOrderId);

              return (
                <article
                  key={ord.id}
                  className="rounded-2xl border border-[#E5E1D8] bg-[#F8F7F4]/70 p-3.5 sm:p-4 space-y-3 min-w-0"
                >
                  {/* Top Row: Order Code, Timestamp, User & Status */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                        <span className="font-mono font-bold text-[#151922]">#{ord.orderCode}</span>
                        <span className="text-[#8A919E]" aria-hidden="true">·</span>
                        <span className="text-[#5A6170] tabular-nums">{formatDateTime(ord.createdAt)}</span>
                        {(ord.retryCount ?? 0) > 0 && (
                          <>
                            <span className="text-[#8A919E]" aria-hidden="true">·</span>
                            <span className="font-semibold text-[#064E3B]">Retry #{ord.retryCount}</span>
                          </>
                        )}
                        {ord.userMembershipTier === 'ultra' && (
                          <>
                            <span className="text-[#8A919E]" aria-hidden="true">·</span>
                            <span className="font-bold text-[#EA580C]">GOD ULTRA</span>
                          </>
                        )}
                        {ord.userMembershipTier === 'premium' && (
                          <>
                            <span className="text-[#8A919E]" aria-hidden="true">·</span>
                            <span className="font-bold text-[#059669]">GOD PREMIUM</span>
                          </>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onSelectUser(ord.userUid)}
                        className="text-xs font-medium text-[#064E3B] hover:underline truncate max-w-full block text-left cursor-pointer"
                      >
                        {ord.userName} ({ord.userEmail})
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      {(ord.refundedPaise ?? 0) > 0 && (
                        <span className="text-[11px] font-bold text-[#991B1B] bg-[#FEF2F2] border border-[#DC2626]/25 px-2 py-0.5 rounded-lg tabular-nums">
                          Refunded {formatInr(ord.refundedPaise ?? 0)}
                        </span>
                      )}
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${getStatusPillClass(ord.status)}`}
                      >
                        {ord.status}
                      </span>
                    </div>
                  </div>

                  {/* Service Name & Target Link */}
                  <div className="space-y-1 min-w-0">
                    <div className="text-sm font-semibold text-[#151922] leading-snug">
                      {ord.serviceName}{' '}
                      <span className="text-xs font-normal text-[#5A6170]">({ord.platform})</span>
                    </div>
                    {safeHref ? (
                      <a
                        href={safeHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-[#064E3B] hover:underline max-w-full"
                      >
                        <span className="truncate">{ord.link}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    ) : (
                      <div className="text-xs text-[#5A6170] truncate">{ord.link}</div>
                    )}
                  </div>

                  {/* Progress & Counts */}
                  {(() => {
                    const isCompletedOrder = ord.status === 'Completed';
                    const isStoppedOrder =
                      ord.status === 'Refunded' ||
                      ord.status === 'Canceled' ||
                      ord.status === 'Cancelled' ||
                      ord.status === 'Failed';
                    const realDelivered = isCompletedOrder
                      ? ord.quantity
                      : isStoppedOrder
                        ? 0
                        : Math.max(0, Math.min(ord.quantity, ord.deliveredCount));
                    const remaining = Math.max(0, ord.quantity - realDelivered);
                    const isQueuedZero =
                      !isCompletedOrder && !isStoppedOrder && realDelivered === 0;
                    const growthProof = computeCompletedGrowthProof({
                      status: ord.status,
                      quantity: ord.quantity,
                      deliveredCount: realDelivered,
                      startCount: ord.startCount,
                    });
                    const syncedAgo = formatRelativeSyncAgo(ord.updatedAt ?? ord.createdAt, nowMs);

                    return (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5A6170] tabular-nums">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                            {isCompletedOrder ? (
                              <span className="font-semibold text-[#064E3B]">
                                {growthProof?.label ?? `+${ord.quantity.toLocaleString('en-IN')} delivered`}
                              </span>
                            ) : isQueuedZero ? (
                              <span className="font-semibold text-[#5A6170]">
                                Queued / Starting (0 / {ord.quantity.toLocaleString('en-IN')})
                              </span>
                            ) : (
                              <span>
                                <strong className="text-[#151922]">
                                  {realDelivered.toLocaleString('en-IN')} / {ord.quantity.toLocaleString('en-IN')}
                                </strong>{' '}
                                delivered ({pct}%) · {remaining.toLocaleString('en-IN')} remaining
                              </span>
                            )}
                            {ord.startCount !== null && ord.startCount !== undefined && !isCompletedOrder && (
                              <span>
                                Start{' '}
                                <strong className="text-[#151922]">
                                  {ord.startCount.toLocaleString('en-IN')}
                                </strong>
                              </span>
                            )}
                          </div>
                          <span className="font-semibold text-[#064E3B] whitespace-nowrap">
                            {ord.estimatedCompletionLabel
                              ? `${ord.estimatedCompletionLabel} · `
                              : ''}
                            Last synced {syncedAgo}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-[#E5E1D8] overflow-hidden">
                          <div
                            className={`h-full w-full rounded-full origin-left transition-transform duration-300 ease-out ${
                              ord.status === 'Refunded'
                                ? 'bg-[#DC2626]'
                                : ord.status === 'Partial'
                                  ? 'bg-[#EA580C]'
                                  : 'bg-[#059669]'
                            }`}
                            style={{ transform: `scaleX(${isQueuedZero ? 0 : Math.max(0, Math.min(1, pct / 100))})` }}
                          />
                        </div>
                      </div>
                    );
                  })()}

                  {/* Founder-Only Financial Breakdown */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2.5 border-t border-[#E5E1D8]/80 text-xs tabular-nums">
                    <div className="min-w-0">
                      <div className="text-[10px] text-[#5A6170]">Charged</div>
                      <div className="font-mono font-bold text-[#151922]">
                        {formatInr(ord.chargedPaise)}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] text-[#5A6170]">Wholesale Cost</div>
                      <div className="font-mono font-semibold text-[#5A6170]">
                        {formatInr(ord.wholesaleCostPaise)}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] text-[#5A6170]">Net Profit</div>
                      <div
                        className={`font-mono font-bold ${
                          ord.netProfitPaise > 0 ? 'text-[#059669]' : 'text-[#5A6170]'
                        }`}
                      >
                        {formatInr(ord.netProfitPaise)}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] text-[#5A6170]">Supplier Order ID</div>
                      <div className="font-mono font-semibold text-[#151922] truncate">
                        {ord.upstreamOrderId ? `#${ord.upstreamOrderId}` : '—'}
                      </div>
                    </div>
                  </div>

                  {/* Founder Note & Last Refill Timestamp */}
                  {(ord.founderNote || ord.lastRefillAt) && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      {ord.founderNote && (
                        <div className="rounded-xl bg-white border border-[#E5E1D8] px-2.5 py-1.5 text-[#151922] inline-flex items-start gap-1.5 max-w-full">
                          <MessageSquare className="w-3.5 h-3.5 text-[#059669] shrink-0 mt-0.5" />
                          <span className="break-words">
                            <strong className="text-[#064E3B]">Note:</strong> {ord.founderNote}
                          </span>
                        </div>
                      )}
                      {ord.lastRefillAt && (
                        <span className="text-[#064E3B] font-semibold">
                          Refilled {formatDateTime(ord.lastRefillAt)}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Instant Live Sync / Recovery Feedback Banner */}
                  {liveResponses[ord.id] && (
                    <div className="rounded-xl bg-[#ECFDF5] border border-[#059669]/25 px-3 py-2 text-xs font-medium text-[#064E3B]">
                      {liveResponses[ord.id]}
                    </div>
                  )}

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {ord.upstreamOrderId && (
                      <button
                        type="button"
                        disabled={isChecking}
                        onClick={() => void handleCheckStatus(ord.id)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-white hover:bg-[#ECFDF5] border border-[#059669]/35 text-[#064E3B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
                        <span>{isChecking ? 'Checking Supplier...' : 'Check Live Status'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setReorderTarget(ord)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[#059669]/35 text-[#064E3B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Repeat2 className="w-3.5 h-3.5" />
                      <span>Re-Order</span>
                    </button>

                    {canFounderRefill && (
                      <button
                        type="button"
                        disabled={isRefilling}
                        onClick={() => void handleTriggerRefill(ord)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-white hover:bg-[#ECFDF5] border border-[#059669]/35 text-[#064E3B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 text-[#059669]" />
                        <span>{isRefilling ? 'Triggering Refill...' : 'Trigger Refill'}</span>
                      </button>
                    )}

                    {canCancel && (
                      <button
                        type="button"
                        onClick={() => setCancelTarget(ord)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-white hover:bg-[#FEF2F2] border border-[#DC2626]/30 text-[#991B1B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>Cancel</span>
                      </button>
                    )}

                    {canManualRefund &&
                      (confirmRefundId === ord.id ? (
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            disabled={isRefunding}
                            onClick={() => void handleRefund(ord)}
                            className="min-h-[38px] px-3.5 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                          >
                            {isRefunding
                              ? 'Refunding...'
                              : `Confirm Refund ${formatInr(remainingRefundPaise)}`}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRefundId(null)}
                            className="min-h-[38px] px-3 rounded-xl bg-white border border-[#E5E1D8] text-xs font-semibold text-[#5A6170] cursor-pointer"
                          >
                            Back
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRefundId(ord.id)}
                          className="min-h-[38px] px-3.5 rounded-xl bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#EA580C]/35 text-[#9A3412] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Manual Refund</span>
                        </button>
                      ))}
                  </div>
                </article>
              );
            })}

            {filteredOrders.length > visibleLimit && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + 40)}
                  className="min-h-[40px] px-4 rounded-xl bg-white hover:bg-[#ECFDF5] border border-[#E5E1D8] text-xs font-semibold text-[#064E3B] cursor-pointer"
                >
                  Show More Orders ({filteredOrders.length - visibleLimit} remaining)
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Shared Founder Re-Order & Cancel Modals */}
      <FounderReorderModal
        order={reorderTarget}
        services={services}
        onClose={() => setReorderTarget(null)}
        onSubmit={onReorderOrder}
        onSuccess={(res) => {
          if (res.order) {
            setLiveResponses((prev) => ({
              ...prev,
              [res.order!.id]: res.message || `Re-ordered #${res.order!.orderCode}.`,
            }));
          }
          onToast('ok', res.message || 'Order re-dispatched live.');
        }}
      />
      <FounderCancelModal
        order={cancelTarget}
        onClose={() => setCancelTarget(null)}
        onSubmit={onCancelOrder}
        onSuccess={(res) => {
          if (res.order) {
            setLiveResponses((prev) => ({
              ...prev,
              [res.order!.id]: res.message || `Order #${res.order!.orderCode} updated.`,
            }));
          }
          onToast('ok', res.message || 'Order canceled.');
        }}
      />
    </section>
  );
};
