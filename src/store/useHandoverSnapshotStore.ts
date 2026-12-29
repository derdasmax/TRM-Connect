import { create } from "zustand";

export interface TabHandoverSnapshot {
  tabId: string;
  siteId: string | null;
  localPath: string;
  remotePath: string | null;
  selection: string[];
  activeView: string;
  terminalOpen: boolean;
}

type Provider = () => TabHandoverSnapshot;

interface HandoverSnapshotState {
  providers: Map<string, Provider>;
  register: (tabId: string, provider: Provider) => void;
  unregister: (tabId: string) => void;
  captureAll: () => TabHandoverSnapshot[];
}

/** Each mounted `ConnectionWorkspace` registers a "describe yourself right
 *  now" function here - its own local/remote path, selection, terminal
 *  state live as component-local state (see ConnectionWorkspace's own
 *  comment on why), not in a shared store, so a seamless-update handover
 *  (`updaterV2.ts`) needs some way to ask every tab for a snapshot without
 *  lifting all of that state up. Scroll position isn't captured - nothing
 *  in the app tracks it today, so sending a fake 0 would claim more
 *  fidelity than this pass actually restores. */
export const useHandoverSnapshotStore = create<HandoverSnapshotState>((set, get) => ({
  providers: new Map(),

  register: (tabId, provider) =>
    set((s) => {
      const next = new Map(s.providers);
      next.set(tabId, provider);
      return { providers: next };
    }),

  unregister: (tabId) =>
    set((s) => {
      const next = new Map(s.providers);
      next.delete(tabId);
      return { providers: next };
    }),

  captureAll: () => Array.from(get().providers.values()).map((provider) => provider()),
}));
