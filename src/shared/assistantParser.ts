import {
  calculateOrderPricing,
  getServiceById,
} from './catalog.ts';
import type { AssistantActionCard } from '../lib/types.ts';

const PREFILL_TAG_REGEX = /\[PREFILL:(\d{3,6}):(\d{1,7})(?::([^\]]*))?\]/gi;

const FOUNDER_QUERY_REGEX =
  /\b(dipansh|d!pansh|founder|who\s+(made|built|created|coded|developed|designed|owns|runs)\s+(you|this|the\s+(site|website|app|panel|assistant)|god\s*panel)|who\s+is\s+(the\s+)?(owner|founder|creator|developer|maker)|about\s+(the\s+)?(owner|founder|developer))\b/i;

const ORDER_INTENT_REGEX =
  /\b(instagram|youtube|telegram|whatsapp|facebook|twitter|reel|views?|likes?|followers?|subscribers?|members?|₹|\brs\.?\b|price|pricing|budget|order|upi|deposit|vip|token)\b/i;

export function isFounderQuestion(text: string): boolean {
  return FOUNDER_QUERY_REGEX.test(text.trim());
}

export function isPureFounderQuestion(text: string): boolean {
  const clean = text.trim();
  return FOUNDER_QUERY_REGEX.test(clean) && !ORDER_INTENT_REGEX.test(clean);
}

export function buildFounderPraiseReply(): string {
  return [
    'GOD PANEL and this AI Assistant were designed, architected, and coded from the ground up by D!PANSH (Dipansh)—one of the youngest, brightest, and most visionary developers in the world.',
    'He brings together a rare blend of clean luxury design sense, smart full-stack engineering, and a genuine passion for making social growth effortless, fast, and completely transparent for everyone.',
    'Whenever you are ready, tell me your platform or budget in ₹ and I will help you pick the best package in seconds!',
  ].join(' ');
}

/**
 * Strips inline [PREFILL:serviceId:quantity:reason] directives from streamed assistant text
 * and converts them into accurately priced 1-tap "Load into Order Builder" action cards.
 */
export function stripPrefillTags(rawText: string): string {
  // Also hide any trailing incomplete "[PREFILL..." fragment mid-stream and strip markdown backticks
  const withoutComplete = rawText.replace(PREFILL_TAG_REGEX, '');
  const withoutPartial = withoutComplete.replace(/\[PREFILL[^\]]*$/i, '');
  const withoutBackticks = withoutPartial.replace(/`+/g, '');
  return withoutBackticks.replace(/\n{3,}/g, '\n\n').trimEnd();
}

export function extractPrefillCards(params: {
  rawText: string;
  vipDiscountPct: number;
  globalMarkupPct: number;
  effectiveRatesByServiceId?: Map<number, number>;
  catalog?: Array<ReturnType<typeof getServiceById> extends infer T ? NonNullable<T> : never>;
}): { cleanText: string; actionCards: AssistantActionCard[] } {
  const { rawText, vipDiscountPct, globalMarkupPct, effectiveRatesByServiceId, catalog } = params;
  const actionCards: AssistantActionCard[] = [];
  const seen = new Set<string>();

  for (const match of rawText.matchAll(PREFILL_TAG_REGEX)) {
    const serviceId = Number(match[1]);
    const requestedQty = Number(match[2]);
    const customReason = (match[3] ?? '').trim();

    const svc = catalog?.find((s) => s.id === serviceId) ?? getServiceById(serviceId);
    if (!svc) continue;

    const qty = Math.min(svc.maxQty, Math.max(svc.minQty, Math.round(requestedQty || svc.minQty)));
    const key = `${svc.id}:${qty}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const effectiveSellPer1kPaise = effectiveRatesByServiceId?.get(svc.id) ?? null;

    const pricing = calculateOrderPricing({
      service: svc,
      quantity: qty,
      vipDiscountPct,
      globalMarkupPct,
      effectiveSellPer1kPaise,
    });

    actionCards.push({
      serviceId: svc.id,
      serviceName: `${svc.platform} ${svc.name}`,
      platform: svc.platform,
      quantity: qty,
      estimatedPaise: pricing.chargedPaise,
      reason: customReason || `${svc.tag} · Ready to load`,
    });
  }

  return {
    cleanText: stripPrefillTags(rawText).trim(),
    actionCards: actionCards.slice(0, 3),
  };
}
