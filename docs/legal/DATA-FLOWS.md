# TRM-Connect: Data flows (basis for the legal texts)

This file is the factual basis every legal text in `docs/legal/` and the
in-app "Legal" section is built from. It must never claim more or less
than what the code actually does - if a legal text and this file
disagree, this file (and the code it describes) wins and the text must be
corrected. Last reviewed against commit history up to and including the
v1.0.x release line; re-check this file whenever a new data flow is added.

## Summary

TRM-Connect is a local Windows desktop application (Tauri 2 + a Rust
backend). It has **no backend server of its own**, **no user accounts**,
and performs **no tracking, telemetry, or analytics of any kind** - a
targeted search of the codebase for any analytics/telemetry/tracking SDK
(Sentry, Mixpanel, Amplitude, PostHog, Google Analytics, Segment, Datadog,
or anything similar) found nothing, and none is used. Almost all data the
app touches is the user's own site profiles, credentials and files, kept
on their own machine, and the only network connections it makes are (a)
to servers the user explicitly enters themselves, and (b) to GitHub to
check for app updates.

## 1. Local storage (on the user's own machine, never transmitted anywhere
   except as described in sections 2-4 below)

| What | Where | Format / protection |
|---|---|---|
| Saved site profiles (host, port, username, protocol, remote directory, color/notes, etc.) | `%APPDATA%\TRM-Connect\sites.json` (or, in Portable mode, a `TRM-Connect-data` folder next to the executable) | Plain JSON, except the password/passphrase field below |
| Saved site **passwords / private-key passphrases** | Inside the same `sites.json`, as a field on the site profile | AES-256-GCM encrypted at rest. The encryption key itself is a random, per-install key held in the Windows Credential Manager (DPAPI) - or, if that's unavailable, in a key file in the app's data folder, itself DPAPI-protected on Windows (`src-tauri/crates/trm-core/src/crypto/mod.rs`). In Portable mode the key is a plain file next to the data folder instead, by design, so the whole folder stays portable - documented in-app as a weaker tradeoff. |
| Generated/imported SSH private keys | `%APPDATA%\TRM-Connect\ssh_keys\` | Standard OpenSSH/PuTTY key file format, with the key's own optional passphrase (not re-encrypted by the app) |
| App settings (theme, language, accent color, Quick Access pins, bandwidth limits, update channel, "Reduce animations", portable mode marker, etc.) | Browser `localStorage` inside the app's own WebView, several separate keys (see `src/store/use*Store.ts`, all using Zustand's `persist` middleware) | Plain JSON, no secrets stored here |
| Transfer history (which files were uploaded/downloaded/when/result) | `localStorage` (`useTransferHistoryStore`) | Plain JSON, paths and filenames only - no credentials |
| Recently visited remote paths, last session (open tabs, last site/path) | `localStorage` (`useRecentPathsStore`, `useSessionStore`) | Plain JSON |
| Onboarding/"What's new" seen-state | `localStorage` (`useOnboardingStore`, `useWhatsNewStore`) | Plain JSON |
| Application log files | `%APPDATA%\TRM-Connect\logs\` (rotating, 5 files x 5 MB via `tauri-plugin-log`) | Plain text. `trm-core` never logs profile fields (host/user/password), so these never end up in the log by construction. |

None of the above ever leaves the user's machine on its own. It leaves only
if the user explicitly triggers one of the actions below.

## 2. Connections to the user's own servers

The app's core purpose: SFTP, SCP, FTP or FTPS connections to hosts the
user themselves enters in Site Manager / Quick Connect. These are the
user's own infrastructure (or third-party hosting they control), not
TRM-Connect's. The app sends whatever the chosen protocol and the user's
own actions require (credentials to authenticate, file data to
upload/download/list/delete, and - for the optional SSH terminal/remote
search/server-dashboard features - shell commands the user runs) and
nothing else. No separate "phone home" request is ever made to these
hosts beyond what the protocol itself needs.

## 3. Update checks (GitHub)

- On startup (if "Automatically check for updates" is on) and whenever the
  user opens Settings -> Updates and checks manually, the app asks the
  Tauri updater plugin to fetch a small JSON manifest:
  `https://github.com/derdasmax/TRM-Connect/releases/latest/download/latest.json`
  (Stable channel) or a fixed `latest-beta.json` asset URL (Beta channel,
  `src-tauri/src/commands/beta_update.rs`).
- If an update is available and the user chooses to install it, the
  installer executable itself is downloaded from the same GitHub Releases
  host.
- This is a plain HTTPS GET to GitHub's servers. Like any HTTPS request,
  it necessarily exposes the user's IP address and HTTP User-Agent to
  GitHub, Inc. (a US company) as the network/server operator - the app
  does not add any further identifying information (no account, no
  device ID, no analytics payload). This is the one and only flow where
  a third party outside the user's own infrastructure is involved.
- Turning off "Automatically check for updates" (Settings -> Updates)
  stops the automatic check; a manual check still makes the same request
  only when the user explicitly clicks "Check for updates".

## 4. Cloud Sync (opt-in, via the user's own server)

- Settings -> a dedicated "Cloud Sync" dialog lets the user optionally
  sync their saved sites and a handful of settings by writing an
  encrypted file to a server they are already connected to (SFTP/FTP/
  FTPS/SCP) - there is no separate TRM-Connect cloud service.
- The payload (site profiles plus a small settings subset) is encrypted
  client-side (AES-256-GCM, key derived via Argon2id from a passphrase
  the user chooses) before it is ever written to that server -
  `src-tauri/src/commands/cloud_sync.rs`. The server only ever stores
  ciphertext; without the passphrase (never itself transmitted or stored
  anywhere) the file is meaningless, including to the server's own
  operator.
- This feature is entirely opt-in: it only runs when the user opens the
  Cloud Sync dialog and explicitly pushes or pulls.

## 5. Config export/import (manual, local file)

- Settings -> Import/Export lets the user export their sites and
  settings as a single, passphrase-encrypted file (same AES-256-GCM +
  Argon2id scheme as Cloud Sync, `src-tauri/src/commands/config_export.rs`)
  to a location they choose on disk, or import one back in. This never
  touches the network on its own - it's a local file the user then moves
  around themselves (e.g. onto a USB stick, or their own cloud storage).
- Importing from WinSCP, FileZilla or PuTTY reads an existing exported
  file from those tools, entirely locally (`src-tauri/src/commands/site_import.rs`).

## 6. "Report a problem" (manual diagnostics export)

- Settings -> Storage -> "Report a problem" zips the current rotating log
  files plus a small `system-info.json` (app version, OS, CPU
  architecture, WebView2 version, whether Portable mode is on, and a
  timestamp - see `src-tauri/src/commands/diagnostics.rs`) to a location
  the user picks via a save dialog.
- This is never uploaded or sent anywhere by the app itself. It is the
  user's choice entirely what to do with the resulting file (e.g.
  attaching it to a GitHub issue they open themselves).
- The zip never includes site hosts, usernames or passwords - see the
  log-file note in section 1.

## 7. External editor integration (local only)

- "Open in external editor" downloads the chosen remote file to a
  temporary local folder and opens it with the system's default program
  (or one configured in Settings), then re-uploads it on save. This never
  involves any third party beyond the remote server the file came from
  and whatever local program the user's own OS launches.

## Confirmation: no tracking, telemetry or analytics

A deliberate search of both the TypeScript/React frontend and the Rust
backend (`grep` across `src/` and `src-tauri/`) for analytics, telemetry,
crash-reporting or tracking SDKs and patterns found none. The app does not
call out to any analytics, advertising, or tracking service, does not
assign the user or device any persistent identifier for that purpose, and
does not use cookies (it isn't a web page). If this ever changes in a
future version, it must be:
1. reflected in this file first,
2. off by default, and
3. disclosed in the privacy policy before being enabled.
