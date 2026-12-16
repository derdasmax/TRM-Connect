# Licenses

## TRM-Connect itself

TRM-Connect is licensed under the **MIT License**. Full text:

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

Also published as [LICENSE](../../LICENSE) in the source repository.

## Third-party components

TRM-Connect is built on top of a large number of open-source libraries - a
Tauri 2 + React 19 frontend and a Rust backend (`trm-core`). Each of those
libraries keeps its own license, which this software's MIT License does not
replace or override; you must also comply with each library's own terms
when redistributing TRM-Connect.

The full, automatically generated list of every npm package and Rust crate
in this app's dependency tree, grouped by license, is in
[THIRD-PARTY-LICENSES.md](./THIRD-PARTY-LICENSES.md) - regenerate it with
`node scripts/generate-third-party-licenses.mjs` after changing a
dependency (see that script's own header for how it's produced). A short
summary of what's used, by category:

| Category | Examples | Typical license |
|---|---|---|
| App shell | Tauri 2, its plugins (dialog, fs, os, updater, process, opener, log) | MIT OR Apache-2.0 |
| UI | React, React DOM, Framer Motion, lucide-react, @tanstack/react-virtual, @xterm/xterm | MIT |
| State/i18n | Zustand, i18next, react-i18next | MIT |
| Rust networking/crypto | russh, russh-sftp, suppaftp, aes-gcm, argon2, rustls, keyring, windows-rs | MIT OR Apache-2.0 (mostly) |
| Build tooling (not shipped) | Vite, TypeScript, oxlint, Tailwind CSS, Tauri CLI | MIT |

This app's icon/logo is original work for this project, not a third-party
asset, and is covered by the same MIT License as the rest of the
repository unless noted otherwise in [Trademark Notice](./trademarks.en.md).
