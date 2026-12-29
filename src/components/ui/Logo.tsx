import { useId } from "react";

/**
 * The TRM-Connect mark: a dark tile with a white "T" and a blue "R" sharing
 * one vertical stem (same artwork as `design/logo.svg`/the app icon - see
 * `scripts/generate-icons.mjs`, which renders that file for every platform
 * icon and for `public/favicon.svg`'s small variant below). Gradient/mask/
 * filter ids are per-instance (via `useId()`) because the logo renders in
 * more than one place at once (titlebar + splash + ...).
 *
 * At 16-32px, renders a simplified variant instead: the same shape and
 * colors, but the T/R scaled up within the tile and the drop shadow
 * dropped - both would just turn into noise at titlebar/tray size, and a
 * thin flat edge stroke keeps the tile legible on both light and dark
 * backgrounds. Above that, the full-detail artwork (sheen, edge gradient,
 * lift shadow) renders directly, matching the app icon exactly.
 *
 * The "R" is always this blue, regardless of the user's chosen accent
 * color - it's the brand mark, not a themed element.
 */
export function Logo({ size = 20, className }: { size?: number; className?: string }) {
  const id = useId();
  return size <= 32 ? (
    <SmallLogo id={id} size={size} className={className} />
  ) : (
    <FullLogo id={id} size={size} className={className} />
  );
}

function FullLogo({ id, size, className }: { id: string; size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" className={className} aria-hidden>
      <defs>
        <linearGradient id={`${id}tile`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#343C44" />
          <stop offset=".55" stopColor="#1A1F24" />
          <stop offset="1" stopColor="#0F1215" />
        </linearGradient>
        <linearGradient id={`${id}sheen`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity=".16" />
          <stop offset=".45" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${id}edge`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity=".22" />
          <stop offset=".3" stopColor="#FFFFFF" stopOpacity=".05" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity=".02" />
        </linearGradient>
        <linearGradient id={`${id}white`} gradientUnits="userSpaceOnUse" x1="0" y1="40" x2="0" y2="160">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#C9D2DA" />
        </linearGradient>
        <linearGradient id={`${id}accent`} gradientUnits="userSpaceOnUse" x1="0" y1="70" x2="0" y2="160">
          <stop offset="0" stopColor="#9ACBFF" />
          <stop offset="1" stopColor="#2F7FE0" />
        </linearGradient>
        <filter id={`${id}lift`} x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#000000" floodOpacity=".45" />
        </filter>
        <mask id={`${id}cut`} maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200">
          <rect width="200" height="200" fill="#fff" />
          <path d="M88 40V170" stroke="#000" strokeWidth="32" />
        </mask>
      </defs>
      <rect width="200" height="200" rx="46" fill={`url(#${id}tile)`} />
      <rect width="200" height="200" rx="46" fill={`url(#${id}sheen)`} />
      <rect x="1" y="1" width="198" height="198" rx="45" fill="none" stroke={`url(#${id}edge)`} strokeWidth="2" />
      <g transform="translate(100 100) scale(.78) translate(-96 -104)" filter={`url(#${id}lift)`}>
        <g mask={`url(#${id}cut)`} fill="none" stroke={`url(#${id}accent)`} strokeWidth="20" strokeLinecap="round" strokeLinejoin="round">
          <path d="M88 84H120a22 22 0 0 1 0 44H88" />
          <path d="M112 128L144 156" />
        </g>
        <g fill="none" stroke={`url(#${id}white)`} strokeWidth="20" strokeLinecap="round">
          <path d="M48 52H128" />
          <path d="M88 52V152" />
        </g>
      </g>
    </svg>
  );
}

/** See the small-variant rationale on `Logo` above. The path data is
 *  identical to `FullLogo`'s, just scaled up (1.0 instead of .78) within
 *  the same tile - never re-drawn by hand, so the two can't drift apart. */
function SmallLogo({ id, size, className }: { id: string; size: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" className={className} aria-hidden>
      <defs>
        <linearGradient id={`${id}tile`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#343C44" />
          <stop offset=".55" stopColor="#1A1F24" />
          <stop offset="1" stopColor="#0F1215" />
        </linearGradient>
        <linearGradient id={`${id}white`} gradientUnits="userSpaceOnUse" x1="0" y1="40" x2="0" y2="160">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#C9D2DA" />
        </linearGradient>
        <linearGradient id={`${id}accent`} gradientUnits="userSpaceOnUse" x1="0" y1="70" x2="0" y2="160">
          <stop offset="0" stopColor="#9ACBFF" />
          <stop offset="1" stopColor="#2F7FE0" />
        </linearGradient>
        <mask id={`${id}cut`} maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200">
          <rect width="200" height="200" fill="#fff" />
          <path d="M88 40V170" stroke="#000" strokeWidth="32" />
        </mask>
      </defs>
      <rect width="200" height="200" rx="46" fill={`url(#${id}tile)`} />
      <rect x="1" y="1" width="198" height="198" rx="45" fill="none" stroke="#FFFFFF" strokeOpacity=".16" strokeWidth="2" />
      <g transform="translate(100 100) scale(1) translate(-96 -104)">
        <g mask={`url(#${id}cut)`} fill="none" stroke={`url(#${id}accent)`} strokeWidth="20" strokeLinecap="round" strokeLinejoin="round">
          <path d="M88 84H120a22 22 0 0 1 0 44H88" />
          <path d="M112 128L144 156" />
        </g>
        <g fill="none" stroke={`url(#${id}white)`} strokeWidth="20" strokeLinecap="round">
          <path d="M48 52H128" />
          <path d="M88 52V152" />
        </g>
      </g>
    </svg>
  );
}
