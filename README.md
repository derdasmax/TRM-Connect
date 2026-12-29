# TRM-Connect

A modern, animated Windows desktop client for **SFTP, SCP, FTP and FTPS**
file transfer — in the spirit of WinSCP, with a Windows 11 Fluent/Mica UI,
an integrated SSH terminal, and a German/English interface.

> **Screenshots:** this build was put together in a Linux sandbox with no
> real Windows machine or GPU compositor available, so no live screenshots
> could be captured for this README. Once you've built or installed the
> app for real, drop a few PNGs into `docs/screenshots/` and link them
> here (the dual-pane browser, Site Manager, Settings, and the SSH
> terminal are the most representative views).

## Download

Grab the latest Windows installer from the
**[Releases page](https://github.com/derdasmax/TRM-Connect/releases/latest)**
— both an NSIS installer (`.exe`) and an MSI package are published with
every release; either one works, the NSIS build is the one the in-app
updater uses. See [CHANGELOG.md](CHANGELOG.md) for what's new in each
version (in German and English).

## Quick start

1. Run the installer and launch TRM-Connect.
2. **Site Manager** (toolbar) → **Add server**, or just **Quick Connect**
   for a one-off connection — host, port, protocol, username and either a
   password, a private key (your own file, or one generated/imported under
   Settings → SSH keys), or an SSH agent.
3. First connection to a new host shows its SSH host key fingerprint; pin
   it once you've confirmed it's the right server, and TRM-Connect will
   refuse to reconnect silently if it ever changes.
4. Drag files between the local and remote panes, or select them and use
   the transfer arrow — transfers run in the background queue at the
   bottom, with pause/resume/cancel and a configurable number running in
   parallel (Settings → Transfers).
5. Right-click a remote site's folder for **Open terminal here** to drop
   into a real SSH shell on the same connection, cd'd into that
   directory.

## Features

**Connections**
- SFTP, SCP, FTP and FTPS, each with a dedicated protocol implementation
  (not a generic wrapper) — `chmod`, symlinks, and remote hashing
  (checksums) work correctly per-protocol instead of being faked.
- SSH keys: generate new Ed25519 keys, import existing OpenSSH or PuTTY
  (`.ppk`) keys, and pick one per site instead of typing a raw file path.
- An integrated SSH terminal (xterm.js) over the same session and
  credentials as an active SFTP/SCP connection — no second login.
- Import sites from WinSCP, FileZilla or PuTTY's own exported
  configuration files.
- Trust-on-first-use host key verification with a pinned fingerprint and a
  hard failure (not a silent accept) on a later mismatch.

**Browsing & transfers**
- Dual-pane browser with a virtualized file list (smooth with tens of
  thousands of entries), breadcrumbs, multi-select, drag & drop both ways,
  and full keyboard operability.
- A configurable Quick Access bar (Desktop, Downloads, Documents, custom
  folders, saved remote sites) in your choice of position — top, titlebar,
  sidebar, or inside each pane.
- Background transfer queue: pause/resume/cancel per task or globally,
  live speed/ETA, drag-to-reorder, per-transfer and global bandwidth caps,
  and a configurable number of transfers running at once.
- Real resume-by-offset for an interrupted SFTP/FTP transfer, instead of
  starting over from scratch.
- Quick Look previews (text with syntax highlighting, images, PDFs) with
  inline editing and re-upload, plus "open in an external editor"
  (your system default, or a configured one) with automatic re-upload on
  save.
- A permissions (chmod) dialog with a checkbox grid, an octal field, an
  optional recursive apply, and owner/group display.
- Intelligent directory sync with a diff preview before applying it.
- A command palette (Ctrl+K) with fuzzy search over actions and saved
  connections, multiple connection tabs, and session restore after a
  restart.

**Customization & sync**
- A German/English interface, defaulting to the Windows system language
  and switchable under Settings → Appearance.
- Dark and light themes, six accent colors, and a "reduce motion" toggle.
- Optional encrypted sync of your sites and a handful of settings through
  any server you're already connected to (no separate account or
  backend), or as a local password-encrypted export/import file.
- Portable mode: keeps data next to the app instead of in your user
  profile, so it runs from a USB stick.

**Updates & reliability**
- An in-app updater (GitHub Releases-backed, signed builds) with
  Markdown-formatted release notes, a "What's new" dialog after an
  update, a "skip this version" option, and a Stable/Beta channel.
- Rotating log files plus a one-click "Report a problem" export (zipped
  logs + sanitized system info, no passwords or hosts) for bug reports.
- A global error boundary (a "Reload" action instead of a blank screen)
  and automated tests (Vitest for the frontend, Rust unit tests for the
  transfer engine) running in CI on every change.

## Language / Sprache

The interface is available in German and English. It follows the Windows
system language by default; change it any time under **Settings →
Appearance → Language** (**Einstellungen → Darstellung → Sprache**). Only
the core chrome and settings are fully translated so far — see
[CHANGELOG.md](CHANGELOG.md) for the current state.

## Stack, and why

| Layer | Choice | Why |
|---|---|---|
| Shell | **Tauri v2** | A native Rust process + the OS's own WebView2 on Windows gives a small installer, low idle RAM, and native OS integration (file dialogs, drag & drop, credential store), while the UI is a normal, fast-iterating web app. |
| Backend | **Rust** | Memory-safe systems language, first-class async (Tokio), and a mature crypto/SSH ecosystem — a good fit for a network-heavy, security-sensitive client. |
| SFTP/SCP/Terminal | `russh` + `russh-sftp` | Pure-Rust SSH implementation (no OpenSSL/libssh2 linking headaches when cross-building for Windows), actively maintained, async-native; the same session also opens the interactive terminal's shell channel. |
| FTP/FTPS | `suppaftp` + `rustls` | Async, Tokio-native FTP client with explicit/implicit FTPS over rustls (no OpenSSL dependency either). |
| Secrets | AES-256-GCM, key from OS keyring (**DPAPI** on Windows) or **Argon2id** master password | DPAPI-backed by default so there's nothing to remember, with a master-password mode as an alternative; the same scheme encrypts the optional cloud/local sync export. |
| Frontend | **React 19 + TypeScript + Tailwind v4 + Framer Motion** | Modern, animated UI with a short iteration loop; Tailwind v4's CSS-first theming keeps the design system in one place; Framer Motion gives cheap, GPU-accelerated transitions that stay snappy. |
| Terminal UI | `@xterm/xterm` | The same terminal emulator VS Code and Hyper use, for the integrated SSH terminal tab. |
| Lists | `@tanstack/react-virtual` | Directories with thousands of entries stay smooth — only visible rows are rendered. |
| State | Zustand | Minimal boilerplate, easy to reason about for a handful of largely-independent, persisted stores (sites, transfers, settings, ...). |
| i18n | `i18next` + `react-i18next` | Standard, well-supported React i18n with lazy language switching and a clean JSON resource format per locale. |
| Installer | **Tauri bundler** (NSIS + MSI) via GitHub Actions on `windows-latest` | Produces both a `.exe` (NSIS) and `.msi` in one build; building on an actual Windows runner sidesteps cross-compilation pain. |

## Architecture

```
TRM-Connect/
├── src/                          React/TS frontend
│   ├── components/
│   │   ├── browser/              Dual-pane file browser (list, breadcrumbs, chmod, Quick Look…)
│   │   ├── sitemanager/           Site Manager + Quick Connect forms
│   │   ├── transfers/             Transfer queue panel + history
│   │   ├── terminal/             Integrated SSH terminal (xterm.js)
│   │   ├── quickaccess/          Quick Access bar
│   │   ├── settings/              Settings sections (Appearance, SSH keys, Import & export, Updates, …)
│   │   ├── layout/                Title bar, top bar, splash, command palette, What's new
│   │   └── ui/                   Button, Modal, ContextMenu, Select, form fields
│   ├── hooks/usePane.ts          Shared local/remote directory-browsing state machine
│   ├── i18n/                     i18next setup + de/en resource files
│   ├── store/                    Zustand stores: sites, transfers, settings, updates, …
│   └── lib/                      Typed Tauri command wrappers, formatting, markdown, types
│
└── src-tauri/                    Rust backend
    ├── src/                      Tauri command layer + app state (thin)
    │   ├── commands/              sites.rs, browse.rs, transfer.rs, terminal.rs, ssh_keys.rs,
    │   │                          site_import.rs, config_export.rs, beta_update.rs, …
    │   └── state.rs               AppState: site store, active connections, transfer engine
    └── crates/trm-core/           Protocol-agnostic engine (no Tauri/GUI dependency)
        └── src/
            ├── model/             SiteProfile, DirEntry, TransferTask, …
            ├── crypto/            AES-256-GCM secret encryption (keyring or master password)
            ├── storage/           Encrypted-at-rest Site Manager persistence
            ├── ssh_keys.rs        Ed25519 generation, OpenSSH/PuTTY import
            ├── protocol/          `FileTransferClient` trait + sftp.rs, scp.rs, ftp.rs, ssh_session.rs
            ├── transfer/          Background queue: pause/resume/cancel, configurable parallelism
            └── local.rs           Local filesystem pane operations
```

`trm-core` deliberately has **no dependency on Tauri or any GUI toolkit** —
every protocol client, the crypto/storage layer and the transfer engine are
plain, testable Rust. `cargo test -p trm-core` and `cargo test -p app` run
unit tests covering crypto round-trips, encrypted-storage persistence,
local filesystem/symlink handling, sync diffing, and config-import parsing.
The `src-tauri` crate is a thin adapter that turns `trm-core`'s API into
`#[tauri::command]`s and forwards transfer/terminal events as window
events.

## Code signing

The installer is unsigned by default — Windows SmartScreen will warn on
first run. To sign it later:

1. Buy or obtain a code signing certificate (an EV certificate on a
   hardware token avoids most SmartScreen reputation issues; a standard
   OV certificate also works but takes longer to build reputation).
2. Export it as a base64-encoded `.pfx` and store it as a GitHub Actions
   secret (`WINDOWS_CERTIFICATE`, plus `WINDOWS_CERTIFICATE_PASSWORD`).
3. Uncomment the "Import code signing certificate" step in
   `.github/workflows/build-windows.yml` and set
   `tauri.conf.json → bundle.windows.certificateThumbprint` (or use
   `signCommand` for a cloud HSM / `signtool`-compatible signing service).
4. Tauri's bundler invokes `signtool` (or your custom `signCommand`)
   automatically once a thumbprint/command is configured — no other code
   changes needed.

## Releasing & Updates

Every 1.2.0+ install updates through the **seamless switch**
(`src-tauri/src/updater_v2`): it checks
`https://github.com/derdasmax/TRM-Connect/releases/latest/download/update-v2.json`
(Stable) or the floating `latest-beta` release's `update-v2-beta.json`
(Beta), downloads the signed, hashed raw exe straight from that manifest's
`packages[0]`, and renames it into place next to the running process — no
installer window, no `relaunch()`. A pre-1.2.0 install still has only the
old `tauri-plugin-updater` path, so it reads the older
`latest.json`/`latest-beta.json` feed one last time to catch up to 1.2.0;
both feeds are published on every release for exactly this reason (see
`updater_v2/mod.rs`'s own doc comment). Every build (both feeds) is signed
with the same Ed25519 keypair (`tauri signer generate`); the public half is
already in `tauri.conf.json` (`plugins.updater.pubkey`), and the private
half must exist only as the GitHub Actions secrets
`TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` —
never commit it to the repository.

The seamless switch has not been tested on a real Windows machine — this
project's CI and dev sandbox both run on Windows runners/Linux
respectively without a human driving the UI, so the actual rename-while-
running swap, the named-pipe handover to the new process, and the
crash-loop guardian's rollback have only ever run under `cargo test`'s
pure-logic unit tests, never end-to-end. Test a real update on a real
Windows machine before relying on this for anyone else's install.

To ship a release:

1. Add a section for the new version to the top of
   [CHANGELOG.md](CHANGELOG.md) (English, then the German translation
   under the same `## [X.Y.Z] - date` heading, further down in the file) —
   the release workflow lifts this section into the GitHub Release body
   and the in-app "What's new" dialog.
2. Bump the version in `package.json`, `package-lock.json`,
   `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and
   `src-tauri/tauri.conf.json` (all of them — nothing cross-checks them).
   A version containing a hyphen (e.g. `1.1.0-beta.1`) is treated as a
   Beta/pre-release build.
3. Either push a matching `vX.Y.Z` tag (`git tag v1.0.0 && git push origin
   v1.0.0`), **or** on GitHub open Actions → "Build Windows installer" →
   "Run workflow", tick *Publish a GitHub Release* and run it — the tag is
   then created from the version in `tauri.conf.json`.
4. `.github/workflows/build-windows.yml`'s `release` job builds, signs,
   and publishes a **non-draft** GitHub Release with the NSIS/MSI
   installers, `latest.json`, this version's CHANGELOG section, and the
   seamless switch's own `update-v2.json` (+ `.sig`) with the raw signed
   exe attached — a draft release never shows up as "latest", so the
   updater would never find it. A Beta version is additionally published,
   marked `prerelease`, to the floating `latest-beta` release, along with
   its own `update-v2-beta.json`.
5. Already-installed copies pick it up next time they check (on startup if
   "Check for updates automatically" is on in Settings, or via Settings →
   Updates → "Check for updates" / the Command Palette).

## Development

```bash
npm install
npm run dev           # Vite dev server
npm run tauri dev      # full app (requires Rust + platform WebView deps)
npm run build          # frontend only: tsc + vite build
npm run lint            # oxlint
npm run test            # Vitest (stores, lib functions)
cargo test --workspace --manifest-path src-tauri/Cargo.toml   # Rust unit tests
```

Building the actual Windows installer requires either a Windows machine
(`npm run tauri build`) or the `build-windows.yml` GitHub Actions workflow,
which also runs on every push/PR to lint, test, and build (without
publishing) so a broken change never reaches `main`.

## License

[MIT](LICENSE) © TRM-Connect contributors
