import { Check, ChevronDown } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type LabelHTMLAttributes,
  type ReactNode,
} from "react";
import { cn } from "../../lib/cn";

export function Label(props: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label {...props} className={cn("mb-1.5 block text-xs font-medium text-zinc-400", props.className)} />;
}

/** Shared soft-filled look for Input and the Select trigger: no hard
 *  border, a slightly lighter fill, and on focus a translucent accent ring
 *  plus the Fluent accent underline rather than a full outline. */
const FIELD_SURFACE =
  "w-full rounded-control border border-transparent bg-surface-2 px-3 py-2 text-sm text-zinc-100 outline-none transition-[box-shadow,background-color] duration-150 ease-out focus:bg-surface-3/60 focus:shadow-[0_0_0_2px_rgba(0,120,212,0.28),inset_0_-2px_0_0_var(--color-accent-600)]";

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cn(FIELD_SURFACE, "placeholder:text-zinc-500", props.className)} />;
}

export function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mb-3.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

/**
 * A Fluent-style dropdown replacing the native `<select>` (which renders as
 * a flat OS popup on Windows, clashing with the rest of the rounded UI).
 * Trigger looks like an Input; the listbox is a `rounded-dialog` flyout
 * with a checkmark on the selected row. Full keyboard support: Enter/Space
 * opens, ArrowUp/Down moves and previews the highlight, typing jumps to a
 * matching label, Enter commits, Escape or a click outside closes without
 * changing the value.
 */
export function Select<T extends string>({
  value,
  onChange,
  options,
  className,
  disabled,
  placeholder,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  className?: string;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const typeaheadRef = useRef("");
  const typeaheadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listboxId = useId();

  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === value));
  const current = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    setHighlighted(selectedIndex);
    function onDocMouseDown(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    listRef.current?.children[highlighted]?.scrollIntoView({ block: "nearest" });
  }, [open, highlighted]);

  function commit(index: number) {
    const opt = options[index];
    if (opt) onChange(opt.value);
    setOpen(false);
  }

  function typeaheadJump(key: string) {
    if (key.length !== 1) return;
    typeaheadRef.current += key.toLowerCase();
    if (typeaheadTimer.current) clearTimeout(typeaheadTimer.current);
    typeaheadTimer.current = setTimeout(() => (typeaheadRef.current = ""), 600);
    const match = options.findIndex((o) => o.label.toLowerCase().startsWith(typeaheadRef.current));
    if (match >= 0) setHighlighted(match);
  }

  function onTriggerKeyDown(e: React.KeyboardEvent) {
    if (disabled) return;
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlighted((h) => Math.min(h + 1, options.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlighted((h) => Math.max(h - 1, 0));
    } else if (e.key === "Home") {
      e.preventDefault();
      setHighlighted(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setHighlighted(options.length - 1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      commit(highlighted);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    } else if (e.key.length === 1) {
      typeaheadJump(e.key);
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        disabled={disabled}
        onClick={() => !disabled && setOpen((o) => !o)}
        onKeyDown={onTriggerKeyDown}
        className={cn(FIELD_SURFACE, "flex items-center justify-between gap-2 text-left disabled:cursor-not-allowed disabled:opacity-40", className)}
      >
        <span className={cn("truncate", !current && "text-zinc-500")}>{current?.label ?? placeholder}</span>
        <ChevronDown size={14} className={cn("shrink-0 text-zinc-500 transition-transform duration-150 ease-out", open && "rotate-180")} />
      </button>

      {open && (
        <ul
          id={listboxId}
          ref={listRef}
          role="listbox"
          tabIndex={-1}
          className="glass-flyout rounded-dialog absolute left-0 top-[calc(100%+4px)] z-50 max-h-60 w-full min-w-max overflow-y-auto p-1 text-sm"
        >
          {options.map((opt, i) => (
            <li
              key={opt.value}
              role="option"
              aria-selected={opt.value === value}
              onMouseEnter={() => setHighlighted(i)}
              onClick={() => commit(i)}
              className={cn(
                "flex cursor-default items-center justify-between gap-2 rounded-[8px] px-3 py-1.5 text-zinc-200 transition-colors",
                i === highlighted && "bg-surface-3",
              )}
            >
              {opt.label}
              {opt.value === value && <Check size={14} className="shrink-0 text-accent-400" />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** A horizontal segmented picker (radio-group-as-pills) - used wherever a
 *  handful of mutually exclusive options reads better as buttons in a row
 *  than as a dropdown (protocol choice, theme mode). */
export function SegmentedControl<T extends string>({
  value,
  onChange,
  options,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: readonly SelectOption<T>[];
  className?: string;
}) {
  return (
    <div className={cn("inline-flex gap-1 rounded-control bg-surface-2 p-1", className)}>
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          aria-pressed={opt.value === value}
          className={cn(
            "rounded-[7px] px-3 py-1.5 text-[13px] font-medium transition-colors duration-150 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent-500",
            opt.value === value ? "bg-accent-600 text-white" : "text-zinc-400 hover:text-zinc-100",
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function Checkbox({ label, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label className="group flex cursor-pointer items-center gap-2.5 text-sm text-zinc-300">
      <span className="relative inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center">
        <input
          type="checkbox"
          {...props}
          className="peer absolute inset-0 m-0 h-full w-full cursor-pointer appearance-none rounded-[6px] border border-surface-border bg-surface-2 transition-colors duration-150 ease-out checked:border-accent-600 checked:bg-accent-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500"
        />
        <Check
          size={13}
          strokeWidth={3}
          className="pointer-events-none relative scale-50 text-white opacity-0 transition-[transform,opacity] duration-150 ease-out peer-checked:scale-100 peer-checked:opacity-100"
        />
      </span>
      {label}
    </label>
  );
}

/** Fluent-style pill toggle, used wherever a setting is a plain on/off
 *  rather than a checkbox-labeled option (Win11 Settings uses toggles for
 *  the former and checkboxes only inside lists/forms). */
export function ToggleSwitch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className={cn("flex items-center gap-2.5 text-sm text-zinc-200", disabled && "opacity-40")}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative h-5 w-9 shrink-0 rounded-pill border transition-colors duration-150 ease-out focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-500 disabled:cursor-not-allowed",
          checked ? "border-accent-600 bg-accent-600" : "border-surface-border bg-surface-3",
        )}
      >
        <span
          className={cn(
            "absolute top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-pill bg-white transition-[left] duration-150 ease-out",
            checked ? "left-[18px]" : "left-[3px]",
          )}
        />
      </button>
      {label}
    </label>
  );
}
