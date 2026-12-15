import React, { useEffect, useState } from 'react';
import {
  Ban,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Loader2,
  MessageSquare,
  Minus,
  Plus,
  RefreshCw,
  Repeat2,
  RotateCcw,
  ShieldCheck,
  Wallet,
  X,
  ZoomIn,
} from 'lucide-react';
import { formatInr, type MembershipTier } from '../shared/catalog';
import { sanitizeExternalHref } from '../shared/founderConsole';
import type {
  FounderCancelPayload,
  FounderCancelResult,
  FounderOrderItem,
  FounderOrderStatusCheckResult,
  FounderRefillResult,
  FounderReorderPayload,
  FounderReorderResult,
  FounderUserDetailResponse,
  ServiceCatalogItem,
  UpiDepositItem,
} from '../lib/types';
import { FounderCancelModal, FounderReorderModal } from './FounderOrderActionModals';

interface FounderUserDetailDrawerProps {
  userId: string | null;
  detail: FounderUserDetailResponse | null;
  services: ServiceCatalogItem[];
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onReload: (userId: string) => Promise<void>;
  onAdjustBalance: (
    userId: string,
    payload: { mode: 'add' | 'deduct'; amountInr: number; reason: string },
  ) => Promise<{ ok: boolean; error?: string; walletBalancePaise?: number }>;
  onUpdateMembership: (
    userId: string,
    payload: { tier: MembershipTier; days: number; extendIfActive: boolean },
  ) => Promise<{ ok: boolean; error?: string; message?: string }>;
  onSuspendUser: (userId: string, suspended: boolean) => Promise<{ ok: boolean; error?: string }>;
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
  onOpenScreenshot: (deposit: UpiDepositItem) => void;
  onToast: (kind: 'ok' | 'err', text: string) => void;
}

type DrawerSubTab = 'orders' | 'deposits' | 'passbook';

const ADJUST_REASON_PRESETS = ['Founder Bonus', 'Manual Adjustment', 'Order Compensation'];

function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getOrderStatusStyle(status: string): string {
  const s = status.trim().toLowerCase();
  if (s === 'completed') return 'bg-[#ECFDF5] border-[#059669]/30 text-[#064E3B]';
  if (s === 'refunded' || s === 'canceled' || s === 'cancelled' || s === 'failed') {
    return 'bg-[#FEF2F2] border-[#DC2626]/30 text-[#991B1B]';
  }
  if (s === 'partial') return 'bg-[#FFF7ED] border-[#EA580C]/35 text-[#9A3412]';
  return 'bg-[#F8F7F4] border-[#E5E1D8] text-[#151922]';
}

export const FounderUserDetailDrawer: React.FC<FounderUserDetailDrawerProps> = ({
  userId,
  detail,
  services,
  loading,
  error,
  onClose,
  onReload,
  onAdjustBalance,
  onUpdateMembership,
  onSuspendUser,
  onCheckOrderStatus,
  onRefundOrder,
  onReorderOrder,
  onCancelOrder,
  onRefillOrder,
  onOpenScreenshot,
  onToast,
}) => {
  const [subTab, setSubTab] = useState<DrawerSubTab>('orders');
  const [copiedEmail, setCopiedEmail] = useState(false);

  // Wallet adjustment form state
  const [adjustMode, setAdjustMode] = useState<'add' | 'deduct'>('add');
  const [adjustAmount, setAdjustAmount] = useState('');
  const [adjustReason, setAdjustReason] = useState('Founder Bonus');
  const [adjusting, setAdjusting] = useState(false);

  // Membership manager state
  const [selectedTier, setSelectedTier] = useState<MembershipTier>('none');
  const [membershipDays, setMembershipDays] = useState('30');
  const [savingMembership, setSavingMembership] = useState(false);

  // Per-order action state
  const [busyOrderKey, setBusyOrderKey] = useState<string | null>(null);
  const [confirmRefundOrderId, setConfirmRefundOrderId] = useState<number | null>(null);
  const [reorderTarget, setReorderTarget] = useState<FounderOrderItem | null>(null);
  const [cancelTarget, setCancelTarget] = useState<FounderOrderItem | null>(null);
  const [liveStatusNotes, setLiveStatusNotes] = useState<Record<number, string>>({});
  const [togglingSuspend, setTogglingSuspend] = useState(false);

  useEffect(() => {
    if (detail?.user) {
      setSelectedTier(detail.user.membershipTier);
      setMembershipDays('30');
    }
  }, [detail?.user?.uid, detail?.user?.membershipTier]);

  useEffect(() => {
    if (!userId) return;
    setSubTab('orders');
    setAdjustAmount('');
    setConfirmRefundOrderId(null);
    setLiveStatusNotes({});
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [userId, onClose]);

  if (!userId) return null;

  const user = detail?.user ?? null;
  const initials = (user?.displayName || user?.email || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || 'U';

  const handleCopyEmail = async () => {
    if (!user?.email) return;
    try {
      await navigator.clipboard.writeText(user.email);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      onToast('err', 'Could not copy email to clipboard.');
    }
  };

  const handleSubmitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const amt = Number(adjustAmount);
    const cleanReason = adjustReason.trim();
    if (!Number.isFinite(amt) || amt <= 0) {
      onToast('err', 'Enter a valid adjustment amount in ₹.');
      return;
    }
    if (cleanReason.length < 2) {
      onToast('err', 'Please provide a short reason note.');
      return;
    }
    setAdjusting(true);
    const res = await onAdjustBalance(user.uid, {
      mode: adjustMode,
      amountInr: amt,
      reason: cleanReason,
    });
    setAdjusting(false);
    if (res.ok) {
      setAdjustAmount('');
      onToast(
        'ok',
        `${adjustMode === 'add' ? 'Added' : 'Deducted'} ₹${amt.toFixed(2)} (${cleanReason}) and logged in passbook.`,
      );
      await onReload(user.uid);
    } else {
      onToast('err', res.error || 'Could not adjust wallet balance.');
    }
  };

  const handleSaveMembership = async (extendIfActive: boolean) => {
    if (!user) return;
    const daysNum = Math.max(1, Math.min(365, Math.floor(Number(membershipDays) || 30)));
    setSavingMembership(true);
    const res = await onUpdateMembership(user.uid, {
      tier: selectedTier,
      days: daysNum,
      extendIfActive,
    });
    setSavingMembership(false);
    if (res.ok) {
      onToast('ok', res.message || 'Membership updated.');
      await onReload(user.uid);
    } else {
      onToast('err', res.error || 'Could not update membership.');
    }
  };

  const handleToggleSuspend = async () => {
    if (!user || user.isAdmin) return;
    setTogglingSuspend(true);
    const res = await onSuspendUser(user.uid, !user.isSuspended);
    setTogglingSuspend(false);
    if (res.ok) {
      onToast('ok', user.isSuspended ? 'Account unsuspended.' : 'Account suspended.');
      await onReload(user.uid);
    } else {
      onToast('err', res.error || 'Could not update suspension status.');
    }
  };

  const handleCheckStatus = async (orderId: number) => {
    if (!user) return;
    setBusyOrderKey(`status-${orderId}`);
    const res = await onCheckOrderStatus(orderId);
    setBusyOrderKey(null);
    if (res.ok) {
      if (res.message) {
        setLiveStatusNotes((prev) => ({ ...prev, [orderId]: res.message! }));
        onToast('ok', res.message);
      }
      await onReload(user.uid);
    } else {
      onToast('err', res.error || 'Could not check live supplier status.');
    }
  };

  const handleConfirmRefund = async (order: FounderOrderItem) => {
    if (!user) return;
    setBusyOrderKey(`refund-${order.id}`);
    const res = await onRefundOrder(order.id);
    setBusyOrderKey(null);
    setConfirmRefundOrderId(null);
    if (res.ok) {
      const refundedAmt = res.refundedPaise ?? order.chargedPaise;
      onToast('ok', `Refunded ${formatInr(refundedAmt)} for #${order.orderCode} to user wallet.`);
      await onReload(user.uid);
    } else {
      onToast('err', res.error || 'Could not refund order.');
    }
  };

  const handleTriggerRefill = async (order: FounderOrderItem) => {
    if (!user) return;
    setBusyOrderKey(`refill-${order.id}`);
    const res = await onRefillOrder(order.id);
    setBusyOrderKey(null);
    if (res.ok) {
      const msg = res.message || `Refill triggered for #${order.orderCode}.`;
      setLiveStatusNotes((prev) => ({ ...prev, [order.id]: msg }));
      onToast('ok', msg);
      await onReload(user.uid);
    } else {
      onToast('err', res.error || 'Could not trigger refill.');
    }
  };

  const canExtendSameTier =
    Boolean(user) &&
    selectedTier !== 'none' &&
    user?.membershipTier === selectedTier &&
    Boolean(user?.membershipExpiresAt);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="User Account Detail Drawer"
      onClick={onClose}
      className="fixed inset-0 z-50 bg-[#151922]/45 backdrop-blur-xs flex justify-end overflow-hidden"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl h-full bg-[#F8F7F4] border-l border-[#E5E1D8] shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Sticky Drawer Header */}
        <div className="bg-white/95 backdrop-blur-md border-b border-[#E5E1D8] px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] border border-[#059669]/25 text-[#064E3B] font-display font-bold text-sm flex items-center justify-center shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-display text-base sm:text-lg font-bold text-[#151922] truncate">
                  {user?.displayName ?? 'Loading account...'}
                </h2>
                {user?.membershipTier === 'ultra' && (
                  <span className="text-[11px] font-bold text-[#EA580C]">GOD ULTRA</span>
                )}
                {user?.membershipTier === 'premium' && (
                  <span className="text-[11px] font-bold text-[#059669]">GOD PREMIUM</span>
                )}
                {user?.isSuspended && (
                  <span className="text-[11px] font-bold text-[#991B1B]">Suspended</span>
                )}
              </div>
              {user && (
                <div className="flex items-center gap-1.5 text-xs text-[#5A6170] min-w-0">
                  <span className="truncate">{user.email}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyEmail()}
                    aria-label="Copy user email"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#064E3B] hover:text-[#059669] px-1.5 py-0.5 rounded-md bg-[#ECFDF5] shrink-0 cursor-pointer"
                  >
                    {copiedEmail ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void onReload(userId)}
              disabled={loading}
              aria-label="Reload user details"
              className="min-h-[36px] min-w-[36px] rounded-xl bg-[#F8F7F4] hover:bg-[#ECFDF5] border border-[#E5E1D8] flex items-center justify-center text-[#151922] cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close user detail drawer"
              className="min-h-[36px] min-w-[36px] rounded-xl bg-[#F8F7F4] hover:bg-[#FFF7ED] border border-[#E5E1D8] flex items-center justify-center text-[#5A6170] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Drawer Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {loading && !detail ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-xs text-[#5A6170]">
              <Loader2 className="w-6 h-6 text-[#059669] animate-spin" />
              <span>Loading complete account profile...</span>
            </div>
          ) : error && !detail ? (
            <div className="rounded-2xl border border-[#EA580C]/35 bg-[#FFF7ED] p-4 text-xs text-[#9A3412]">
              {error}
            </div>
          ) : user ? (
            <>
              {/* Account Summary Strip */}
              <div className="porcelain-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5A6170]">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span>Joined {formatShortDate(user.createdAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Ref: <strong className="font-mono text-[#151922]">{user.referralCode}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Tier: <strong className="text-[#064E3B]">{user.spendTier}</strong>
                      {user.spendDiscountPct > 0 ? ` (${user.spendDiscountPct}% off)` : ''}
                    </span>
                  </div>
                  {!user.isAdmin && (
                    <button
                      type="button"
                      disabled={togglingSuspend}
                      onClick={() => void handleToggleSuspend()}
                      className="min-h-[32px] px-2.5 rounded-lg bg-white hover:bg-[#FFF7ED] border border-[#E5E1D8] text-[11px] font-semibold text-[#9A3412] inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                    >
                      <Ban className="w-3 h-3" />
                      <span>{user.isSuspended ? 'Unsuspend Account' : 'Suspend Account'}</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-[#E5E1D8]/70">
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#5A6170]">Wallet Balance</div>
                    <div className="font-display text-lg font-bold text-[#059669] tabular-nums">
                      {formatInr(user.walletBalancePaise)}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#5A6170]">Cashback Vault</div>
                    <div className="font-display text-lg font-bold text-[#EA580C] tabular-nums">
                      {formatInr(user.vaultBalancePaise)}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#5A6170]">30-Day Spend</div>
                    <div className="font-display text-lg font-bold text-[#151922] tabular-nums">
                      {formatInr(user.spend30dPaise)}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#5A6170]">Total Deposits</div>
                    <div className="font-display text-lg font-bold text-[#064E3B] tabular-nums">
                      {formatInr(user.totalDepositsPaise)}
                    </div>
                    <div className="text-[10px] text-[#5A6170] tabular-nums">
                      {user.totalOrdersCount} order{user.totalOrdersCount === 1 ? '' : 's'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Quick Founder Wallet Adjustment */}
              <form onSubmit={handleSubmitAdjust} className="porcelain-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Wallet className="w-4 h-4 text-[#059669]" />
                    <h3 className="text-sm font-bold text-[#151922]">Quick Wallet Adjustment</h3>
                  </div>
                  <div className="inline-flex rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] p-0.5">
                    <button
                      type="button"
                      onClick={() => setAdjustMode('add')}
                      className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                        adjustMode === 'add'
                          ? 'bg-[#059669] text-white'
                          : 'text-[#5A6170] hover:text-[#151922]'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add ₹</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdjustMode('deduct')}
                      className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                        adjustMode === 'deduct'
                          ? 'bg-[#EA580C] text-white'
                          : 'text-[#5A6170] hover:text-[#151922]'
                      }`}
                    >
                      <Minus className="w-3.5 h-3.5" />
                      <span>Deduct ₹</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="min-w-0">
                    <label className="block text-[11px] font-semibold text-[#5A6170] mb-1">
                      Amount (₹)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      step="0.01"
                      required
                      value={adjustAmount}
                      onChange={(e) => setAdjustAmount(e.target.value)}
                      placeholder="e.g. 50"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-sm font-bold text-[#151922] focus:outline-none focus:border-[#059669] focus:bg-white"
                    />
                  </div>
                  <div className="sm:col-span-2 min-w-0">
                    <label className="block text-[11px] font-semibold text-[#5A6170] mb-1">
                      Reason Note (shown in Wallet Passbook)
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={adjustReason}
                      onChange={(e) => setAdjustReason(e.target.value)}
                      placeholder="e.g. Founder Bonus or Manual Adjustment"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] text-xs sm:text-sm text-[#151922] focus:outline-none focus:border-[#059669] focus:bg-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ADJUST_REASON_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setAdjustReason(preset)}
                        className="min-h-[28px] px-2.5 rounded-lg bg-[#F8F7F4] hover:bg-[#ECFDF5] border border-[#E5E1D8] text-[11px] font-medium text-[#5A6170] hover:text-[#064E3B] cursor-pointer"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <button
                    type="submit"
                    disabled={adjusting}
                    className={`min-h-[40px] px-4 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                      adjustMode === 'add'
                        ? 'bg-[#059669] hover:bg-[#064E3B]'
                        : 'bg-[#EA580C] hover:bg-[#C2410C]'
                    }`}
                  >
                    {adjusting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : adjustMode === 'add' ? (
                      <Plus className="w-3.5 h-3.5" />
                    ) : (
                      <Minus className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {adjusting
                        ? 'Applying...'
                        : adjustMode === 'add'
                          ? 'Credit Wallet'
                          : 'Deduct Balance'}
                    </span>
                  </button>
                </div>
              </form>

              {/* Quick Membership Manager */}
              <div className="porcelain-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Crown className="w-4 h-4 text-[#EA580C]" />
                    <h3 className="text-sm font-bold text-[#151922]">Quick Membership Manager</h3>
                  </div>
                  <span className="text-[11px] text-[#5A6170]">
                    {user.membershipTier === 'none'
                      ? 'Current: Standard (None)'
                      : `Current: ${user.membershipTier === 'ultra' ? 'GOD ULTRA' : 'GOD PREMIUM'} · Expires ${formatShortDate(user.membershipExpiresAt)}`}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] p-0.5 flex-wrap">
                    {(['none', 'premium', 'ultra'] as const).map((tierOpt) => {
                      const active = selectedTier === tierOpt;
                      const label =
                        tierOpt === 'none'
                          ? 'None'
                          : tierOpt === 'premium'
                            ? 'GOD PREMIUM'
                            : 'GOD ULTRA';
                      return (
                        <button
                          key={tierOpt}
                          type="button"
                          onClick={() => setSelectedTier(tierOpt)}
                          className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                            active
                              ? tierOpt === 'ultra'
                                ? 'bg-[#EA580C] text-white'
                                : tierOpt === 'premium'
                                  ? 'bg-[#059669] text-white'
                                  : 'bg-[#151922] text-white'
                              : 'text-[#5A6170] hover:text-[#151922]'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>

                  {selectedTier !== 'none' && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={365}
                        aria-label="Membership duration in days"
                        value={membershipDays}
                        onChange={(e) => setMembershipDays(e.target.value)}
                        className="w-16 min-h-[38px] px-2.5 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-xs font-bold text-[#151922]"
                      />
                      <span className="text-xs text-[#5A6170]">days</span>
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 ml-auto flex-wrap">
                    {canExtendSameTier && (
                      <button
                        type="button"
                        disabled={savingMembership}
                        onClick={() => void handleSaveMembership(true)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[#059669]/30 text-[#064E3B] text-xs font-semibold cursor-pointer disabled:opacity-60"
                      >
                        Extend +{Math.max(1, Math.floor(Number(membershipDays) || 30))}d
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={savingMembership}
                      onClick={() => void handleSaveMembership(false)}
                      className="min-h-[38px] px-4 rounded-xl bg-[#151922] hover:bg-[#064E3B] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {savingMembership
                        ? 'Saving...'
                        : selectedTier === 'none'
                          ? 'Revoke Membership'
                          : 'Set Tier'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Drawer Sub-Tabs: Orders / Deposits / Wallet Passbook */}
              <div className="porcelain-card p-1.5 flex items-center gap-1.5 overflow-x-auto">
                {(
                  [
                    { id: 'orders', label: `Orders (${detail?.orders.length ?? 0})` },
                    { id: 'deposits', label: `Deposits (${detail?.deposits.length ?? 0})` },
                    { id: 'passbook', label: `Wallet Passbook (${detail?.ledger.length ?? 0})` },
                  ] as Array<{ id: DrawerSubTab; label: string }>
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSubTab(t.id)}
                    className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      subTab === t.id
                        ? 'bg-[#059669] text-white'
                        : 'text-[#5A6170] hover:bg-[#F8F7F4] hover:text-[#151922]'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* SUB-TAB 1: USER ORDERS */}
              {subTab === 'orders' && (
                <div className="space-y-2.5">
                  {!detail || detail.orders.length === 0 ? (
                    <div className="porcelain-card p-6 text-center text-xs text-[#5A6170]">
                      This account has not placed any orders yet.
                    </div>
                  ) : (
                    detail.orders.map((ord) => {
                      const safeHref = sanitizeExternalHref(ord.link);
                      const isChecking = busyOrderKey === `status-${ord.id}`;
                      const isRefunding = busyOrderKey === `refund-${ord.id}`;
                      const isRefilling = busyOrderKey === `refill-${ord.id}`;
                      const canRefund =
                        ord.status !== 'Refunded' && (ord.refundedPaise ?? 0) < ord.chargedPaise;
                      const canCancel = ord.status !== 'Completed';
                      const canFounderRefill =
                        ord.status === 'Completed' &&
                        ord.refillProtected &&
                        Boolean(ord.upstreamOrderId);
                      const pct =
                        ord.quantity > 0
                          ? Math.min(100, Math.round((ord.deliveredCount / ord.quantity) * 100))
                          : 0;
                      return (
                        <div key={ord.id} className="porcelain-card p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono text-xs font-bold text-[#151922]">
                                  #{ord.orderCode}
                                </span>
                                <span className="text-[11px] text-[#5A6170]">
                                  {formatDateTime(ord.createdAt)}
                                </span>
                                {(ord.retryCount ?? 0) > 0 && (
                                  <span className="text-[11px] font-semibold text-[#064E3B]">
                                    · Retry #{ord.retryCount}
                                  </span>
                                )}
                              </div>
                              <div className="text-xs sm:text-sm font-semibold text-[#151922] mt-0.5 leading-snug">
                                {ord.serviceName}
                              </div>
                            </div>
                            <span
                              className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border shrink-0 ${getOrderStatusStyle(ord.status)}`}
                            >
                              {ord.status}
                            </span>
                          </div>

                          {safeHref ? (
                            <a
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-[#064E3B] hover:underline break-all max-w-full"
                            >
                              <span className="truncate">{ord.link}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ) : (
                            <div className="text-xs text-[#5A6170] break-all">{ord.link}</div>
                          )}

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#5A6170] tabular-nums">
                            <span>
                              Qty: <strong className="text-[#151922]">{ord.quantity.toLocaleString('en-IN')}</strong>
                            </span>
                            <span>
                              Delivered: <strong className="text-[#059669]">{ord.deliveredCount.toLocaleString('en-IN')}</strong> ({pct}%)
                            </span>
                            <span>
                              Remains: <strong className="text-[#151922]">{ord.remainsCount.toLocaleString('en-IN')}</strong>
                            </span>
                            {ord.startCount !== null && ord.startCount !== undefined && (
                              <span>
                                Start: <strong className="text-[#151922]">{ord.startCount.toLocaleString('en-IN')}</strong>
                              </span>
                            )}
                          </div>

                          <div className="pt-2 border-t border-[#E5E1D8]/70 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] tabular-nums">
                            <span>
                              Charged: <strong className="font-mono text-[#151922]">{formatInr(ord.chargedPaise)}</strong>
                            </span>
                            <span>
                              Wholesale: <strong className="font-mono text-[#5A6170]">{formatInr(ord.wholesaleCostPaise)}</strong>
                            </span>
                            <span>
                              Profit: <strong className="font-mono text-[#059669]">{formatInr(ord.netProfitPaise)}</strong>
                            </span>
                            <span>
                              Supplier ID:{' '}
                              <strong className="font-mono text-[#151922]">
                                {ord.upstreamOrderId ? `#${ord.upstreamOrderId}` : '—'}
                              </strong>
                            </span>
                            {(ord.refundedPaise ?? 0) > 0 && (
                              <span className="font-semibold text-[#991B1B]">
                                Refunded {formatInr(ord.refundedPaise ?? 0)}
                              </span>
                            )}
                          </div>

                          {(ord.founderNote || ord.lastRefillAt) && (
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              {ord.founderNote && (
                                <div className="rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] px-2.5 py-1 text-[#151922] inline-flex items-start gap-1.5 max-w-full">
                                  <MessageSquare className="w-3 h-3 text-[#059669] shrink-0 mt-0.5" />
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

                          {liveStatusNotes[ord.id] && (
                            <div className="rounded-xl bg-[#ECFDF5] border border-[#059669]/25 px-3 py-1.5 text-[11px] font-medium text-[#064E3B]">
                              {liveStatusNotes[ord.id]}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {ord.upstreamOrderId && (
                              <button
                                type="button"
                                disabled={isChecking}
                                onClick={() => void handleCheckStatus(ord.id)}
                                className="min-h-[34px] px-3 rounded-xl bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[#059669]/30 text-[#064E3B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                              >
                                <RefreshCw className={`w-3.5 h-3.5 ${isChecking ? 'animate-spin' : ''}`} />
                                <span>{isChecking ? 'Checking...' : 'Check Live Status'}</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setReorderTarget(ord)}
                              className="min-h-[34px] px-3 rounded-xl bg-white hover:bg-[#ECFDF5] border border-[#059669]/30 text-[#064E3B] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Repeat2 className="w-3.5 h-3.5" />
                              <span>Re-Order</span>
                            </button>

                            {canFounderRefill && (
                              <button
                                type="button"
                                disabled={isRefilling}
                                onClick={() => void handleTriggerRefill(ord)}
                                className="min-h-[34px] px-3 rounded-xl bg-white hover:bg-[#ECFDF5] border border-[#059669]/30 text-[#064E3B] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                              >
                                <ShieldCheck className="w-3.5 h-3.5 text-[#059669]" />
                                <span>{isRefilling ? 'Refilling...' : 'Trigger Refill'}</span>
                              </button>
                            )}

                            {canCancel && (
                              <button
                                type="button"
                                onClick={() => setCancelTarget(ord)}
                                className="min-h-[34px] px-3 rounded-xl bg-white hover:bg-[#FEF2F2] border border-[#DC2626]/30 text-[#991B1B] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                <span>Cancel</span>
                              </button>
                            )}

                            {canRefund &&
                              (confirmRefundOrderId === ord.id ? (
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <button
                                    type="button"
                                    disabled={isRefunding}
                                    onClick={() => void handleConfirmRefund(ord)}
                                    className="min-h-[34px] px-3 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                                  >
                                    {isRefunding
                                      ? 'Refunding...'
                                      : `Confirm Refund ${formatInr(ord.chargedPaise - (ord.refundedPaise ?? 0))}`}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmRefundOrderId(null)}
                                    className="min-h-[34px] px-2.5 rounded-xl bg-white border border-[#E5E1D8] text-xs font-semibold text-[#5A6170] cursor-pointer"
                                  >
                                    Back
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmRefundOrderId(ord.id)}
                                  className="min-h-[34px] px-3 rounded-xl bg-[#FFF7ED] hover:bg-[#FFEDD5] border border-[#EA580C]/30 text-[#9A3412] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>Refund</span>
                                </button>
                              ))}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* SUB-TAB 2: USER DEPOSITS */}
              {subTab === 'deposits' && (
                <div className="space-y-2.5">
                  {!detail || detail.deposits.length === 0 ? (
                    <div className="porcelain-card p-6 text-center text-xs text-[#5A6170]">
                      No UPI deposits submitted by this user yet.
                    </div>
                  ) : (
                    detail.deposits.map((dep) => {
                      const hasThumb =
                        typeof dep.screenshotDataUrl === 'string' &&
                        /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(dep.screenshotDataUrl);
                      return (
                        <div
                          key={dep.utr}
                          className="porcelain-card p-3.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-display text-base font-bold text-[#059669] tabular-nums">
                                {formatInr(dep.amountPaise)}
                              </span>
                              <span className="font-mono text-xs font-semibold text-[#151922]">
                                UTR {dep.utr}
                              </span>
                              <span
                                className={`text-[11px] font-bold uppercase ${
                                  dep.status === 'approved'
                                    ? 'text-[#059669]'
                                    : dep.status === 'rejected'
                                      ? 'text-[#991B1B]'
                                      : 'text-[#EA580C]'
                                }`}
                              >
                                {dep.status}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#5A6170]">
                              {formatDateTime(dep.createdAt)}
                              {dep.promoCode ? ` · Promo ${dep.promoCode}` : ''}
                              {dep.aiVerified ? ' · AI Receipt Match' : ''}
                            </div>
                          </div>

                          {hasThumb && (
                            <button
                              type="button"
                              onClick={() => onOpenScreenshot(dep)}
                              aria-label={`View screenshot for UTR ${dep.utr}`}
                              className="group relative w-16 h-16 rounded-xl overflow-hidden border border-[#059669]/30 bg-white shrink-0 cursor-pointer"
                            >
                              <img
                                src={dep.screenshotDataUrl!}
                                alt={`Receipt for UTR ${dep.utr}`}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                              <span className="absolute inset-x-0 bottom-0 bg-[#151922]/70 text-white text-[9px] font-semibold py-0.5 inline-flex items-center justify-center gap-0.5">
                                <ZoomIn className="w-2.5 h-2.5" />
                                <span>View</span>
                              </span>
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* SUB-TAB 3: USER WALLET PASSBOOK */}
              {subTab === 'passbook' && (
                <div className="porcelain-card divide-y divide-[#E5E1D8]/70">
                  {!detail || detail.ledger.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#5A6170]">
                      No wallet transactions recorded yet.
                    </div>
                  ) : (
                    detail.ledger.map((entry) => {
                      const isCredit = entry.amountPaise >= 0;
                      return (
                        <div
                          key={entry.id}
                          className="px-4 py-3 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[#151922] break-words">
                              {entry.title}
                            </div>
                            <div className="text-[11px] text-[#5A6170] mt-0.5">
                              {formatDateTime(entry.createdAt)}
                              {entry.referenceId ? ` · Ref ${entry.referenceId}` : ''}
                            </div>
                          </div>
                          <div
                            className={`font-mono font-bold tabular-nums shrink-0 ${
                              isCredit ? 'text-[#059669]' : 'text-[#9A3412]'
                            }`}
                          >
                            {isCredit ? '+' : '-'}
                            {formatInr(Math.abs(entry.amountPaise))}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      </div>

      {/* Shared Founder Re-Order & Cancel Modals */}
      <FounderReorderModal
        order={reorderTarget}
        services={services}
        onClose={() => setReorderTarget(null)}
        onSubmit={onReorderOrder}
        onSuccess={(res) => {
          if (res.order) {
            setLiveStatusNotes((prev) => ({
              ...prev,
              [res.order!.id]: res.message || `Re-ordered #${res.order!.orderCode}.`,
            }));
          }
          onToast('ok', res.message || 'Order re-dispatched live.');
          if (user) void onReload(user.uid);
        }}
      />
      <FounderCancelModal
        order={cancelTarget}
        onClose={() => setCancelTarget(null)}
        onSubmit={onCancelOrder}
        onSuccess={(res) => {
          if (res.order) {
            setLiveStatusNotes((prev) => ({
              ...prev,
              [res.order!.id]: res.message || `Order #${res.order!.orderCode} updated.`,
            }));
          }
          onToast('ok', res.message || 'Order canceled.');
          if (user) void onReload(user.uid);
        }}
      />
    </div>
  );
};
