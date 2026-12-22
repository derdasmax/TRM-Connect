# Datenschutzerklärung

Diese Erklärung beschreibt nach der Datenschutz-Grundverordnung (DSGVO),
wie TRM-Connect mit personenbezogenen Daten umgeht. Sie entspricht genau
dem, was der Code der Anwendung tatsächlich tut - siehe
[DATA-FLOWS.md](../../docs/legal/DATA-FLOWS.md) im Quellcode-Repository
für die technische Grundlage dieser Erklärung.

## 1. Verantwortlicher

{{NAME}}
{{LAND}}
Kontakt: {{EMAIL}}

Da TRM-Connect ein kostenloses, nicht-kommerzielles Open-Source-Projekt
ohne jede Monetarisierung ist, wird hier auf Art. 13 Abs. 1 lit. a DSGVO
("Identität und Kontaktdaten des Verantwortlichen") durch Name und
E-Mail-Adresse Genüge getan; eine postalische Anschrift ist dafür nicht
zwingend erforderlich.

## 2. Kein Tracking, keine Telemetrie, keine Analyse

TRM-Connect verfolgt dich nicht. Die App enthält keinerlei
Analyse-, Werbe-, Telemetrie- oder Absturzbericht-SDK, weist dir oder
deinem Gerät zu diesem Zweck keine Kennung zu und verwendet keine
Cookies (es handelt sich um eine Desktop-Anwendung, keine Website). Dies
wurde anhand des Quellcodes überprüft und wird bei jedem Release erneut
kontrolliert.

## 3. Welche Daten zu welchem Zweck und auf welcher Rechtsgrundlage

| Daten | Zweck | Rechtsgrundlage (Art. 6 Abs. 1 DSGVO) | Speicherort |
|---|---|---|---|
| Von dir angelegte Serverprofile (Host, Port, Benutzername, Protokoll, Remote-Verzeichnis, Notizen) | Damit die App sich mit den Servern verbinden kann, die du ihr nennst | (f) berechtigtes Interesse - der gesamte Zweck der App ist, sich die gewünschten Verbindungen zu merken | Lokal, in `sites.json` im Datenordner der App auf deinem Rechner |
| Gespeicherte Passwörter / Schlüssel-Passphrasen | Verbindung zu deinen Servern, ohne Zugangsdaten jedes Mal neu einzugeben | (a) deine Einwilligung, jeweils erteilt, wenn du dich entscheidest, ein Passwort zu speichern statt es leer zu lassen | Lokal, AES-256-GCM-verschlüsselt, Schlüssel in der Windows-Anmeldeinformationsverwaltung (oder, falls nicht verfügbar, einer geschützten Schlüsseldatei) - siehe DATA-FLOWS.md §1 |
| Übertragene Dateien sowie ihre Namen/Pfade im Übertragungsverlauf | Die Kernfunktion Dateiübertragung sowie die Einsicht, was zuletzt getan wurde | (f) berechtigtes Interesse | Lokal; der Übertragungsverlauf kann in den Einstellungen gelöscht werden |
| App-Einstellungen, Quick-Access-Pins, Sitzungsstatus | Einstellungen zwischen Programmstarts merken | (f) berechtigtes Interesse | Lokal, im `localStorage` der WebView |
| IP-Adresse und User-Agent, zwangsläufig, bei der Update-Prüfung | Technisch unvermeidbarer Bestandteil jeder HTTPS-Anfrage | (f) berechtigtes Interesse an einer sicheren, aktuellen App | Nicht von TRM-Connect gespeichert; Verarbeitung durch GitHub, Inc. gemäß §4 |
| Cloud-Sync-Nutzlast (deine Sites/Einstellungen, clientseitig verschlüsselt) | Optionale, von dir angestoßene Synchronisierung über deinen eigenen Server | (a) deine Einwilligung - diese Funktion ist inaktiv, bis du sie selbst öffnest und nutzt | Auf dem von dir gewählten Server, ausschließlich als Chiffretext - siehe DATA-FLOWS.md §4 |

TRM-Connect verarbeitet keine "besonderen Kategorien" personenbezogener
Daten (Art. 9 DSGVO) über dich. Server-Zugangsdaten betreffen nicht dich
als Person, sondern technische Geheimnisse eines Dienstes, den du
betreibst oder nutzt.

## 4. GitHub, Inc. (USA) - Update-Prüfung

Die Update-Prüfung (automatisch, sofern nicht in Einstellungen → Updates
deaktiviert, oder manuell) stellt eine HTTPS-Anfrage an die
Release-Infrastruktur von GitHub, um ein kleines JSON-Manifest zu lesen,
und - falls du ein Update installierst - um den Installer
herunterzuladen. GitHub, Inc. hat seinen Sitz in den USA, einem
Drittland im Sinne der DSGVO; Übermittlungen dorthin stützen sich auf das
EU-US Data Privacy Framework (DPF), an dem GitHub/Microsoft teilnimmt,
als anwendbare Garantie nach Art. 45/46 DSGVO. Wie bei jeder
HTTPS-Anfrage sind deine IP-Adresse und dein HTTP-User-Agent für GitHub
als Betreiber des empfangenden Servers sichtbar; TRM-Connect fügt dieser
Anfrage keine weiteren identifizierenden Informationen hinzu.

Du kannst dies vollständig vermeiden, indem du „Automatisch nach Updates
suchen" in Einstellungen → Updates deaktivierst und nie manuell auf
„Nach Updates suchen" klickst - die App funktioniert ansonsten
vollständig offline gegenüber deinen eigenen Servern.

## 5. Dein eigener Server und jeder Server, mit dem du dich verbindest

Beim Verbinden mit einem von dir konfigurierten Server sendet
TRM-Connect diesem genau das, was das jeweilige Protokoll
(SFTP/SCP/FTP/FTPS) und deine eigenen Aktionen erfordern - Zugangsdaten
zur Authentifizierung und die von dir durchgeführten Dateioperationen.
Dieser Server wird von dir oder einem von dir gewählten Dritten
betrieben; der Entwickler von TRM-Connect hat keinen Zugriff auf und
keine Beziehung zu diesem Server oder den dort gespeicherten Daten.

## 6. Cloud Sync (optional)

Nutzt du die optionale Cloud-Sync-Funktion, werden deine Serverprofile
und einige wenige Einstellungen auf deinem eigenen Gerät verschlüsselt
(AES-256-GCM, Schlüssel abgeleitet aus einer nur dir bekannten
Passphrase), bevor sie auf einen bereits verbundenen Server geschrieben
werden. Niemand, der diese Datei lesen kann - auch nicht der Betreiber
des Servers - kann ohne deine Passphrase etwas damit anfangen. Der
Entwickler von TRM-Connect erhält diese Daten zu keinem Zeitpunkt, weder
verschlüsselt noch unverschlüsselt.

## 7. Deine Rechte

Da fast alles, was TRM-Connect verarbeitet, auf deinem eigenen Rechner
unter deiner eigenen Kontrolle verbleibt, übst du die meisten
DSGVO-Rechte (Auskunft, Berichtigung, Löschung, Einschränkung,
Datenübertragbarkeit) bereits durch die Nutzung der App selbst aus -
z. B. entfernt das Löschen eines gespeicherten Servers dessen Daten
sofort, und das Deinstallieren der App entfernt alles, was sie lokal
gespeichert hat. Für alles, was damit nicht abgedeckt ist, oder um einer
oben beschriebenen Verarbeitung zu widersprechen, wende dich an
{{EMAIL}}. Du hast außerdem das Recht, dich bei einer Aufsichtsbehörde zu
beschweren, in Österreich bei der
[Datenschutzbehörde](https://www.dsb.gv.at/) oder der Behörde deines
eigenen EU-Mitgliedstaats.

## 8. Änderungen dieser Erklärung

Ändert eine künftige Version von TRM-Connect, welche Daten sie
verarbeitet, werden diese Erklärung (und
[DATA-FLOWS.md](../../docs/legal/DATA-FLOWS.md)) vor Veröffentlichung
dieser Version aktualisiert; jede neue Funktion, die Tracking,
Telemetrie oder einen neuen Datenfluss zu Dritten hinzufügt, ist
standardmäßig deaktiviert und wird hier zuerst offengelegt.
