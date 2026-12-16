import { useId } from "react";

/**
 * The TRM-Connect mark: a Fluent-style blue tile with the two transfer
 * arrows (upload on top, download below). Same artwork as the app icon
 * (`design/logo.svg`), minus the drop shadows, so it stays crisp at
 * titlebar size. Gradient ids are per-instance because the logo is
 * rendered in more than one place at once (titlebar + splash).
 */
export function Logo({ size = 20, className }: { size?: number; className?: string }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden>
      <defs>
        <linearGradient id={`${id}t`} x1="3" y1="2" x2="29" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#5CCBFF" />
          <stop offset="0.5" stopColor="#1683EE" />
          <stop offset="1" stopColor="#0A47B8" />
        </linearGradient>
        <linearGradient id={`${id}g`} x1="16" y1="1" x2="16" y2="19" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity="0.3" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="7.5" fill={`url(#${id}t)`} />
      <rect x="1" y="1" width="30" height="30" rx="7.5" fill={`url(#${id}g)`} />
      <g strokeLinecap="round" strokeLinejoin="round" strokeWidth="3">
        <path d="M24 19.6H10.4M13.7 16.4 10 19.6l3.7 3.2" stroke="#BDE6FF" />
        <path d="M8 12.4h13.6M18.3 9.2 22 12.4l-3.7 3.2" stroke="#fff" />
      </g>
    </svg>
  );
}
