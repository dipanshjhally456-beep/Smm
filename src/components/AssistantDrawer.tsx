import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Brain, Send, X, Zap } from 'lucide-react';
import { formatInr } from '../shared/catalog';
import type { AssistantActionCard, AssistantMessage } from '../lib/types';
import { BrandMark } from './BrandMark';

interface AssistantDrawerProps {
  open: boolean;
  messages: AssistantMessage[];
  loading: boolean;
  onClose: () => void;
  onSendMessage: (text: string, deepThinking: boolean) => Promise<void>;
  onLoadActionCard: (card: AssistantActionCard) => void;
}

const STARTER_PROMPTS = [
  'Best Instagram boost under ₹50',
  'I have ₹100 for YouTube views & likes',
  'Check my VIP Club tier & savings',
];

export const AssistantDrawer: React.FC<AssistantDrawerProps> = ({
  open,
  messages,
  loading,
  onClose,
  onSendMessage,
  onLoadActionCard,
}) => {
  const [input, setInput] = useState('');
  const [deepThinking, setDeepThinking] = useState(false);
  const [viewportMetrics, setViewportMetrics] = useState<{
    height: number | null;
    offsetTop: number;
  }>({ height: null, offsetTop: 0 });
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const vv = window.visualViewport;
    if (!vv) return;

    const syncViewport = () => {
      setViewportMetrics({
        height: Math.round(vv.height),
        offsetTop: Math.max(0, Math.round(vv.offsetTop)),
      });
    };

    syncViewport();
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    return () => {
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
      setViewportMetrics({ height: null, offsetTop: 0 });
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [open, messages.length, loading, viewportMetrics.height]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = input.trim();
    if (!clean || loading) return;
    setInput('');
    await onSendMessage(clean, deepThinking);
  };

  const overlayStyle: React.CSSProperties | undefined =
    viewportMetrics.height !== null
      ? {
          height: `${viewportMetrics.height}px`,
          top: `${viewportMetrics.offsetTop}px`,
        }
      : undefined;

  return (
    <div
      style={overlayStyle}
      className="fixed inset-x-0 top-0 h-[100dvh] z-50 bg-[#151922]/35 backdrop-blur-xs flex justify-end overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assistant-title"
    >
      <div className="w-full max-w-md bg-[#F8F7F4] h-full min-h-0 flex flex-col border-l border-[#E5E1D8] shadow-2xl">
        {/* Drawer Header */}
        <div className="shrink-0 px-4 py-3.5 bg-white border-b border-[#E5E1D8] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark size={36} />
            <div className="min-w-0">
              <h2 id="assistant-title" className="font-display text-base font-bold text-[#151922] truncate">
                GOD PANEL Assistant
              </h2>
              <p className="text-[11px] text-[#5A6170] truncate">
                Budget planner · 1-tap order prefill
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Growth Assistant"
            className="p-2 rounded-xl hover:bg-[#F8F7F4] text-[#5A6170] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Thinking Depth Toggle */}
        <div className="shrink-0 px-4 py-2 bg-white/80 border-b border-[#E5E1D8] flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[#5A6170]">Response Speed</span>
          <div className="inline-flex rounded-xl bg-[#F8F7F4] border border-[#E5E1D8] p-0.5">
            <button
              type="button"
              onClick={() => setDeepThinking(false)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                !deepThinking ? 'bg-white text-[#064E3B] shadow-2xs' : 'text-[#5A6170]'
              }`}
            >
              <Zap className="w-3 h-3 text-[#059669]" />
              <span>Instant</span>
            </button>
            <button
              type="button"
              onClick={() => setDeepThinking(true)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                deepThinking ? 'bg-[#064E3B] text-white shadow-2xs' : 'text-[#5A6170]'
              }`}
            >
              <Brain className="w-3 h-3" />
              <span>Deep Plan</span>
            </button>
          </div>
        </div>

        {/* Scrollable Message Thread */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 space-y-3.5">
          {messages.map((msg, idx) => {
            const isStreamingThis = loading && idx === messages.length - 1 && msg.role === 'assistant';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-[#064E3B] text-white rounded-br-md'
                      : 'bg-white border border-[#E5E1D8] text-[#151922] rounded-bl-md shadow-2xs'
                  }`}
                >
                  {msg.text ? (
                    <>
                      {msg.text.replace(/`+/g, '')}
                      {isStreamingThis && (
                        <span
                          aria-hidden="true"
                          className="inline-block w-1.5 h-3.5 ml-1 align-middle rounded-xs bg-[#059669] animate-pulse"
                        />
                      )}
                    </>
                  ) : isStreamingThis ? (
                    <span className="inline-flex items-center gap-1.5 text-[#5A6170]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#059669] animate-bounce" />
                      <span>{deepThinking ? 'Planning strategy...' : 'Answering...'}</span>
                    </span>
                  ) : null}
                </div>

                {msg.actionCards && msg.actionCards.length > 0 && (
                  <div className="mt-2 w-full max-w-[92%] space-y-2">
                    {msg.actionCards.map((card) => (
                      <div
                        key={`${card.serviceId}-${card.quantity}`}
                        className="rounded-2xl bg-white border border-[#059669]/30 p-3 space-y-2 shadow-2xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-[#151922]">
                              {card.serviceName}
                            </div>
                            <div className="text-[11px] text-[#5A6170] mt-0.5">
                              #{card.serviceId} · Qty {card.quantity.toLocaleString('en-IN')} · {card.reason}
                            </div>
                          </div>
                          <div className="font-display text-sm font-bold text-[#064E3B] tabular-nums shrink-0">
                            {formatInr(card.estimatedPaise)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onLoadActionCard(card)}
                          className="w-full min-h-[38px] px-3 py-1.5 rounded-xl bg-[#059669] hover:bg-[#064E3B] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <span>Load into Order Builder</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {messages.length <= 1 && !loading && (
            <div className="pt-2 space-y-2">
              <div className="text-[11px] font-semibold text-[#5A6170]">Try asking:</div>
              <div className="flex flex-wrap gap-1.5">
                {STARTER_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onSendMessage(p, deepThinking)}
                    className="px-3 py-2 rounded-xl bg-white border border-[#E5E1D8] hover:border-[#059669] text-xs font-medium text-[#151922] transition-colors cursor-pointer text-left"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="shrink-0 p-3 bg-white border-t border-[#E5E1D8] flex items-center gap-2"
        >
          <input
            type="text"
            aria-label="Ask the Growth Assistant"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask e.g. Best Instagram boost under ₹50..."
            className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 rounded-2xl bg-[#F8F7F4] border border-[#E5E1D8] text-sm text-[#151922] placeholder:text-[#8A919E] focus:outline-none focus:border-[#059669] focus:bg-white"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Send message"
            className="w-11 h-11 rounded-2xl bg-[#059669] hover:bg-[#064E3B] text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
