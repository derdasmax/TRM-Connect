import { useId, type ReactNode } from "react";
import type { PinIconKey } from "../../lib/types";

interface GradientStops {
  from: string;
  to: string;
}

const PALETTE: Record<PinIconKey, GradientStops> = {
  desktop: { from: "#60A5FA", to: "#1D4ED8" },
  downloads: { from: "#6EE7B7", to: "#059669" },
  documents: { from: "#A5B4FC", to: "#4338CA" },
  pictures: { from: "#67E8F9", to: "#0E7490" },
  videos: { from: "#FDBA74", to: "#C2410C" },
  music: { from: "#F9A8D4", to: "#DB2777" },
  home: { from: "#7DD3FC", to: "#0369A1" },
  this_pc: { from: "#94A3B8", to: "#334155" },
  drive: { from: "#94A3B8", to: "#334155" },
  recycle: { from: "#A1A1AA", to: "#52525B" },
  network: { from: "#5EEAD4", to: "#0F766E" },
  folder: { from: "#FCD34D", to: "#B45309" },
  // Exactly the app logo's own accent gradient (design/logo.svg / Logo.tsx's
  // "R") - a remote-site pin is the one place that deliberately echoes the
  // brand mark's blue rather than getting its own color.
  remote: { from: "#9ACBFF", to: "#2F7FE0" },
};

/** The shared tile chrome every pin icon sits in: a squircle (~25% corner
 *  radius) with a diagonal two-stop gradient and a soft gloss highlight
 *  along the top edge, matching the app logo's own material. Glyphs are
 *  drawn in white on top at a uniform 2px stroke with round caps/joins. */
function PinTile({ size, colors, children }: { size: number; colors: GradientStops; children: ReactNode }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <defs>
        <linearGradient id={`${id}t`} x1="3" y1="2" x2="29" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={colors.from} />
          <stop offset="1" stopColor={colors.to} />
        </linearGradient>
        <linearGradient id={`${id}g`} x1="16" y1="1" x2="16" y2="19" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity="0.3" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="7.5" fill={`url(#${id}t)`} />
      <rect x="1" y="1" width="30" height="30" rx="7.5" fill={`url(#${id}g)`} />
      <g stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none">
        {children}
      </g>
    </svg>
  );
}

const GLYPHS: Record<PinIconKey, ReactNode> = {
  desktop: (
    <>
      <rect x="8" y="8" width="16" height="11" rx="1.5" />
      <path d="M16 19v4M12 23h8" />
    </>
  ),
  downloads: (
    <>
      <path d="M16 8v9M12.5 14 16 17.5 19.5 14" />
      <path d="M9 22h14" />
    </>
  ),
  documents: (
    <>
      <path d="M11 7h7l3 3v15H11z" />
      <path d="M18 7v3h3" />
      <path d="M13.5 15h5M13.5 18.5h5" />
    </>
  ),
  pictures: (
    <>
      <rect x="7" y="8" width="18" height="16" rx="1.5" />
      <circle cx="12" cy="13" r="1.4" fill="#fff" stroke="none" />
      <path d="M8 21 13.5 15 18 19.5 21 16.5 24 21" />
    </>
  ),
  videos: (
    <>
      <rect x="7" y="8" width="18" height="16" rx="1.5" />
      <path d="M14 13.5v5l5-2.5z" fill="#fff" stroke="none" />
    </>
  ),
  music: (
    <>
      <circle cx="12.5" cy="22" r="2.3" />
      <circle cx="20" cy="20" r="2.3" />
      <path d="M14.8 22V9.5L22.3 8v12" />
    </>
  ),
  home: (
    <>
      <path d="M8 16 16 9l8 7" />
      <path d="M10.5 14.5V23h11v-8.5" />
      <path d="M14 23v-5h4v5" />
    </>
  ),
  this_pc: (
    <>
      <rect x="7" y="9" width="18" height="12" rx="1.5" />
      <path d="M12 23h8M16 21v2" />
    </>
  ),
  drive: (
    <>
      <rect x="7" y="12" width="18" height="9" rx="1.5" />
      <circle cx="21" cy="16.5" r="0.9" fill="#fff" stroke="none" />
      <path d="M10.5 16.5h5" />
    </>
  ),
  recycle: (
    <>
      <path d="M11 12h10l-1 12.5h-8z" />
      <path d="M9 12h14M13.5 12V9h5v3" />
      <path d="M14 15.5v6M18 15.5v6" />
    </>
  ),
  network: (
    <>
      <circle cx="16" cy="9.5" r="2.2" />
      <circle cx="9.5" cy="22" r="2.2" />
      <circle cx="22.5" cy="22" r="2.2" />
      <path d="M14.5 11.5 11 20M17.5 11.5 21 20" />
    </>
  ),
  folder: <path d="M7 11h6l2 2.5h10V23H7z" />,
  remote: (
    <>
      <path d="M22 18H10M14.5 14.5 10 18l4.5 3.5" />
      <path d="M9.5 10.5h13M17 7 21.5 10.5 17 14" />
    </>
  ),
};

export function PinIcon({ icon, size = 20, className }: { icon: PinIconKey; size?: number; className?: string }) {
  return (
    <span className={className} style={{ display: "inline-flex", width: size, height: size }}>
      <PinTile size={size} colors={PALETTE[icon]}>
        {GLYPHS[icon]}
      </PinTile>
    </span>
  );
}

/** For a user-recolored `folder` pin - every other icon keeps its fixed palette. */
export function PinIconCustomColor({ color, size = 20, className }: { color: string; size?: number; className?: string }) {
  return (
    <span className={className} style={{ display: "inline-flex", width: size, height: size }}>
      <PinTile size={size} colors={{ from: color, to: color }}>
        {GLYPHS.folder}
      </PinTile>
    </span>
  );
}

export const PIN_ICON_COLORS: { key: string; from: string }[] = [
  { key: "amber", from: "#FCD34D" },
  { key: "blue", from: "#60A5FA" },
  { key: "emerald", from: "#6EE7B7" },
  { key: "rose", from: "#FDA4AF" },
  { key: "violet", from: "#C4B5FD" },
  { key: "cyan", from: "#67E8F9" },
];
