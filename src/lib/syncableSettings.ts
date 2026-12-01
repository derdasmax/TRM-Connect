import { useSettingsStore } from "../store/useSettingsStore";
import { useSitesStore } from "../store/useSitesStore";
import type { SiteProfile } from "./types";

/** Fields worth carrying between machines - deliberately not the whole
 *  settings store (things like "is the transfer queue panel collapsed"
 *  are per-window UI state, not a preference worth syncing). Shared by
 *  Cloud Sync (push/pull over a connection) and the local encrypted
 *  export/import (Settings -> Storage), which both carry the same payload
 *  shape, just over a different transport. */
export interface SyncableSettings {
  theme: ReturnType<typeof useSettingsStore.getState>["theme"];
  accentColor: ReturnType<typeof useSettingsStore.getState>["accentColor"];
  reduceMotion: boolean;
  globalBandwidthLimitBps: number;
  verifyChecksumsDefault: boolean;
  confirmBeforeDelete: boolean;
}

export function extractSyncableSettings(): SyncableSettings {
  const s = useSettingsStore.getState();
  return {
    theme: s.theme,
    accentColor: s.accentColor,
    reduceMotion: s.reduceMotion,
    globalBandwidthLimitBps: s.globalBandwidthLimitBps,
    verifyChecksumsDefault: s.verifyChecksumsDefault,
    confirmBeforeDelete: s.confirmBeforeDelete,
  };
}

export function applySyncableSettings(json: string) {
  let parsed: Partial<SyncableSettings>;
  try {
    parsed = JSON.parse(json);
  } catch {
    return;
  }
  const s = useSettingsStore.getState();
  if (parsed.theme) s.setTheme(parsed.theme);
  if (parsed.accentColor) s.setAccentColor(parsed.accentColor);
  if (typeof parsed.reduceMotion === "boolean") s.setReduceMotion(parsed.reduceMotion);
  if (typeof parsed.globalBandwidthLimitBps === "number") s.setGlobalBandwidthLimitBps(parsed.globalBandwidthLimitBps);
  if (typeof parsed.verifyChecksumsDefault === "boolean") s.setVerifyChecksumsDefault(parsed.verifyChecksumsDefault);
  if (typeof parsed.confirmBeforeDelete === "boolean") s.setConfirmBeforeDelete(parsed.confirmBeforeDelete);
}

/** Saves each pulled/imported site into the local vault, the same merge
 *  semantics Cloud Sync's pull and the local config/site importers all
 *  share: every site just gets saved (new id -> created, existing id ->
 *  overwritten), with no interactive conflict resolution. */
export async function mergeSites(sites: SiteProfile[]): Promise<void> {
  for (const site of sites) await useSitesStore.getState().save(site);
}
