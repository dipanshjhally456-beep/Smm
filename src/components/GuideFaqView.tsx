import React, { useState } from 'react';
import { ChevronDown, KeyRound, MessageCircle, ShieldCheck, Sparkles } from 'lucide-react';
import { isFounderEmail } from '../shared/catalog';
import type { PublicSettings, UserProfile } from '../lib/types';
import { BrandMark } from './BrandMark';

interface GuideFaqViewProps {
  user: UserProfile;
  settings: PublicSettings;
  onOpenFounderPin: () => void;
  onOpenAssistant: () => void;
}

const FAQS = [
  {
    q: 'Do you ever need my social media password?',
    a: 'Never. GOD PANEL works 100% with public profile, post, reel, video, or channel links only. Keep your account public while an order is running.',
  },
  {
    q: 'How fast are 0%-fee UPI wallet top-ups credited?',
    a: 'Upload your UPI payment screenshot for 1-second Gemini Vision auto-fill or enter your 12-digit UTR. Deposits from ₹29 are usually verified and credited within 2–5 minutes (8 AM – 11 PM).',
  },
  {
    q: 'What happens if an order link is invalid or private?',
    a: 'Our Automatic Refund Guard restores 100% of the charged amount straight back to your GOD PANEL wallet and records an instant Auto-Refund entry in your Passbook.',
  },
  {
    q: 'How does the GOD PANEL VIP Club discount work?',
    a: 'Your lifetime spend automatically upgrades you from Starter (0%) to Bronze (₹500+, 3% off), Silver (₹2,000+, 6% off), and Gold VIP (₹5,000+, 10% off). Discounts apply live on every order.',
  },
  {
    q: 'What are Mystery GOD TOKEN drops?',
    a: 'Exclusive surprise cash codes released by D!PANSH. Enter a code inside Rewards Hub to spin open the Mystery Capsule and credit free cash straight to your wallet.',
  },
];

export const GuideFaqView: React.FC<GuideFaqViewProps> = ({
  user,
  settings,
  onOpenFounderPin,
  onOpenAssistant,
}) => {
  const [openIndex, setOpenIndex] = useState<number | null>(0);
  const waDigits = settings.whatsappSupport.replace(/\D/g, '');
  const waHref = `https://wa.me/${waDigits}`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#151922] tracking-tight">
          Guide &amp; Support
        </h1>
        <p className="text-sm text-[#5A6170] mt-0.5">
          Quick answers, direct WhatsApp help, and the creator behind GOD PANEL.
        </p>
      </div>

      {/* WhatsApp Support + Growth Assistant Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          className="porcelain-card p-5 flex items-start gap-3.5 hover:border-[#059669]/50 transition-colors"
        >
          <span className="w-11 h-11 rounded-2xl bg-[#ECFDF5] border border-[#059669]/20 flex items-center justify-center text-[#059669] shrink-0">
            <MessageCircle className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#151922]">WhatsApp Support</h2>
            <p className="text-xs text-[#5A6170] mt-1">
              Direct human help for UPI top-ups &amp; order tracking (8 AM – 11 PM).
            </p>
            <div className="mt-2 font-mono text-xs font-semibold text-[#064E3B]">
              {settings.whatsappSupport}
            </div>
          </div>
        </a>

        <button
          type="button"
          onClick={onOpenAssistant}
          className="porcelain-card p-5 text-left flex items-start gap-3.5 hover:border-[#059669]/50 transition-colors cursor-pointer"
        >
          <span className="w-11 h-11 rounded-2xl bg-[#FFF7ED] border border-[#EA580C]/20 flex items-center justify-center text-[#EA580C] shrink-0">
            <Sparkles className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[#151922]">AI Growth Assistant</h2>
            <p className="text-xs text-[#5A6170] mt-1">
              Ask for the best package under your budget and prefill Order Builder in 1 tap.
            </p>
            <div className="mt-2 text-xs font-semibold text-[#059669]">
              Open Growth Assistant →
            </div>
          </div>
        </button>
      </div>

      {/* FAQ Accordion */}
      <section className="porcelain-card divide-y divide-[#E5E1D8]">
        {FAQS.map((item, idx) => {
          const isOpen = openIndex === idx;
          return (
            <div key={item.q}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpenIndex(isOpen ? null : idx)}
                className="w-full px-5 py-4 text-left flex items-center justify-between gap-3 cursor-pointer"
              >
                <span className="text-sm font-semibold text-[#151922]">{item.q}</span>
                <ChevronDown
                  className={`w-4 h-4 text-[#5A6170] shrink-0 transition-transform ${
                    isOpen ? 'rotate-180 text-[#059669]' : ''
                  }`}
                />
              </button>
              {isOpen && (
                <div className="px-5 pb-4 text-xs sm:text-sm text-[#5A6170] leading-relaxed">
                  {item.a}
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* Tasteful Founder Spotlight */}
      <section className="porcelain-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <BrandMark size={40} className="mt-0.5" />
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#064E3B]">
              <ShieldCheck className="w-4 h-4 text-[#059669]" />
              <span>100% Curated Quality · Zero Clutter</span>
            </div>
            <h2 className="font-display text-xl font-bold text-[#151922]">
              Crafted with passion by D!PANSH
            </h2>
            <p className="text-xs sm:text-sm text-[#5A6170] max-w-lg">
              Built for Indian creators, artists, and brands who want fast, transparent social growth
              with 0%-fee UPI deposits, real refill protection, and instant auto-refunds.
            </p>
          </div>
        </div>

        {/* Discreet Founder Console Link — strictly hidden for non-founder emails */}
        {user.isAdmin && isFounderEmail(user.email) && (
          <div className="shrink-0">
            <button
              type="button"
              onClick={onOpenFounderPin}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E5E1D8] bg-[#F8F7F4] hover:border-[#059669]/40 text-xs font-medium text-[#5A6170] hover:text-[#064E3B] transition-colors cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Founder Console</span>
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
