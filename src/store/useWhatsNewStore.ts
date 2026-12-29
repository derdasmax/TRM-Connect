import { create } from "zustand";
import { persist } from "zustand/middleware";

/** Drives the once-per-version "What's new" dialog. `pending*` is set the
 *  moment an in-app update finishes downloading (see `useUpdateStore`'s
 *  `downloadAndInstall`) - the release notes GitHub already gave us for
 *  that update, carried across the relaunch so the dialog can show them
 *  on the new version's first start without any extra fetch or a bundled
 *  copy of CHANGELOG.md. A version the user got any other way (a fresh
 *  install, a manually downloaded installer) never sets `pendingVersion`,
 *  so it correctly never shows the dialog - this is "after an update",
 *  not "the first time any version N runs". */
interface WhatsNewState {
  lastSeenVersion: string | null;
  pendingVersion: string | null;
  pendingNotes: string | null;
  setPending: (version: string, notes: string | null) => void;
  markSeen: (version: string) => void;
}

export const useWhatsNewStore = create<WhatsNewState>()(
  persist(
    (set) => ({
      lastSeenVersion: null,
      pendingVersion: null,
      pendingNotes: null,
      setPending: (version, notes) => set({ pendingVersion: version, pendingNotes: notes }),
      markSeen: (version) => set({ lastSeenVersion: version, pendingVersion: null, pendingNotes: null }),
    }),
    { name: "trm-connect.whats-new", version: 1 },
  ),
);
