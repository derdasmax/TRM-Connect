//! Importing sites from other SFTP/FTP clients' own config file formats.
//!
//! All three are file-based: the user exports their config from the other
//! app (WinSCP's "Export configuration", FileZilla's sitemanager.xml, or a
//! `regedit /e` dump of PuTTY's registry sessions) and picks that file here,
//! rather than this app reaching into another program's registry keys or
//! config folders directly. None of the three store passwords in a way this
//! importer can safely recover (WinSCP obfuscates them with a proprietary,
//! undocumented scheme; PuTTY doesn't store them at all; FileZilla only
//! keeps a plaintext copy when the user chose "don't use master password",
//! which is the one case handled below) - every imported site always needs
//! its password (re)entered once, same as a successful TOFU host-key pin,
//! on the next connect. That's deliberate: silently importing a password
//! this importer merely *thinks* it decoded correctly would be worse than
//! asking the user to retype it.

use serde::Serialize;
use trm_core::model::{AuthMethod, Protocol, SecretField, SiteProfile};

#[derive(Serialize)]
pub struct ImportedSites {
    pub sites: Vec<SiteProfile>,
    /// Entries found but not imported (missing a host, or another thing
    /// that made them unusable) - surfaced so the user isn't left wondering
    /// why the count doesn't match what they expected.
    pub skipped: u32,
}

fn new_site(name: String, protocol: Protocol, host: String, port: u16, username: String) -> SiteProfile {
    let port = if port == 0 { protocol.default_port() } else { port };
    let mut site =
        SiteProfile::new_quick_connect(protocol, host, port, username, AuthMethod::Password { password: SecretField::empty() });
    if !name.is_empty() {
        site.name = name;
    }
    site
}

#[tauri::command]
pub async fn import_sites_from_file(path: String, source: String) -> Result<ImportedSites, String> {
    let bytes = tokio::fs::read(&path).await.map_err(|e| e.to_string())?;
    match source.as_str() {
        "winscp" => parse_winscp_ini(&decode_text(&bytes)),
        "filezilla" => parse_filezilla_xml(&decode_text(&bytes)),
        "putty" => parse_putty_reg(&decode_text(&bytes)),
        other => Err(format!("unknown import source: {other}")),
    }
}

/// Decodes a file that may be plain UTF-8 or, as `regedit /e` always
/// writes, UTF-16LE with a BOM.
fn decode_text(bytes: &[u8]) -> String {
    if bytes.len() >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE {
        let units: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        return String::from_utf16_lossy(&units);
    }
    String::from_utf8_lossy(bytes).into_owned()
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(byte) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(byte);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

// -- WinSCP ("Export configuration" -> a .ini file) -------------------------

fn parse_winscp_ini(text: &str) -> Result<ImportedSites, String> {
    let mut sites = Vec::new();
    let mut skipped = 0u32;

    let mut section: Option<String> = None;
    let mut host = String::new();
    let mut port: u16 = 0;
    let mut username = String::new();
    let mut fs_protocol: i32 = 0;

    let flush = |section: &Option<String>, host: &str, port: u16, username: &str, fs_protocol: i32, sites: &mut Vec<SiteProfile>, skipped: &mut u32| {
        let Some(section) = section else { return };
        if host.is_empty() {
            *skipped += 1;
            return;
        }
        let name = percent_decode(section.rsplit('\\').next().unwrap_or(section));
        let protocol = match fs_protocol {
            1 => Protocol::Scp,
            2 => Protocol::Ftp,
            _ => Protocol::Sftp,
        };
        sites.push(new_site(name, protocol, host.to_string(), port, username.to_string()));
    };

    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with(';') {
            continue;
        }
        if let Some(rest) = line.strip_prefix('[').and_then(|s| s.strip_suffix(']')) {
            flush(&section, &host, port, &username, fs_protocol, &mut sites, &mut skipped);
            section = rest.strip_prefix("Sessions\\").map(|s| s.to_string());
            host.clear();
            port = 0;
            username.clear();
            fs_protocol = 0;
            continue;
        }
        if section.is_none() {
            continue;
        }
        let Some((key, value)) = line.split_once('=') else { continue };
        let value = value.trim();
        match key.trim() {
            "HostName" => host = value.to_string(),
            "PortNumber" => port = value.parse().unwrap_or(0),
            "UserName" => username = value.to_string(),
            "FSProtocol" => fs_protocol = value.parse().unwrap_or(0),
            _ => {}
        }
    }
    flush(&section, &host, port, &username, fs_protocol, &mut sites, &mut skipped);

    Ok(ImportedSites { sites, skipped })
}

// -- FileZilla (Site Manager -> "Export entries...") -------------------------

fn xml_unescape(s: &str) -> String {
    s.replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&apos;", "'")
        .replace("&amp;", "&")
}

/// Finds the first `<tag ...>...</tag>` inside `block` and returns its
/// (unescaped) inner text, ignoring any attributes on the opening tag.
fn xml_tag(block: &str, tag: &str) -> Option<String> {
    let open_needle = format!("<{tag}");
    let start = block.find(&open_needle)?;
    let after_open = start + open_needle.len();
    let tag_end = block[after_open..].find('>')? + after_open + 1;
    let close_needle = format!("</{tag}>");
    let end = block[tag_end..].find(&close_needle)? + tag_end;
    Some(xml_unescape(block[tag_end..end].trim()))
}

fn xml_tag_attr(block: &str, tag: &str, attr: &str) -> Option<String> {
    let open_needle = format!("<{tag}");
    let start = block.find(&open_needle)?;
    let after_open = start + open_needle.len();
    let tag_end = block[after_open..].find('>')? + after_open;
    let opening = &block[start..tag_end];
    let attr_needle = format!("{attr}=\"");
    let attr_start = opening.find(&attr_needle)? + attr_needle.len();
    let attr_end = opening[attr_start..].find('"')? + attr_start;
    Some(opening[attr_start..attr_end].to_string())
}

fn parse_filezilla_xml(text: &str) -> Result<ImportedSites, String> {
    if !text.contains("<FileZilla3") {
        return Err("Not a FileZilla sitemanager.xml export.".into());
    }
    let mut sites = Vec::new();
    let mut skipped = 0u32;

    let mut rest = text;
    while let Some(start) = rest.find("<Server>") {
        let Some(end_rel) = rest[start..].find("</Server>") else { break };
        let block = &rest[start..start + end_rel];
        rest = &rest[start + end_rel + "</Server>".len()..];

        let host = xml_tag(block, "Host");
        let Some(host) = host.filter(|h| !h.is_empty()) else {
            skipped += 1;
            continue;
        };
        let port: u16 = xml_tag(block, "Port").and_then(|p| p.parse().ok()).unwrap_or(0);
        let username = xml_tag(block, "User").unwrap_or_default();
        let name = xml_tag(block, "Name").unwrap_or_default();
        let protocol = match xml_tag(block, "Protocol").as_deref() {
            Some("1") => Protocol::Sftp,
            _ => Protocol::Ftp,
        };

        let mut site = new_site(name, protocol, host, port, username);
        // FileZilla only ever writes a recoverable password when the user
        // hasn't set up its own master-password protection - in that case
        // it's a plain base64 string, not AES like the "crypt" encoding.
        if xml_tag_attr(block, "Pass", "encoding").as_deref() == Some("base64") {
            if let Some(encoded) = xml_tag(block, "Pass") {
                if let Ok(decoded) = base64_decode(&encoded) {
                    if let Ok(password) = String::from_utf8(decoded) {
                        site.auth = AuthMethod::Password { password: SecretField::plaintext(password) };
                    }
                }
            }
        }
        sites.push(site);
    }

    Ok(ImportedSites { sites, skipped })
}

fn base64_decode(s: &str) -> Result<Vec<u8>, ()> {
    use base64::Engine;
    base64::engine::general_purpose::STANDARD.decode(s.trim()).map_err(|_| ())
}

// -- PuTTY (regedit /e export of HKCU\Software\SimonTatham\PuTTY\Sessions) --

fn parse_putty_reg(text: &str) -> Result<ImportedSites, String> {
    if !text.to_ascii_lowercase().contains("simontatham\\putty\\sessions") {
        return Err("Not a PuTTY sessions registry export.".into());
    }
    let mut sites = Vec::new();
    let mut skipped = 0u32;

    let mut session_name: Option<String> = None;
    let mut host = String::new();
    let mut port: u16 = 22;
    let mut username = String::new();

    let flush = |session_name: &Option<String>, host: &str, port: u16, username: &str, sites: &mut Vec<SiteProfile>, skipped: &mut u32| {
        let Some(name) = session_name else { return };
        if host.is_empty() {
            *skipped += 1;
            return;
        }
        sites.push(new_site(name.clone(), Protocol::Sftp, host.to_string(), port, username.to_string()));
    };

    for raw_line in text.lines() {
        let line = raw_line.trim();
        if let Some(rest) = line.strip_prefix('[').and_then(|s| s.strip_suffix(']')) {
            flush(&session_name, &host, port, &username, &mut sites, &mut skipped);
            session_name = rest
                .rsplit_once("\\Sessions\\")
                .map(|(_, name)| percent_decode(name));
            host.clear();
            port = 22;
            username.clear();
            continue;
        }
        if session_name.is_none() {
            continue;
        }
        if let Some(rest) = line.strip_prefix("\"HostName\"=\"").and_then(|s| s.strip_suffix('"')) {
            host = rest.replace("\\\\", "\\");
        } else if let Some(rest) = line.strip_prefix("\"UserName\"=\"").and_then(|s| s.strip_suffix('"')) {
            username = rest.replace("\\\\", "\\");
        } else if let Some(rest) = line.strip_prefix("\"PortNumber\"=dword:") {
            port = u16::from_str_radix(rest.trim(), 16).unwrap_or(22);
        }
    }
    flush(&session_name, &host, port, &username, &mut sites, &mut skipped);

    Ok(ImportedSites { sites, skipped })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn winscp_ini_parses_host_port_username_and_protocol() {
        let ini = "[Sessions\\My%20Server]\nHostName=203.0.113.5\nPortNumber=2222\nUserName=root\nFSProtocol=1\nPassword=A1B2C3\n\n[Sessions\\ftp.example.com]\nHostName=ftp.example.com\nUserName=anon\nFSProtocol=2\n";
        let result = parse_winscp_ini(ini).unwrap();
        assert_eq!(result.skipped, 0);
        assert_eq!(result.sites.len(), 2);

        let first = &result.sites[0];
        assert_eq!(first.name, "My Server");
        assert_eq!(first.host, "203.0.113.5");
        assert_eq!(first.port, 2222);
        assert_eq!(first.username, "root");
        assert_eq!(first.protocol, Protocol::Scp);
        // Never imports WinSCP's obfuscated password - always prompts fresh.
        match &first.auth {
            AuthMethod::Password { password } => assert!(password.is_empty()),
            _ => panic!("expected password auth"),
        }

        let second = &result.sites[1];
        assert_eq!(second.protocol, Protocol::Ftp);
        assert_eq!(second.port, 21); // FSProtocol-default port, PortNumber was absent.
    }

    #[test]
    fn winscp_ini_skips_a_session_with_no_hostname() {
        let ini = "[Sessions\\broken]\nUserName=nobody\n";
        let result = parse_winscp_ini(ini).unwrap();
        assert_eq!(result.sites.len(), 0);
        assert_eq!(result.skipped, 1);
    }

    #[test]
    fn filezilla_xml_parses_server_with_plaintext_password() {
        let xml = r#"<FileZilla3><Servers><Server>
            <Host>ftp.example.com</Host>
            <Port>21</Port>
            <Protocol>0</Protocol>
            <User>anonymous</User>
            <Pass encoding="base64">cGFzczEyMw==</Pass>
            <Name>My &amp; Site</Name>
        </Server></Servers></FileZilla3>"#;
        let result = parse_filezilla_xml(xml).unwrap();
        assert_eq!(result.sites.len(), 1);
        let site = &result.sites[0];
        assert_eq!(site.host, "ftp.example.com");
        assert_eq!(site.port, 21);
        assert_eq!(site.username, "anonymous");
        assert_eq!(site.name, "My & Site");
        assert_eq!(site.protocol, Protocol::Ftp);
        match &site.auth {
            AuthMethod::Password { password } => assert_eq!(password.value, "pass123"),
            _ => panic!("expected password auth"),
        }
    }

    #[test]
    fn filezilla_xml_without_plaintext_password_leaves_auth_empty() {
        let xml = r#"<FileZilla3><Servers><Server>
            <Host>sftp.example.com</Host>
            <Protocol>1</Protocol>
            <User>bob</User>
            <Name>Encrypted site</Name>
        </Server></Servers></FileZilla3>"#;
        let result = parse_filezilla_xml(xml).unwrap();
        assert_eq!(result.sites.len(), 1);
        assert_eq!(result.sites[0].protocol, Protocol::Sftp);
        match &result.sites[0].auth {
            AuthMethod::Password { password } => assert!(password.is_empty()),
            _ => panic!("expected password auth"),
        }
    }

    #[test]
    fn filezilla_xml_rejects_an_unrelated_file() {
        assert!(parse_filezilla_xml("<not-filezilla/>").is_err());
    }

    #[test]
    fn putty_reg_parses_host_port_and_username() {
        let reg = "Windows Registry Editor Version 5.00\n\n[HKEY_CURRENT_USER\\Software\\SimonTatham\\PuTTY\\Sessions\\my%20box]\n\"HostName\"=\"192.0.2.1\"\n\"UserName\"=\"deploy\"\n\"PortNumber\"=dword:00000539\n";
        let result = parse_putty_reg(reg).unwrap();
        assert_eq!(result.sites.len(), 1);
        let site = &result.sites[0];
        assert_eq!(site.name, "my box");
        assert_eq!(site.host, "192.0.2.1");
        assert_eq!(site.username, "deploy");
        assert_eq!(site.port, 0x539);
        assert_eq!(site.protocol, Protocol::Sftp);
    }

    #[test]
    fn putty_reg_rejects_an_unrelated_file() {
        assert!(parse_putty_reg("Windows Registry Editor Version 5.00\n\n[HKEY_CURRENT_USER\\Software\\Other]\n").is_err());
    }
}
