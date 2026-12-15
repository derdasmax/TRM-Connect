# Privacy Policy

This policy explains, under the EU General Data Protection Regulation
(GDPR), how TRM-Connect handles personal data. It is written to match
exactly what the application's code does - see
[DATA-FLOWS.md](../../docs/legal/DATA-FLOWS.md) in the source repository
for the technical audit this policy is based on.

## 1. Controller

{{NAME}}
{{LAND}}
Contact: {{EMAIL}}

Since TRM-Connect is a free, non-commercial open-source project with no
monetization of any kind, this satisfies Art. 13(1)(a) GDPR ("identity
and contact details of the controller") through name and email; a
postal address is not required for that purpose.

## 2. No tracking, telemetry or analytics

TRM-Connect does not track you. It contains no analytics, advertising,
telemetry, or crash-reporting SDK of any kind, does not assign you or
your device any identifier for that purpose, and does not use cookies
(it is a desktop application, not a website). This has been verified
against the source code and is re-checked on every release.

## 3. What is processed, for what purpose, and on what legal basis

| Data | Purpose | Legal basis (Art. 6(1) GDPR) | Where it is stored |
|---|---|---|---|
| Site profiles you enter (host, port, username, protocol, remote directory, notes) | Letting the app connect to the servers you tell it about | (f) legitimate interest - the app's whole purpose is to remember the connections you ask it to | Locally, in `sites.json` in the app's own data folder on your machine |
| Saved passwords / private-key passphrases | Connecting to your servers without retyping credentials every time | (a) your consent, given each time you choose to save a password instead of leaving it blank | Locally, AES-256-GCM encrypted, with the encryption key held in the Windows Credential Manager (or, if unavailable, a protected key file) - see DATA-FLOWS.md §1 |
| Files you transfer, and their names/paths in the transfer history | The core file-transfer feature, and letting you see what you did recently | (f) legitimate interest | Locally; transfer history can be cleared in Settings |
| App settings, Quick Access pins, session state | Remembering your preferences between launches | (f) legitimate interest | Locally, in the WebView's `localStorage` |
| IP address and User-Agent, incidentally, when checking for updates | Technically unavoidable part of any HTTPS request | (f) legitimate interest in keeping the app secure and up to date | Not stored by TRM-Connect; handled by GitHub, Inc. as described in §4 |
| Cloud Sync payload (your sites/settings, client-side encrypted) | Optional, user-initiated sync across your own devices via a server you control | (a) your consent - this feature is off unless you open it and act | On the server you choose, as ciphertext only - see DATA-FLOWS.md §4 |

TRM-Connect does not process any "special category" data (Art. 9 GDPR)
about you. Site credentials are not about you as a person; they are
technical secrets for a service you operate or use.

## 4. GitHub, Inc. (USA) - update checks

Checking for app updates (automatic, unless turned off in Settings ->
Updates, or manual) makes an HTTPS request to GitHub's release
infrastructure to read a small JSON manifest, and - if you choose to
install an update - to download the installer. GitHub, Inc. is based in
the United States, a third country under GDPR; transfers to it rely on
the EU-US Data Privacy Framework (DPF), which GitHub/Microsoft
participates in, as the applicable safeguard under Art. 45/46 GDPR.
As with any HTTPS request, your IP address and HTTP User-Agent are
visible to GitHub as the receiving server's operator; TRM-Connect adds no
further identifying information to this request.

You can avoid this entirely by turning off "Automatically check for
updates" in Settings -> Updates and never clicking "Check for updates"
manually - the app otherwise works fully offline against your own
servers.

## 5. Your own server, and any server you connect to

When you connect to a server you've configured, TRM-Connect sends it
whatever that connection's protocol (SFTP/SCP/FTP/FTPS) and your own
actions require - credentials to authenticate, and the file operations
you perform. That server is operated by you or a third party you've
chosen; TRM-Connect's developer has no access to, and no relationship
with, that server or any data on it.

## 6. Cloud Sync (optional)

If you use the optional Cloud Sync feature, your site profiles and a
small set of settings are encrypted on your own device (AES-256-GCM,
with a key derived from a passphrase only you know) before being written
to a server you are already connected to. Nobody who can read that file
- including the server's own operator - can make sense of it without
your passphrase. TRM-Connect's developer never receives this data in
any form, encrypted or not.

## 7. Your rights

Since almost everything TRM-Connect processes stays on your own machine
under your own control, most GDPR rights (access, rectification,
erasure, restriction, portability) are exercised simply by using the
app itself - e.g. deleting a saved site removes its data immediately,
and uninstalling the app removes everything it stored locally. For
anything this doesn't cover, or to object to a processing activity
described above, contact {{EMAIL}}. You also have the right to lodge a
complaint with a supervisory authority, in Austria the
[Datenschutzbehörde](https://www.dsb.gv.at/) or the authority in your
own EU member state.

## 8. Changes to this policy

If a future version of TRM-Connect changes what data it processes, this
policy (and [DATA-FLOWS.md](../../docs/legal/DATA-FLOWS.md)) will be
updated before that version is released, and any new feature that adds
tracking, telemetry or a new third-party data flow will be off by
default and disclosed here first.
