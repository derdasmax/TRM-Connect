import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Trash2, X as XIcon } from "lucide-react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { Checkbox } from "../ui/Field";
import { useSettingsStore } from "../../store/useSettingsStore";
import type { DirEntry } from "../../lib/types";

interface DeleteConfirmDialogProps {
  entries: DirEntry[] | null;
  /** Whether this delete goes to the pane's server-side trash instead of
   *  removing the files for good - i.e. a remote pane, not already browsing
   *  `.trm-trash`, with "Use a remote trash" on in Settings. Local deletes
   *  (and a remote delete with trash off, or one made from inside the trash
   *  folder itself) are always permanent - see `usePane`'s `removeSelected`. */
  willMoveToTrash: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteConfirmDialog({ entries, willMoveToTrash, onCancel, onConfirm }: DeleteConfirmDialogProps) {
  const { t } = useTranslation();
  const setConfirmBeforeDelete = useSettingsStore((s) => s.setConfirmBeforeDelete);
  const trashRetentionDays = useSettingsStore((s) => s.trashRetentionDays);
  const [dontAskAgain, setDontAskAgain] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);

  if (!entries) return null;
  const names = entries.slice(0, 5).map((e) => e.name);
  const more = entries.length - names.length;
  const count = entries.length;

  return (
    <Modal open onClose={onCancel} title={t("deleteConfirm.title")} width={400} initialFocusRef={cancelRef}>
      <p className={`mb-2 text-sm ${willMoveToTrash ? "text-zinc-300" : "text-amber-300"}`}>
        {willMoveToTrash
          ? t("deleteConfirm.bodyTrash", { count, days: trashRetentionDays })
          : t("deleteConfirm.bodyPermanent", { count })}
      </p>
      <ul className="mb-3 max-h-32 list-disc space-y-0.5 overflow-y-auto rounded-card bg-surface-2/50 px-6 py-2 text-[12px] text-zinc-400">
        {names.map((n) => (
          <li key={n} className="truncate">
            {n}
          </li>
        ))}
        {more > 0 && <li>{t("deleteConfirm.andMore", { count: more })}</li>}
      </ul>
      <Checkbox
        label={t("deleteConfirm.dontAskAgain")}
        checked={dontAskAgain}
        onChange={(e) => setDontAskAgain(e.target.checked)}
      />
      <div className="mt-4 flex justify-end gap-2">
        <Button ref={cancelRef} variant="ghost" onClick={onCancel}>
          <XIcon size={14} /> {t("common.cancel")}
        </Button>
        <Button
          variant={willMoveToTrash ? "secondary" : "danger"}
          onClick={() => {
            if (dontAskAgain) setConfirmBeforeDelete(false);
            onConfirm();
          }}
        >
          <Trash2 size={14} /> {willMoveToTrash ? t("deleteConfirm.moveToTrash") : t("common.delete")}
        </Button>
      </div>
    </Modal>
  );
}
