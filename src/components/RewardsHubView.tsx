import React, { Suspense, useEffect, useRef, useState } from 'react';
import {
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Download,
  Flame,
  Gift,
  Lock,
  Share2,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  DEFAULT_PUBLIC_APP_HOST,
  MEMBERSHIP_PLANS,
  buildReferralUrl,
  calculateMembershipPurchaseQuote,
  calculateSpendLadder,
  formatInr,
  getEffectiveMembershipStatus,
  getEffectiveVaultStatus,
} from '../shared/catalog';
import type { PublicSettings, UserProfile, WeeklyStreakStatus } from '../lib/types';
import type { CapsuleStage } from './MysteryCapsule3D';

const MysteryCapsule3D = React.lazy(() =>
  import('./MysteryCapsule3D').then((m) => ({ default: m.MysteryCapsule3D })),
);

interface RewardsHubViewProps {
  user: UserProfile;
  settings: PublicSettings;
  weeklyStreak: WeeklyStreakStatus | null;
  onRedeemToken: (code: string) => Promise<{ ok: boolean; awardedPaise?: number; error?: string }>;
  onClaimWeeklyStreak: () => Promise<{ ok: boolean; awardedPaise?: number; error?: string }>;
  onPurchaseMembership: (plan: 'premium' | 'ultra') => Promise<{
    ok: boolean;
    error?: string;
    message?: string;
    insufficientBalance?: boolean;
  }>;
  onOpenAddFunds: () => void;
}

const LADDER_MILESTONES = [
  { spendPaise: 5000, spendLabel: '₹50', discountLabel: '2%' },
  { spendPaise: 10000, spendLabel: '₹100', discountLabel: '4%' },
  { spendPaise: 20000, spendLabel: '₹200', discountLabel: '7%' },
  { spendPaise: 25000, spendLabel: '₹250', discountLabel: '10%' },
  { spendPaise: 50000, spendLabel: '₹500', discountLabel: '15%' },
] as const;

function stripEmoji(text: string): string {
  return text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').trim();
}

const CONFETTI_PIECES = Array.from({ length: 24 }, (_, idx) => ({
  id: idx,
  leftPct: ((idx * 17 + 7) % 92) + 4,
  color: idx % 3 === 0 ? '#059669' : idx % 3 === 1 ? '#EA580C' : '#D99B26',
  driftX: `${((idx % 5) - 2) * 18}px`,
  delay: `${(idx % 3) * 0.22}s`,
  dur: `${1.3 + (idx % 4) * 0.25}s`,
}));

export const RewardsHubView: React.FC<RewardsHubViewProps> = ({
  user,
  settings,
  weeklyStreak,
  onRedeemToken,
  onClaimWeeklyStreak,
  onPurchaseMembership,
  onOpenAddFunds,
}) => {
  const [tokenCode, setTokenCode] = useState('');
  const [stage, setStage] = useState<CapsuleStage>('idle');
  const [awardedPaise, setAwardedPaise] = useState<number | null>(null);
  const [displayPaise, setDisplayPaise] = useState(0);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [streakError, setStreakError] = useState<string | null>(null);
  const [claimingStreak, setClaimingStreak] = useState(false);
  const [copiedRef, setCopiedRef] = useState(false);
  const [cardPreviewUrl, setCardPreviewUrl] = useState<string>('');
  const [sharingCard, setSharingCard] = useState(false);
  const [cardFeedback, setCardFeedback] = useState<string | null>(null);
  const [buyingPlan, setBuyingPlan] = useState<'premium' | 'ultra' | null>(null);
  const [inviteStudioOpen, setInviteStudioOpen] = useState(false);
  const [membershipNotice, setMembershipNotice] = useState<{
    kind: 'ok' | 'err';
    text: string;
    needsFunds?: boolean;
  } | null>(null);
  const vaultRef = useRef<HTMLElement>(null);

  const membership = getEffectiveMembershipStatus(user.membershipTier, user.membershipExpiresAt);
  const spendLadder = calculateSpendLadder(user.spend30dPaise ?? 0);
  const cashbackVault = getEffectiveVaultStatus(
    user.vaultBalancePaise ?? 0,
    user.vaultExpiresAt ?? null,
  );
  const referralUrl = buildReferralUrl(
    user.referralCode,
    typeof window !== 'undefined' ? window.location.origin : null,
  );
  const displayAppHost =
    typeof window !== 'undefined' && window.location.host && !/localhost/i.test(window.location.host)
      ? window.location.host
      : DEFAULT_PUBLIC_APP_HOST;

  const handleBuyMembership = async (plan: 'premium' | 'ultra') => {
    if (buyingPlan) return;
    setBuyingPlan(plan);
    setMembershipNotice(null);
    const res = await onPurchaseMembership(plan);
    setBuyingPlan(null);
    if (res.ok) {
      setMembershipNotice({
        kind: 'ok',
        text: res.message || `Activated ${MEMBERSHIP_PLANS[plan].name} for 30 days!`,
      });
    } else {
      setMembershipNotice({
        kind: 'err',
        text: res.error || 'Could not activate GOD Membership.',
        needsFunds: res.insufficientBalance,
      });
    }
  };

  // Stage 3 Rolling Rupee Counter
  useEffect(() => {
    if (stage !== 'revealed' || awardedPaise === null) return;
    let rafId = 0;
    const start = performance.now();
    const duration = 700;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayPaise(Math.round(awardedPaise * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      }
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [stage, awardedPaise]);

  const handleUnlockToken = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = tokenCode.trim().toUpperCase();
    if (!clean) {
      setTokenError('Enter your Mystery GOD TOKEN code to unlock.');
      return;
    }
    setTokenError(null);
    setAwardedPaise(null);
    setDisplayPaise(0);
    setStage('shaking');

    // Stage 2: 0.9-second dramatic shaking capsule while server validates code
    const [res] = await Promise.all([
      onRedeemToken(clean),
      new Promise((resolve) => setTimeout(resolve, 900)),
    ]);

    if (res.ok && typeof res.awardedPaise === 'number') {
      setAwardedPaise(res.awardedPaise);
      setStage('revealed');
      setTokenCode('');
    } else {
      setStage('idle');
      setTokenError(res.error || 'Unable to unlock that token.');
    }
  };

  const renderInviteCardBlob = async (): Promise<{ blob: Blob; dataUrl: string } | null> => {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    const W = 1080;
    const H = 1350;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const roundRect = (x: number, y: number, w: number, h: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    };

    // Daylight porcelain canvas background
    ctx.fillStyle = '#F8F7F4';
    ctx.fillRect(0, 0, W, H);

    // Subtle emerald & coral daylight radial glows
    const g1 = ctx.createRadialGradient(210, 220, 40, 210, 220, 560);
    g1.addColorStop(0, 'rgba(16, 185, 129, 0.18)');
    g1.addColorStop(1, 'rgba(16, 185, 129, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, W, H);

    const g2 = ctx.createRadialGradient(880, 1140, 40, 880, 1140, 520);
    g2.addColorStop(0, 'rgba(234, 88, 12, 0.12)');
    g2.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, W, H);

    // Outer frosted porcelain card
    ctx.save();
    roundRect(72, 86, W - 144, H - 172, 52);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.shadowColor = 'rgba(21, 25, 34, 0.08)';
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 16;
    ctx.fill();
    ctx.restore();

    roundRect(72, 86, W - 144, H - 172, 52);
    ctx.strokeStyle = '#E5E1D8';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Load official /logo.png safely
    const logoImg = await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = '/logo.png';
    });

    // Top logo badge
    const logoSize = 148;
    const logoX = (W - logoSize) / 2;
    const logoY = 166;
    roundRect(logoX - 16, logoY - 16, logoSize + 32, logoSize + 32, 40);
    ctx.fillStyle = '#ECFDF5';
    ctx.fill();
    ctx.strokeStyle = 'rgba(5, 150, 105, 0.25)';
    ctx.lineWidth = 3;
    ctx.stroke();

    if (logoImg) {
      ctx.save();
      roundRect(logoX, logoY, logoSize, logoSize, 28);
      ctx.clip();
      ctx.drawImage(logoImg, logoX, logoY, logoSize, logoSize);
      ctx.restore();
    } else {
      ctx.fillStyle = '#064E3B';
      ctx.font = 'bold 74px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('G', W / 2, logoY + logoSize / 2);
    }

    // Brand Title & Tagline
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#064E3B';
    ctx.font = '800 72px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('GOD PANEL', W / 2, 434);

    ctx.fillStyle = '#151922';
    ctx.font = '700 44px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText('Growth, simplified.', W / 2, 502);

    // Value Proposition Pill
    roundRect(148, 554, W - 296, 86, 43);
    ctx.fillStyle = '#ECFDF5';
    ctx.fill();
    ctx.strokeStyle = 'rgba(5, 150, 105, 0.28)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#064E3B';
    ctx.font = '600 28px "Inter", system-ui, sans-serif';
    ctx.fillText('Curated Services · ₹29 Zero-Fee UPI · Instant Start', W / 2, 607);

    // Referral Code Highlight Box
    roundRect(160, 706, W - 320, 290, 36);
    ctx.fillStyle = '#F8F7F4';
    ctx.fill();
    ctx.strokeStyle = '#E5E1D8';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#5A6170';
    ctx.font = '700 24px "Inter", system-ui, sans-serif';
    ctx.fillText('PERSONAL INVITE CODE', W / 2, 774);

    ctx.fillStyle = '#059669';
    ctx.font = '800 74px monospace';
    ctx.fillText(user.referralCode, W / 2, 872);

    ctx.fillStyle = '#151922';
    ctx.font = '600 28px "Inter", system-ui, sans-serif';
    ctx.fillText(`Join with my invite · Earn ${settings.referralPct}% VIP Referral Rewards`, W / 2, 948);

    // Bottom Domain CTA Bar
    roundRect(220, 1062, W - 440, 96, 28);
    ctx.fillStyle = '#059669';
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 36px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(displayAppHost, W / 2, 1122);

    ctx.fillStyle = '#5A6170';
    ctx.font = '500 24px "Inter", system-ui, sans-serif';
    ctx.fillText('No password needed · Automatic refund guard', W / 2, 1216);

    const dataUrl = canvas.toDataURL('image/png');
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png'),
    );
    if (!blob) return null;
    return { blob, dataUrl };
  };

  useEffect(() => {
    let active = true;
    void renderInviteCardBlob().then((res) => {
      if (active && res) setCardPreviewUrl(res.dataUrl);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.referralCode, settings.referralPct]);

  const handleCopyRef = async () => {
    try {
      await navigator.clipboard.writeText(referralUrl);
      setCopiedRef(true);
      setCardFeedback('Referral link copied!');
      setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      setCopiedRef(false);
    }
  };

  const handleDownloadCard = async () => {
    setSharingCard(true);
    setCardFeedback(null);
    const rendered = await renderInviteCardBlob();
    setSharingCard(false);
    if (!rendered) {
      setCardFeedback('Could not generate card image right now.');
      return;
    }
    const anchor = document.createElement('a');
    anchor.href = rendered.dataUrl;
    anchor.download = `GOD-PANEL-Invite-${user.referralCode}.png`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setCardFeedback('1080×1350 Invite Card PNG downloaded!');
  };

  const handleShareCard = async () => {
    setSharingCard(true);
    setCardFeedback(null);
    const shareText = `Grow every post in seconds with GOD PANEL — Curated Services, ₹29 Zero-Fee UPI & Instant Start. Use my invite link: ${referralUrl}`;
    try {
      const rendered = await renderInviteCardBlob();
      if (rendered && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        const file = new File([rendered.blob], `GOD-PANEL-Invite-${user.referralCode}.png`, {
          type: 'image/png',
        });
        if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: 'GOD PANEL — Growth, simplified.',
            text: shareText,
            url: referralUrl,
            files: [file],
          });
          setCardFeedback('Invite card shared!');
          setSharingCard(false);
          return;
        }
        await navigator.share({
          title: 'GOD PANEL — Growth, simplified.',
          text: shareText,
          url: referralUrl,
        });
        setCardFeedback('Invite link shared!');
        setSharingCard(false);
        return;
      }

      // Clean desktop/non-Web-Share fallback: download PNG + copy link
      if (rendered) {
        const anchor = document.createElement('a');
        anchor.href = rendered.dataUrl;
        anchor.download = `GOD-PANEL-Invite-${user.referralCode}.png`;
        document.body.appendChild(anchor);
        anchor.click();
        document.body.removeChild(anchor);
      }
      try {
        await navigator.clipboard.writeText(referralUrl);
      } catch {
        // ignore clipboard failure
      }
      setCardFeedback('Invite Card PNG downloaded & referral link copied! Share it on WhatsApp or Stories.');
    } catch {
      // User dismissed share sheet — no error noise
    } finally {
      setSharingCard(false);
    }
  };

  const handleClaimStreak = async () => {
    if (claimingStreak || stage === 'shaking') return;
    setStreakError(null);
    setTokenError(null);
    setClaimingStreak(true);
    setAwardedPaise(null);
    setDisplayPaise(0);
    setStage('shaking');
    vaultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });

    const [res] = await Promise.all([
      onClaimWeeklyStreak(),
      new Promise((resolve) => setTimeout(resolve, 900)),
    ]);

    setClaimingStreak(false);
    if (res.ok && typeof res.awardedPaise === 'number') {
      setAwardedPaise(res.awardedPaise);
      setStage('revealed');
    } else {
      setStage('idle');
      setStreakError(res.error || 'Unable to claim Weekly Streak bonus right now.');
    }
  };

  const streakOrders = weeklyStreak?.paidOrdersCount ?? 0;
  const streakTargetOrders = weeklyStreak?.targetOrders ?? 3;
  const streakSpentPaise = weeklyStreak?.spentPaise ?? 0;
  const streakTargetSpendPaise = weeklyStreak?.targetSpendPaise ?? 1500;
  const streakOrdersPct = Math.min(100, Math.round((streakOrders / streakTargetOrders) * 100));
  const streakSpendPct = Math.min(
    100,
    Math.round((streakSpentPaise / streakTargetSpendPaise) * 100),
  );

  const activeHotStreakPct =
    user.hotStreakDiscountPct &&
    user.hotStreakExpiresAt &&
    new Date(user.hotStreakExpiresAt).getTime() > Date.now()
      ? user.hotStreakDiscountPct
      : 0;

  const spend30dPaise = user.spend30dPaise ?? 0;
  const ladderFillPct = Math.min(100, Math.max(0, Math.round((spend30dPaise / 50000) * 100)));

  return (
    <div className="space-y-5 min-w-0">
      {/* Screen Heading */}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-[24px] sm:text-[26px] font-semibold text-[#151922] tracking-[-0.02em] leading-[1.2]">
            GOD Membership
          </h1>
          <p className="text-[13px] text-[#5B6270] mt-0.5">
            Lower prices and faster priority on every order
          </p>
        </div>
        {membership.active && (
          <span
            className={`rounded-full px-3 py-1 text-[11px] font-semibold border whitespace-nowrap tabular-nums ${
              membership.tier === 'ultra'
                ? 'bg-[#FFF7ED] border-[#EA580C]/30 text-[#C2410C]'
                : 'bg-[#ECFDF5] border-[#059669]/25 text-[#064E3B]'
            }`}
          >
            {membership.name} · {stripEmoji(membership.speedBadge ?? '')} ({membership.daysRemaining}d left)
          </span>
        )}
      </div>

      {/* Section 1: Two Opaque Porcelain Membership Plan Cards */}
      <section className="space-y-3.5" aria-label="GOD Membership plans">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {(['premium', 'ultra'] as const).map((planId, idx) => {
            const plan = MEMBERSHIP_PLANS[planId];
            const isUltra = planId === 'ultra';
            const isActivePlan = membership.active && membership.tier === planId;
            const quote = calculateMembershipPurchaseQuote({
              currentTier: user.membershipTier,
              currentExpiresAt: user.membershipExpiresAt,
              targetTier: planId,
            });
            const isBlockedDowngrade = !quote.ok;
            const ctaLabel =
              buyingPlan === planId
                ? 'Activating...'
                : !quote.ok
                  ? 'GOD ULTRA Active'
                  : quote.kind === 'upgrade'
                    ? `Upgrade to Ultra · ${formatInr(quote.chargePaise, false)}`
                    : quote.kind === 'renewal'
                      ? `Renew +30 Days · ${formatInr(quote.chargePaise, false)}`
                      : isUltra
                        ? `Activate Ultra · ${formatInr(quote.chargePaise, false)}`
                        : `Activate Premium · ${formatInr(quote.chargePaise, false)}`;

            return (
              <article
                key={planId}
                style={{ '--stagger-delay': `${idx * 45}ms` } as React.CSSProperties}
                className={`animate-card-enter bg-white rounded-[20px] p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isUltra
                    ? 'border-[1.5px] border-[#059669] shadow-[0_12px_28px_-14px_rgba(5,150,105,0.18)]'
                    : 'border border-[#E8E4DC] shadow-[0_8px_24px_-12px_rgba(21,25,34,0.06)]'
                }`}
              >
                <div className="space-y-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0 ${
                          isUltra
                            ? 'bg-[#ECFDF5] text-[#059669]'
                            : 'bg-[#F5F4F0] text-[#059669]'
                        }`}
                      >
                        {isUltra ? (
                          <Crown className="w-4 h-4" strokeWidth={1.75} />
                        ) : (
                          <BadgeCheck className="w-4 h-4" strokeWidth={1.75} />
                        )}
                      </span>
                      <h2 className="font-display text-[19px] font-semibold text-[#151922] tracking-[-0.01em]">
                        {plan.name}
                      </h2>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {isUltra && (
                        <span className="rounded-full bg-[#FFF7ED] px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#C2410C]">
                          BEST VALUE
                        </span>
                      )}
                      {isActivePlan && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] text-[#064E3B] px-2.5 py-0.5 text-[10px] font-semibold">
                          <Check className="w-3 h-3 text-[#059669]" strokeWidth={2.25} />
                          Active
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Price Row */}
                  <div className="flex items-baseline gap-1.5 tabular-nums">
                    <span className="font-display text-[28px] font-bold text-[#151922] leading-none">
                      {formatInr(plan.pricePaise, false)}
                    </span>
                    <span className="text-[13px] text-[#5B6270]">/ 30 days</span>
                  </div>

                  {/* Clean CheckCircle2 Benefit Bullets */}
                  <ul className="space-y-2 text-[13px] text-[#151922]">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" strokeWidth={1.75} />
                      <span>
                        <strong className="font-semibold">{plan.discountPct}% OFF</strong> all services automatically
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" strokeWidth={1.75} />
                      <span>
                        {isUltra ? 'Max Speed Priority dispatch' : 'Faster Queue priority dispatch'}
                      </span>
                    </li>
                    <li className="flex items-center gap-2 text-[#5B6270]">
                      <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0" strokeWidth={1.75} />
                      <span>
                        {isUltra
                          ? 'Fast-Track UPI approval queue'
                          : 'Upgrade to GOD ULTRA anytime for ₹20'}
                      </span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  disabled={Boolean(buyingPlan) || isBlockedDowngrade}
                  onClick={() => void handleBuyMembership(planId)}
                  className={`w-full min-h-[46px] px-4 py-2.5 rounded-[14px] text-[14px] font-semibold active:scale-[0.98] transition-colors transition-transform duration-[140ms] ease-out cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed tabular-nums ${
                    isUltra
                      ? 'btn-shimmer bg-[#059669] hover:bg-[#047857] text-white shadow-xs'
                      : 'bg-white hover:border-[#059669] hover:text-[#064E3B] border border-[#E8E4DC] text-[#151922]'
                  }`}
                >
                  {ctaLabel}
                </button>
              </article>
            );
          })}
        </div>

        {membershipNotice && (
          <div
            role={membershipNotice.kind === 'err' ? 'alert' : 'status'}
            className={`rounded-[16px] border px-4 py-3 text-xs font-medium flex flex-wrap items-center justify-between gap-2 ${
              membershipNotice.kind === 'ok'
                ? 'border-[#059669]/25 bg-[#ECFDF5] text-[#064E3B]'
                : 'border-[#EA580C]/25 bg-[#FFF7ED] text-[#C2410C]'
            }`}
          >
            <span>{membershipNotice.text}</span>
            {membershipNotice.needsFunds && (
              <button
                type="button"
                onClick={onOpenAddFunds}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold cursor-pointer shrink-0"
              >
                <Wallet className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Add Funds via UPI</span>
              </button>
            )}
          </div>
        )}
      </section>

      {/* Section 2: 30-Day Spend Ladder — Horizontal 5-Milestone Emerald Progress Track */}
      <section className="porcelain-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-semibold text-[#151922] leading-snug">
              30-Day Spend Ladder
            </h2>
            <p className="text-[12px] text-[#5B6270] tabular-nums mt-0.5">
              30d Spend: <strong className="text-[#151922]">{formatInr(spend30dPaise)}</strong>
              {' · '}
              {spendLadder.nextTier
                ? `${formatInr(spendLadder.remainingPaise, false)} to ${spendLadder.nextTierDiscountPct}% OFF`
                : 'Top 15% OFF tier unlocked'}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECFDF5] px-3 py-1 text-[11px] font-semibold text-[#064E3B] tabular-nums whitespace-nowrap">
            <Flame className="w-3.5 h-3.5 text-[#059669]" strokeWidth={1.75} />
            <span>
              24h Hot Streak: +{activeHotStreakPct > 0 ? activeHotStreakPct : 2}%
            </span>
          </span>
        </div>

        {/* Horizontal 5-Milestone Emerald Progress Track */}
        <div className="pt-2 pb-1">
          <div className="relative">
            {/* Base track line */}
            <div className="h-1.5 w-full rounded-full bg-[#E8E4DC] overflow-hidden">
              <div
                className="h-full w-full rounded-full bg-[#059669] origin-left transition-transform duration-500 ease-out"
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, ladderFillPct / 100))})` }}
              />
            </div>

            {/* 5 Milestone Nodes */}
            <div className="grid grid-cols-5 gap-1 mt-3">
              {LADDER_MILESTONES.map((m) => {
                const reached = spend30dPaise >= m.spendPaise;
                return (
                  <div key={m.spendPaise} className="flex flex-col items-center text-center">
                    <span
                      className={`-mt-[21px] mb-2 w-3.5 h-3.5 rounded-full border-2 flex items-center justify-center transition-colors ${
                        reached
                          ? 'bg-[#059669] border-[#059669]'
                          : 'bg-white border-[#C8C2B6]'
                      }`}
                      aria-hidden="true"
                    />
                    <span
                      className={`text-[12px] font-semibold tabular-nums leading-tight ${
                        reached ? 'text-[#064E3B]' : 'text-[#151922]'
                      }`}
                    >
                      {m.spendLabel}
                    </span>
                    <span
                      className={`text-[11px] tabular-nums ${
                        reached ? 'text-[#059669] font-semibold' : 'text-[#5B6270]'
                      }`}
                    >
                      ({m.discountLabel})
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Section 3: Compact Refer & Earn Row + Optional Shareable PNG Card */}
      <section className="porcelain-card p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-[12px] bg-[#ECFDF5] text-[#059669] flex items-center justify-center shrink-0">
              <Gift className="w-4 h-4" strokeWidth={1.75} />
            </span>
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold text-[#151922] leading-snug">
                Refer &amp; Earn {settings.referralPct}%
              </h2>
              <p className="text-[11px] text-[#5B6270] truncate">
                Earn wallet cash on every invited friend&apos;s first paid order
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopyRef}
            className="min-h-[40px] px-3.5 py-1.5 rounded-full bg-[#F5F4F0] hover:bg-[#ECFDF5] border border-[#E8E4DC] hover:border-[#059669]/35 text-[12px] font-semibold text-[#151922] inline-flex items-center gap-2 cursor-pointer transition-colors max-w-full"
          >
            <span className="font-mono truncate max-w-[160px] text-[#064E3B]">
              {displayAppHost}
            </span>
            {copiedRef ? (
              <Check className="w-3.5 h-3.5 text-[#059669] shrink-0" strokeWidth={2.25} />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#5B6270] shrink-0" strokeWidth={1.75} />
            )}
          </button>
        </div>

        <div className="pt-1 border-t border-[#F2EFE9] flex items-center justify-between gap-2">
          <span className="text-[11px] text-[#5B6270] font-mono">
            Code: <strong className="text-[#064E3B]">{user.referralCode}</strong>
          </span>
          <button
            type="button"
            onClick={() => setInviteStudioOpen((v) => !v)}
            className="text-[12px] font-semibold text-[#064E3B] hover:text-[#059669] inline-flex items-center gap-1 cursor-pointer"
          >
            <span>{inviteStudioOpen ? 'Hide Share Card' : 'Share Invite Card (PNG)'}</span>
            {inviteStudioOpen ? (
              <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.75} />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.75} />
            )}
          </button>
        </div>

        {inviteStudioOpen && (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center rounded-[16px] bg-[#F5F4F0] p-4">
            <div className="sm:col-span-5 flex justify-center">
              {cardPreviewUrl ? (
                <img
                  src={cardPreviewUrl}
                  alt={`GOD PANEL shareable referral card for code ${user.referralCode}`}
                  loading="lazy"
                  decoding="async"
                  className="w-full max-w-[180px] aspect-[4/5] rounded-[16px] border border-[#E8E4DC] shadow-sm object-cover bg-white"
                />
              ) : (
                <div className="w-full max-w-[180px] aspect-[4/5] rounded-[16px] border border-[#E8E4DC] bg-white flex items-center justify-center text-xs text-[#5B6270]">
                  Preparing Card...
                </div>
              )}
            </div>

            <div className="sm:col-span-7 space-y-2.5 min-w-0">
              <div className="text-xs text-[#5B6270] font-mono truncate bg-white border border-[#E8E4DC] rounded-[12px] px-3 py-2">
                {referralUrl}
              </div>
              <button
                type="button"
                disabled={sharingCard}
                onClick={() => void handleShareCard()}
                className="btn-shimmer w-full min-h-[44px] px-4 py-2 rounded-[14px] bg-[#059669] hover:bg-[#047857] text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <Share2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span>{sharingCard ? 'Preparing Card...' : 'Share Invite Card'}</span>
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={sharingCard}
                  onClick={() => void handleDownloadCard()}
                  className="min-h-[40px] px-3 py-2 rounded-[12px] bg-white hover:border-[#059669] border border-[#E8E4DC] text-xs font-semibold text-[#151922] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCopyRef()}
                  className="min-h-[40px] px-3 py-2 rounded-[12px] bg-white hover:border-[#059669] border border-[#E8E4DC] text-xs font-semibold text-[#151922] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedRef ? (
                    <Check className="w-3.5 h-3.5 text-[#059669]" strokeWidth={2} />
                  ) : (
                    <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                  )}
                  <span>{copiedRef ? 'Copied' : 'Copy Link'}</span>
                </button>
              </div>
              {cardFeedback && (
                <p className="text-xs font-medium text-[#064E3B]" role="status">
                  {cardFeedback}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Section 4: Locked Cashback Vault */}
      <section className="porcelain-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-[12px] bg-[#ECFDF5] text-[#059669] flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" strokeWidth={1.75} />
            </span>
            <div className="min-w-0">
              <h2 className="text-[16px] font-semibold text-[#151922] leading-snug">
                Locked Cashback Vault
              </h2>
              <p className="text-[12px] text-[#5B6270]">
                5% Cashback locked for 7 days · Auto-applies on ₹30+ orders
              </p>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="font-display text-[24px] font-bold text-[#059669] tabular-nums leading-none">
              {formatInr(cashbackVault.active ? cashbackVault.balancePaise : 0)}
            </div>
            <div className="text-[11px] font-medium text-[#5B6270] mt-1 tabular-nums">
              {cashbackVault.active
                ? `Expires in ${cashbackVault.daysRemaining}d`
                : 'Earn 5% on next order'}
            </div>
          </div>
        </div>
      </section>

      {/* Section 5: Mystery GOD TOKEN Vault + Weekly Order Streak */}
      <section ref={vaultRef} className="porcelain-card p-5 relative overflow-hidden">
        {stage === 'revealed' && (
          <>
            <div
              className="pointer-events-none absolute -inset-24 opacity-25 animate-sunburst-spin"
              style={{
                background:
                  'repeating-conic-gradient(from 0deg, rgba(5,150,105,0.28) 0deg 14deg, transparent 14deg 28deg, rgba(217,155,38,0.25) 28deg 38deg, transparent 38deg 52deg)',
              }}
              aria-hidden="true"
            />
            <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
              {CONFETTI_PIECES.map((p) => (
                <span
                  key={p.id}
                  className="absolute top-0 w-2 h-2.5 rounded-xs animate-confetti"
                  style={
                    {
                      left: `${p.leftPct}%`,
                      backgroundColor: p.color,
                      '--drift-x': p.driftX,
                      '--fall-delay': p.delay,
                      '--fall-dur': p.dur,
                    } as React.CSSProperties
                  }
                />
              ))}
            </div>
          </>
        )}

        <div className="relative z-10 space-y-4 text-center">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.06em] uppercase text-[#064E3B]">
            <Sparkles className="w-3.5 h-3.5 text-[#059669]" strokeWidth={1.75} />
            <span>Mystery GOD TOKEN Vault</span>
          </div>

          <div className={stage === 'shaking' ? 'animate-capsule-shake' : ''}>
            <Suspense
              fallback={
                <div
                  className="w-32 h-32 mx-auto my-2 rounded-full porcelain-skeleton-emerald"
                  aria-hidden="true"
                />
              }
            >
              <MysteryCapsule3D stage={stage} />
            </Suspense>
          </div>

          {stage === 'revealed' && awardedPaise !== null ? (
            <div className="space-y-1.5 py-1" role="status" aria-live="polite">
              <div className="font-display text-lg font-semibold text-[#064E3B]">
                Free Cash Unlocked
              </div>
              <div className="font-display text-4xl font-bold text-[#059669] tabular-nums">
                +{formatInr(displayPaise)}
              </div>
              <p className="text-xs text-[#5B6270]">Added instantly to your wallet</p>
            </div>
          ) : stage === 'shaking' ? (
            <div className="py-1 space-y-1">
              <div className="font-display text-lg font-semibold text-[#151922]">
                Unlocking Mystery Capsule...
              </div>
              <p className="text-xs text-[#5B6270]">Verifying your GOD TOKEN drop</p>
            </div>
          ) : (
            <div className="space-y-1">
              <h2 className="font-display text-[19px] font-semibold text-[#151922]">
                Mystery Reward Waiting Inside
              </h2>
              <p className="text-xs text-[#5B6270] max-w-sm mx-auto">
                Enter a Mystery GOD TOKEN code to reveal instant wallet cash.
              </p>
            </div>
          )}

          <form onSubmit={handleUnlockToken} className="max-w-md mx-auto flex items-center gap-2">
            <input
              type="text"
              aria-label="Enter Mystery GOD TOKEN code"
              value={tokenCode}
              onChange={(e) => {
                setTokenCode(e.target.value.toUpperCase());
                setTokenError(null);
              }}
              placeholder="Enter Mystery GOD TOKEN..."
              disabled={stage === 'shaking'}
              className="flex-1 min-w-0 min-h-[46px] px-4 py-2.5 rounded-[14px] bg-[#F8F7F4] border border-[#E8E4DC] font-mono text-xs sm:text-sm font-semibold text-[#151922] placeholder:font-sans placeholder:text-[#8A919E] focus:outline-none focus:border-[#059669] focus:bg-white"
            />
            <button
              type="submit"
              disabled={stage === 'shaking'}
              className="btn-shimmer min-h-[46px] px-5 py-2.5 rounded-[14px] bg-[#059669] hover:bg-[#047857] active:scale-[0.98] text-white text-sm font-semibold transition-colors transition-transform duration-[140ms] ease-out shrink-0 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {stage === 'shaking' ? 'Opening...' : 'Unlock'}
            </button>
          </form>

          {tokenError && (
            <div
              role="alert"
              className="max-w-md mx-auto rounded-[12px] border border-[#EA580C]/25 bg-[#FFF7ED] px-4 py-2.5 text-xs text-[#C2410C]"
            >
              {tokenError}
            </div>
          )}
        </div>
      </section>

      {/* Section 6: Weekly Order Streak */}
      <section className="porcelain-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[16px] font-semibold text-[#151922]">Weekly Order Streak</h2>
            <p className="text-[12px] text-[#5B6270] mt-0.5">
              3 paid orders (min ₹15 total) unlock a Free Mystery GOD TOKEN (₹2–₹5)
            </p>
          </div>
          <span className="rounded-full bg-[#F5F4F0] px-3 py-1 text-[11px] font-semibold text-[#5B6270] whitespace-nowrap">
            Max 1 / 7 days
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-[14px] bg-[#F5F4F0] p-3 space-y-1.5">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="font-semibold text-[#151922]">Paid Orders (7d)</span>
              <span className="font-semibold text-[#064E3B]">
                {Math.min(streakOrders, streakTargetOrders)} / {streakTargetOrders}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#E8E4DC] overflow-hidden">
              <div
                className="h-full w-full rounded-full bg-[#059669] origin-left transition-transform duration-500 ease-out"
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, streakOrdersPct / 100))})` }}
              />
            </div>
          </div>

          <div className="rounded-[14px] bg-[#F5F4F0] p-3 space-y-1.5">
            <div className="flex items-center justify-between text-xs tabular-nums">
              <span className="font-semibold text-[#151922]">Weekly Paid Spend</span>
              <span className="font-semibold text-[#064E3B]">
                {formatInr(Math.min(streakSpentPaise, streakTargetSpendPaise), false)} / ₹15
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#E8E4DC] overflow-hidden">
              <div
                className="h-full w-full rounded-full bg-[#059669] origin-left transition-transform duration-500 ease-out"
                style={{ transform: `scaleX(${Math.max(0, Math.min(1, streakSpendPct / 100))})` }}
              />
            </div>
          </div>
        </div>

        {streakError && (
          <div
            role="alert"
            className="rounded-[12px] border border-[#EA580C]/25 bg-[#FFF7ED] px-4 py-2.5 text-xs text-[#C2410C]"
          >
            {streakError}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-[#5B6270]">
            {weeklyStreak?.claimedThisWeek
              ? `Bonus unlocked this week. Next streak resets ${
                  weeklyStreak.nextClaimAvailableAt
                    ? new Date(weeklyStreak.nextClaimAvailableAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                      })
                    : 'in 7 days'
                }.`
              : weeklyStreak?.eligible
                ? 'Streak complete. Claim your surprise ₹2–₹5 Mystery GOD TOKEN now.'
                : 'Only non-refunded paid orders count toward your weekly streak.'}
          </p>

          <button
            type="button"
            disabled={!weeklyStreak?.eligible || claimingStreak || stage === 'shaking'}
            onClick={() => void handleClaimStreak()}
            className="btn-shimmer min-h-[42px] px-4 py-2 rounded-[12px] bg-[#059669] hover:bg-[#047857] active:scale-[0.98] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors transition-transform duration-[140ms] ease-out cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
          >
            {weeklyStreak?.claimedThisWeek ? (
              <Check className="w-4 h-4" strokeWidth={2.25} />
            ) : (
              <Gift className="w-4 h-4" strokeWidth={1.75} />
            )}
            <span>
              {weeklyStreak?.claimedThisWeek
                ? 'Claimed This Week'
                : claimingStreak
                  ? 'Unlocking Capsule...'
                  : 'Claim Mystery Token (₹2–₹5)'}
            </span>
          </button>
        </div>
      </section>
    </div>
  );
};
