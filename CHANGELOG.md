# Changelog

All notable changes to TRM-Connect are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project uses [Semantic Versioning](https://semver.org/). Every
version below is given in English first and then in German (Deutsch).

There is no v0.1 in this project's history - v0.2.0 is the first version
that was ever actually released, and its entry below covers everything
built before that point.

## [1.2.0] - 2026-12-29

### Added
- New logo: a dark rounded tile with a white "T" and a blue "R" accent,
  replacing the previous mark everywhere (window icon, titlebar,
  splash screen, About, installer).
- New startup animation: the logo tile draws itself stroke-by-stroke,
  then sharpens into the titlebar's logo as the window reveals - no
  more static splash image.
- A completely new update system with no installer step
  ("the seamless switch", `src-tauri/src/updater_v2`): a verified,
  signed update now swaps itself into place next to the running exe
  and hands the window straight to the new process over a local
  named pipe (window position/size, active tab, open local/remote
  paths) - no installer window, no full relaunch. A write-ahead
  journal repairs an interrupted swap on the next startup; a
  crash-loop guardian ("Zeitmaschine") locks a version that crashes
  twice in a row and automatically rolls back to the last
  confirmed-good one. Settings → Updates gained a "Zeitmaschine"
  section to switch back to either of the last two good versions by
  hand, and a one-click option to move a pre-1.2.0 "for all users"
  install out of Program Files (no more admin prompt on every
  update). A pre-1.2.0 install still gets this version through the
  old installer-based updater one last time, as before.

### Scope notes
- Delta/patch updates were not built this pass - every update
  downloads the full executable. The manifest format already has a
  place for them (`PackageKind::Delta`) so this can be added later
  without another format change.
- On handover, only the active tab's site/folder and the window's
  position/size/maximized state carry over (seeded into the
  existing "Reconnect to...?" banner, not auto-reconnected - a
  deliberate choice to keep the user in control of resuming a
  session). Other open tabs, scroll position, and file selection do
  not yet carry over.
- **The self-swap/handover/crash-guardian mechanism has not been
  tested on a real Windows machine.** It was built and unit-tested
  in a Linux sandbox with no Windows host available; its Windows-only
  code paths compile and its pure logic is covered by unit tests, but
  the actual file swap while running, the named-pipe handover, and
  the guardian's rollback have never run end-to-end. Test a real
  update on a real Windows machine before relying on this for
  anyone else's install.

## [1.1.1] - 2026-12-22

### Fixed
- The "Reconnect to...", host-key-trust and connection-error notice
  bars were 54px tall (driven by a 36px button) with mismatched
  top-aligned text/button/X heights and a 24px side margin, 4px wider
  than every other card in the shell. They're now a single-line,
  vertically centered ~40px row on the same 8px grid (`mx-2`) as the
  rest of the shell, with a new `size="sm"` button variant and the
  action button now rendered as a visible filled pill instead of bare
  text.
- A finished upload/download never showed up in the destination pane
  until you clicked "reload" by hand. The pane that matches a
  transfer's destination kind/connection/folder now reloads itself
  automatically once it completes (debounced so a burst of many small
  transfers coalesces into one reload), keeps the current selection
  instead of clearing it, and briefly highlights the new file.
- The delete confirmation always said "This cannot be undone," even
  for a remote delete with the server-side trash on (the default,
  undoable with Ctrl+Z). It now shows accurate, context-aware wording
  (and a neutral "Move to trash" button) when trash applies, keeping
  the red permanent-delete warning only when it's actually permanent;
  initial focus now defaults to "Cancel" instead of the dialog's X.
- Appearance's Light/Dark/System buttons shared one Monitor icon
  (now Sun/Moon/Monitor); the sidebar's Transfers and Updates entries
  shared one Download icon (Transfers now gets its own); Site Manager
  with no saved servers showed its empty state twice.
- A file-drag label showed the literal German string "N Dateien" even
  in English mode; Quick Access's settings section and a few
  remaining Settings/titlebar strings were still hardcoded English
  despite the rest of their component being translated - all now go
  through i18n, with a new test enforcing that `en.json` and `de.json`
  carry the same keys and a script that flags new hardcoded JSX text
  in already-translated components.

## [1.1.0] - 2026-12-16

### Added
- A Discord-style titlebar (logo, clickable version badge, back/forward
  pane navigation, a centered "Search or connect... Ctrl+K" button, an
  update pill with a download progress ring, a transfer-count
  indicator) and a TRM-Craft-style collapsible navigation sidebar
  (Explorer/Sites/Transfers/Sync/Terminal/SSH-Keys/Updates/Settings,
  Ctrl+1..8, a live connections/speed card, failed-transfer and
  update-ready badges).
- The running version is now visible everywhere: on the splash screen
  (with channel and a real loading step), the titlebar badge, and a new
  Settings -> About details card (commit hash, build date, Tauri and
  WebView2 version, portable mode, a "copy info" button).
- A completely overhauled, installer-window-free update flow: installs
  switch from `perMachine` to `currentUser` and from a passive to a
  fully `quiet` NSIS install, so there is never a visible installer
  window again. Updates always download and verify themselves silently
  in the background first; a configurable "Install updates" timing
  (immediately / when no transfer is running / on close / nightly at a
  set time) then decides when to actually apply one, always showing a
  short countdown dialog first (which can defer or skip it, and pauses
  any active transfers cleanly beforehand). A Windows notification
  announces a downloaded update; a bad version that fails to start
  cleanly twice in a row is marked bad and no longer retried
  automatically, with a link to reinstall an older release; an install
  still running `perMachine` gets a one-time notice pointing at a manual
  reinstall to switch to the silent flow.
- A server-side trash for remote deletes (Settings -> Transfers): moves
  a deleted file or folder into a `.trm-trash` folder next to it instead
  of removing it outright, restorable via a "Restore" context-menu
  entry (and undoable with Ctrl+Z), auto-emptied after a configurable
  retention period.
- Command snippets (Settings -> Snippets): reusable shell commands, run
  in the active connection's SSH terminal from the Command Palette, with
  a `{{path}}` placeholder for the remote pane's current directory.
- A native Windows tray icon: left-click toggles the main window, its
  menu offers Open / Check for updates / Pause all / Resume all / Quit.
  Closing the window now hides it to the tray by default instead of
  quitting ("Keep running in the tray when closed", with a one-time
  explanatory notice); a configurable global hotkey (default
  Ctrl+Alt+T) toggles the window from anywhere; "Start with Windows"
  launches it to the tray at login.

### Fixed
- The OS keyring's platform backends were never actually enabled, so
  every saved password quietly became permanently undecryptable after
  any restart (manifesting as a constant "Re-enter password" prompt).
  Enabled the real per-OS backends, added a self-test, a
  DPAPI-protected key-file fallback for when the keyring itself is
  unavailable, and a one-time cleanup for any secret an older install
  already couldn't decrypt.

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

## [1.2.0] - 2026-12-29

### Hinzugefügt
- Neues Logo: eine dunkle, abgerundete Kachel mit einem weißen "T" und
  einem blauen "R"-Akzent, das überall das alte Logo ersetzt
  (Fenstersymbol, Titelleiste, Startbildschirm, Über, Installer).
- Neue Startanimation: Die Logo-Kachel zeichnet sich Strich für Strich
  selbst und schärft sich dann zum Logo der Titelleiste, während sich
  das Fenster zeigt - kein statisches Startbild mehr.
- Ein komplett neues Update-System ohne Installer-Schritt
  ("der nahtlose Wechsel", `src-tauri/src/updater_v2`): Ein geprüftes,
  signiertes Update tauscht sich jetzt selbst neben der laufenden
  .exe aus und übergibt das Fenster direkt an den neuen Prozess über
  eine lokale Named Pipe (Fensterposition/-größe, aktiver Tab, offene
  lokale/entfernte Pfade) - kein Installer-Fenster, kein vollständiger
  Neustart. Ein Write-Ahead-Journal repariert einen unterbrochenen
  Tausch beim nächsten Start; ein Absturzschleifen-Wächter
  ("Zeitmaschine") sperrt eine Version, die zweimal hintereinander
  abstürzt, und setzt automatisch auf die letzte bestätigt gute
  Version zurück. Einstellungen → Updates hat einen neuen
  "Zeitmaschine"-Abschnitt, um von Hand zu einer der letzten zwei
  guten Versionen zurückzuwechseln, sowie eine Ein-Klick-Option, eine
  "für alle Benutzer" installierte Vor-1.2.0-Version aus Program
  Files zu verschieben (keine Admin-Abfrage mehr bei jedem Update).
  Eine Vor-1.2.0-Installation erhält dieses Update noch ein letztes
  Mal über den alten, installerbasierten Updater wie bisher.

### Hinweise zum Umfang
- Delta-/Patch-Updates wurden in diesem Durchgang nicht gebaut - jedes
  Update lädt die vollständige ausführbare Datei herunter. Das
  Manifestformat hat bereits einen Platz dafür (`PackageKind::Delta`),
  sodass das später ohne erneute Formatänderung ergänzt werden kann.
- Beim Wechsel werden nur der aktive Tab (Server/Ordner) sowie
  Position/Größe/Maximiert-Status des Fensters übernommen (eingetragen
  in die bestehende "Verbindung wiederherstellen zu ...?"-Leiste,
  nicht automatisch wiederverbunden - eine bewusste Entscheidung, die
  Kontrolle über das Fortsetzen einer Sitzung beim Benutzer zu
  belassen). Andere offene Tabs, Scroll-Position und Dateiauswahl
  werden noch nicht übernommen.
- **Der Selbsttausch-/Übergabe-/Absturzschleifen-Mechanismus wurde
  nicht auf einem echten Windows-Rechner getestet.** Er wurde in
  einer Linux-Sandbox ohne verfügbaren Windows-Host gebaut und mit
  Unit-Tests versehen; die Windows-spezifischen Codepfade kompilieren
  und die reine Logik ist durch Unit-Tests abgedeckt, aber der
  tatsächliche Dateitausch während des Laufs, die Named-Pipe-Übergabe
  und das Rollback des Wächters liefen nie vollständig durch. Ein
  echtes Update auf einem echten Windows-Rechner testen, bevor man
  sich für die Installation anderer darauf verlässt.

## [1.1.1] - 2026-12-22

### Behoben
- Die Infoleisten "Verbindung wiederherstellen zu ...?", Hostkey-Vertrauen
  und Verbindungsfehler waren 54px hoch (durch einen 36px-Button bedingt),
  mit nicht ausgerichteten, oben verankerten Text-/Button-/X-Höhen und
  einem 24px breiten Seitenrand, 4px breiter als jede andere Karte in
  der Oberfläche. Sie sind jetzt eine einzeilige, vertikal zentrierte
  Zeile mit ca. 40px Höhe im selben 8px-Raster (`mx-2`) wie der Rest der
  Oberfläche, mit einer neuen `size="sm"`-Button-Variante; der
  Aktions-Button wird jetzt als sichtbare, gefüllte Pille statt als
  bloßer Text dargestellt.
- Eine fertige Up-/Download erschien im Ziel-Bereich erst nach
  manuellem Klick auf "Neu laden". Der Bereich, der zu Ziel-Art,
  -Verbindung und -Ordner einer Übertragung passt, lädt sich jetzt nach
  deren Abschluss automatisch neu (mit Entprellung, damit viele kleine
  Übertragungen zu einem einzigen Neuladen zusammengefasst werden),
  behält die aktuelle Auswahl statt sie zu leeren, und hebt die neue
  Datei kurz hervor.
- Der Löschen-Dialog sagte immer "Dies kann nicht rückgängig gemacht
  werden", selbst bei einem entfernten Löschvorgang mit aktiviertem
  serverseitigem Papierkorb (Standard, mit Strg+Z rückgängig machbar).
  Er zeigt jetzt einen passenden, kontextabhängigen Text (und einen
  neutralen Button "In den Papierkorb verschieben"), wenn der
  Papierkorb greift, und behält die rote Warnung für endgültige
  Löschvorgänge; der Fokus liegt jetzt standardmäßig auf "Abbrechen"
  statt auf dem X.
- Die Hell/Dunkel/System-Buttons in der Darstellung teilten sich ein
  Monitor-Symbol (jetzt Sonne/Mond/Monitor); Übertragungen und Updates
  in der Seitenleiste teilten sich ein Download-Symbol (Übertragungen
  hat jetzt ein eigenes); die Serververwaltung ohne gespeicherte Server
  zeigte ihren Leerzustand doppelt.
- Eine Drag-Beschriftung zeigte die wörtliche deutsche Zeichenkette
  "N Dateien" auch im englischen Modus; der Schnellzugriff-Abschnitt
  der Einstellungen sowie einige verbliebene Texte in Einstellungen/
  Titelleiste waren trotz ansonsten übersetzter Komponente noch fest
  auf Englisch - alle laufen jetzt über i18n, mit einem neuen Test, der
  sicherstellt, dass `en.json` und `de.json` dieselben Schlüssel
  enthalten, und einem Skript, das neuen fest codierten JSX-Text in
  bereits übersetzten Komponenten erkennt.

## [1.1.0] - 2026-12-16

### Neu
- Eine Discord-artige Titelleiste (Logo, klickbares Versions-Badge,
  Vor/Zurück-Navigation für den Bereich, ein zentrierter
  "Suchen oder verbinden... Strg+K"-Button, eine Update-Pille mit
  Download-Fortschrittsring, eine Übertragungszähler-Anzeige) und eine
  einklappbare Navigationsleiste im TRM-Craft-Stil (Explorer, Server,
  Übertragungen, Sync, Terminal, SSH-Schlüssel, Updates, Einstellungen,
  Strg+1..8, eine Live-Karte für Verbindungen/Geschwindigkeit sowie
  Badges für fehlgeschlagene Übertragungen und bereite Updates).
- Die laufende Version ist jetzt überall sichtbar: auf dem Splashscreen
  (mit Kanal und echtem Ladeschritt), im Titelleisten-Badge und in einer
  neuen Detailkarte unter Einstellungen → Info (Commit-Hash, Build-Datum,
  Tauri- und WebView2-Version, portabler Modus, ein "Infos kopieren"-Button).
- Ein komplett überarbeiteter Update-Ablauf ganz ohne Installationsfenster:
  Installationen wechseln von `perMachine` zu `currentUser` und von einer
  passiven zu einer vollständig stillen (`quiet`) NSIS-Installation, sodass
  nie wieder ein Installationsfenster erscheint. Updates werden immer
  zuerst still im Hintergrund heruntergeladen und signaturgeprüft; ein
  konfigurierbarer Installationszeitpunkt ("Updates installieren": sofort /
  wenn keine Übertragung läuft / beim Schließen / nachts zu einer festen
  Zeit) entscheidet dann, wann es tatsächlich angewendet wird - stets mit
  einem kurzen Countdown-Dialog davor (der es verschieben oder überspringen
  kann und laufende Übertragungen vorher sauber pausiert). Eine
  Windows-Benachrichtigung meldet ein heruntergeladenes Update; eine
  Version, die zweimal hintereinander nicht sauber startet, wird als
  fehlerhaft markiert und nicht mehr automatisch erneut versucht, mit
  einem Link zur Neuinstallation einer älteren Version; eine noch
  `perMachine` installierte Version erhält einen einmaligen Hinweis auf
  eine manuelle Neuinstallation, um auf den stillen Ablauf umzusteigen.
- Ein serverseitiger Papierkorb für Remote-Löschungen (Einstellungen →
  Übertragungen): verschiebt eine gelöschte Datei oder einen Ordner in
  einen `.trm-trash`-Ordner daneben statt sie sofort zu entfernen,
  wiederherstellbar über einen "Wiederherstellen"-Eintrag im Kontextmenü
  (und rückgängig machbar mit Strg+Z), automatisch geleert nach einer
  konfigurierbaren Aufbewahrungsdauer.
- Befehls-Snippets (Einstellungen → Snippets): wiederverwendbare
  Shell-Befehle, ausgeführt im Terminal der aktiven Verbindung über die
  Befehlspalette, mit einem `{{path}}`-Platzhalter für das aktuelle
  Verzeichnis des Remote-Bereichs.
- Ein natives Windows-Tray-Symbol: Linksklick blendet das Hauptfenster
  ein/aus, das Menü bietet Öffnen / Nach Updates suchen / Alle pausieren /
  Alle fortsetzen / Beenden. Das Schließen des Fensters blendet es nun
  standardmäßig in den Infobereich aus, statt die App zu beenden
  ("Im Infobereich weiterlaufen, wenn geschlossen", mit einem einmaligen
  erklärenden Hinweis); ein konfigurierbarer globaler Hotkey (Standard
  Strg+Alt+T) blendet das Fenster von überall ein/aus; "Mit Windows
  starten" startet die App beim Anmelden in den Infobereich.

### Behoben
- Die betriebssystemspezifischen Schlüsselbund-Backends wurden nie
  tatsächlich aktiviert, sodass jedes gespeicherte Passwort nach jedem
  Neustart dauerhaft nicht mehr entschlüsselbar wurde (sichtbar als
  ständige "Passwort erneut eingeben"-Abfrage). Die echten
  betriebssystemspezifischen Backends wurden aktiviert, ein Selbsttest,
  ein DPAPI-geschützter Schlüsseldatei-Fallback für einen nicht
  verfügbaren Schlüsselbund sowie eine einmalige Bereinigung für bereits
  nicht mehr entschlüsselbare Passwörter aus einer älteren Installation
  hinzugefügt.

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
