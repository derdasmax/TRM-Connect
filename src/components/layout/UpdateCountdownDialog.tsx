import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, PauseCircle } from "lucide-react";
import { Modal } from "../ui/Modal";
import { Button } from "../ui/Button";
import { useUpdateStore } from "../../store/useUpdateStore";
import { useTransferStore } from "../../store/useTransferStore";
import { snoozeUpdateInstall } from "../../lib/updateScheduler";

const COUNTDOWN_SECONDS = 90;

/**
 * The only moment the update flow ever interrupts the user: a silently
 * pre-downloaded update has reached its configured install moment (see
 * `updateScheduler.ts`) and is about to apply itself. No installer window
 * ever appears - this dialog is the entire visible UI for it. Counts down
 * on its own and installs automatically unless the user acts first, so a
 * user who's away from the keyboard still gets updated.
 */
export function UpdateCountdownDialog() {
  const { t } = useTranslation();
  const open = useUpdateStore((s) => s.countdownOpen);
  const version = useUpdateStore((s) => s.version);
  const install = useUpdateStore((s) => s.install);
  const setCountdownOpen = useUpdateStore((s) => s.setCountdownOpen);
  const tasks = useTransferStore((s) => s.tasks);
  const queueOrder = useTransferStore((s) => s.queueOrder);
  const [secondsLeft, setSecondsLeft] = useState(COUNTDOWN_SECONDS);

  const activeTransfers = Object.values(tasks).filter((task) => task.status === "running").length + queueOrder.length;

  useEffect(() => {
    if (!open) return;
    setSecondsLeft(COUNTDOWN_SECONDS);
    const id = window.setInterval(() => {
      setSecondsLeft((s) => s - 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (open && secondsLeft <= 0) void installNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secondsLeft, open]);

  async function installNow() {
    setCountdownOpen(false);
    if (activeTransfers > 0) await useTransferStore.getState().pauseAll().catch(() => {});
    await install();
  }

  function wait() {
    snoozeUpdateInstall(60);
    setCountdownOpen(false);
  }

  function cancel() {
    snoozeUpdateInstall(24 * 60);
    setCountdownOpen(false);
  }

  return (
    <Modal open={open} onClose={wait} title={t("updateCountdown.title", { version: version ?? "" })} width={420}>
      <div className="flex flex-col gap-4">
        <p className="text-[13px] text-zinc-400">{t("updateCountdown.body", { seconds: Math.max(0, secondsLeft) })}</p>
        {activeTransfers > 0 && (
          <div className="flex items-center gap-2 rounded-card border border-amber-900/40 bg-amber-950/20 px-3 py-2 text-[12px] text-amber-300">
            <PauseCircle size={14} className="shrink-0" />
            {t("updateCountdown.willPauseTransfers", { count: activeTransfers })}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => void installNow()}>
            <Download size={14} /> {t("updateCountdown.now")}
          </Button>
          <Button variant="secondary" onClick={wait}>
            {t("updateCountdown.wait")}
          </Button>
          <Button variant="ghost" onClick={cancel}>
            {t("updateCountdown.cancel")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
