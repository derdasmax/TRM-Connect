# Security Policy

## Supported versions

Only the latest released version of TRM-Connect is supported with
security fixes. Since the app auto-updates (Settings → Updates) by
default, please update before reporting an issue to check whether it's
already fixed.

| Version | Supported |
|---|---|
| Latest release | ✅ |
| Anything older | ❌ |

## Reporting a vulnerability

Please **do not** open a public GitHub issue for a security
vulnerability. Instead, report it privately to:

**{{SECURITY_EMAIL}}**

Please include:
- A description of the vulnerability and its potential impact.
- Steps to reproduce it (a minimal example is very helpful).
- The TRM-Connect version and Windows version you tested on.

You can expect an initial response within a reasonable time given this
is a volunteer-maintained project (see [Terms of Use](docs/legal/terms.en.md)
§5); there is no guaranteed SLA. Once a fix is available, it will be
released and the report credited (unless you'd prefer to stay
anonymous) in the release notes.

## Scope

TRM-Connect's own code (this repository) and its Windows installer are
in scope. The following are explicitly **out of scope**, since they are
outside this project's control:

- The security of servers you connect TRM-Connect to - that's between
  you and whoever operates that server.
- GitHub's own infrastructure (releases, update manifests) - report
  those to GitHub directly.
- Vulnerabilities in a third-party dependency that don't have a
  TRM-Connect-specific exploit path - report those upstream to that
  project, though a note to us is still appreciated so the dependency
  can be updated here too.

## What this app already does to limit risk

- Saved passwords/key passphrases are encrypted at rest (AES-256-GCM),
  with the key held in the OS credential store rather than in
  `sites.json` itself - see [Privacy Policy](docs/legal/privacy.en.md).
- Cloud Sync and config export/import payloads are encrypted
  client-side before ever touching disk on another machine or server.
- No telemetry, analytics, or remote code execution path exists in the
  app - see [DATA-FLOWS.md](docs/legal/DATA-FLOWS.md).

---

# Sicherheitsrichtlinie

## Unterstützte Versionen

Nur die jeweils aktuellste veröffentlichte Version von TRM-Connect wird
mit Sicherheitsupdates versorgt. Da die App standardmäßig automatisch
aktualisiert (Einstellungen → Updates), bitte zuerst aktualisieren und
prüfen, ob das Problem schon behoben ist, bevor du es meldest.

| Version | Unterstützt |
|---|---|
| Aktuellstes Release | ✅ |
| Alles Ältere | ❌ |

## Eine Schwachstelle melden

Bitte **keinen** öffentlichen GitHub-Issue für eine
Sicherheitslücke eröffnen. Melde sie stattdessen vertraulich an:

**{{SECURITY_EMAIL}}**

Bitte gib dabei an:
- Eine Beschreibung der Schwachstelle und ihrer möglichen Auswirkung.
- Schritte zur Reproduktion (ein minimales Beispiel hilft sehr).
- Die verwendete TRM-Connect- und Windows-Version.

Du kannst mit einer ersten Rückmeldung innerhalb einer angemessenen
Frist rechnen, da dies ein ehrenamtlich gepflegtes Projekt ist (siehe
[Nutzungsbedingungen](docs/legal/terms.de.md) §5); es gibt keine
garantierte Reaktionszeit. Sobald ein Fix verfügbar ist, wird er
veröffentlicht und die Meldung in den Release-Notes gewürdigt (außer du
möchtest anonym bleiben).

## Umfang

Der eigene Code von TRM-Connect (dieses Repository) und sein
Windows-Installer fallen in den Umfang. Folgendes ist ausdrücklich
**nicht** Teil des Umfangs, da es außerhalb der Kontrolle dieses
Projekts liegt:

- Die Sicherheit der Server, mit denen du TRM-Connect verbindest - das
  liegt zwischen dir und dem jeweiligen Betreiber.
- GitHubs eigene Infrastruktur (Releases, Update-Manifeste) - melde
  das direkt an GitHub.
- Schwachstellen in einer Drittanbieter-Abhängigkeit ohne
  TRM-Connect-spezifischen Angriffsweg - melde diese direkt beim
  jeweiligen vorgelagerten Projekt, ein Hinweis an uns ist aber trotzdem
  willkommen, damit die Abhängigkeit auch hier aktualisiert wird.

## Was diese App bereits zur Risikominderung tut

- Gespeicherte Passwörter/Schlüssel-Passphrasen werden verschlüsselt
  abgelegt (AES-256-GCM), wobei der Schlüssel im
  Betriebssystem-Anmeldespeicher liegt statt in `sites.json` selbst -
  siehe [Datenschutzerklärung](docs/legal/privacy.de.md).
- Cloud-Sync- und Konfigurations-Export/Import-Nutzlasten werden
  clientseitig verschlüsselt, bevor sie je auf einem anderen Rechner
  oder Server landen.
- Es gibt keine Telemetrie, keine Analyse und keinen Weg zur
  Remote-Code-Ausführung in der App - siehe
  [DATA-FLOWS.md](docs/legal/DATA-FLOWS.md).
