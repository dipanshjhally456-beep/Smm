import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  MessageCircle,
  Smartphone,
  Sparkles,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import {
  MAX_UPI_DEPOSIT_INR,
  buildUpiDeepLink,
  buildWhatsAppDepositUrl,
  formatInr,
  validateDepositAmountInr,
  validateUtr,
} from '../shared/catalog';
import type { PublicSettings, UserProfile } from '../lib/types';

interface AddFundsModalProps {
  open: boolean;
  user: UserProfile;
  settings: PublicSettings;
  onClose: () => void;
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

const QUICK_AMOUNTS = [29, 100, 250, 500];
const TARGET_THUMBNAIL_MAX_BYTES = 120 * 1024; // ~120 KB JPEG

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

function formatAmountDisplay(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '';
  if (Number.isInteger(amount)) {
    return amount.toLocaleString('en-IN');
  }
  return amount.toLocaleString('en-IN', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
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
    // Fallback emerald CTA button remains visible on screen
  }
}

export const AddFundsModal: React.FC<AddFundsModalProps> = ({
  open,
  user,
  settings,
  onClose,
  onVerifyScreenshot,
  onValidatePromo,
  onSubmitDeposit,
}) => {
  const [amountStr, setAmountStr] = useState('100');
  const [utr, setUtr] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUpi, setCopiedUpi] = useState(false);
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
  const depositIdempotencyKeyRef = useRef<string>(createClientIdempotencyKey('dep'));
  const submitLockRef = useRef(false);

  // Mint a fresh idempotency key whenever the user changes deposit inputs
  useEffect(() => {
    depositIdempotencyKeyRef.current = createClientIdempotencyKey('dep');
  }, [amountStr, utr, appliedPromo?.code]);

  const minDepositInr = Math.max(10, Math.round(settings.minUpiDepositPaise / 100));
  const trimmedAmount = amountStr.trim();
  const parsedAmount = trimmedAmount === '' ? NaN : Number(trimmedAmount);
  const isBelowMin = !Number.isFinite(parsedAmount) || parsedAmount < minDepositInr;
  const isAboveMax = Number.isFinite(parsedAmount) && parsedAmount > MAX_UPI_DEPOSIT_INR;
  const isAmountValid = !isBelowMin && !isAboveMax;

  const activeQrAmount = isAmountValid
    ? Math.round(parsedAmount * 100) / 100
    : isAboveMax
      ? MAX_UPI_DEPOSIT_INR
      : minDepositInr;

  const displayAmount = isAmountValid ? formatAmountDisplay(activeQrAmount) : null;
  const upiDeepLink = buildUpiDeepLink(settings.receivingUpiId, activeQrAmount, minDepositInr);

  useEffect(() => {
    if (!open) return;
    let active = true;
    QRCode.toDataURL(upiDeepLink, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#000000',
        light: '#FFFFFF',
      },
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
  }, [open, upiDeepLink]);

  if (!open) return null;

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(settings.receivingUpiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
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

      // Compress screenshot to <= ~120 KB JPEG thumbnail in parallel with AI Vision auto-verify
      const [compressedThumb, verifyOutcome] = await Promise.all([
        compressScreenshotToJpegDataUrl(dataUrl, TARGET_THUMBNAIL_MAX_BYTES),
        onVerifyScreenshot(dataUrl, file.type || 'image/png').then(
          (value) => ({ ok: true as const, value }),
          (err) => ({ ok: false as const, err }),
        ),
      ]);

      if (compressedThumb) {
        setScreenshotThumb(compressedThumb);
      }

      if (!verifyOutcome.ok) {
        throw verifyOutcome.err;
      }

      const result = verifyOutcome.value;
      if (
        typeof result.amountInr === 'number' &&
        Number.isFinite(result.amountInr) &&
        result.amountInr > 0
      ) {
        const rounded = Math.round(result.amountInr * 100) / 100;
        setAmountStr(String(rounded));
      }
      if (result.utr12Digit) {
        setUtr(result.utr12Digit);
      }
      const verified = Boolean(
        result.matchesTargetUpi && result.utr12Digit && validateUtr(result.utr12Digit),
      );
      setAiVerified(verified);
      const amtSummary =
        typeof result.amountInr === 'number' && result.amountInr > 0
          ? `₹${formatAmountDisplay(result.amountInr)} · `
          : '';
      setAiMessage(
        verified
          ? `AI Screenshot Match (${amtSummary}${result.payeeUpi || settings.receivingUpiId} · UTR ${result.utr12Digit})`
          : result.utr12Digit
            ? `Extracted ${amtSummary}UTR ${result.utr12Digit} — confirm amount & payee before submitting.`
            : 'Receipt attached. Please confirm Amount and 12-digit UTR below.',
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not auto-read receipt. Your screenshot is attached — enter Amount and 12-digit UTR below.',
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
      setPromoError(`Enter a valid deposit amount (₹${minDepositInr}+) first.`);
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
      setPromoError(null);
    } else {
      setAppliedPromo(null);
      setPromoError(res.error || 'That promo code is not valid for this deposit.');
    }
  };

  const promoMeetsMinDeposit =
    !appliedPromo || (isAmountValid && Math.round(activeQrAmount * 100) >= appliedPromo.minDepositPaise);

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
      setError('Enter the exact 12-digit numeric UTR / UPI reference number.');
      return;
    }
    if (appliedPromo && Math.round(amountCheck.amountInr * 100) < appliedPromo.minDepositPaise) {
      setError(
        `Promo ${appliedPromo.code} requires a minimum deposit of ${formatInr(appliedPromo.minDepositPaise, false)}.`,
      );
      return;
    }

    const hadScreenshot = Boolean(screenshotThumb);
    const wasAiVerified = aiVerified;
    const usedPromo = appliedPromo;
    const attemptKey = depositIdempotencyKeyRef.current;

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
      depositIdempotencyKeyRef.current = createClientIdempotencyKey('dep');
      const waNotifyUrl = buildWhatsAppDepositUrl({
        whatsappSupport: settings.whatsappSupport,
        amountInr: amountCheck.amountInr,
        utr: cleanUtr,
        userName: user.displayName,
        userEmail: user.email,
        aiVerified: wasAiVerified,
        hasScreenshot: hadScreenshot,
      });
      setSubmittedWaUrl(waNotifyUrl);
      const promoNote = usedPromo
        ? ` (+${formatInr(usedPromo.bonusPaise, false)} ${usedPromo.code} bonus on approval)`
        : '';
      setSuccessMsg(
        `Deposit request for ₹${formatAmountDisplay(amountCheck.amountInr)}${promoNote} (UTR ${cleanUtr}) submitted! Tap Send in WhatsApp to notify admin for instant credit.`,
      );
      setUtr('');
      setAiVerified(false);
      setAiMessage(null);
      setScreenshotThumb(null);
      setAppliedPromo(null);
      setPromoInput('');
      setPromoError(null);

      // Automatically open WhatsApp with the pre-filled deposit details
      triggerExternalLinkOpen(waNotifyUrl);
    } else {
      setError(res.error || 'Could not submit deposit request.');
    }
  };

  const waNumberDigits = settings.whatsappSupport.replace(/\D/g, '') || '917696912501';
  const waLink = `https://wa.me/${waNumberDigits}`;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#151922]/40 backdrop-blur-xs flex items-end sm:items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-funds-title"
    >
      <div className="porcelain-card w-full max-w-md bg-white p-5 sm:p-6 my-auto max-h-[92vh] overflow-y-auto space-y-4">
        {/* Header — Layer 2 Liquid Glass */}
        <div className="liquid-glass -mx-5 sm:-mx-6 -mt-5 sm:-mt-6 px-5 sm:px-6 py-4 rounded-t-[20px] flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="add-funds-title" className="font-display text-xl font-semibold text-[#151922]">
                Add Wallet Funds
              </h2>
              <span className="rounded-full bg-[#ECFDF5] border border-[#059669]/25 px-2.5 py-0.5 text-[11px] font-semibold text-[#064E3B] whitespace-nowrap">
                0% UPI Fee · Min ₹{minDepositInr}
              </span>
            </div>
            <p className="text-xs text-[#5B6270] mt-1">
              Usually credited in 2–5 mins · Active 8 AM – 11 PM
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Add Funds modal"
            className="p-2 rounded-full hover:bg-[#F5F4F0] text-[#5B6270] cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" strokeWidth={1.75} />
          </button>
        </div>

        {/* First-Deposit Welcome Bonus Banner (shown only to users who haven't claimed it yet) */}
        {settings.welcomeBonusEnabled &&
          settings.welcomeBonusPaise > 0 &&
          !user.welcomeBonusClaimed && (() => {
            const minWelcomeInr = Math.max(29, Math.round(settings.welcomeBonusMinDepositPaise / 100));
            const bonusWelcomeInr = Math.round(settings.welcomeBonusPaise / 100);
            const qualifiesNow = isAmountValid && activeQrAmount >= minWelcomeInr;
            return (
              <div className="rounded-2xl bg-[#ECFDF5] border border-[#059669]/30 px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="w-4 h-4 text-[#059669] shrink-0" />
                  <p className="text-xs font-semibold text-[#064E3B] leading-snug">
                    First ₹{minWelcomeInr.toLocaleString('en-IN')}+ UPI deposit gets +₹
                    {bonusWelcomeInr.toLocaleString('en-IN')} free bonus credit!
                  </p>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap shrink-0 ${
                    qualifiesNow
                      ? 'bg-[#059669] text-white'
                      : 'bg-white border border-[#059669]/25 text-[#064E3B]'
                  }`}
                >
                  {qualifiesNow ? 'Unlocked' : `₹${minWelcomeInr}+`}
                </span>
              </div>
            );
          })()}

        {/* Prominent Editable Custom Amount Input + Quick-Pick Pills */}
        <div className="rounded-2xl bg-[#F8F7F4] border border-[#E5E1D8] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="upi-custom-amount-input"
              className="text-xs font-semibold text-[#151922]"
            >
              Enter Custom Amount (₹)
            </label>
            <span className="text-[11px] font-medium text-[#5A6170] tabular-nums">
              ₹{minDepositInr} – ₹{MAX_UPI_DEPOSIT_INR.toLocaleString('en-IN')}
            </span>
          </div>

          <div
            className={`flex items-center gap-2 rounded-2xl bg-white border-2 px-3.5 py-2 transition-colors ${
              isBelowMin || isAboveMax
                ? 'border-[#EA580C]/70 focus-within:border-[#EA580C]'
                : 'border-[#E5E1D8] focus-within:border-[#059669]'
            }`}
          >
            <span
              aria-hidden="true"
              className="font-display text-2xl font-bold text-[#064E3B] select-none shrink-0"
            >
              ₹
            </span>
            <input
              id="upi-custom-amount-input"
              type="number"
              inputMode="numeric"
              min={minDepositInr}
              max={MAX_UPI_DEPOSIT_INR}
              step={1}
              value={amountStr}
              onChange={(e) => {
                setAmountStr(e.target.value);
                setError(null);
              }}
              placeholder="e.g. 35, 149, 1250"
              className="w-full min-w-0 min-h-[42px] bg-transparent font-display text-2xl font-bold tabular-nums text-[#151922] placeholder:text-[#9CA3AF] placeholder:font-sans placeholder:text-sm placeholder:font-normal focus:outline-none"
            />
          </div>

          {/* Inline Custom Amount Helper */}
          {isBelowMin ? (
            <p className="text-xs font-medium text-[#9A3412] flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
              <span>Minimum deposit is ₹{minDepositInr} · 0% UPI fee</span>
            </p>
          ) : isAboveMax ? (
            <p className="text-xs font-medium text-[#9A3412] flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
              <span>
                Maximum single UPI deposit is ₹{MAX_UPI_DEPOSIT_INR.toLocaleString('en-IN')}
              </span>
            </p>
          ) : (
            <p className="text-[11px] font-medium text-[#064E3B]">
              QR code &amp; UPI app link updated live for ₹{displayAmount} · 0% fee
            </p>
          )}

          {/* Quick-Pick Pills */}
          <div className="grid grid-cols-4 gap-2 pt-0.5">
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
                  className={`min-h-[38px] rounded-xl text-xs font-bold tabular-nums border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#059669] text-white border-[#059669] shadow-2xs'
                      : 'bg-white text-[#151922] border-[#E5E1D8] hover:border-[#059669]/50'
                  }`}
                >
                  ₹{amt}
                </button>
              );
            })}
          </div>
        </div>

        {/* Crisp Light-Mode Dynamic UPI QR Frame with Emerald Corner Brackets */}
        <div className="flex flex-col items-center">
          <div className="relative p-3 bg-white rounded-2xl border border-[#E5E1D8] shadow-xs">
            <span
              className="absolute top-1.5 left-1.5 w-4 h-4 border-t-2 border-l-2 border-[#059669] rounded-tl-md"
              aria-hidden="true"
            />
            <span
              className="absolute top-1.5 right-1.5 w-4 h-4 border-t-2 border-r-2 border-[#059669] rounded-tr-md"
              aria-hidden="true"
            />
            <span
              className="absolute bottom-1.5 left-1.5 w-4 h-4 border-b-2 border-l-2 border-[#059669] rounded-bl-md"
              aria-hidden="true"
            />
            <span
              className="absolute bottom-1.5 right-1.5 w-4 h-4 border-b-2 border-r-2 border-[#059669] rounded-br-md"
              aria-hidden="true"
            />

            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`UPI QR Code for ₹${activeQrAmount} to ${settings.receivingUpiId}`}
                loading="lazy"
                decoding="async"
                className="w-40 h-40 sm:w-44 sm:h-44 block bg-white"
              />
            ) : (
              <div className="w-40 h-40 sm:w-44 sm:h-44 bg-white flex items-center justify-center text-xs text-[#5A6170]">
                Generating QR...
              </div>
            )}
          </div>

          {/* 1-Tap Copy UPI ID Bar */}
          <div className="mt-3 w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-[#F8F7F4] border border-[#E5E1D8]">
            <span className="font-mono text-xs sm:text-sm font-semibold text-[#151922] truncate">
              {settings.receivingUpiId}
            </span>
            <button
              type="button"
              onClick={handleCopyUpi}
              className="px-3 py-1.5 rounded-xl bg-white border border-[#E5E1D8] hover:border-[#059669] text-xs font-semibold text-[#064E3B] flex items-center gap-1 shrink-0 cursor-pointer"
            >
              {copiedUpi ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedUpi ? 'Copied' : 'Copy'}</span>
            </button>
          </div>

          {/* Dynamic Mobile UPI Deep Link Button */}
          <a
            href={isAmountValid ? upiDeepLink : undefined}
            aria-disabled={!isAmountValid}
            onClick={(e) => {
              if (!isAmountValid) {
                e.preventDefault();
                setError(
                  isAboveMax
                    ? `Maximum single UPI deposit is ₹${MAX_UPI_DEPOSIT_INR.toLocaleString('en-IN')}.`
                    : `Minimum deposit is ₹${minDepositInr} · 0% UPI fee.`,
                );
              }
            }}
            className={`mt-2.5 w-full min-h-[44px] px-4 py-2.5 rounded-2xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
              isAmountValid
                ? 'bg-[#ECFDF5] hover:bg-[#D1FAE5] border-[#059669]/25 text-[#064E3B]'
                : 'bg-[#F8F7F4] border-[#E5E1D8] text-[#8A919E] cursor-not-allowed'
            }`}
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {displayAmount ? `Pay ₹${displayAmount} via UPI App` : `Enter ₹${minDepositInr}+ to Pay via UPI`}
            </span>
          </a>
        </div>

        {/* Gemini Vision Payment Screenshot Upload Zone */}
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleFileChange}
            className="hidden"
            id="upi-screenshot-upload"
          />
          <button
            type="button"
            disabled={scanning}
            onClick={() => fileInputRef.current?.click()}
            className="w-full p-3.5 rounded-2xl border-2 border-dashed border-[#059669]/40 bg-[#ECFDF5]/60 hover:bg-[#ECFDF5] text-left flex items-center gap-3 transition-colors cursor-pointer disabled:opacity-60"
          >
            <span className="w-10 h-10 rounded-xl bg-white border border-[#059669]/20 flex items-center justify-center text-[#059669] shrink-0">
              {scanning ? <Sparkles className="w-5 h-5 animate-spin" /> : <Upload className="w-5 h-5" />}
            </span>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-semibold text-[#064E3B]">
                {scanning
                  ? 'Reading UPI screenshot with AI Auto-Verify...'
                  : 'Upload Payment Screenshot (AI Auto-Verify)'}
              </div>
              <div className="text-[11px] text-[#5A6170] mt-0.5">
                Auto-fills Amount &amp; UTR and attaches receipt for instant approval
              </div>
            </div>
          </button>

          {(aiMessage || screenshotThumb) && (
            <div className="mt-2 rounded-xl bg-[#ECFDF5] border border-[#059669]/25 px-3 py-2 flex items-center gap-2.5">
              {screenshotThumb && (
                <img
                  src={screenshotThumb}
                  alt="Attached UPI payment screenshot preview"
                  loading="lazy"
                  decoding="async"
                  className="w-10 h-10 rounded-lg object-cover border border-[#059669]/30 bg-white shrink-0"
                />
              )}
              <div className="min-w-0 flex-1 text-xs font-medium text-[#064E3B] flex items-start gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
                <span>{aiMessage || 'Payment screenshot attached for Founder verification.'}</span>
              </div>
              {screenshotThumb && (
                <button
                  type="button"
                  onClick={() => {
                    setScreenshotThumb(null);
                    setAiVerified(false);
                    setAiMessage(null);
                  }}
                  aria-label="Remove attached screenshot"
                  className="p-1 rounded-lg hover:bg-white/70 text-[#5A6170] cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* 12-Digit UTR Form & Dynamic Submit CTA */}
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="upi-utr-input" className="block text-xs font-semibold text-[#5A6170] mb-1">
              12-Digit UTR / UPI Reference Number
            </label>
            <input
              id="upi-utr-input"
              type="text"
              inputMode="numeric"
              maxLength={12}
              value={utr}
              onChange={(e) => {
                setUtr(e.target.value.replace(/\D/g, '').slice(0, 12));
                setError(null);
              }}
              placeholder="434618290412"
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-sm font-semibold text-[#151922] focus:outline-none focus:border-[#059669] focus:bg-white"
            />
          </div>

          {/* Optional Deposit Promo Code */}
          <div className="space-y-1.5">
            <label htmlFor="upi-promo-input" className="flex items-center gap-1.5 text-xs font-semibold text-[#5A6170]">
              <Tag className="w-3.5 h-3.5 text-[#059669]" />
              <span>Promo Code (Optional)</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                id="upi-promo-input"
                type="text"
                maxLength={24}
                value={promoInput}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
                  setPromoInput(val);
                  if (appliedPromo && val !== appliedPromo.code) {
                    setAppliedPromo(null);
                  }
                  setPromoError(null);
                }}
                placeholder="e.g. DIWALI25"
                className="flex-1 min-w-0 min-h-[40px] px-3 py-1.5 rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] font-mono text-xs font-semibold text-[#151922] placeholder:font-sans placeholder:text-[#8A919E] focus:outline-none focus:border-[#059669] focus:bg-white"
              />
              <button
                type="button"
                disabled={validatingPromo || !promoInput.trim()}
                onClick={() => void handleApplyPromo()}
                className="min-h-[40px] px-3.5 rounded-xl border border-[#059669]/35 bg-[#ECFDF5] hover:bg-[#D1FAE5] text-xs font-semibold text-[#064E3B] shrink-0 cursor-pointer disabled:opacity-50"
              >
                {validatingPromo ? 'Checking...' : 'Apply'}
              </button>
            </div>
            {appliedPromo && (
              <div
                className={`rounded-xl px-3 py-2 text-xs font-medium flex items-center justify-between gap-2 ${
                  promoMeetsMinDeposit
                    ? 'bg-[#ECFDF5] border border-[#059669]/30 text-[#064E3B]'
                    : 'bg-[#FFFBEB] border border-[#F59E0B]/40 text-[#92400E]'
                }`}
              >
                <span>
                  {promoMeetsMinDeposit
                    ? `Promo ${appliedPromo.code} applied · +${formatInr(appliedPromo.bonusPaise, false)} bonus on approval`
                    : `Promo ${appliedPromo.code} needs ₹${Math.round(appliedPromo.minDepositPaise / 100)}+ deposit`}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAppliedPromo(null);
                    setPromoInput('');
                  }}
                  aria-label="Remove promo code"
                  className="p-0.5 rounded hover:bg-black/5 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {promoError && (
              <p className="text-[11px] font-medium text-[#9A3412]">{promoError}</p>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-[#EA580C]/30 bg-[#EA580C]/8 px-3.5 py-2.5 text-xs text-[#9A3412]"
            >
              {error}
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="rounded-2xl border border-[#059669]/30 bg-[#ECFDF5] p-3.5 space-y-2.5"
            >
              <p className="text-xs font-medium text-[#064E3B]">{successMsg}</p>
              {submittedWaUrl && (
                <a
                  href={submittedWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#059669] hover:bg-[#064E3B] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-xs"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>Send on WhatsApp Now</span>
                </a>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !isAmountValid}
            className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[#059669] hover:bg-[#064E3B] text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <span>
              {submitting
                ? 'Submitting...'
                : displayAmount
                  ? `Submit ₹${displayAmount} Deposit`
                  : `Enter ₹${minDepositInr}+ Amount`}
            </span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        </form>

        {/* Post-Login WhatsApp Support Footer */}
        <div className="pt-2 border-t border-[#E5E1D8] text-center">
          <a
            href={waLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 text-xs font-medium text-[#064E3B] hover:underline"
          >
            <MessageCircle className="w-3.5 h-3.5 text-[#059669]" />
            <span>Need help? Send receipt on WhatsApp ({settings.whatsappSupport})</span>
          </a>
        </div>
      </div>
    </div>
  );
};
