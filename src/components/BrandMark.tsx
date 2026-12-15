import React from 'react';
import type { Platform } from '../shared/catalog';

interface BrandLogoProps {
  size?: 'sm' | 'lg';
  className?: string;
}

/**
 * 100% Consistent Official GOD PANEL Logo Badge used across EVERY screen
 * (Sign-In Hero, Top Floating Liquid Glass Header, and Founder Command Center).
 * Renders public/logo.png inside a crisp porcelain rounded-square badge with zero cropping.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 'sm', className = '' }) => {
  const containerClass =
    size === 'lg'
      ? 'w-20 h-20 rounded-[24px] bg-[#FAF9F5] border border-[#E8E4DC] shadow-[0_12px_32px_rgba(21,25,34,0.08),inset_0_1px_0_#FFFFFF] overflow-hidden flex items-center justify-center mx-auto shrink-0'
      : 'w-9 h-9 rounded-[11px] bg-[#FAF9F5] border border-[#E8E4DC] shadow-[0_2px_8px_rgba(21,25,34,0.06)] overflow-hidden flex items-center justify-center shrink-0';

  return (
    <span className={`${containerClass} ${className}`.trim()}>
      <img
        src="/logo.png"
        alt="GOD PANEL"
        className="w-full h-full object-cover scale-[1.08] select-none"
        decoding="async"
      />
    </span>
  );
};

interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * Backwards-compatible wrapper delegating strictly to <BrandLogo /> so
 * every screen uses the exact same porcelain badge + /logo.png asset.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({ size = 36, className = '' }) => {
  return <BrandLogo size={size >= 56 ? 'lg' : 'sm'} className={className} />;
};

/**
 * Clean monochrome white Google "G" SVG for the solid Forest Emerald Sign-In CTA.
 */
export const GoogleWhiteIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M21.8 12.23c0-.72-.06-1.41-.18-2.08H12v3.94h5.5a4.7 4.7 0 0 1-2.04 3.08v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.5z" />
    <path d="M12 22c2.76 0 5.07-.91 6.76-2.47l-3.3-2.56c-.91.61-2.08.98-3.46.98-2.66 0-4.91-1.8-5.72-4.21H2.87v2.64A10.22 10.22 0 0 0 12 22z" />
    <path d="M6.28 13.74a6.13 6.13 0 0 1 0-3.48V7.62H2.87a10.22 10.22 0 0 0 0 8.76l3.41-2.64z" />
    <path d="M12 6.05c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.99 14.76 2 12 2a10.22 10.22 0 0 0-9.13 5.62l3.41 2.64C7.09 7.85 9.34 6.05 12 6.05z" />
  </svg>
);

export const GoogleColorIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3a7.17 7.17 0 0 1-10.67-3.77H1.39v3.09A12 12 0 0 0 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.39 14.32A7.2 7.2 0 0 1 5.01 12c0-.81.14-1.6.38-2.32V6.59H1.39A12 12 0 0 0 0 12c0 1.94.46 3.77 1.39 5.41l4-3.09z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.39 6.59l4 3.09A7.18 7.18 0 0 1 12 4.75z"
    />
  </svg>
);

/**
 * Crisp monochrome Lucide-style line SVG platform icons (strokeWidth={1.75}).
 */
export const PlatformGlyph: React.FC<{ platform: Platform; className?: string }> = ({
  platform,
  className = 'w-4 h-4',
}) => {
  switch (platform) {
    case 'Instagram':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'YouTube':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <rect x="2.5" y="5" width="19" height="14" rx="4" />
          <polygon points="10,9.5 15.5,12 10,14.5" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'Telegram':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M21 4.5 3.5 11.4l5.2 1.8 1.9 5.5 3.1-3 4.6 3.4L21 4.5z" />
          <path d="M8.7 13.2 18.5 6.8" />
        </svg>
      );
    case 'WhatsApp':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M21 11.5a8.5 8.5 0 0 1-12.5 7.5L3 20.5l1.5-5.3A8.5 8.5 0 1 1 21 11.5z" />
          <path d="M9.5 9.5c.2 1.6 2.4 3.8 4 4l1.1-1.1 1.6.8-.5 1.7c-2.5.4-6.4-3.5-6-6l1.7-.5.8 1.6-1.1 1.1" />
        </svg>
      );
    case 'Facebook':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
        </svg>
      );
    case 'X':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M4 4l16 16" />
          <path d="M20 4 4 20" />
        </svg>
      );
    case 'Snapchat':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M12 3.2c-3.1 0-5.2 2.2-5.2 5.4v1.7c-.6.2-1.3.1-1.7.5-.3.3-.2.9.3 1.2.8.4 1.3.7 1.3 1.2 0 .9-1.2 2.2-3 2.7-.4.1-.6.6-.3.9.8.8 2.2 1 3.3 1.2.4.1.6.5.8.9.3.5.9.7 1.6.6.8-.1 1.7-.4 2.9-.4s2.1.3 2.9.4c.7.1 1.3-.1 1.6-.6.2-.4.4-.8.8-.9 1.1-.2 2.5-.4 3.3-1.2.3-.3.1-.8-.3-.9-1.8-.5-3-1.8-3-2.7 0-.5.5-.8 1.3-1.2.5-.3.6-.9.3-1.2-.4-.4-1.1-.3-1.7-.5V8.6c0-3.2-2.1-5.4-5.2-5.4z" />
        </svg>
      );
    case 'Spotify':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          className={className}
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9.5" />
          <path d="M7.6 9.6c2.9-.8 6.3-.6 9 .7" />
          <path d="M8.3 12.6c2.4-.6 5.1-.4 7.3.6" />
          <path d="M9.1 15.5c1.8-.4 3.9-.3 5.5.5" />
        </svg>
      );
    case 'Threads':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <path d="M19.2 12.4c.1 4.4-2.8 8.1-7.2 8.1-4.6 0-7.8-3.5-7.8-8.5S7.4 3.5 12 3.5c3.2 0 5.9 1.7 7 4.4" />
          <path d="M15.4 12.2c0 2.1-1.3 3.6-3.3 3.6-1.8 0-3-1.1-3-2.6 0-1.6 1.3-2.6 3.2-2.6 1.2 0 2.3.3 3.1.9" />
          <path d="M10.1 8.8c.7-.5 1.5-.8 2.4-.8 2 0 3.1 1.2 3.1 3.4 0 2.7 1.3 4.2 3.4 3.4" />
        </svg>
      );
    case 'LinkedIn':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <rect x="3" y="3" width="18" height="18" rx="3" />
          <path d="M8 11v5" />
          <path d="M8 8v.01" />
          <path d="M12 16v-5" />
          <path d="M16 16v-3a2 2 0 0 0-4 0" />
        </svg>
      );
    default:
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M3.6 9h16.8M3.6 15h16.8M12 3a14.5 14.5 0 0 1 0 18M12 3a14.5 14.5 0 0 0 0 18" />
        </svg>
      );
  }
};
