import { create } from "zustand";

/** Cross-pane in-app drag payload: which pane the drag started in and which
 *  files are being carried, so the opposite pane can start an upload/download
 *  on drop. This is pointer-based (mousedown/mousemove/mouseup), not HTML5
 *  drag-and-drop - Tauri's `dragDropEnabled: true` (needed for real OS
 *  Explorer -> app drops) disables the webview's native HTML5 DnD API, so
 *  that API can't be used for in-app dragging either. */
export interface FileDragInfo {
  source: "local" | "remote";
  paths: string[];
  name: string;
  count: number;
  totalSize: number;
  x: number;
  y: number;
  /** Whether the pointer is currently over the opposite pane (a valid drop target). */
  armed: boolean;
}

interface FileDragState {
  drag: FileDragInfo | null;
  begin: (payload: Omit<FileDragInfo, "armed">) => void;
  move: (x: number, y: number, armed: boolean) => void;
  end: () => void;
}

export const useFileDragStore = create<FileDragState>((set) => ({
  drag: null,
  begin: (payload) => set({ drag: { ...payload, armed: false } }),
  move: (x, y, armed) => set((s) => (s.drag ? { drag: { ...s.drag, x, y, armed } } : s)),
  end: () => set({ drag: null }),
}));
