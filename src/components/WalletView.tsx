import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronRight,
  Copy,
  Crown,
  Hash,
  Loader2,
  MessageCircle,
  Smartphone,
  Sparkles,
  Tag,
  Upload,
} from 'lucide-react';
import {
  MAX_UPI_DEPOSIT_INR,
  buildUpiDeepLink,
  buildWhatsAppDepositUrl,
  formatInr,
  getEffectiveMembershipStatus,
  getEffectiveVaultStatus,
  validateDepositAmountInr,
  validateUtr,
} from '../shared/catalog';
import type {
  LedgerEntry,
  PublicSettings,
  UpiDepositItem,
  UserProfile,
} from '../lib/types';

interface WalletViewProps {
  user: UserProfile;
  settings: PublicSettings;
  ledger: LedgerEntry[];
  deposits: UpiDepositItem[];
  onOpenRewards: () => void;
  onVerifyScreenshot: (
    imageBase64: string,
    mimeType: string,
  ) => Promise<{
    amountInr: number | null;
    utr12Digit: string | null;
    payeeUpi: string | null;
    timestamp: string | null;
    matchesTargetUpi: boolean;
  }>;
  onValidatePromo: (
    code: string,
    amountInr: number,
  ) => Promise<{
    ok: boolean;
    code?: string;
    bonusPaise?: number;
    minDepositPaise?: number;
    error?: string;
  }>;
  onSubmitDeposit: (payload: {
    amountInr: number;
    utr: string;
    aiVerified: boolean;
    aiSummary?: string;
    screenshotDataUrl?: string | null;
    promoCode?: string;
    idempotencyKey?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

const QUICK_AMOUNTS = [50, 100, 250, 500];
const TARGET_THUMBNAIL_MAX_BYTES = 120 * 1024;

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

async function compressScreenshotToJpegDataUrl(
  rawDataUrl: string,
  maxBytes = TARGET_THUMBNAIL_MAX_BYTES,
): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        const dimensionSteps = [960, 760, 600, 480];
        const qualitySteps = [0.76, 0.62, 0.48, 0.36];
        for (const maxSide of dimensionSteps) {
          const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          canvas.width = w;
          canvas.height = h;
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          for (const q of qualitySteps) {
            const candidate = canvas.toDataURL('image/jpeg', q);
            if (candidate.length <= maxBytes) {
              resolve(candidate);
              return;
            }
          }
        }
        resolve(null);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = rawDataUrl;
  });
}

function triggerExternalLinkOpen(url: string) {
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } catch {
    // fallback button remains visible
  }
}

/**
 * Screen 5 — Wallet & UPI Add Funds (`Wallet` Tab)
 * - Layer 1 Opaque White AVAILABLE BALANCE hero card + Cashback Vault inner well
 * - Clean entry point to Screen 6 (GOD Membership & Rewards)
 * - Layer 1 Opaque White Add Funds via UPI card with 0% Fee pill, quick chips,
 *   compact QR + copyable UPI ID, labeled 12-Digit UTR input, optional AI screenshot/promo,
 *   and single solid Forest Emerald CTA
 * - Recent Activity divider-separated feed (UPI deposits + Wallet Ledger)
 */
export const WalletView: React.FC<WalletViewProps> = ({
  user,
  settings,
  ledger,
  deposits,
  onOpenRewards,
  onVerifyScreenshot,
  onValidatePromo,
  onSubmitDeposit,
}) => {
  const [amountStr, setAmountStr] = useState('100');
  const [utr, setUtr] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [showExtras, setShowExtras] = useState(false);

  // Optional AI screenshot & promo state
  const [scanning, setScanning] = useState(false);
  const [aiVerified, setAiVerified] = useState(false);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [screenshotThumb, setScreenshotThumb] = useState<string | null>(null);
  const [promoInput, setPromoInput] = useState('');
  const [validatingPromo, setValidatingPromo] = useState(false);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    bonusPaise: number;
    minDepositPaise: number;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submittedWaUrl, setSubmittedWaUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const idempotencyKeyRef = useRef<string>(createClientIdempotencyKey('dep'));
  const submitLockRef = useRef(false);

  useEffect(() => {
    idempotencyKeyRef.current = createClientIdempotencyKey('dep');
  }, [amountStr, utr, appliedPromo?.code]);

  const minDepositInr = Math.max(10, Math.round(settings.minUpiDepositPaise / 100));
  const parsedAmount = amountStr.trim() === '' ? NaN : Number(amountStr.trim());
  const isAmountValid =
    Number.isFinite(parsedAmount) &&
    parsedAmount >= minDepositInr &&
    parsedAmount <= MAX_UPI_DEPOSIT_INR;
  const activeQrAmount = isAmountValid
    ? Math.round(parsedAmount * 100) / 100
    : minDepositInr;
  const upiDeepLink = buildUpiDeepLink(settings.receivingUpiId, activeQrAmount, minDepositInr);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(upiDeepLink, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#151922', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [upiDeepLink]);

  const vaultStatus = useMemo(
    () => getEffectiveVaultStatus(user.vaultBalancePaise, user.vaultExpiresAt),
    [user.vaultBalancePaise, user.vaultExpiresAt],
  );

  const membership = useMemo(
    () => getEffectiveMembershipStatus(user.membershipTier, user.membershipExpiresAt),
    [user.membershipTier, user.membershipExpiresAt],
  );

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(settings.receivingUpiId);
      setCopiedUpi(true);
      window.setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      setError(`Copy UPI ID manually: ${settings.receivingUpiId}`);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setAiMessage(null);
    setScanning(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image'));
        reader.readAsDataURL(file);
      });

      const [compressedThumb, verifyOutcome] = await Promise.all([
        compressScreenshotToJpegDataUrl(dataUrl, TARGET_THUMBNAIL_MAX_BYTES),
        onVerifyScreenshot(dataUrl, file.type || 'image/png').then(
          (value) => ({ ok: true as const, value }),
          (err) => ({ ok: false as const, err }),
        ),
      ]);

      if (compressedThumb) setScreenshotThumb(compressedThumb);
      if (!verifyOutcome.ok) throw verifyOutcome.err;

      const result = verifyOutcome.value;
      if (typeof result.amountInr === 'number' && result.amountInr > 0) {
        setAmountStr(String(Math.round(result.amountInr * 100) / 100));
      }
      if (result.utr12Digit) {
        setUtr(result.utr12Digit);
      }
      const verified = Boolean(
        result.matchesTargetUpi && result.utr12Digit && validateUtr(result.utr12Digit),
      );
      setAiVerified(verified);
      setAiMessage(
        verified
          ? `AI Screenshot Matched (${result.payeeUpi || settings.receivingUpiId} · UTR ${result.utr12Digit})`
          : result.utr12Digit
            ? `Extracted UTR ${result.utr12Digit} — verify amount before submitting.`
            : 'Receipt attached. Confirm Amount and 12-digit UTR below.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not auto-read receipt. Enter Amount and 12-digit UTR below.',
      );
    } finally {
      setScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleApplyPromo = async () => {
    const clean = promoInput.trim().toUpperCase();
    setPromoError(null);
    if (!clean) {
      setPromoError('Enter a promo code to apply.');
      return;
    }
    if (!isAmountValid) {
      setPromoError(`Enter a valid amount (₹${minDepositInr}+) first.`);
      return;
    }
    setValidatingPromo(true);
    const res = await onValidatePromo(clean, activeQrAmount);
    setValidatingPromo(false);
    if (res.ok && res.code && typeof res.bonusPaise === 'number') {
      setAppliedPromo({
        code: res.code,
        bonusPaise: res.bonusPaise,
        minDepositPaise: res.minDepositPaise ?? minDepositInr * 100,
      });
      setPromoInput(res.code);
    } else {
      setAppliedPromo(null);
      setPromoError(res.error || 'That promo code is not valid for this deposit.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;
    setError(null);
    setSuccessMsg(null);
    setSubmittedWaUrl(null);

    const amountCheck = validateDepositAmountInr(parsedAmount, settings.minUpiDepositPaise);
    if (!amountCheck.ok) {
      setError(amountCheck.error);
      return;
    }
    const cleanUtr = utr.trim();
    if (!validateUtr(cleanUtr)) {
      setError('Enter a valid 12-digit numeric UTR number.');
      return;
    }
    if (appliedPromo && Math.round(amountCheck.amountInr * 100) < appliedPromo.minDepositPaise) {
      setError(
        `Promo ${appliedPromo.code} requires at least ${formatInr(appliedPromo.minDepositPaise, false)}.`,
      );
      return;
    }

    const hadScreenshot = Boolean(screenshotThumb);
    const wasAiVerified = aiVerified;
    const usedPromo = appliedPromo;
    const attemptKey = idempotencyKeyRef.current;

    submitLockRef.current = true;
    setSubmitting(true);
    let res: { ok: boolean; error?: string };
    try {
      res = await onSubmitDeposit({
        amountInr: amountCheck.amountInr,
        utr: cleanUtr,
        aiVerified: wasAiVerified,
        aiSummary: aiMessage || undefined,
        screenshotDataUrl: screenshotThumb,
        promoCode: usedPromo?.code,
        idempotencyKey: attemptKey,
      });
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }

    if (res.ok) {
      idempotencyKeyRef.current = createClientIdempotencyKey('dep');
      const waUrl = buildWhatsAppDepositUrl({
        whatsappSupport: settings.whatsappSupport,
        amountInr: amountCheck.amountInr,
        utr: cleanUtr,
        userName: user.displayName,
        userEmail: user.email,
        aiVerified: wasAiVerified,
        hasScreenshot: hadScreenshot,
      });
      setSubmittedWaUrl(waUrl);
      setSuccessMsg(
        `Deposit request for ${formatInr(Math.round(amountCheck.amountInr * 100))} (UTR ${cleanUtr}) submitted for approval.`,
      );
      setUtr('');
      setAiVerified(false);
      setAiMessage(null);
      setScreenshotThumb(null);
      setAppliedPromo(null);
      setPromoInput('');
      triggerExternalLinkOpen(waUrl);
    } else {
      setError(res.error || 'Could not submit deposit request.');
    }
  };

  // Combine pending/rejected deposits and ledger activity into clean Recent Activity rows
  const recentActivity = useMemo(() => {
    const items: Array<{
      id: string;
      title: string;
      amountPaise: number;
      isCredit: boolean;
      statusLabel: string;
      statusTone: 'emerald' | 'coral' | 'slate';
      createdAt: string;
    }> = [];

    for (const dep of deposits.slice(0, 5)) {
      if (dep.status === 'pending' || dep.status === 'rejected') {
        items.push({
          id: `dep-${dep.utr}`,
          title: 'UPI Top-Up',
          amountPaise: dep.amountPaise,
          isCredit: true,
          statusLabel: dep.status === 'pending' ? 'Pending' : 'Rejected',
          statusTone: dep.status === 'pending' ? 'coral' : 'slate',
          createdAt: dep.createdAt,
        });
      }
    }

    for (const entry of ledger.slice(0, 12)) {
      const isCredit = entry.amountPaise >= 0;
      items.push({
        id: `led-${entry.id}`,
        title: entry.title,
        amountPaise: Math.abs(entry.amountPaise),
        isCredit,
        statusLabel:
          entry.type === 'upi_deposit'
            ? 'Approved'
            : entry.type === 'auto_refund'
              ? 'Refunded'
              : isCredit
                ? 'Credited'
                : 'Completed',
        statusTone: isCredit ? 'emerald' : 'slate',
        createdAt: entry.createdAt,
      });
    }

    return items.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [deposits, ledger]);

  const utrClean = utr.replace(/\D/g, '');
  const utrValid = utrClean.length === 12;

  return (
    <div className="space-y-5 min-w-0">
      {/* Available Balance Hero Card (Layer 1 — Opaque White) */}
      <section aria-label="Available Wallet Balance" className="porcelain-card p-5">
        <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5B6270]">
          AVAILABLE BALANCE
        </div>
        <div className="font-display text-[36px] font-bold text-[#151922] tabular-nums leading-tight mt-1">
          {formatInr(user.walletBalancePaise)}
        </div>

        {/* Inner Cashback Vault Strip */}
        <button
          type="button"
          onClick={onOpenRewards}
          className="w-full rounded-[12px] bg-[#F5F4F0] hover:bg-[#EFECE5] border border-[#E8E4DC] px-3.5 py-2.5 mt-3.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer min-h-[44px]"
        >
          <span className="flex items-center gap-2 text-[12.5px] text-[#151922] min-w-0">
            <span
              aria-hidden="true"
              className="w-2 h-2 rounded-full bg-[#EA580C] shrink-0"
            />
            <span className="tabular-nums truncate">
              <strong className="font-semibold">
                Cashback Vault: {formatInr(vaultStatus.active ? vaultStatus.balancePaise : 0)}
              </strong>{' '}
              <span className="text-[#5B6270]">· Unlocks on ₹30+ order</span>
            </span>
          </span>
          <ChevronRight className="w-4 h-4 text-[#5B6270] shrink-0" strokeWidth={1.75} />
        </button>

        {/* Clean Entry Link to Screen 6: GOD Membership & Rewards */}
        <button
          type="button"
          onClick={onOpenRewards}
          className="w-full mt-2.5 rounded-[12px] bg-white hover:bg-[#ECFDF5]/60 border border-[#E8E4DC] hover:border-[#059669]/35 px-3.5 py-2.5 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer min-h-[44px]"
        >
          <span className="flex items-center gap-2 text-[13px] font-semibold text-[#151922] min-w-0">
            <Crown className="w-4 h-4 text-[#059669] shrink-0" strokeWidth={1.75} />
            <span className="truncate">
              {membership.active
                ? `${membership.name} Active (${membership.discountPct}% OFF · ${membership.daysRemaining}d left)`
                : 'GOD Membership & Rewards · Save up to 14%'}
            </span>
          </span>
          <ChevronRight className="w-4 h-4 text-[#5B6270] shrink-0" strokeWidth={1.75} />
        </button>
      </section>

      {/* Add Funds via UPI Card (Layer 1 — Opaque White) */}
      <section aria-label="Add Funds via UPI" className="porcelain-card p-5 space-y-4">
        <div className="space-y-2">
          <h1 className="font-display text-[22px] font-semibold text-[#151922] leading-tight">
            Add Funds via UPI
          </h1>
          <div>
            <span className="inline-flex items-center rounded-full bg-[#F5F4F0] border border-[#E8E4DC] px-3 py-1 text-[12px] font-medium text-[#151922] tabular-nums">
              0% Fee · Min ₹{minDepositInr}
            </span>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {/* Quick Amount Chips */}
          <div className="grid grid-cols-4 gap-2">
            {QUICK_AMOUNTS.map((amt) => {
              const active = Number(amountStr) === amt;
              return (
                <button
                  key={amt}
                  type="button"
                  onClick={() => {
                    setAmountStr(String(amt));
                    setError(null);
                  }}
                  className={`min-h-[42px] rounded-full text-[13.5px] font-semibold tabular-nums border active:scale-[0.98] transition-colors transition-transform duration-[140ms] ease-out cursor-pointer ${
                    active
                      ? 'bg-[#059669] text-white border-[#059669]'
                      : 'bg-white text-[#151922] border-[#E8E4DC] hover:border-[#059669]/50'
                  }`}
                >
                  ₹{amt}
                </button>
              );
            })}
          </div>

          {/* Compact Crisp UPI QR + UPI ID + Copy */}
          <div className="flex items-center gap-4 pt-1">
            <div className="w-[104px] h-[104px] rounded-[14px] border border-[#E8E4DC] p-2 bg-white flex items-center justify-center shrink-0">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`UPI QR code for ${settings.receivingUpiId}`}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="w-full h-full rounded-lg porcelain-skeleton" />
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[14px] font-semibold text-[#151922] truncate">
                  {settings.receivingUpiId}
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyUpi()}
                  aria-label="Copy UPI ID"
                  className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-[#F5F4F0] text-[#5B6270] hover:text-[#151922] inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  {copiedUpi ? (
                    <Check className="w-4 h-4 text-[#059669]" strokeWidth={2} />
                  ) : (
                    <Copy className="w-4 h-4" strokeWidth={1.75} />
                  )}
                </button>
              </div>
              {copiedUpi && (
                <div className="text-[11px] font-semibold text-[#059669]">Copied UPI ID</div>
              )}
              <a
                href={upiDeepLink}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full border border-[#E8E4DC] bg-[#F8F7F4] hover:border-[#059669]/45 text-[12px] font-semibold text-[#151922] transition-colors"
              >
                <Smartphone className="w-3.5 h-3.5 text-[#5B6270]" strokeWidth={1.75} />
                <span className="tabular-nums">Pay ₹{activeQrAmount} in UPI App</span>
              </a>
            </div>
          </div>

          {/* Labeled 12-Digit UTR Input */}
          <div>
            <label
              htmlFor="wallet-utr-input"
              className="block text-[12.5px] font-semibold text-[#151922] mb-1.5"
            >
              12-Digit UTR Number
            </label>
            <div className="relative">
              <Hash
                className="w-4 h-4 text-[#5B6270] absolute left-3.5 inset-y-0 my-auto pointer-events-none"
                strokeWidth={1.75}
              />
              <input
                id="wallet-utr-input"
                type="text"
                inputMode="numeric"
                maxLength={12}
                value={utr}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 12);
                  setUtr(digits);
                  setError(null);
                }}
                placeholder="Enter 12-digit UTR Number"
                className={`w-full h-12 pl-10 pr-4 rounded-[12px] bg-white border text-sm font-medium tabular-nums text-[#151922] placeholder:text-[#5B6270] focus:outline-none transition-colors ${
                  utr.length > 0 && !utrValid
                    ? 'border-[#EA580C] focus:border-[#EA580C]'
                    : utrValid
                      ? 'border-[#059669] focus:border-[#059669]'
                      : 'border-[#E8E4DC] focus:border-[#059669]'
                }`}
              />
            </div>
            {utr.length > 0 && !utrValid && (
              <p className="mt-1 text-[11px] text-[#C2410C] tabular-nums">
                {12 - utrClean.length} more digits required ({utrClean.length}/12)
              </p>
            )}
          </div>

          {/* Optional Custom Amount, AI Receipt Auto-Fill & Promo Toggle */}
          <div className="pt-0.5">
            <button
              type="button"
              onClick={() => setShowExtras((v) => !v)}
              className="text-[12px] font-semibold text-[#5B6270] hover:text-[#151922] inline-flex items-center gap-1.5 cursor-pointer min-h-[32px]"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#059669]" strokeWidth={1.75} />
              <span>
                {showExtras
                  ? 'Hide custom amount, AI receipt scan & promo'
                  : 'Custom amount, AI receipt scan, or promo code'}
              </span>
            </button>

            {showExtras && (
              <div className="mt-3 rounded-[14px] bg-[#F5F4F0] border border-[#E8E4DC] p-3.5 space-y-3">
                {/* Custom Amount */}
                <div>
                  <label
                    htmlFor="wallet-custom-amount"
                    className="block text-[12px] font-semibold text-[#151922] mb-1"
                  >
                    Custom Amount (₹{minDepositInr} – ₹{MAX_UPI_DEPOSIT_INR.toLocaleString('en-IN')})
                  </label>
                  <input
                    id="wallet-custom-amount"
                    type="number"
                    min={minDepositInr}
                    max={MAX_UPI_DEPOSIT_INR}
                    step="1"
                    value={amountStr}
                    onChange={(e) => {
                      setAmountStr(e.target.value);
                      setError(null);
                    }}
                    className="w-full h-10 px-3 rounded-[10px] bg-white border border-[#E8E4DC] text-sm font-semibold tabular-nums text-[#151922] focus:outline-none focus:border-[#059669]"
                  />
                </div>

                {/* AI Screenshot Upload */}
                <div className="space-y-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleFileChange(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={scanning}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full min-h-[40px] px-3 rounded-[10px] bg-white border border-[#E8E4DC] hover:border-[#059669] text-xs font-semibold text-[#151922] inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {scanning ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#059669]" />
                    ) : (
                      <Upload className="w-3.5 h-3.5 text-[#5B6270]" strokeWidth={1.75} />
                    )}
                    <span>
                      {scanning ? 'Scanning Payment Screenshot...' : 'Upload UPI Screenshot (Auto-Fill UTR)'}
                    </span>
                  </button>
                  {aiMessage && (
                    <p className="text-[11px] font-medium text-[#064E3B]">{aiMessage}</p>
                  )}
                </div>

                {/* Promo Code */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="wallet-promo-input"
                    className="block text-[12px] font-semibold text-[#151922]"
                  >
                    Deposit Promo Code (Optional)
                  </label>
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1 min-w-0">
                      <Tag
                        className="w-3.5 h-3.5 text-[#5B6270] absolute left-3 inset-y-0 my-auto pointer-events-none"
                        strokeWidth={1.75}
                      />
                      <input
                        id="wallet-promo-input"
                        type="text"
                        value={promoInput}
                        onChange={(e) => {
                          setPromoInput(e.target.value.toUpperCase());
                          setPromoError(null);
                        }}
                        placeholder="Enter promo code"
                        className="w-full h-10 pl-8 pr-3 rounded-[10px] bg-white border border-[#E8E4DC] text-xs font-mono font-semibold text-[#151922] focus:outline-none focus:border-[#059669]"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={validatingPromo}
                      onClick={() => void handleApplyPromo()}
                      className="h-10 px-3.5 rounded-[10px] bg-white border border-[#E8E4DC] hover:border-[#059669] text-xs font-semibold text-[#151922] cursor-pointer shrink-0"
                    >
                      {validatingPromo ? 'Checking...' : 'Apply'}
                    </button>
                  </div>
                  {appliedPromo && (
                    <p className="text-[11px] font-semibold text-[#059669] tabular-nums">
                      Promo {appliedPromo.code} applied (+{formatInr(appliedPromo.bonusPaise, false)} bonus on approval)
                    </p>
                  )}
                  {promoError && <p className="text-[11px] text-[#C2410C]">{promoError}</p>}
                </div>
              </div>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-[12px] border border-[#EA580C]/30 bg-[#FFF7ED] px-3.5 py-2.5 text-xs text-[#C2410C] flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="rounded-[12px] border border-[#059669]/25 bg-[#ECFDF5] px-3.5 py-3 text-xs text-[#064E3B] space-y-2"
            >
              <div className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" strokeWidth={1.75} />
                <span className="font-medium">{successMsg}</span>
              </div>
              {submittedWaUrl && (
                <a
                  href={submittedWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full bg-white border border-[#059669]/30 text-[#064E3B] font-semibold text-xs"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-[#059669]" strokeWidth={1.75} />
                  <span>Send Proof on WhatsApp</span>
                </a>
              )}
            </div>
          )}

          {/* Single Solid Forest Emerald Primary CTA */}
          <button
            type="submit"
            disabled={submitting}
            className="w-full h-12 rounded-[14px] bg-[#059669] hover:bg-[#047857] active:scale-[0.98] text-white text-[15px] font-semibold flex items-center justify-center gap-2 transition-colors transition-transform duration-[140ms] ease-out cursor-pointer disabled:opacity-60"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{submitting ? 'Verifying & Submitting...' : 'Verify & Add Funds'}</span>
          </button>
        </form>
      </section>

      {/* Recent Activity Section */}
      <section aria-label="Recent Wallet Activity" className="space-y-2.5 px-1">
        <h2 className="text-[13px] font-semibold text-[#5B6270]">Recent Activity</h2>

        {recentActivity.length === 0 ? (
          <div className="porcelain-card p-5 text-center text-xs text-[#5B6270]">
            Your UPI deposits, order charges, and instant auto-refunds will appear here.
          </div>
        ) : (
          <div className="porcelain-card divide-y divide-[#E8E4DC] overflow-hidden">
            {recentActivity.slice(0, 12).map((item) => (
              <div
                key={item.id}
                className="list-item-virtual px-4 py-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-8 h-8 rounded-[10px] bg-[#F5F4F0] text-[#5B6270] flex items-center justify-center shrink-0">
                    {item.isCredit ? (
                      <ArrowDownToLine className="w-4 h-4" strokeWidth={1.75} />
                    ) : (
                      <ArrowUpRight className="w-4 h-4" strokeWidth={1.75} />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold text-[#151922] truncate">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-[#5B6270] mt-0.5">
                      {new Date(item.createdAt).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0 tabular-nums">
                  <div className="text-[13.5px] font-bold text-[#151922]">
                    {item.isCredit ? '+' : '-'}
                    {formatInr(item.amountPaise)}
                  </div>
                  <div
                    className={`text-[11px] font-semibold ${
                      item.statusTone === 'emerald'
                        ? 'text-[#059669]'
                        : item.statusTone === 'coral'
                          ? 'text-[#C2410C]'
                          : 'text-[#5B6270]'
                    }`}
                  >
                    ({item.statusLabel})
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
