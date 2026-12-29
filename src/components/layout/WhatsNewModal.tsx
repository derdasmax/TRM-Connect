import { useMemo } from "react";
import { Sparkles } from "lucide-react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { renderMarkdownToHtml } from "../../lib/markdown";
import { useWhatsNewStore } from "../../store/useWhatsNewStore";

interface WhatsNewModalProps {
  version: string;
  notes: string | null;
  onClose: () => void;
}

/** Shown once, right after an in-app update's first start - the Fluent
 *  dialog equivalent of Windows' own "What's new" screens after a
 *  feature update. Closing it (there's no other way to dismiss it) marks
 *  this version seen so it never shows again. */
export function WhatsNewModal({ version, notes, onClose }: WhatsNewModalProps) {
  const html = useMemo(() => (notes ? renderMarkdownToHtml(notes) : null), [notes]);

  function dismiss() {
    useWhatsNewStore.getState().markSeen(version);
    onClose();
  }

  return (
    <Modal open onClose={dismiss} title={`What's new in ${version}`} width={480}>
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill bg-accent-600/15 text-accent-400">
          <Sparkles size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] text-zinc-400">TRM-Connect was updated to version {version}. Here's what's new:</p>
          {html ? (
            <div
              className="release-notes mt-2 max-h-[45vh] overflow-y-auto text-[13px] text-zinc-300"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          ) : (
            <p className="mt-2 text-[13px] text-zinc-500">No release notes were provided for this version.</p>
          )}
        </div>
      </div>
      <div className="mt-4 flex justify-end">
        <Button variant="primary" onClick={dismiss}>
          Got it
        </Button>
      </div>
    </Modal>
  );
}
