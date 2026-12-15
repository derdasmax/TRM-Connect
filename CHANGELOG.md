# Changelog

All notable changes to TRM-Connect are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project uses [Semantic Versioning](https://semver.org/). Every
version below is given in English first and then in German (Deutsch).

There is no v0.1 in this project's history - v0.2.0 is the first version
that was ever actually released, and its entry below covers everything
built before that point.

## [1.0.2] - 2026-12-15

### Added
- Legal pages (Settings -> Legal): Imprint, Privacy Policy, Terms of
  Use & Disclaimer, Licenses (with the full generated list of every
  npm and Cargo dependency), Trademark Notice, and a new SECURITY.md -
  in German and English, with a de/en toggle.

### Fixed
- The OS keyring (Windows Credential Manager) was never actually used:
  without the right crate features, `keyring` silently fell back to an
  in-memory mock store, so every app restart got a brand-new vault key
  and every saved password became permanently undecryptable on the
  very next launch. Enabled the real per-OS backends, added a
  self-test, a key-file fallback (DPAPI-protected on Windows) for when
  the keyring itself is unavailable, and a one-time cleanup that clears
  (instead of endlessly re-failing on) any already-undecryptable saved
  secret.

## [1.0.1] - 2026-12-01

### Fixed
- Connecting to a saved site whose stored password (or key passphrase)
  could no longer be decrypted - e.g. after the OS keychain was reset, or
  the vault was copied to a different machine - used to fail every time
  with no way out short of manually re-entering it in Site Manager. It
  now prompts to re-enter the password right there, connects with it
  immediately, and re-saves it so the same site won't hit this again.

## [1.0.0] - 2026-12-01

### Added
- A CHANGELOG (this file, in Keep a Changelog format, English and
  German); the release workflow now lifts the current version's own
  section into the GitHub Release body, `latest.json`, and the in-app
  "What's new" dialog, instead of a generic placeholder.
- Settings → Updates renders release notes as formatted Markdown
  (headings, lists, links) instead of raw text, alongside the release's
  publish date and download size; a "What's new in x.y.z" dialog shows
  once after an in-app update's first start.
- "Skip this version" on an available update, and a Stable/Beta update
  channel (Beta also checks a separate pre-release feed).
- A configurable number of transfers running at once (Settings →
  Transfers, default 3), so many small files move in parallel instead of
  strictly one at a time.
- Every icon-only button now has a proper screen-reader label; fixed a
  light-mode contrast gap in the accent-tinted "info" banner style.
- The Windows installer now shows a license page and new header/sidebar
  images; confirmed it's already bilingual (English/German).
- SSH key management: generate ed25519 keys, import OpenSSH and PuTTY
  (`.ppk`) keys, pick a saved key per site, and manage them under
  Settings → SSH keys.
- Open a remote file in an external editor (the system default program,
  or a configured one) and have it re-upload automatically on save.
- A recursive option, plus owner/group display, in the permissions
  (`chmod`) dialog.
- An integrated SSH terminal (xterm.js) over the same SSH session as an
  SFTP/SCP connection, with "Open terminal here" to jump to the current
  remote directory.
- Importing sites from WinSCP, FileZilla and PuTTY's own exported config
  files, and exporting/importing TRM-Connect's own sites and settings as
  a single password-encrypted file.
- A German translation of the app, with the Windows system language as
  the default and a switch under Settings → Appearance; Quick Access's
  built-in folder names follow the chosen language.
- Real resume-by-offset for an interrupted SFTP/FTP transfer, instead of
  restarting it from scratch.
- Always-on rotating log files, plus a "Report a problem" export
  (Settings → Storage) that zips them with basic system info.
- A global error boundary with a "Reload" action instead of a blank
  white screen on an unexpected crash.
- Automated tests: Vitest for the Zustand stores and `lib` functions,
  Rust unit tests for `trm-core`'s path logic, sync diff and symlink
  handling - both now run in CI.
- Drag a file (or a multi-selection) from either pane and drop it onto
  the other to upload/download it, the same way dragging in from
  Windows Explorer already worked - implemented with pointer events
  rather than HTML5 drag-and-drop, since Tauri's native-file-drop
  support disables the webview's own HTML5 drag API.

### Fixed
- A directory symlink was shown (and opened) as a plain folder, losing
  its distinct icon and link target; symlinks are now detected and
  resolved correctly on both the local and remote side.
- Several error messages for real failure cases (Windows/POSIX OS error
  codes, a file locked by another process, a path over 260 characters)
  are now translated into a plain-language explanation instead of the
  raw underlying error text.

## [0.3.0] - 2026-11-30

### Added
- A configurable Quick Access bar (Desktop, Downloads, Documents,
  custom folders and remote sites), with a choice of position
  (top, titlebar, sidebar or per-pane) and icon-only or labeled display.

### Changed
- Softened several corners and shadows from the initial Fluent/Mica
  redesign for a calmer, less busy look.

### Fixed
- The update dialog's "Details" disclosure appeared even when there was
  no release to show details for.

## [0.2.1] - 2026-11-30

### Fixed
- Window dragging by the custom titlebar didn't work on Windows/WebView2.
- Several update-check errors, and the titlebar not dragging correctly
  in some window states.

### Added
- A new Fluent-style app logo.

## [0.2.0] - 2026-11-26

The first released version: a complete SFTP/SCP/FTP/FTPS client built
from scratch, replacing the initial `0.0.0` scaffold.

### Added
- The core app: a Tauri 2 + React 19 shell around the `trm-core` Rust
  engine, with SFTP, SCP, FTP and FTPS support.
- A dual-pane file browser, Site Manager and transfer queue.
- A Windows installer (NSIS) and its GitHub Actions build workflow.
- Rubber-band/marquee multi-selection in the file list.
- A consistent, color-coded file-type icon system.
- An animated splash screen that runs in parallel with app startup.
- Quick Look previews (with inline editing and re-upload), conflict
  resolution, drag-to-reorder transfer queue, per-transfer bandwidth
  throttling, post-transfer checksum verification, undo/redo, session
  restore on relaunch, and friendlier error messages.
- Multiple connection tabs.
- A command palette (Ctrl+K) with fuzzy search over actions and saved
  connections.
- A searchable transfer history.
- A live speed sparkline on running transfers.
- Selectable accent colors.
- A connection health check (ping/latency) in the Site Manager.
- Automatic reconnect with a visual indicator after a dropped connection.
- An animated preview while dragging files into the app.
- Contextual toast notifications for transfers and disconnects.
- Global search over saved connections and recently visited remote paths.
- Full keyboard operability for file browsing and dialogs.
- An optional portable mode (keeps data next to the app instead of the
  user profile).
- Syntax highlighting and preview support for any text file format.
- Intelligent directory sync with a diff preview before applying it.
- Optional encrypted sync of connections and settings through any
  connected server (no separate account or backend).
- A first-run onboarding tour.
- The Windows 11 Fluent/Mica visual redesign and a GitHub Releases-based
  auto-updater.

### Fixed
- Editing a saved password without changing it could corrupt the stored
  credential.
- Deleting a remote folder failed silently when it wasn't empty.

---

# Änderungsprotokoll

Alle wesentlichen Änderungen an TRM-Connect werden in dieser Datei
dokumentiert.

Das Format folgt [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
und dieses Projekt verwendet [Semantic Versioning](https://semver.org/).
Jede Version oben ist zuerst auf Englisch und dann auf Deutsch angegeben.

In der Geschichte dieses Projekts gibt es keine v0.1 - v0.2.0 ist die
erste tatsächlich veröffentlichte Version; ihr Eintrag oben umfasst
alles, was bis zu diesem Zeitpunkt gebaut wurde.

## [1.0.2] - 2026-12-15

### Neu
- Rechtliche Seiten (Einstellungen → Rechtliches): Impressum,
  Datenschutzerklärung, Nutzungsbedingungen & Haftungsausschluss,
  Lizenzen (mit vollständiger, automatisch generierter Liste jeder
  npm- und Cargo-Abhängigkeit), Markenhinweise sowie eine neue
  SECURITY.md - auf Deutsch und Englisch, mit DE/EN-Umschalter.

### Behoben
- Der Betriebssystem-Schlüsselbund (Windows-Anmeldeinformationsverwaltung)
  wurde nie tatsächlich genutzt: Ohne die richtigen Crate-Features fiel
  `keyring` stillschweigend auf einen reinen Arbeitsspeicher-Mockspeicher
  zurück, sodass jeder Neustart der App einen brandneuen Vault-Schlüssel
  erhielt und jedes gespeicherte Passwort beim nächsten Start dauerhaft
  nicht mehr entschlüsselbar war. Die echten betriebssystemspezifischen
  Backends wurden aktiviert, ein Selbsttest sowie ein Fallback auf eine
  Schlüsseldatei (unter Windows DPAPI-geschützt) für den Fall eines
  nicht verfügbaren Schlüsselbunds hinzugefügt, und eine einmalige
  Bereinigung eingebaut, die ein bereits nicht mehr entschlüsselbares
  gespeichertes Passwort löscht statt endlos erneut daran zu scheitern.

## [1.0.1] - 2026-12-01

### Behoben
- Das Verbinden mit einem gespeicherten Server, dessen gespeichertes
  Passwort (oder Schlüssel-Passphrase) nicht mehr entschlüsselt werden
  konnte - z. B. nach einem Zurücksetzen des Betriebssystem-Schlüsselbunds
  oder beim Kopieren der Vault auf einen anderen Rechner - schlug bisher
  jedes Mal fehl, ohne Ausweg außer der manuellen Neueingabe im Site
  Manager. Jetzt wird direkt zur erneuten Eingabe des Passworts
  aufgefordert, sofort damit verbunden und es automatisch neu
  gespeichert, sodass dieser Server nicht wieder darauf stößt.

## [1.0.0] - 2026-12-01

### Neu
- Ein Änderungsprotokoll (diese Datei, im Keep-a-Changelog-Format,
  Deutsch und Englisch); der Release-Workflow übernimmt jetzt den
  Abschnitt der aktuellen Version direkt in den GitHub-Release-Text, in
  `latest.json` und in den „Neu in Version x.y.z"-Dialog, statt eines
  allgemeinen Platzhaltertexts.
- Einstellungen → Updates zeigt Release-Notes als formatiertes Markdown
  (Überschriften, Listen, Links) statt als reinen Text an, zusammen mit
  Veröffentlichungsdatum und Downloadgröße; ein „Neu in Version x.y.z"-
  Dialog erscheint einmalig nach dem ersten Start nach einem Update.
- „Diese Version überspringen" bei einem verfügbaren Update, sowie ein
  Update-Kanal Stabil/Beta (Beta prüft zusätzlich einen separaten
  Vorab-Release-Feed).
- Eine einstellbare Anzahl gleichzeitig laufender Transfers
  (Einstellungen → Übertragungen, Standard 3), sodass viele kleine
  Dateien parallel statt streng nacheinander übertragen werden.
- Jeder reine Symbol-Button hat jetzt ein richtiges Screenreader-Label;
  eine zu geringe Kontrastlücke im hellen Design der akzentfarbenen
  „Info"-Banner wurde behoben.
- Der Windows-Installer zeigt jetzt eine Lizenzseite sowie neue Kopf-/
  Seitenleistenbilder; bestätigt, dass er bereits zweisprachig
  (Englisch/Deutsch) ist.
- SSH-Schlüsselverwaltung: ed25519-Schlüssel erzeugen, OpenSSH- und
  PuTTY-Schlüssel (`.ppk`) importieren, pro Site einen gespeicherten
  Schlüssel auswählen und alle unter Einstellungen → SSH-Schlüssel
  verwalten.
- Eine Remote-Datei im externen Editor öffnen (Standardprogramm oder ein
  frei gewählter) und beim Speichern automatisch hochladen lassen.
- Eine rekursive Option sowie Besitzer-/Gruppenanzeige im
  Rechte-Dialog (chmod).
- Ein integriertes SSH-Terminal (xterm.js) über dieselbe SSH-Sitzung wie
  eine SFTP/SCP-Verbindung, mit „Terminal hier öffnen", das in den
  aktuellen Remote-Ordner springt.
- Sites aus den exportierten Konfigurationsdateien von WinSCP, FileZilla
  und PuTTY importieren, sowie die eigenen Sites und Einstellungen von
  TRM-Connect als eine einzelne, passwortverschlüsselte Datei
  exportieren/importieren.
- Eine deutsche Übersetzung der App, standardmäßig anhand der
  Windows-Systemsprache und umschaltbar unter Einstellungen →
  Darstellung; die Standardordner-Namen im Schnellzugriff folgen der
  gewählten Sprache.
- Echtes Fortsetzen (Resume per Offset) eines unterbrochenen
  SFTP/FTP-Transfers, statt ihn neu zu starten.
- Durchgehend aktive, rotierende Log-Dateien sowie ein Export „Problem
  melden" (Einstellungen → Speicher), der sie mit grundlegenden
  Systeminfos als ZIP bündelt.
- Eine globale Fehlergrenze mit einer „Neu laden"-Aktion statt eines
  weißen Bildschirms bei einem unerwarteten Absturz.
- Automatisierte Tests: Vitest für die Zustand-Stores und
  lib-Funktionen, Rust-Unit-Tests für die Pfadlogik, den Sync-Diff und
  die Symlink-Behandlung von `trm-core` - beide laufen jetzt in der CI.
- Eine Datei (oder eine Mehrfachauswahl) aus einem Fenster in das andere
  ziehen und dort ablegen, um sie hoch- bzw. herunterzuladen - genau wie
  es für das Ziehen aus dem Windows Explorer bereits funktionierte;
  umgesetzt mit Zeigerereignissen statt mit HTML5-Drag-and-Drop, da
  Tauris native Dateiablage-Unterstützung die eigene HTML5-Drag-API der
  Webview deaktiviert.

### Behoben
- Ein Ordner-Symlink wurde wie ein gewöhnlicher Ordner angezeigt (und
  geöffnet) und verlor dabei sein eigenes Symbol und sein Linkziel;
  Symlinks werden jetzt sowohl lokal als auch remote korrekt erkannt und
  aufgelöst.
- Mehrere Fehlermeldungen für echte Fehlerfälle (Windows-/POSIX-Fehlercodes,
  eine von einem anderen Prozess gesperrte Datei, ein Pfad über 260
  Zeichen) werden jetzt in eine verständliche Erklärung übersetzt, statt
  den rohen Systemfehlertext anzuzeigen.

## [0.3.0] - 2026-11-30

### Neu
- Ein konfigurierbarer Schnellzugriff (Desktop, Downloads, Dokumente,
  eigene Ordner und Remote-Sites), mit wählbarer Position (oben,
  Titelleiste, Seitenleiste oder pro Fensterbereich) und Anzeige mit
  oder ohne Beschriftung.

### Verbessert
- Mehrere Ecken und Schatten des anfänglichen Fluent/Mica-Redesigns
  abgemildert, für eine ruhigere, weniger unruhige Optik.

### Behoben
- Die „Details"-Ausklappliste im Update-Dialog erschien auch dann, wenn
  es gar kein Release gab, zu dem Details angezeigt werden konnten.

## [0.2.1] - 2026-11-30

### Behoben
- Das Verschieben des Fensters per eigener Titelleiste funktionierte auf
  Windows/WebView2 nicht.
- Mehrere Fehler bei der Update-Prüfung sowie fehlerhaftes Verschieben
  der Titelleiste in manchen Fensterzuständen.

### Neu
- Ein neues Logo im Fluent-Stil.

## [0.2.0] - 2026-11-26

Die erste veröffentlichte Version: ein von Grund auf neu gebauter
SFTP/SCP/FTP/FTPS-Client, der das anfängliche `0.0.0`-Gerüst ersetzt.

### Neu
- Die Kern-App: eine Tauri-2-+-React-19-Hülle um die Rust-Engine
  `trm-core`, mit Unterstützung für SFTP, SCP, FTP und FTPS.
- Ein zweigeteilter Datei-Browser, der Site Manager und die
  Transfer-Warteschlange.
- Ein Windows-Installer (NSIS) und der zugehörige
  GitHub-Actions-Build-Workflow.
- Mehrfachauswahl per Gummiband (Marquee) in der Dateiliste.
- Ein einheitliches, farblich codiertes Icon-System für Dateitypen.
- Ein animierter Splash-Screen, der parallel zum App-Start läuft.
- Quick-Look-Vorschauen (mit Inline-Bearbeitung und erneutem Hochladen),
  Konfliktauflösung, Transfer-Warteschlange mit Drag-Umsortierung,
  Bandbreitenbegrenzung pro Transfer, Prüfsummenverifikation nach dem
  Transfer, Rückgängig/Wiederholen, Sitzungswiederherstellung nach einem
  Neustart und verständlichere Fehlermeldungen.
- Mehrere Verbindungs-Tabs.
- Eine Befehlspalette (Strg+K) mit Fuzzy-Suche über Aktionen und
  gespeicherte Verbindungen.
- Eine durchsuchbare Transfer-Historie.
- Ein Live-Geschwindigkeits-Sparkline für laufende Transfers.
- Wählbare Akzentfarben.
- Eine Verbindungs-Gesundheitsprüfung (Ping/Latenz) im Site Manager.
- Automatisches Wiederverbinden mit visueller Anzeige nach einem
  Verbindungsabbruch.
- Eine animierte Vorschau beim Ziehen von Dateien in die App.
- Kontextbezogene Toast-Benachrichtigungen für Transfers und Trennungen.
- Globale Suche über gespeicherte Verbindungen und zuletzt besuchte
  Remote-Pfade.
- Vollständige Tastaturbedienbarkeit für Dateibrowser und Dialoge.
- Ein optionaler portabler Modus (hält Daten neben der App statt im
  Benutzerprofil).
- Syntaxhervorhebung und Vorschau für beliebige Textdateiformate.
- Intelligenter Verzeichnisabgleich mit Diff-Vorschau vor der Anwendung.
- Optionale verschlüsselte Synchronisation von Verbindungen und
  Einstellungen über jeden verbundenen Server (ohne eigenes Konto oder
  Backend).
- Eine Willkommens-Tour beim ersten Start.
- Das Windows-11-Fluent/Mica-Redesign und ein auf GitHub Releases
  basierender Auto-Updater.

### Behoben
- Das Bearbeiten eines gespeicherten Passworts ohne tatsächliche
  Änderung konnte die gespeicherten Zugangsdaten beschädigen.
- Das Löschen eines Remote-Ordners schlug bei nicht leeren Ordnern
  stillschweigend fehl.
