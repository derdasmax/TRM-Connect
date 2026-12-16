import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { useSettingsStore } from "../store/useSettingsStore";
import type { KnownFolders, QuickAccessPin } from "../lib/types";

export interface ResolvedPin {
  pin: QuickAccessPin;
  /** Resolved filesystem path, or null for "this_pc" (drives view) and for
   *  a shell location (Recycle Bin/Network) that has no real path. */
  resolvedPath: string | null;
  isThisPc: boolean;
  isShell: boolean;
  /** True once we've checked and the pin's target no longer exists -
   *  always false for "this_pc"/shell/remote, which aren't checked here. */
  broken: boolean;
}

let knownFoldersPromise: Promise<KnownFolders> | null = null;
function loadKnownFolders(): Promise<KnownFolders> {
  if (!knownFoldersPromise) knownFoldersPromise = api.knownFolders().catch(() => ({}) as KnownFolders);
  return knownFoldersPromise;
}

const KNOWN_FOLDER_KEYS: Record<string, keyof KnownFolders> = {
  desktop: "desktop",
  downloads: "downloads",
  documents: "documents",
  pictures: "pictures",
  videos: "videos",
  music: "music",
  home: "home",
};

/** Resolves the raw pin list into renderable entries: looks up "known"
 *  folders against the real (OneDrive-redirect-aware) OS paths, filters
 *  remote pins to the currently-connected site, and checks local paths for
 *  existence so a moved/deleted target can be shown greyed-out. Shared by
 *  every QuickAccessBar instance so this work never happens more than once
 *  per pin set. */
export function useQuickAccessPins(connectedSiteId: string | null): ResolvedPin[] {
  const pins = useSettingsStore((s) => s.quickAccessPins);
  const [knownFolders, setKnownFolders] = useState<KnownFolders | null>(null);
  const [brokenPaths, setBrokenPaths] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    void loadKnownFolders().then((kf) => !cancelled && setKnownFolders(kf));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const checkable = pins.filter((p) => p.type === "folder" || p.type === "drive-root" || p.type === "unc");
    void Promise.all(
      checkable.map(async (p) => {
        const stat = await api.localStat(p.path).catch(() => null);
        return [p.id, stat == null] as const;
      }),
    ).then((results) => {
      if (cancelled) return;
      setBrokenPaths(Object.fromEntries(results));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pins.map((p) => `${p.id}:${p.path}`).join(",")]);

  return pins
    .filter((p) => p.type !== "remote" || p.siteId === connectedSiteId)
    .map((pin) => {
      if (pin.type === "known") {
        if (pin.path === "this_pc") {
          return { pin, resolvedPath: null, isThisPc: true, isShell: false, broken: false };
        }
        const key = KNOWN_FOLDER_KEYS[pin.path];
        const resolved = key && knownFolders ? (knownFolders[key] ?? null) : null;
        return { pin, resolvedPath: resolved, isThisPc: false, isShell: false, broken: knownFolders != null && !resolved };
      }
      if (pin.type === "shell") {
        return { pin, resolvedPath: null, isThisPc: false, isShell: true, broken: false };
      }
      return {
        pin,
        resolvedPath: pin.path,
        isThisPc: false,
        isShell: false,
        broken: !!brokenPaths[pin.id],
      };
    });
}
