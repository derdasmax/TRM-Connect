import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { useEffect, useState } from "react";
import { Eye, EyeOff, FolderOpen, Plug, Save, X as XIcon } from "lucide-react";
import { Button, IconButton } from "../ui/Button";
import { FieldRow, Input, SegmentedControl, Select, ToggleSwitch } from "../ui/Field";
import { api, isTauri } from "../../lib/api";
import { defaultPortFor, emptySecret, type AuthMethod, type Protocol, type SecretField, type SiteProfile } from "../../lib/types";

interface SiteFormProps {
  initial: SiteProfile;
  onCancel: () => void;
  onSave: (profile: SiteProfile) => void;
  onConnect?: (profile: SiteProfile) => void;
  /** "quick" hides the persistent "Save" button - only a single "Connect" action. */
  mode?: "manage" | "quick";
}

const PROTOCOL_OPTIONS: { value: Protocol; label: string }[] = [
  { value: "sftp", label: "SFTP" },
  { value: "scp", label: "SCP" },
  { value: "ftp", label: "FTP" },
  { value: "ftps", label: "FTPS" },
];

const AUTH_OPTIONS: { value: AuthMethod["kind"]; label: string }[] = [
  { value: "password", label: "Password" },
  { value: "private_key", label: "Private key" },
  { value: "agent", label: "SSH agent" },
];

const FTPS_MODE_OPTIONS = [
  { value: "explicit", label: "Explicit (AUTH TLS) — recommended" },
  { value: "implicit", label: "Implicit (port 990)" },
] as const;

function SectionHeading({ children }: { children: string }) {
  return <h3 className="mb-2.5 mt-5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500 first:mt-0">{children}</h3>;
}

/** A password/passphrase input that never displays a saved secret's stored
 *  value (which, once saved, is ciphertext - showing it invites a user to
 *  "edit" what looks like garbled text and unknowingly overwrite their real
 *  password with that garbage). It only ever holds a fresh plaintext draft;
 *  the caller decides what "leave blank" means (keep the saved secret, or
 *  save no secret, depending on the "remember" checkbox). */
function SecretInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input
        type={visible ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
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
  );
}

export function SiteForm({ initial, onCancel, onSave, onConnect, mode = "manage" }: SiteFormProps) {
  const [profile, setProfile] = useState<SiteProfile>(initial);
  // Never seeded from the stored (possibly-encrypted) secret - see SecretInput above.
  const [secretDraft, setSecretDraft] = useState("");
  const [rememberSecret, setRememberSecret] = useState(true);
  const [sshKeys, setSshKeys] = useState<{ value: string; label: string }[]>([]);
  const authKind = profile.auth.kind;
  const privateKeyPath = profile.auth.kind === "private_key" ? profile.auth.key_path : null;

  useEffect(() => {
    if (authKind !== "private_key" || !isTauri()) return;
    api
      .listSshKeys()
      .then((keys) => setSshKeys(keys.map((k) => ({ value: k.path, label: k.name }))))
      .catch(() => {});
  }, [authKind]);

  const update = <K extends keyof SiteProfile>(key: K, value: SiteProfile[K]) =>
    setProfile((p) => ({ ...p, [key]: value }));

  const setAuth = (auth: AuthMethod) => setProfile((p) => ({ ...p, auth }));

  function setKeyPath(path: string) {
    const auth = profile.auth as Extract<AuthMethod, { kind: "private_key" }>;
    setAuth({ kind: "private_key", key_path: path, passphrase: auth.passphrase });
  }

  async function browseForKey() {
    if (!isTauri()) return;
    const picked = await openFileDialog({ multiple: false, title: "Select a private key file" });
    if (typeof picked === "string") setKeyPath(picked);
  }

  /** Resolves the draft + "remember" checkbox into the SecretField that
   *  actually gets saved, without ever resubmitting a stored ciphertext as
   *  if it were a fresh plaintext value. */
  function resolveSecret(originalSecret: SecretField | null): SecretField {
    if (!rememberSecret) return emptySecret();
    if (secretDraft !== "") return { value: secretDraft, is_encrypted: false };
    // Untouched: keep whatever was already stored (encrypted or empty) exactly as-is.
    return originalSecret ?? emptySecret();
  }

  function buildFinalProfile(): SiteProfile {
    if (profile.auth.kind === "password") {
      const original = initial.auth.kind === "password" ? initial.auth.password : null;
      return { ...profile, auth: { kind: "password", password: resolveSecret(original) } };
    }
    if (profile.auth.kind === "private_key") {
      const original = initial.auth.kind === "private_key" ? initial.auth.passphrase : null;
      return { ...profile, auth: { ...profile.auth, passphrase: resolveSecret(original) } };
    }
    return profile;
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave(buildFinalProfile());
      }}
    >
      <SectionHeading>Connection</SectionHeading>

      <FieldRow label="Name">
        <Input value={profile.name} onChange={(e) => update("name", e.target.value)} placeholder="My server" required />
      </FieldRow>

      <FieldRow label="Protocol">
        <SegmentedControl
          value={profile.protocol}
          options={PROTOCOL_OPTIONS}
          onChange={(protocol) => setProfile((p) => ({ ...p, protocol, port: defaultPortFor(protocol) }))}
        />
      </FieldRow>

      <div className="mb-3.5 grid grid-cols-[1fr_100px] gap-2">
        <FieldRow label="Host">
          <Input value={profile.host} onChange={(e) => update("host", e.target.value)} placeholder="example.com" required />
        </FieldRow>
        <FieldRow label="Port">
          <Input
            type="number"
            value={profile.port}
            onChange={(e) => update("port", Number(e.target.value))}
          />
        </FieldRow>
      </div>

      <SectionHeading>Authentication</SectionHeading>

      <FieldRow label="Username">
        <Input value={profile.username} onChange={(e) => update("username", e.target.value)} required />
      </FieldRow>

      {(profile.protocol === "sftp" || profile.protocol === "scp") && (
        <FieldRow label="Method">
          <Select
            value={authKind}
            options={AUTH_OPTIONS}
            onChange={(kind) => {
              setSecretDraft("");
              setRememberSecret(true);
              if (kind === "password") setAuth({ kind, password: emptySecret() });
              else if (kind === "private_key") setAuth({ kind, key_path: "", passphrase: emptySecret() });
              else setAuth({ kind: "agent" });
            }}
          />
        </FieldRow>
      )}

      {profile.auth.kind === "password" && (
        <FieldRow label="Password">
          <SecretInput
            value={secretDraft}
            onChange={setSecretDraft}
            placeholder={
              initial.auth.kind === "password" && initial.auth.password.value !== ""
                ? "•••••••• (saved - leave blank to keep)"
                : undefined
            }
          />
          <div className="mt-2">
            <ToggleSwitch label="Remember password" checked={rememberSecret} onChange={setRememberSecret} />
          </div>
        </FieldRow>
      )}

      {profile.auth.kind === "private_key" && (
        <>
          {sshKeys.length > 0 && (
            <FieldRow label="Managed key">
              <div className="flex gap-2">
                <Select
                  value={sshKeys.some((k) => k.value === privateKeyPath) ? (privateKeyPath ?? "") : ""}
                  onChange={(path) => setKeyPath(path)}
                  options={sshKeys}
                  placeholder="Choose a key from Settings → SSH keys…"
                  className="flex-1"
                />
                <IconButton title="Browse for a key file…" onClick={() => void browseForKey()}>
                  <FolderOpen size={14} />
                </IconButton>
              </div>
            </FieldRow>
          )}
          <FieldRow label="Private key path">
            <div className="flex gap-2">
              <Input
                value={profile.auth.key_path}
                onChange={(e) => setKeyPath(e.target.value)}
                placeholder="C:\Users\you\.ssh\id_ed25519"
                className="flex-1"
              />
              {sshKeys.length === 0 && (
                <IconButton title="Browse for a key file…" onClick={() => void browseForKey()}>
                  <FolderOpen size={14} />
                </IconButton>
              )}
            </div>
          </FieldRow>
          <FieldRow label="Key passphrase (optional)">
            <SecretInput
              value={secretDraft}
              onChange={setSecretDraft}
              placeholder={
                initial.auth.kind === "private_key" && initial.auth.passphrase.value !== ""
                  ? "•••••••• (saved - leave blank to keep)"
                  : undefined
              }
            />
            <div className="mt-2">
              <ToggleSwitch label="Remember passphrase" checked={rememberSecret} onChange={setRememberSecret} />
            </div>
          </FieldRow>
        </>
      )}

      <SectionHeading>Options</SectionHeading>

      {profile.protocol === "ftps" && (
        <FieldRow label="FTPS mode">
          <Select value={profile.ftps_mode} options={FTPS_MODE_OPTIONS} onChange={(v) => update("ftps_mode", v)} />
        </FieldRow>
      )}

      <FieldRow label="Remote directory (optional)">
        <Input value={profile.remote_dir ?? ""} onChange={(e) => update("remote_dir", e.target.value || null)} placeholder="/home/you" />
      </FieldRow>

      <div className="mb-1 flex flex-col gap-2.5">
        {(profile.protocol === "ftp" || profile.protocol === "ftps") && (
          <ToggleSwitch label="Use passive mode" checked={profile.passive_ftp} onChange={(v) => update("passive_ftp", v)} />
        )}
        {(profile.protocol === "sftp" || profile.protocol === "scp") && (
          <ToggleSwitch
            label="Verify host key (recommended)"
            checked={profile.verify_host_key}
            onChange={(v) => update("verify_host_key", v)}
          />
        )}
      </div>

      <div className="mt-5 flex justify-between gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          <XIcon size={14} /> Cancel
        </Button>
        <div className="flex gap-2">
          {mode === "manage" && (
            <Button type="submit" variant="secondary">
              <Save size={14} /> Save
            </Button>
          )}
          {onConnect && (
            <Button type="button" variant="primary" onClick={() => onConnect(buildFinalProfile())}>
              <Plug size={14} /> {mode === "quick" ? "Connect" : "Save & Connect"}
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
