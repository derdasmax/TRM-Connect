import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { listen } from "@tauri-apps/api/event";
import "@xterm/xterm/css/xterm.css";
import { api, isTauri } from "../../lib/api";

interface TerminalDataEvent {
  terminalId: string;
  data: number[];
}

interface TerminalClosedEvent {
  terminalId: string;
}

interface TerminalViewProps {
  connectionId: string;
  /** A remote directory to `cd` into right after the shell comes up - set
   *  by "Open terminal here" so the terminal starts where the user was
   *  browsing instead of the account's default login directory. Only the
   *  value present at mount time is used; this view opens exactly one
   *  shell for the lifetime of the connection tab. */
  initialCwd?: string | null;
  /** Reports the live terminal id once the shell connects (and `null` once
   *  it closes) - lets the owning tab run command snippets against it from
   *  outside this component. */
  onReady?: (terminalId: string | null) => void;
}

function shellQuote(path: string): string {
  return `'${path.replace(/'/g, "'\\''")}'`;
}

function readThemeColor(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** One xterm.js terminal bound to a single interactive SSH shell, opened
 *  once per connection and kept mounted (hidden, not unmounted) while the
 *  user is looking at the file browser instead - unmounting would kill the
 *  shell and lose scrollback for no reason, the same tradeoff the app
 *  already makes for background tabs. */
export function TerminalView({ connectionId, initialCwd, onReady }: TerminalViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isTauri() || !containerRef.current) return;

    const term = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: '"Cascadia Code", "Cascadia Mono", Consolas, monospace',
      theme: {
        background: readThemeColor("--color-surface-0") || "#0c0c0c",
        foreground: "#e4e4e7",
        cursor: readThemeColor("--color-accent-500") || "#1f8fdb",
      },
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(containerRef.current);
    fitAddon.fit();

    let terminalId: string | null = null;
    let disposed = false;
    let unlistenData: (() => void) | null = null;
    let unlistenClosed: (() => void) | null = null;

    async function run() {
      term.writeln("Connecting…");
      try {
        const id = await api.openTerminal(connectionId, term.cols, term.rows);
        if (disposed) {
          await api.closeTerminal(id);
          return;
        }
        terminalId = id;
        term.reset();
        onReady?.(id);

        unlistenData = await listen<TerminalDataEvent>("terminal://data", (event) => {
          if (event.payload.terminalId !== terminalId) return;
          term.write(new Uint8Array(event.payload.data));
        });
        unlistenClosed = await listen<TerminalClosedEvent>("terminal://closed", (event) => {
          if (event.payload.terminalId !== terminalId) return;
          term.writeln("\r\n\x1b[31mConnection closed.\x1b[0m");
        });

        if (initialCwd) {
          await api.writeTerminal(id, new TextEncoder().encode(`cd ${shellQuote(initialCwd)}\n`));
        }
      } catch (e) {
        if (!disposed) term.writeln(`\r\n\x1b[31mCouldn't open terminal: ${String(e)}\x1b[0m`);
      }
    }
    void run();

    const dataDisposable = term.onData((data) => {
      if (terminalId) void api.writeTerminal(terminalId, new TextEncoder().encode(data));
    });

    const resizeObserver = new ResizeObserver(() => {
      fitAddon.fit();
      if (terminalId) void api.resizeTerminal(terminalId, term.cols, term.rows);
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      disposed = true;
      resizeObserver.disconnect();
      dataDisposable.dispose();
      unlistenData?.();
      unlistenClosed?.();
      if (terminalId) void api.closeTerminal(terminalId);
      onReady?.(null);
      term.dispose();
    };
    // Intentionally only re-runs if the connection itself changes - this
    // view owns exactly one shell for its whole mounted lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionId]);

  return <div ref={containerRef} className="h-full w-full overflow-hidden rounded-card bg-surface-0 p-2" />;
}
