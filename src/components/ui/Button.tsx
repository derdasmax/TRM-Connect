import { forwardRef, type ButtonHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "md" | "sm";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const variants: Record<Variant, string> = {
  primary:
    "bg-accent-600 text-white hover:bg-accent-500 active:bg-accent-700 shadow-[0_8px_20px_-6px_color-mix(in_srgb,var(--color-accent-600)_55%,transparent)]",
  secondary: "bg-surface-2 text-zinc-100 hover:bg-surface-3 border border-surface-border",
  ghost: "text-zinc-300 hover:bg-surface-2 hover:text-zinc-100",
  danger: "bg-red-600/90 text-white hover:bg-red-500",
};

// "sm" is for buttons embedded in a tight row (InfoBar actions, inline
// toolbars) where the default 36px height would blow out the row's own
// height instead of sitting inside it.
const sizes: Record<Size, string> = {
  md: "h-9 px-4 text-sm",
  sm: "h-7 px-3 text-[13px]",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", className, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-control font-medium transition-[background-color,transform,box-shadow] duration-150 ease-out active:scale-[0.97] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100",
        sizes[size],
        variants[variant],
        className,
      )}
      {...props}
    />
  );
});

export function IconButton({
  className,
  active,
  title,
  "aria-label": ariaLabel,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  // An IconButton never has visible text content, only an icon - its
  // `title` is the one human-readable description every call site already
  // provides, so it doubles as the accessible name a screen reader
  // announces unless a call site needs a different, more verbose one via
  // its own explicit `aria-label`.
  return (
    <button
      title={title}
      aria-label={ariaLabel ?? (typeof title === "string" ? title : undefined)}
      aria-pressed={active}
      className={cn(
        "inline-flex h-7 w-7 items-center justify-center rounded-control text-zinc-400 transition-[background-color,color,transform] duration-150 ease-out hover:bg-surface-2 hover:text-zinc-100 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-500 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent",
        active && "bg-surface-2 text-accent-400",
        className,
      )}
      {...props}
    />
  );
}
