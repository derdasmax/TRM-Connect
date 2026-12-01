import { useEffect, useState } from "react";
import { Eye, EyeOff, Loader2, Plug } from "lucide-react";
import { Modal } from "../ui/Modal";
import { Button, IconButton } from "../ui/Button";
import { Input } from "../ui/Field";
import { friendlyMessage } from "../../lib/friendlyError";
import type { SiteProfile } from "../../lib/types";

interface SecretRecoveryModalProps {
  site: SiteProfile | null;
  onClose: () => void;
  /** Connects with the freshly typed secret and, on success, re-saves it so
   *  the same site doesn't keep hitting this. Rejects (without closing the
   *  modal) on a wrong password/passphrase or another connect failure. */
  onSubmit: (secret: string) => Promise<void>;
}

/** Shown instead of a dead-end error banner when a saved site's password or
 *  key passphrase can't be decrypted (see `isSecretDecryptError`) - lets the
 *  user re-enter it and reconnect in one step, healing the stored secret
 *  along the way instead of sending them to Site Manager to redo it by hand. */
export function SecretRecoveryModal({ site, onClose, onSubmit }: SecretRecoveryModalProps) {
  const [value, setValue] = useState("");
  const [visible, setVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setValue("");
    setVisible(false);
    setError(null);
  }, [site?.id]);

  if (!site) return null;
  const isKey = site.auth.kind === "private_key";
  const label = isKey ? "key passphrase" : "password";

  return (
    <Modal open={!!site} onClose={onClose} title={`Re-enter ${label}`} width={400}>
      <p className="mb-3 text-[13px] text-zinc-400">
        The saved {label} for <span className="font-medium text-zinc-200">{site.name}</span> couldn't be
        decrypted - it may have been saved on a different machine, or the system keychain was reset. Enter it
        again to reconnect; it'll be re-saved so this doesn't come up again.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSubmitting(true);
          setError(null);
          try {
            await onSubmit(value);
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
            placeholder={isKey ? "Key passphrase" : "Password"}
            className="pr-9"
          />
          <IconButton
            type="button"
            title={visible ? "Hide" : "Show"}
            onClick={() => setVisible((v) => !v)}
            className="absolute right-1 top-1/2 -translate-y-1/2"
          >
            {visible ? <EyeOff size={14} /> : <Eye size={14} />}
          </IconButton>
        </div>
        {error && <p className="mt-2 text-[12px] text-red-400">{error}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={submitting || !value}>
            {submitting ? <Loader2 size={14} className="animate-spin" /> : <Plug size={14} />} Connect
          </Button>
        </div>
      </form>
    </Modal>
  );
}
