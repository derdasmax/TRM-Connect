import { open as openFolderDialog } from "@tauri-apps/plugin-dialog";
import { GripVertical, Network, Palette, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, IconButton } from "../ui/Button";
import { Input, ToggleSwitch } from "../ui/Field";
import { PinIcon, PinIconCustomColor, PIN_ICON_COLORS } from "../ui/PinIcon";
import { useSettingsStore } from "../../store/useSettingsStore";
import { isTauri } from "../../lib/api";
import { cn } from "../../lib/cn";
import { quickAccessPinLabel } from "../../lib/quickAccessLabels";
import type { PinIconKey, QuickAccessPin, QuickAccessPosition } from "../../lib/types";
import { newPinId } from "../../lib/types";

function SectionHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-3 font-display text-base font-semibold text-zinc-100">{children}</h3>;
}

const STANDARD_FOLDERS: { path: string; iconKey: PinIconKey }[] = [
  { path: "desktop", iconKey: "desktop" },
  { path: "downloads", iconKey: "downloads" },
  { path: "documents", iconKey: "documents" },
  { path: "pictures", iconKey: "pictures" },
  { path: "videos", iconKey: "videos" },
  { path: "music", iconKey: "music" },
  { path: "home", iconKey: "home" },
  { path: "this_pc", iconKey: "this_pc" },
];

const POSITIONS: QuickAccessPosition[] = ["top", "titlebar", "sidebar", "pane"];

/** A tiny layout diagram for each position option - a window outline with
 *  the Quick Access region (if any) highlighted in accent color, so the
 *  four choices read at a glance instead of by name alone. */
function PositionSketch({ id }: { id: QuickAccessPosition }) {
  return (
    <div className="relative h-11 w-16 overflow-hidden rounded-[6px] bg-surface-3">
      <div className="absolute inset-x-0 top-0 h-2 bg-surface-border" />
      {id === "titlebar" && (
        <div className="absolute right-1 top-0 flex h-2 items-center gap-0.5">
          <span className="h-1 w-1 rounded-pill bg-accent-500" />
          <span className="h-1 w-1 rounded-pill bg-accent-500" />
        </div>
      )}
      {id === "top" && <div className="absolute inset-x-1 top-[10px] h-1.5 rounded-[2px] bg-accent-500" />}
      <div className="absolute inset-x-1 bottom-1 top-[18px] flex gap-1">
        {id === "sidebar" && <div className="w-3 rounded-[2px] bg-accent-500" />}
        <div className="relative flex-1 rounded-[2px] bg-surface-2">
          {id === "pane" && <div className="absolute inset-x-0.5 top-0.5 h-1 rounded-[1px] bg-accent-500" />}
        </div>
        <div className="flex-1 rounded-[2px] bg-surface-2" />
      </div>
    </div>
  );
}

export function QuickAccessSection() {
  const { t } = useTranslation();
  const {
    quickAccessVisible,
    setQuickAccessVisible,
    quickAccessPosition,
    setQuickAccessPosition,
    quickAccessShowLabels,
    setQuickAccessShowLabels,
    quickAccessPins,
    addQuickAccessPin,
    removeQuickAccessPin,
    updateQuickAccessPin,
    reorderQuickAccessPins,
    resetQuickAccessToDefault,
  } = useSettingsStore();

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [colorPickerId, setColorPickerId] = useState<string | null>(null);
  const [uncDraft, setUncDraft] = useState("");

  function standardPin(path: string): QuickAccessPin | undefined {
    return quickAccessPins.find((p) => p.type === "known" && p.path === path);
  }

  function toggleStandardFolder(folder: (typeof STANDARD_FOLDERS)[number], enabled: boolean) {
    const existing = standardPin(folder.path);
    if (enabled && !existing) {
      addQuickAccessPin({
        id: newPinId(),
        type: "known",
        path: folder.path,
        name: t(`settings.quickAccess.folder.${folder.path}`),
        iconKey: folder.iconKey,
      });
    } else if (!enabled && existing) {
      removeQuickAccessPin(existing.id);
    }
  }

  async function addFolder() {
    if (!isTauri()) return;
    const dir = await openFolderDialog({ directory: true });
    if (typeof dir === "string") {
      const name = dir.split(/[/\\]/).filter(Boolean).pop() ?? dir;
      addQuickAccessPin({ id: newPinId(), type: "folder", path: dir, name, iconKey: "folder", color: "#FCD34D" });
    }
  }

  function addUnc() {
    const path = uncDraft.trim();
    if (!path) return;
    const name = path.split("\\").filter(Boolean).pop() ?? path;
    addQuickAccessPin({ id: newPinId(), type: "unc", path, name, iconKey: "folder", color: "#FCD34D" });
    setUncDraft("");
  }

  function onDrop(targetId: string) {
    if (!draggingId || draggingId === targetId) {
      setDraggingId(null);
      return;
    }
    const toIndex = quickAccessPins.findIndex((p) => p.id === targetId);
    if (toIndex !== -1) reorderQuickAccessPins(draggingId, toIndex);
    setDraggingId(null);
  }

  return (
    <div className="flex flex-col gap-4">
      <SectionHeading>{t("settings.quickAccess.heading")}</SectionHeading>

      <div className="flex items-center gap-3 rounded-card border border-surface-border bg-surface-2 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-zinc-100">{t("settings.quickAccess.showBar")}</div>
          <div className="mt-0.5 text-[12px] text-zinc-500">{t("settings.quickAccess.showBarDescription")}</div>
        </div>
        <ToggleSwitch checked={quickAccessVisible} onChange={setQuickAccessVisible} />
      </div>

      <div>
        <div className="mb-2 text-xs font-medium text-zinc-400">{t("settings.quickAccess.positionLabel")}</div>
        <div className="flex gap-2">
          {POSITIONS.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setQuickAccessPosition(id)}
              className={cn(
                "flex flex-col items-center gap-1.5 rounded-control border px-2 py-2 transition-colors duration-150 ease-out",
                quickAccessPosition === id
                  ? "border-accent-600 bg-accent-600/10"
                  : "border-surface-border bg-surface-2 hover:bg-surface-3",
              )}
            >
              <PositionSketch id={id} />
              <span className={cn("text-[11px]", quickAccessPosition === id ? "text-accent-300" : "text-zinc-400")}>
                {t(`settings.quickAccess.position.${id}`)}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-3 rounded-card border border-surface-border bg-surface-2 px-4 py-3">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-zinc-100">{t("settings.quickAccess.showNames")}</div>
          <div className="mt-0.5 text-[12px] text-zinc-500">
            {quickAccessPosition === "titlebar"
              ? t("settings.quickAccess.showNamesTitlebarHint")
              : t("settings.quickAccess.showNamesHint")}
          </div>
        </div>
        <ToggleSwitch
          checked={quickAccessPosition === "titlebar" ? false : quickAccessShowLabels}
          disabled={quickAccessPosition === "titlebar"}
          onChange={setQuickAccessShowLabels}
        />
      </div>

      <div>
        <div className="mb-2 text-xs font-medium text-zinc-400">{t("settings.quickAccess.standardFolders")}</div>
        <div className="grid grid-cols-2 gap-2">
          {STANDARD_FOLDERS.map((folder) => (
            <label
              key={folder.path}
              className="flex items-center gap-2.5 rounded-control border border-surface-border bg-surface-2 px-3 py-2"
            >
              <PinIcon icon={folder.iconKey} size={18} />
              <span className="flex-1 truncate text-[12px] text-zinc-200">
                {t(`settings.quickAccess.folder.${folder.path}`)}
              </span>
              <ToggleSwitch
                checked={!!standardPin(folder.path)}
                onChange={(v) => toggleStandardFolder(folder, v)}
              />
            </label>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-2 text-xs font-medium text-zinc-400">{t("settings.quickAccess.allPins")}</div>
        <div className="flex flex-col gap-1 rounded-card border border-surface-border bg-surface-1 p-1.5">
          {quickAccessPins.length === 0 && (
            <p className="px-2 py-3 text-center text-[12px] text-zinc-500">{t("settings.quickAccess.noPins")}</p>
          )}
          {quickAccessPins.map((pin) => (
            <div key={pin.id}>
              <div
                draggable
                onDragStart={() => setDraggingId(pin.id)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  onDrop(pin.id);
                }}
                onDragEnd={() => setDraggingId(null)}
                className={cn(
                  "flex items-center gap-2 rounded-control px-2 py-1.5 transition-colors",
                  draggingId === pin.id ? "opacity-50" : "hover:bg-surface-2",
                )}
              >
                <GripVertical size={13} className="shrink-0 cursor-grab text-zinc-600" />
                {pin.type === "folder" && pin.color ? (
                  <PinIconCustomColor color={pin.color} size={18} />
                ) : (
                  <PinIcon icon={pin.iconKey} size={18} />
                )}
                <Input
                  value={quickAccessPinLabel(pin, t)}
                  onChange={(e) => updateQuickAccessPin(pin.id, { name: e.target.value })}
                  className="!h-7 flex-1 !py-1 text-[12px]"
                />
                {pin.type === "folder" && (
                  <IconButton
                    title={t("settings.quickAccess.changeColor")}
                    active={colorPickerId === pin.id}
                    onClick={() => setColorPickerId(colorPickerId === pin.id ? null : pin.id)}
                  >
                    <Palette size={13} />
                  </IconButton>
                )}
                <IconButton title={t("common.remove")} onClick={() => removeQuickAccessPin(pin.id)}>
                  <Trash2 size={13} />
                </IconButton>
              </div>
              {colorPickerId === pin.id && (
                <div className="flex gap-1.5 px-2 pb-2 pl-7">
                  {PIN_ICON_COLORS.map((c) => (
                    <button
                      key={c.key}
                      title={c.key}
                      onClick={() => {
                        updateQuickAccessPin(pin.id, { color: c.from });
                        setColorPickerId(null);
                      }}
                      className="h-5 w-5 shrink-0 rounded-pill ring-1 ring-inset ring-white/20 transition-transform hover:scale-110"
                      style={{ background: c.from }}
                    />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={() => void addFolder()}>
          <Plus size={14} /> {t("settings.quickAccess.addFolder")}
        </Button>
        <Button variant="ghost" onClick={resetQuickAccessToDefault}>
          <RotateCcw size={14} /> {t("settings.quickAccess.resetToDefault")}
        </Button>
      </div>

      <div>
        <div className="mb-2 text-xs font-medium text-zinc-400">{t("settings.quickAccess.addNetworkPath")}</div>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Network size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
            <Input
              placeholder="\\\\server\\share"
              value={uncDraft}
              onChange={(e) => setUncDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addUnc()}
              className="pl-8"
            />
          </div>
          <Button variant="secondary" onClick={addUnc} disabled={!uncDraft.trim()}>
            <Plus size={14} /> {t("common.add")}
          </Button>
        </div>
      </div>
    </div>
  );
}

