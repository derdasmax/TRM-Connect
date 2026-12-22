import type { TransferTask } from "./types";

export interface TransferCompletionEvent {
  /** Which pane kind should reload: the upload's remote target, or the download's local target. */
  kind: "local" | "remote";
  /** Set only for a remote target - lets a remote pane ignore a completion on a different connection/tab. */
  connectionId: string | null;
  /** The folder the finished transfer landed in, exactly as the pane's own `path` would read it. */
  folder: string;
  /** Destination file's basename, for a brief "just arrived" highlight. */
  name: string;
}

type Listener = (event: TransferCompletionEvent) => void;

const listeners = new Set<Listener>();

export function subscribeTransferCompletion(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function basename(path: string): string {
  return path.split(/[/\\]/).filter(Boolean).pop() ?? path;
}

function parentOf(path: string): string {
  const sep = path.includes("\\") && !path.includes("/") ? "\\" : "/";
  const trimmed = path.endsWith(sep) && path.length > 1 ? path.slice(0, -1) : path;
  const idx = trimmed.lastIndexOf(sep);
  if (idx <= 0) return sep;
  return trimmed.slice(0, idx);
}

/** Called once a transfer reaches "completed" - tells whichever pane has the
 *  destination folder open to reload, instead of leaving the new file
 *  invisible until the user manually clicks "reload". */
export function publishTransferCompleted(task: TransferTask): void {
  const event: TransferCompletionEvent =
    task.direction === "upload"
      ? { kind: "remote", connectionId: task.connection_id, folder: parentOf(task.remote_path), name: basename(task.remote_path) }
      : { kind: "local", connectionId: null, folder: parentOf(task.local_path), name: basename(task.local_path) };
  for (const listener of listeners) listener(event);
}
