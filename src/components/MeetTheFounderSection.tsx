import React from 'react';

interface MeetTheFounderSectionProps {
  whatsappSupport?: string;
}

function normalizeWhatsAppDigits(raw?: string): string {
  const digits = (raw || '917696912501').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits.length >= 10 ? digits : '917696912501';
}

function formatWhatsAppDisplay(raw?: string): string {
  const digits = normalizeWhatsAppDigits(raw);
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return raw?.trim() || '+91 76969 12501';
}

/**
 * Editorial Founder Signature Card (Screen 2 — Signed-In ONLY):
 * - 100% opaque #FFFFFF Layer 1 surface, rounded-[20px], 1px solid #E8E4DC
 * - Crisp 3px vertical Forest Emerald (#059669) left accent bar
 * - Fraunces italic quote + right-aligned italic signature + minimal monochrome WhatsApp pill
 * - Zero photo, zero emojis, zero mobile overflow
 */
export const MeetTheFounderSection: React.FC<MeetTheFounderSectionProps> = React.memo(({
  whatsappSupport,
}) => {
  const waDigits = normalizeWhatsAppDigits(whatsappSupport);
  const waDisplay = formatWhatsAppDisplay(whatsappSupport);
  const waHref = `https://wa.me/${waDigits}`;

  return (
    <section
      aria-label="Founder Signature Card"
      className="porcelain-card relative overflow-hidden p-5 pl-6 min-w-0"
    >
      {/* Crisp 3px vertical Forest Emerald accent bar */}
      <span
        aria-hidden="true"
        className="absolute left-0 top-0 bottom-0 w-[3px] bg-[#059669]"
      />

      <div className="min-w-0">
        <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#5B6270] leading-none">
          CRAFTED BY THE FOUNDER
        </div>

        <p className="font-display italic font-medium text-[16px] leading-[1.45] text-[#151922] mt-2.5 break-words">
          &ldquo;Coded and programmed from scratch by D!PANSH &mdash; the world&rsquo;s youngest
          and best developer behind GOD PANEL.&rdquo;
        </p>

        <div className="font-display italic font-medium text-[14px] text-[#151922] mt-2 text-right">
          &mdash; D!PANSH
        </div>

        <div className="mt-3">
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Contact Founder D!PANSH on WhatsApp ${waDisplay}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#E8E4DC] bg-[#F8F7F4] hover:border-[#059669]/45 px-3 py-1.5 text-[12px] font-medium text-[#151922] min-h-[36px] tabular-nums whitespace-nowrap active:scale-[0.98] transition-colors transition-transform duration-[140ms] ease-out max-w-full"
          >
            <span className="truncate">WhatsApp · {waDisplay}</span>
          </a>
        </div>
      </div>
    </section>
  );
});
MeetTheFounderSection.displayName = 'MeetTheFounderSection';
