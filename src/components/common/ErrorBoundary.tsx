import { Component, type ErrorInfo, type ReactNode } from "react";
import { RotateCw, TriangleAlert } from "lucide-react";
import { Logo } from "../ui/Logo";

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/** Catches a render crash anywhere below it and shows a Fluent-styled
 *  "Something went wrong" panel with the error detail and a Reload button,
 *  instead of the blank white screen React leaves behind by default. A
 *  class component because React only supports error boundaries as one -
 *  there's no hook equivalent for `componentDidCatch`. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Unhandled render error", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-surface-1 p-8 text-center">
        <Logo size={40} />
        <div className="flex items-center gap-2 text-amber-400">
          <TriangleAlert size={18} />
          <h1 className="font-display text-lg font-semibold text-zinc-100">Something went wrong</h1>
        </div>
        <p className="max-w-md text-sm text-zinc-400">
          TRM-Connect hit an unexpected error and can't continue safely. Reloading restores it to a clean
          state - your saved sites and settings are untouched.
        </p>
        <details className="w-full max-w-md rounded-card border border-surface-border bg-surface-2 px-4 py-2 text-left text-[12px] text-zinc-400">
          <summary className="cursor-pointer select-none text-zinc-300">Details</summary>
          <pre className="mt-2 max-h-40 overflow-y-auto whitespace-pre-wrap break-all font-mono text-[11px] select-text">
            {this.state.error.message}
            {this.state.error.stack ? `\n\n${this.state.error.stack}` : ""}
          </pre>
        </details>
        <button
          onClick={() => window.location.reload()}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-control bg-accent-600 px-4 text-sm font-medium text-white shadow-[0_8px_20px_-6px_color-mix(in_srgb,var(--color-accent-600)_55%,transparent)] transition-[background-color,transform] duration-150 ease-out hover:bg-accent-500 active:scale-[0.97]"
        >
          <RotateCw size={14} /> Reload
        </button>
      </div>
    );
  }
}
