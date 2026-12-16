import type { TFunction } from "i18next";
import type { QuickAccessPin } from "./types";

/** Every language's own default label for each built-in Quick Access
 *  folder, so switching the app's language can tell "still the default
 *  name" apart from "the user renamed this" without needing a separate
 *  flag on the pin - a pin whose stored name doesn't match either
 *  language's default must have been deliberately renamed. */
const DEFAULT_NAMES: Record<string, string[]> = {
  desktop: ["Desktop", "Desktop"],
  downloads: ["Downloads", "Downloads"],
  documents: ["Documents", "Dokumente"],
  pictures: ["Pictures", "Bilder"],
  videos: ["Videos", "Videos"],
  this_pc: ["This PC", "Dieser PC"],
};

function isUntouchedDefaultName(pin: QuickAccessPin): boolean {
  if (pin.type !== "known") return false;
  return DEFAULT_NAMES[pin.path]?.includes(pin.name) ?? false;
}

/** The label to display for a pin: the translated default name for a
 *  built-in folder pin that was never renamed, otherwise the name exactly
 *  as stored (a user's own folder/remote pin, or a renamed built-in one). */
export function quickAccessPinLabel(pin: QuickAccessPin, t: TFunction): string {
  if (isUntouchedDefaultName(pin)) return t(`quickAccess.folder.${pin.path}`);
  return pin.name;
}
