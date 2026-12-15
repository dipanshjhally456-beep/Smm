import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Ban, CheckCircle2, Loader2, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { formatInr, formatServiceDisplayTitle } from '../shared/catalog';
import type {
  FounderCancelPayload,
  FounderCancelResult,
  FounderOrderItem,
  FounderReorderBillingMode,
  FounderReorderPayload,
  FounderReorderResult,
  ServiceCatalogItem,
} from '../lib/types';

interface FounderReorderModalProps {
  order: FounderOrderItem | null;
  services: ServiceCatalogItem[];
  onClose: () => void;
  onSubmit: (orderId: number, payload: FounderReorderPayload) => Promise<FounderReorderResult>;
  onSuccess: (result: FounderReorderResult) => void;
}

export const FounderReorderModal: React.FC<FounderReorderModalProps> = ({
  order,
  services,
  onClose,
  onSubmit,
  onSuccess,
}) => {
  const [serviceId, setServiceId] = useState<number>(0);
  const [targetLink, setTargetLink] = useState('');
  const [billingMode, setBillingMode] = useState<FounderReorderBillingMode>('original');
  const [founderNote, setFounderNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const wasRefunded = Boolean(
    order && ((order.refundedPaise ?? 0) > 0 || order.status.trim().toLowerCase() === 'refunded'),
  );

  useEffect(() => {
    if (!order) return;
    setServiceId(order.serviceId);
    setTargetLink(order.link);
    setBillingMode(
      (order.refundedPaise ?? 0) > 0 || order.status.trim().toLowerCase() === 'refunded'
        ? 'deduct_wallet'
        : 'original',
    );
    setFounderNote(order.founderNote ?? '');
    setError(null);
    setSubmitting(false);
  }, [order]);

  const platformServices = useMemo(() => {
    if (!order) return [];
    const matching = services.filter(
      (s) => s.platform === order.platform && (!s.hidden || s.id === order.serviceId),
    );
    // Keep current service at the top for clarity, then sort by wholesale cost ascending
    return [...matching].sort((a, b) => {
      if (a.id === order.serviceId) return -1;
      if (b.id === order.serviceId) return 1;
      return a.apiPer1kPaise - b.apiPer1kPaise;
    });
  }, [order, services]);

  if (!order) return null;

  const selectedService = platformServices.find((s) => s.id === serviceId);
  const qtyOutOfBounds = Boolean(
    selectedService &&
      (order.quantity < selectedService.minQty || order.quantity > selectedService.maxQty),
  );
  const rebillPaise =
    (order.refundedPaise ?? 0) > 0
      ? Math.min(order.chargedPaise, order.refundedPaise ?? 0)
      : order.chargedPaise;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (qtyOutOfBounds) {
      setError(
        `Order quantity (${order.quantity.toLocaleString('en-IN')}) is outside this service's limits.`,
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    const res = await onSubmit(order.id, {
      serviceId,
      targetLink: targetLink.trim(),
      billingMode: wasRefunded ? billingMode : 'original',
      founderNote: founderNote.trim(),
    });
    setSubmitting(false);
    if (res.ok) {
      onSuccess(res);
      onClose();
    } else {
      setError(res.error || 'Could not submit re-order.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Re-Order #${order.orderCode}`}
      onClick={onClose}
      className="fixed inset-0 z-[60] bg-[#151922]/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="w-full max-w-lg rounded-3xl bg-white border border-[#E5E1D8] shadow-2xl overflow-hidden my-auto"
      >
        <div className="px-5 py-4 border-b border-[#E5E1D8] bg-[#F8F7F4]/80 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold text-[#151922] leading-tight">
              Re-Order / Switch Service
            </h3>
            <p className="text-xs text-[#5A6170] mt-0.5 truncate">
              #{order.orderCode} · {order.platform} · Qty {order.quantity.toLocaleString('en-IN')} ·{' '}
              {formatInr(order.chargedPaise)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Re-Order modal"
            className="min-h-[34px] min-w-[34px] rounded-xl bg-white border border-[#E5E1D8] flex items-center justify-center text-[#5A6170] hover:text-[#151922] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {/* Same-Platform Service Picker */}
          <div className="space-y-1.5">
            <label
              htmlFor="founder-reorder-service"
              className="block text-xs font-semibold text-[#151922]"
            >
              Verified {order.platform} Service
            </label>
            <select
              id="founder-reorder-service"
              value={serviceId}
              onChange={(e) => setServiceId(Number(e.target.value))}
              className="w-full min-h-[44px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] text-xs sm:text-sm text-[#151922] focus:outline-none focus:border-[#059669] focus:bg-white"
            >
              {platformServices.map((svc) => (
                <option key={svc.id} value={svc.id}>
                  #{svc.id} {svc.id === order.serviceId ? '(Current) ' : ''}·{' '}
                  {formatServiceDisplayTitle(svc.platform, svc.name)} — ₹
                  {(svc.apiPer1kPaise / 100).toFixed(2)}/1K (Min {svc.minQty.toLocaleString('en-IN')})
                </option>
              ))}
            </select>
            {qtyOutOfBounds && selectedService && (
              <p className="text-[11px] font-semibold text-[#9A3412]">
                Order qty ({order.quantity.toLocaleString('en-IN')}) is outside this service&apos;s
                range ({selectedService.minQty.toLocaleString('en-IN')}–
                {selectedService.maxQty.toLocaleString('en-IN')}). Pick another service.
              </p>
            )}
          </div>

          {/* Optional Target Link Fix */}
          <div className="space-y-1.5">
            <label
              htmlFor="founder-reorder-link"
              className="block text-xs font-semibold text-[#151922]"
            >
              Target Link (editable if fixing link)
            </label>
            <input
              id="founder-reorder-link"
              type="url"
              required
              value={targetLink}
              onChange={(e) => setTargetLink(e.target.value)}
              className="w-full min-h-[42px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] text-xs sm:text-sm text-[#151922] focus:outline-none focus:border-[#059669] focus:bg-white"
            />
          </div>

          {/* Zero Double-Charge / Zero Double-Freebie Billing Guard */}
          {!wasRefunded ? (
            <div className="rounded-2xl bg-[#ECFDF5] border border-[#059669]/30 p-3.5 flex items-start gap-2.5 text-xs text-[#064E3B]">
              <ShieldCheck className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">Zero Double-Charge Guarantee</div>
                <p className="text-[11px] mt-0.5 leading-snug">
                  This order was not refunded — re-ordering reuses the user&apos;s original payment
                  with <strong>₹0 extra wallet deduction</strong>.
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#FFF7ED] border border-[#EA580C]/35 p-3.5 space-y-2.5">
              <div className="flex items-start gap-2 text-xs text-[#9A3412]">
                <AlertTriangle className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Order Already Refunded ({formatInr(rebillPaise)})</div>
                  <p className="text-[11px] mt-0.5 leading-snug">
                    Select how to handle billing before sending a fresh live order:
                  </p>
                </div>
              </div>
              <div className="space-y-1.5">
                <label className="flex items-start gap-2.5 rounded-xl bg-white border border-[#E5E1D8] p-2.5 cursor-pointer">
                  <input
                    type="radio"
                    name="founder-reorder-billing"
                    checked={billingMode === 'deduct_wallet'}
                    onChange={() => setBillingMode('deduct_wallet')}
                    className="mt-0.5 accent-[#059669]"
                  />
                  <div className="text-xs">
                    <div className="font-semibold text-[#151922]">
                      Deduct {formatInr(rebillPaise)} from User Wallet
                    </div>
                    <div className="text-[11px] text-[#5A6170]">
                      Re-bills the user&apos;s wallet atomically (auto-rolls back if supplier rejects).
                    </div>
                  </div>
                </label>
                <label className="flex items-start gap-2.5 rounded-xl bg-white border border-[#E5E1D8] p-2.5 cursor-pointer">
                  <input
                    type="radio"
                    name="founder-reorder-billing"
                    checked={billingMode === 'complimentary'}
                    onChange={() => setBillingMode('complimentary')}
                    className="mt-0.5 accent-[#EA580C]"
                  />
                  <div className="text-xs">
                    <div className="font-semibold text-[#151922]">
                      Complimentary ₹0 Founder Retry
                    </div>
                    <div className="text-[11px] text-[#5A6170]">
                      Sends the retry on the house with zero charge to the user&apos;s wallet.
                    </div>
                  </div>
                </label>
              </div>
            </div>
          )}

          {/* Optional Founder Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="founder-reorder-note"
              className="block text-xs font-semibold text-[#151922]"
            >
              Optional Note for Customer (shown on their order card)
            </label>
            <input
              id="founder-reorder-note"
              type="text"
              maxLength={200}
              value={founderNote}
              onChange={(e) => setFounderNote(e.target.value)}
              placeholder="e.g. Retried on a faster server for quick delivery"
              className="w-full min-h-[40px] px-3 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] text-xs text-[#151922] focus:outline-none focus:border-[#059669] focus:bg-white"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-[#FEF2F2] border border-[#DC2626]/30 px-3 py-2 text-xs font-medium text-[#991B1B]"
            >
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#E5E1D8] bg-[#F8F7F4]/70 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-[40px] px-4 rounded-xl bg-white border border-[#E5E1D8] text-xs font-semibold text-[#5A6170] hover:text-[#151922] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || qtyOutOfBounds}
            className="min-h-[40px] px-4 rounded-xl bg-[#059669] hover:bg-[#064E3B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            <span>{submitting ? 'Dispatching Live...' : 'Re-Order Live Now'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

interface FounderCancelModalProps {
  order: FounderOrderItem | null;
  onClose: () => void;
  onSubmit: (orderId: number, payload: FounderCancelPayload) => Promise<FounderCancelResult>;
  onSuccess: (result: FounderCancelResult) => void;
}

const CANCEL_NOTE_PRESETS = [
  'Account was private — switch to Public and reorder anytime.',
  'Link was unavailable or deleted — full amount refunded to wallet.',
];

export const FounderCancelModal: React.FC<FounderCancelModalProps> = ({
  order,
  onClose,
  onSubmit,
  onSuccess,
}) => {
  const [refundToWallet, setRefundToWallet] = useState(true);
  const [founderNote, setFounderNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!order) return;
    setRefundToWallet(true);
    setFounderNote(order.founderNote ?? '');
    setError(null);
    setSubmitting(false);
  }, [order]);

  if (!order) return null;

  const remainingRefundPaise = Math.max(0, order.chargedPaise - (order.refundedPaise ?? 0));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const res = await onSubmit(order.id, {
      refundToWallet,
      founderNote: founderNote.trim(),
    });
    setSubmitting(false);
    if (res.ok) {
      onSuccess(res);
      onClose();
    } else {
      setError(res.error || 'Could not cancel order.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Cancel Order #${order.orderCode}`}
      onClick={onClose}
      className="fixed inset-0 z-[60] bg-[#151922]/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-3xl bg-white border border-[#E5E1D8] shadow-2xl overflow-hidden my-auto"
      >
        <div className="px-5 py-4 border-b border-[#E5E1D8] bg-[#F8F7F4]/80 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-display text-lg font-bold text-[#151922] leading-tight">
              Cancel / Mark Not Completed
            </h3>
            <p className="text-xs text-[#5A6170] mt-0.5 truncate">
              #{order.orderCode} · {order.serviceName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Cancel modal"
            className="min-h-[34px] min-w-[34px] rounded-xl bg-white border border-[#E5E1D8] flex items-center justify-center text-[#5A6170] hover:text-[#151922] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Refund Toggle */}
          <label className="flex items-start justify-between gap-3 rounded-2xl border border-[#E5E1D8] bg-[#F8F7F4]/80 p-3.5 cursor-pointer">
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs font-bold text-[#151922] flex items-center gap-1.5">
                <CheckCircle2
                  className={`w-4 h-4 shrink-0 ${refundToWallet ? 'text-[#059669]' : 'text-[#8A919E]'}`}
                />
                <span>Refund to User Wallet ({formatInr(remainingRefundPaise)})</span>
              </div>
              <p className="text-[11px] text-[#5A6170] leading-snug">
                {refundToWallet
                  ? 'Marks order Refunded, attempts upstream cancel, and atomically credits remaining amount to Wallet Passbook.'
                  : 'Marks order Canceled (Not Completed) without crediting the user wallet.'}
              </p>
            </div>
            <input
              type="checkbox"
              checked={refundToWallet}
              onChange={(e) => setRefundToWallet(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#059669] shrink-0 cursor-pointer"
            />
          </label>

          {/* Optional Founder Note */}
          <div className="space-y-1.5">
            <label
              htmlFor="founder-cancel-note"
              className="block text-xs font-semibold text-[#151922]"
            >
              Optional Founder Note (visible on user&apos;s order card)
            </label>
            <textarea
              id="founder-cancel-note"
              rows={2}
              maxLength={200}
              value={founderNote}
              onChange={(e) => setFounderNote(e.target.value)}
              placeholder="e.g. Account was private — switch to Public and reorder anytime."
              className="w-full px-3 py-2 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] text-xs text-[#151922] focus:outline-none focus:border-[#059669] focus:bg-white resize-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {CANCEL_NOTE_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setFounderNote(preset)}
                  className="text-[10px] font-medium px-2.5 py-1 rounded-lg bg-[#F8F7F4] hover:bg-[#ECFDF5] border border-[#E5E1D8] text-[#5A6170] hover:text-[#064E3B] cursor-pointer text-left"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-[#FEF2F2] border border-[#DC2626]/30 px-3 py-2 text-xs font-medium text-[#991B1B]"
            >
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#E5E1D8] bg-[#F8F7F4]/70 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="min-h-[40px] px-4 rounded-xl bg-white border border-[#E5E1D8] text-xs font-semibold text-[#5A6170] hover:text-[#151922] cursor-pointer"
          >
            Back
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[40px] px-4 rounded-xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Ban className="w-3.5 h-3.5" />}
            <span>
              {submitting
                ? 'Canceling...'
                : refundToWallet
                  ? `Cancel & Refund ${formatInr(remainingRefundPaise)}`
                  : 'Mark Canceled (₹0 Refund)'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
};
