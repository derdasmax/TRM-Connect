# Lizenzen

## TRM-Connect selbst

TRM-Connect steht unter der **MIT-Lizenz**. Vollständiger Text:

```
MIT License

Copyright (c) 2026 TRM-Connect contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

Der Lizenztext bleibt auf Englisch, da es sich um den offiziellen,
rechtlich maßgeblichen MIT-Lizenztext handelt. Ebenfalls veröffentlicht
als [LICENSE](../../LICENSE) im Quellcode-Repository.

## Drittanbieter-Komponenten

TRM-Connect baut auf einer großen Zahl von Open-Source-Bibliotheken auf -
einem Tauri-2 + React-19-Frontend und einem Rust-Backend (`trm-core`).
Jede dieser Bibliotheken behält ihre eigene Lizenz, die durch die
MIT-Lizenz dieser Software nicht ersetzt oder außer Kraft gesetzt wird;
bei der Weitergabe von TRM-Connect sind auch die jeweiligen
Lizenzbedingungen jeder Bibliothek einzuhalten.

Die vollständige, automatisch generierte Liste jedes npm-Pakets und
jeder Rust-Crate im Abhängigkeitsbaum dieser App, gruppiert nach Lizenz,
befindet sich in
[THIRD-PARTY-LICENSES.md](./THIRD-PARTY-LICENSES.md) - neu erzeugen mit
`node scripts/generate-third-party-licenses.mjs` nach einer
Abhängigkeitsänderung (siehe der Kommentar am Anfang dieses Skripts für
Details zur Erzeugung). Eine kurze Übersicht nach Kategorie:

| Kategorie | Beispiele | Übliche Lizenz |
|---|---|---|
| App-Hülle | Tauri 2 und seine Plugins (dialog, fs, os, updater, process, opener, log) | MIT OR Apache-2.0 |
| UI | React, React DOM, Framer Motion, lucide-react, @tanstack/react-virtual, @xterm/xterm | MIT |
| Zustand/i18n | Zustand, i18next, react-i18next | MIT |
| Rust-Netzwerk/Kryptografie | russh, russh-sftp, suppaftp, aes-gcm, argon2, rustls, keyring, windows-rs | überwiegend MIT OR Apache-2.0 |
| Build-Werkzeuge (nicht mitgeliefert) | Vite, TypeScript, oxlint, Tailwind CSS, Tauri CLI | MIT |

Das App-Icon/Logo ist eine eigene Arbeit für dieses Projekt, keine
Drittanbieter-Ressource, und unterliegt derselben MIT-Lizenz wie das
restliche Repository, sofern in den
[Markenhinweisen](./trademarks.de.md) nichts anderes angegeben ist.
