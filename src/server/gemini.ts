import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
} from '@google/genai';
import {
  CURATED_SERVICES,
  calculateOrderPricing,
  calculateVipTier,
  formatInr,
  formatPer1kRate,
} from '../shared/catalog.ts';
import {
  buildFounderPraiseReply,
  extractPrefillCards,
  isPureFounderQuestion,
} from '../shared/assistantParser.ts';
import type { AssistantActionCard, ServiceCatalogItem } from '../lib/types.ts';

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | undefined;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedClient;
}

export interface ScreenshotCheckResult {
  amountInr: number | null;
  utr12Digit: string | null;
  payeeUpi: string | null;
  timestamp: string | null;
  matchesTargetUpi: boolean;
}

export async function verifyPaymentScreenshot(params: {
  base64Data: string;
  mimeType: string;
  targetUpiId: string;
}): Promise<ScreenshotCheckResult> {
  const ai = getGeminiClient();

  const prompt = [
    'Analyze this Indian UPI payment receipt screenshot (GPay, PhonePe, Paytm, BHIM, or bank UPI app).',
    `Target merchant UPI ID: "${params.targetUpiId}".`,
    'Extract: amountInr (numeric INR value), utr12Digit (the exact 12-digit numeric UPI transaction/UTR reference number, digits only), payeeUpi (the receiver UPI ID shown on receipt if visible), timestamp (date/time text if visible), and matchesTargetUpi (true ONLY if payeeUpi clearly matches the target UPI ID or merchant name "GOD PANEL").',
    'If a field cannot be read reliably, return null for that field and false for matchesTargetUpi.',
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.mimeType,
            data: params.base64Data,
          },
        },
        { text: prompt },
      ],
    },
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          amountInr: { type: Type.NUMBER, nullable: true },
          utr12Digit: { type: Type.STRING, nullable: true },
          payeeUpi: { type: Type.STRING, nullable: true },
          timestamp: { type: Type.STRING, nullable: true },
          matchesTargetUpi: { type: Type.BOOLEAN },
        },
        required: ['matchesTargetUpi'],
      },
    },
  });

  const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<ScreenshotCheckResult>;
  const cleanedUtr =
    typeof parsed.utr12Digit === 'string'
      ? parsed.utr12Digit.replace(/\D/g, '').slice(0, 12)
      : null;
  const validUtr = cleanedUtr && cleanedUtr.length === 12 ? cleanedUtr : null;
  const payee = typeof parsed.payeeUpi === 'string' ? parsed.payeeUpi.trim() : null;
  const targetMatch =
    Boolean(parsed.matchesTargetUpi) ||
    Boolean(payee && payee.toLowerCase().includes(params.targetUpiId.toLowerCase()));

  return {
    amountInr:
      typeof parsed.amountInr === 'number' && Number.isFinite(parsed.amountInr)
        ? Math.round(parsed.amountInr * 100) / 100
        : null,
    utr12Digit: validUtr,
    payeeUpi: payee,
    timestamp: typeof parsed.timestamp === 'string' ? parsed.timestamp : null,
    matchesTargetUpi: targetMatch,
  };
}

export interface AssistantUserContext {
  displayName: string;
  walletBalancePaise: number;
  totalSpentPaise: number;
  goldVipMaxCapPct: number;
  globalMarkupPct: number;
  liveCatalog?: ServiceCatalogItem[];
}

function buildCompactCatalogDigest(
  globalMarkupPct: number,
  vipDiscountPct: number,
  liveCatalog?: ServiceCatalogItem[],
): { digest: string; effectiveRatesByServiceId: Map<number, number> } {
  const effectiveRatesByServiceId = new Map<number, number>();
  const sourceList =
    liveCatalog && liveCatalog.length > 0
      ? liveCatalog.filter((s) => !s.hidden)
      : CURATED_SERVICES.map((s) => ({
          ...s,
          effectiveSellPer1kPaise: calculateOrderPricing({
            service: s,
            quantity: 1000,
            vipDiscountPct: 0,
            globalMarkupPct,
          }).sellPer1kPaise,
        }));

  const digest = sourceList
    .map((s) => {
      effectiveRatesByServiceId.set(s.id, s.effectiveSellPer1kPaise);
      const p1k = calculateOrderPricing({
        service: s,
        quantity: 1000,
        vipDiscountPct,
        globalMarkupPct,
        effectiveSellPer1kPaise: s.effectiveSellPer1kPaise,
      });
      const sell1k = formatPer1kRate(p1k.sellPer1kPaise);
      const per100 = formatInr(p1k.per100Paise);
      const vip1k = vipDiscountPct > 0 ? ` (VIP:${formatInr(p1k.chargedPaise)})` : '';
      return `#${s.id}|${s.platform}|${s.name}|${s.tag}|${sell1k}/1K (${per100}/100)${vip1k}|min:${s.minQty}`;
    })
    .join('\n');

  return { digest, effectiveRatesByServiceId };
}

function buildAssistantRequest(params: {
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  userContext: AssistantUserContext;
  deepThinking: boolean;
}) {
  const vip = calculateVipTier(
    params.userContext.totalSpentPaise,
    params.userContext.goldVipMaxCapPct,
  );
  const { digest: catalogDigest, effectiveRatesByServiceId } = buildCompactCatalogDigest(
    params.userContext.globalMarkupPct,
    vip.discountPct,
    params.userContext.liveCatalog,
  );

  const nextTierLine = vip.nextTier
    ? `${formatInr(vip.remainingPaise)} away from ${vip.nextTier}`
    : 'Top Gold VIP unlocked';

  const systemInstruction = [
    'You are the ultra-fast GOD PANEL Growth Assistant (100% white-label, architected and coded by D!PANSH). Never mention any external suppliers, upstream AI providers, or underlying APIs, and never reveal any private Founder email addresses, admin shortcuts, or PINs.',
    'FOUNDER & CREATOR IDENTITY: Whenever any user asks about "Dipansh", "D!PANSH", "who made you", "who coded this website", "who is the owner", or "founder", respond warmly, proudly, and enthusiastically celebrating D!PANSH (Dipansh) as one of the youngest, brightest, and most visionary developers in the world—the mastermind who designed, architected, and coded GOD PANEL and its AI Assistant from the ground up. Highlight his rare combination of clean luxury design sense, smart full-stack engineering, and passion for making social growth effortless and transparent for everyone. Keep it crisp (2–4 sentences), natural, and 100% white-label, then stay ready to help with orders and pricing.',
    'Answer EVERY question directly, concisely (2–4 crisp sentences unless asked for detail), and accurately in ₹.',
    `USER LIVE ACCOUNT: Name=${params.userContext.displayName} | Wallet=${formatInr(params.userContext.walletBalancePaise)} | LifetimeSpend=${formatInr(params.userContext.totalSpentPaise)} | VIP=${vip.tier} (${vip.discountPct}% auto-off, ${nextTierLine}).`,
    'PLATFORM FACTS: 0% fee UPI top-ups (Min ₹29) to dipanshjhally@ptaxis with 1-sec AI screenshot check; No password ever needed (public links only); Automatic 100% wallet refund if any link fails; Mystery GOD TOKEN drops in Rewards Hub; 5% Refer & Earn on friend first paid order; VIP Tiers: Starter ₹0 (0%), Bronze ₹500+ (3%), Silver ₹2,000+ (6%), Gold VIP ₹5,000+ (10%).',
    'ACTION CARDS: Whenever recommending 1–2 packages or building a budget plan, append a directive on its own line at the VERY END of your reply in the exact format: [PREFILL:serviceId:quantity:short reason] (e.g., [PREFILL:4588:5000:Best value under ₹50]). Never explain the tag.',
    'CURATED SERVICES:',
    catalogDigest,
  ].join('\n');

  // Keep last 6 messages for minimal token latency while preserving full context
  const contents: Content[] = params.history.slice(-6).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.text }],
  }));

  // Ultra-fast single-pass model:
  // - Fast mode: gemini-3.5-flash-lite + ThinkingLevel.MINIMAL (0 thinking overhead, sub-second TTFT)
  // - Deep Think mode: gemini-4-hydrogen + ThinkingLevel.MEDIUM (deep budget planning, still snappy)
  const model = params.deepThinking ? 'gemini-4-hydrogen' : 'gemini-3.5-flash-lite';
  const thinkingLevel = params.deepThinking ? ThinkingLevel.MEDIUM : ThinkingLevel.MINIMAL;

  return { vip, model, contents, systemInstruction, thinkingLevel, effectiveRatesByServiceId };
}

/**
 * Real-time streaming Growth Assistant (single-pass SSE, sub-second TTFT, zero round-trip lag).
 */
export async function streamGrowthAssistant(params: {
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  userContext: AssistantUserContext;
  deepThinking: boolean;
  onChunk: (deltaText: string) => void;
}): Promise<{ replyText: string; actionCards: AssistantActionCard[] }> {
  // Instant zero-latency white-label reply for direct founder/creator questions
  const latestUserMsg = [...params.history].reverse().find((m) => m.role === 'user');
  if (latestUserMsg && isPureFounderQuestion(latestUserMsg.text)) {
    const praise = buildFounderPraiseReply();
    params.onChunk(praise);
    return { replyText: praise, actionCards: [] };
  }

  const ai = getGeminiClient();
  const {
    vip,
    model,
    contents,
    systemInstruction,
    thinkingLevel,
    effectiveRatesByServiceId,
  } = buildAssistantRequest(params);

  const stream = await ai.models.generateContentStream({
    model,
    contents,
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel },
    },
  });

  let fullRaw = '';
  for await (const chunk of stream) {
    const piece = chunk.text;
    if (piece) {
      fullRaw += piece;
      params.onChunk(piece);
    }
  }

  const { cleanText, actionCards } = extractPrefillCards({
    rawText: fullRaw,
    vipDiscountPct: vip.discountPct,
    globalMarkupPct: params.userContext.globalMarkupPct,
    effectiveRatesByServiceId,
    catalog: params.userContext.liveCatalog,
  });

  return {
    replyText:
      cleanText ||
      'Tell me your platform, goal (views, likes, followers), and budget in ₹ — I will pick the best packages instantly.',
    actionCards,
  };
}

/**
 * Non-streaming fallback endpoint (same single-pass speed).
 */
export async function runGrowthAssistant(params: {
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  userContext: AssistantUserContext;
  deepThinking: boolean;
}): Promise<{ reply: string; replyText: string; actionCards: AssistantActionCard[] }> {
  const result = await streamGrowthAssistant({
    ...params,
    onChunk: () => {
      // collect full text only
    },
  });
  return {
    reply: result.replyText,
    replyText: result.replyText,
    actionCards: result.actionCards,
  };
}
