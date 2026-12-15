import React, { useState } from 'react';
import { X } from 'lucide-react';
import { BrandMark } from './BrandMark';

interface FounderPinModalProps {
  open: boolean;
  onClose: () => void;
  onUnlock: (password: string) => Promise<{ ok: boolean; error?: string }>;
}

export const FounderPinModal: React.FC<FounderPinModalProps> = ({
  open,
  onClose,
  onUnlock,
}) => {
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = password.trim();
    if (clean.length < 4 || clean.length > 32) {
      setError('Enter your Founder Admin Password (4–32 characters).');
      return;
    }
    setSubmitting(true);
    setError(null);
    const res = await onUnlock(clean);
    setSubmitting(false);
    if (res.ok) {
      setPassword('');
    } else {
      setError(res.error || 'Incorrect Founder Admin Password.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#151922]/40 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="founder-pin-title"
    >
      <div className="porcelain-card w-full max-w-sm bg-white p-6 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <BrandMark size={40} />
            <div>
              <h2 id="founder-pin-title" className="font-display text-lg font-bold text-[#151922]">
                Founder Console
              </h2>
              <p className="text-xs text-[#5A6170]">D!PANSH Admin Verification</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Founder Admin Password dialog"
            className="p-2 rounded-xl hover:bg-[#F8F7F4] text-[#5A6170] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label htmlFor="founder-pin-input" className="block text-xs font-semibold text-[#5A6170] mb-1">
              Founder Admin Password
            </label>
            <input
              id="founder-pin-input"
              type="password"
              autoFocus
              autoComplete="current-password"
              maxLength={32}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value.slice(0, 32));
                setError(null);
              }}
              placeholder="Enter Founder Admin Password"
              className="w-full min-h-[48px] px-4 py-2.5 rounded-2xl bg-[#F8F7F4] border border-[#E5E1D8] text-sm font-medium text-[#151922] placeholder:text-[#8A919E] focus:outline-none focus:border-[#059669] focus:bg-white"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-[#EA580C]/30 bg-[#EA580C]/8 px-3.5 py-2.5 text-xs text-[#9A3412]"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] rounded-2xl bg-[#059669] hover:bg-[#064E3B] text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Verifying...' : 'Unlock Founder Console'}
          </button>
        </form>
      </div>
    </div>
  );
};
