import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Eye, EyeOff, Loader2, Plug } from "lucide-react";
import { Modal } from "../ui/Modal";
import { Button, IconButton } from "../ui/Button";
import { Input, ToggleSwitch } from "../ui/Field";
import { friendlyMessage } from "../../lib/friendlyError";
import type { SiteProfile } from "../../lib/types";

interface SecretRecoveryModalProps {
  site: SiteProfile | null;
  onClose: () => void;
  /** Connects with the freshly typed secret and, when `remember` is true,
   *  re-saves it so the same site doesn't keep hitting this. Rejects
   *  (without closing the modal) on a wrong password/passphrase or another
   *  connect failure. */
  onSubmit: (secret: string, remember: boolean) => Promise<void>;
}

/** Shown instead of a dead-end error banner when a saved site's password or
 *  key passphrase can't be decrypted (see `isSecretDecryptError`) - lets the
 *  user re-enter it and reconnect in one step, healing the stored secret
 *  along the way instead of sending them to Site Manager to redo it by hand. */
export function SecretRecoveryModal({ site, onClose, onSubmit }: SecretRecoveryModalProps) {
  const { t } = useTranslation();
  const [value, setValue] = useState("");
  const [visible, setVisible] = useState(false);
  const [remember, setRemember] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setValue("");
    setVisible(false);
    setRemember(true);
    setError(null);
  }, [site?.id]);

  if (!site) return null;
  const isKey = site.auth.kind === "private_key";
  const label = isKey ? t("sites.recovery.passphrase") : t("sites.recovery.password");

  return (
    <Modal open={!!site} onClose={onClose} title={t("sites.recovery.title", { label })} width={400}>
      <p className="mb-3 text-[13px] text-zinc-400">
        {t("sites.recovery.body", { label, name: site.name })}
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSubmitting(true);
          setError(null);
          try {
            await onSubmit(value, remember);
          } catch (err) {
            setError(friendlyMessage(String(err)));
          } finally {
            setSubmitting(false);
          }
        }}
      >
        <div className="relative">
          <Input
            type={visible ? "text" : "password"}
            autoFocus
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={label}
            className="pr-9"
          />
          <IconButton
            type="button"
            title={visible ? t("common.hide") : t("common.show")}
            onClick={() => setVisible((v) => !v)}
            className="absolute right-1 top-1/2 -translate-y-1/2"
          >
            {visible ? <EyeOff size={14} /> : <Eye size={14} />}
          </IconButton>
        </div>
        <div className="mt-2.5">
          <ToggleSwitch label={t("sites.recovery.remember")} checked={remember} onChange={setRemember} />
        </div>
        {error && <p className="mt-2 text-[12px] text-red-400">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" variant="primary" disabled={submitting || !value}>
            {submitting ? <Loader2 size={14} className="animate-spin" /> : <Plug size={14} />} {t("sites.recovery.connect")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
