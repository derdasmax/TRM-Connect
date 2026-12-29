import { motion, useReducedMotion, type TargetAndTransition, type Transition } from "framer-motion";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getAppVersion } from "../../lib/updater";
import { useSettingsStore } from "../../store/useSettingsStore";

const BRAND = "TRM-Connect";
/** Once the draw-on sequence reaches this step, it's fully revealed and
 *  just waiting on `appReady` (or already exiting). */
const STEP_DONE = 6;
const EASE_OUT = [0.16, 1, 0.3, 1] as const;

interface SplashScreenProps {
  /** True once the real background initialization (site list, transfers, home dir) has settled. */
  appReady: boolean;
  /** What App.tsx's startup sequence is doing right now - a real step, not a decorative placeholder. */
  loadingStep?: string;
  /** Fires the instant the exit transition starts (logo already mid-flight
   *  to the titlebar) - lets App.tsx blur the content underneath and clear
   *  it back to sharp in sync, rather than a hard cut. */
  onExitStart?: () => void;
  /** Called once the splash should be removed from the DOM (after the exit animation). */
  onExited: () => void;
}

/**
 * The branded startup moment: the logo tile draws itself on (T, then R),
 * a light sweep reveals the wordmark/version, then the whole tile shrinks
 * and flies to its exact spot as the titlebar logo (a shared `layoutId`,
 * "brand-logo", with TitleBar.tsx - framer-motion handles the FLIP, so
 * this really becomes that logo rather than cross-fading to it) while the
 * app underneath sharpens out of a light blur. No cut, no blank frame.
 *
 * The real app underneath starts initializing immediately in parallel -
 * this never gates that work. If it finishes before the ~1.8s sequence
 * does, the tile just holds at its fully-drawn state until the sequence
 * catches up; if the sequence finishes first, the tile holds with a calm
 * shimmer and the real loading step shows underneath (never a fake
 * progress bar) until `appReady`.
 */
export function SplashScreen({ appReady, loadingStep, onExitStart, onExited }: SplashScreenProps) {
  const { t } = useTranslation();
  const prefersReducedMotion = useReducedMotion();
  const reduceMotion = useSettingsStore((s) => s.reduceMotion) || prefersReducedMotion;
  const splashAnimationEnabled = useSettingsStore((s) => s.splashAnimationEnabled);
  const simple = reduceMotion || !splashAnimationEnabled;

  const updateChannel = useSettingsStore((s) => s.updateChannel);
  const [version, setVersion] = useState<string | null>(null);
  const [step, setStep] = useState(simple ? STEP_DONE : 0);
  const [exiting, setExiting] = useState(false);
  const timers = useRef<number[]>([]);
  const id = useId();

  useEffect(() => {
    void getAppVersion().then(setVersion);
  }, []);

  // The draw-on sequence: a fixed chain of steps, each revealing the next
  // part (tile -> T crossbar -> T stem -> R bow -> R leg -> sweep/text).
  // Skipping (see below) just clears the remaining timers and jumps `step`
  // straight to STEP_DONE - every element's `animate` target already
  // depends on `step`, so framer-motion just tweens quickly to the final
  // state instead of needing a separate "skipped" code path.
  useEffect(() => {
    if (simple) return;
    const schedule: Array<[number, number]> = [
      [1, 300], // T crossbar starts drawing
      [2, 460], // T stem
      [3, 640], // R bow
      [4, 820], // R leg
      [5, 950], // light sweep + wordmark/version
      [STEP_DONE, 1550], // fully revealed, now just waiting on appReady
    ];
    timers.current = schedule.map(([nextStep, delay]) => window.setTimeout(() => setStep(nextStep), delay));
    return () => {
      timers.current.forEach(window.clearTimeout);
      timers.current = [];
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simple]);

  function skip() {
    timers.current.forEach(window.clearTimeout);
    timers.current = [];
    setStep(STEP_DONE);
  }

  // A keypress skips too, captured at the window level (not just on this
  // element) so it works regardless of focus - and in the capture phase,
  // so it's swallowed before any of the app's own global shortcuts
  // underneath (Ctrl+K, etc.) ever see it.
  useEffect(() => {
    if (exiting) return;
    function onKeyDown(e: KeyboardEvent) {
      e.stopPropagation();
      e.preventDefault();
      skip();
    }
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exiting]);

  // Exit once both the draw-on sequence is done AND the real app is ready -
  // whichever finishes last. `onExitStart` fires immediately (not after the
  // animation), since it's what tells App.tsx to start un-blurring the
  // content *underneath* this overlay while it's still covering the screen.
  useEffect(() => {
    if (exiting || step < STEP_DONE || !appReady) return;
    setExiting(true);
    onExitStart?.();
    const t = window.setTimeout(onExited, simple ? 120 : 420);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, appReady, exiting]);

  const draw = (
    threshold: number,
    extra: Transition = {},
  ): { initial: TargetAndTransition; animate: TargetAndTransition; transition: Transition } => ({
    initial: { pathLength: 0 },
    animate: { pathLength: step >= threshold || exiting ? 1 : 0 },
    transition: { duration: 0.2, ease: "easeOut", ...extra },
  });

  return (
    <motion.div
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden bg-surface-0"
      initial={{ opacity: 1 }}
      animate={{ opacity: exiting ? 0 : 1 }}
      transition={{ duration: simple ? 0.15 : 0.35, ease: "easeInOut", delay: exiting ? (simple ? 0 : 0.12) : 0 }}
      style={{ pointerEvents: exiting ? "none" : "auto" }}
      aria-hidden={exiting}
      onClick={(e) => {
        e.stopPropagation();
        skip();
      }}
    >
      {/* A dezent blue glow behind the tile - transform/opacity only, no
       *  continuous filter animation (that's not compositor-friendly). */}
      {!simple && (
        <motion.div
          className="pointer-events-none absolute left-1/2 top-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-pill bg-accent-500/25 dark:bg-accent-500/25"
          style={{ filter: "blur(100px)" }}
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: exiting ? 0 : 0.9, scale: exiting ? 0.8 : 1 }}
          transition={{ duration: 0.6, ease: EASE_OUT }}
        />
      )}

      <div className="relative flex flex-col items-center gap-5">
        <motion.div
          layoutId="brand-logo"
          layout
          className="relative flex h-16 w-16 items-center justify-center"
          initial={simple ? false : { scale: 0.88, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={simple ? { duration: 0.2 } : { duration: 0.4, ease: EASE_OUT }}
          style={{ filter: "drop-shadow(0 12px 28px rgba(10,71,184,0.4))" }}
        >
          <svg width={64} height={64} viewBox="0 0 200 200" aria-hidden className="absolute inset-0">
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
              <mask id={`${id}cut`} maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200">
                <rect width="200" height="200" fill="#fff" />
                <path d="M88 40V170" stroke="#000" strokeWidth="32" />
              </mask>
              <clipPath id={`${id}tileClip`}>
                <rect width="200" height="200" rx="46" />
              </clipPath>
            </defs>
            <rect width="200" height="200" rx="46" fill={`url(#${id}tile)`} />
            <rect width="200" height="200" rx="46" fill={`url(#${id}sheen)`} />
            <rect x="1" y="1" width="198" height="198" rx="45" fill="none" stroke={`url(#${id}edge)`} strokeWidth="2" />
            <g transform="translate(100 100) scale(.78) translate(-96 -104)">
              <g mask={`url(#${id}cut)`} fill="none" stroke={`url(#${id}accent)`} strokeWidth="20" strokeLinecap="round" strokeLinejoin="round">
                <motion.path d="M88 84H120a22 22 0 0 1 0 44H88" {...draw(3)} />
                <motion.path d="M112 128L144 156" {...draw(4, { duration: 0.16 })} />
              </g>
              <g fill="none" stroke={`url(#${id}white)`} strokeWidth="20" strokeLinecap="round">
                <motion.path d="M48 52H128" {...draw(1)} />
                <motion.path d="M88 52V152" {...draw(2)} />
              </g>
            </g>
            {/* The light sweep - a skewed bright bar translating across the
             *  tile once, clipped to the tile's own rounded shape. transform
             *  + opacity only. */}
            {!simple && (
              <g clipPath={`url(#${id}tileClip)`}>
                <motion.rect
                  x="-40"
                  y="-40"
                  width="60"
                  height="280"
                  fill="#FFFFFF"
                  initial={{ opacity: 0, x: -20 }}
                  animate={step >= 5 ? { opacity: [0, 0.35, 0], x: 240 } : { opacity: 0, x: -20 }}
                  transition={{ duration: 0.55, ease: "easeInOut" }}
                  style={{ skewX: -20 }}
                />
              </g>
            )}
          </svg>

          {/* Calm shimmer while the draw-on sequence is done but the real
           *  app isn't ready yet - a slow opacity breathe over the tile
           *  only, nothing that reads as manufactured progress. */}
          {!simple && step >= STEP_DONE && !appReady && !exiting && (
            <motion.div
              className="pointer-events-none absolute inset-0 rounded-[18px] bg-accent-400/15"
              animate={{ opacity: [0.2, 0.55, 0.2] }}
              transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
            />
          )}
        </motion.div>

        <motion.div
          className="text-2xl font-semibold tracking-tight text-zinc-100"
          initial={simple ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: step >= 5 || exiting ? 1 : 0, y: step >= 5 || exiting ? 0 : 10 }}
          transition={{ duration: 0.3, ease: EASE_OUT }}
        >
          {BRAND.split("").map((ch, i) => (
            <span key={i} className={ch === "-" ? "text-accent-400" : undefined}>
              {ch}
            </span>
          ))}
        </motion.div>

        <motion.div
          className="text-[12px] text-zinc-500"
          initial={simple ? false : { opacity: 0 }}
          animate={{ opacity: step >= 5 || exiting ? 1 : 0 }}
          transition={{ duration: 0.25, ease: EASE_OUT, delay: simple ? 0 : 0.1 }}
        >
          {version ? t("splash.version", { version }) : ""}
          {updateChannel === "beta" && <span className="ml-1.5 text-accent-400">{t("titleBar.betaBadge")}</span>}
        </motion.div>

        {step >= STEP_DONE && !appReady && !exiting && loadingStep && (
          <div className="text-[11px] text-zinc-600">{loadingStep}</div>
        )}
      </div>
    </motion.div>
  );
}
