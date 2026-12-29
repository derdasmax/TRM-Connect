//! Shared SSH transport (connect + authenticate) used by both the SFTP and
//! SCP clients, since both ride the same SSH connection.

use crate::model::{AuthMethod, SiteProfile};
use crate::protocol::{ProtocolError, TerminalInput, TerminalSession};
use russh::client::{self, AuthResult};
use russh::keys::{HashAlg, PrivateKeyWithHashAlg, PublicKeyOrCertificate, load_secret_key};
use russh::ChannelMsg;
use std::sync::{Arc, Mutex};
use std::time::Duration;

/// Result of a host key check performed during the handshake, surfaced back
/// to the caller so the UI can show a TOFU prompt on first connect or a
/// scary warning on mismatch.
#[derive(Debug, Clone)]
pub struct HostKeyOutcome {
    pub fingerprint: String,
    pub matched_pinned: Option<bool>,
}

pub struct SshHandler {
    verify: bool,
    expected_fingerprint: Option<String>,
    observed: Arc<Mutex<Option<HostKeyOutcome>>>,
}

impl client::Handler for SshHandler {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        server_public_key: &PublicKeyOrCertificate,
    ) -> Result<bool, Self::Error> {
        let key_data = match server_public_key {
            PublicKeyOrCertificate::PublicKey { key, .. } => key.key_data(),
            PublicKeyOrCertificate::Certificate(cert) => cert.public_key(),
        };
        let fingerprint = key_data.fingerprint(HashAlg::Sha256).to_string();

        let matched_pinned = self.expected_fingerprint.as_ref().map(|exp| exp == &fingerprint);
        *self.observed.lock().unwrap() =
            Some(HostKeyOutcome { fingerprint: fingerprint.clone(), matched_pinned });

        if !self.verify {
            return Ok(true);
        }
        match matched_pinned {
            // No pin yet: accept (trust-on-first-use). The caller is
            // responsible for persisting `fingerprint` onto the profile.
            None => Ok(true),
            Some(true) => Ok(true),
            Some(false) => Ok(false),
        }
    }
}

pub struct SshConnection {
    pub handle: client::Handle<SshHandler>,
    pub host_key: HostKeyOutcome,
}

pub(crate) type Handler = SshHandler;

/// Opens an SSH connection and authenticates using the profile's configured
/// method (password, private key, or SSH agent). Used for both SFTP and SCP.
pub async fn connect(profile: &SiteProfile) -> Result<SshConnection, ProtocolError> {
    let observed = Arc::new(Mutex::new(None));
    let handler = SshHandler {
        verify: profile.verify_host_key,
        expected_fingerprint: profile.pinned_host_key_fingerprint.clone(),
        observed: observed.clone(),
    };

    let config = client::Config {
        inactivity_timeout: Some(Duration::from_secs(60)),
        ..Default::default()
    };

    let addr = (profile.host.as_str(), profile.port);
    let mut handle = tokio::time::timeout(
        Duration::from_secs(profile.connect_timeout_secs as u64),
        client::connect(Arc::new(config), addr, handler),
    )
    .await
    .map_err(|_| ProtocolError::Connect("connection timed out".into()))?
    .map_err(|e| ProtocolError::Connect(e.to_string()))?;

    let host_key = observed
        .lock()
        .unwrap()
        .clone()
        .ok_or_else(|| ProtocolError::HostKey("server never presented a host key".into()))?;

    if profile.verify_host_key && host_key.matched_pinned == Some(false) {
        return Err(ProtocolError::HostKey(format!(
            "host key mismatch: expected {:?}, got {}. This may indicate a man-in-the-middle attack.",
            profile.pinned_host_key_fingerprint, host_key.fingerprint
        )));
    }

    authenticate(&mut handle, profile).await?;

    Ok(SshConnection { handle, host_key })
}

async fn authenticate(
    handle: &mut client::Handle<SshHandler>,
    profile: &SiteProfile,
) -> Result<(), ProtocolError> {
    let result = match &profile.auth {
        AuthMethod::Password { password } => handle
            .authenticate_password(&profile.username, &password.value)
            .await
            .map_err(|e| ProtocolError::Auth(e.to_string()))?,
        AuthMethod::PrivateKey { key_path, passphrase } => {
            let pass = if passphrase.is_empty() { None } else { Some(passphrase.value.as_str()) };
            let key = load_secret_key(key_path, pass)
                .map_err(|e| ProtocolError::Auth(format!("failed to load private key: {e}")))?;
            let hash_alg = handle.best_supported_rsa_hash().await.ok().flatten().flatten();
            let key_with_alg = PrivateKeyWithHashAlg::new(Arc::new(key), hash_alg);
            handle
                .authenticate_publickey(&profile.username, key_with_alg)
                .await
                .map_err(|e| ProtocolError::Auth(e.to_string()))?
        }
        AuthMethod::Agent => {
            return Err(ProtocolError::Auth(
                "SSH agent authentication is not yet implemented".into(),
            ));
        }
    };

    match result {
        AuthResult::Success => Ok(()),
        AuthResult::Failure { .. } => {
            Err(ProtocolError::Auth("server rejected the supplied credentials".into()))
        }
    }
}

fn shell_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', r"'\''"))
}

/// Runs a command over a fresh `exec` channel and captures its stdout plus
/// exit status. Shared by SCP (browsing/management) and SFTP/SCP checksum
/// verification, both of which ride the same SSH connection.
pub async fn exec_capture(
    handle: &client::Handle<SshHandler>,
    command: &str,
) -> Result<(Vec<u8>, Option<u32>), ProtocolError> {
    let mut channel = handle
        .channel_open_session()
        .await
        .map_err(|e| ProtocolError::Connect(e.to_string()))?;
    channel
        .exec(true, command.as_bytes())
        .await
        .map_err(|e| ProtocolError::Remote(e.to_string()))?;

    let mut stdout = Vec::new();
    let mut exit_status = None;
    loop {
        match channel.wait().await {
            Some(ChannelMsg::Data { data }) => stdout.extend_from_slice(&data),
            Some(ChannelMsg::ExtendedData { .. }) => {}
            Some(ChannelMsg::ExitStatus { exit_status: code }) => exit_status = Some(code),
            Some(ChannelMsg::Eof) | Some(ChannelMsg::Close) | None => break,
            _ => {}
        }
    }
    Ok((stdout, exit_status))
}

/// Computes a SHA-256 hex digest of a remote file by shelling out to
/// `sha256sum` (GNU coreutils) or falling back to `shasum -a 256` (macOS/BSD).
/// Requires a POSIX shell on the remote host, same as SCP's management
/// commands.
pub async fn sha256_of(handle: &client::Handle<SshHandler>, path: &str) -> Result<Option<String>, ProtocolError> {
    let quoted = shell_quote(path);
    let cmd = format!(
        "sha256sum -- {quoted} 2>/dev/null || shasum -a 256 -- {quoted} 2>/dev/null"
    );
    let (out, status) = exec_capture(handle, &cmd).await?;
    if status != Some(0) {
        return Ok(None);
    }
    let text = String::from_utf8_lossy(&out);
    Ok(text.split_whitespace().next().map(|s| s.to_lowercase()))
}

/// Opens an interactive PTY shell on a fresh channel over the same SSH
/// connection (so it shares the site's authenticated session) and spawns a
/// background task that bridges it to plain byte channels: everything the
/// remote shell writes comes out of the returned `output_rx`, and anything
/// sent into `input_tx` (keystrokes, or a resize) goes to the shell. The
/// task - and the remote shell with it - ends as soon as the caller drops
/// `input_tx`, which is how the app layer tears a terminal down on tab
/// close without needing its own cancellation plumbing.
pub async fn open_terminal(
    handle: &client::Handle<SshHandler>,
    cols: u32,
    rows: u32,
) -> Result<TerminalSession, ProtocolError> {
    let mut channel = handle
        .channel_open_session()
        .await
        .map_err(|e| ProtocolError::Connect(e.to_string()))?;
    channel
        .request_pty(true, "xterm-256color", cols, rows, 0, 0, &[])
        .await
        .map_err(|e| ProtocolError::Remote(e.to_string()))?;
    channel
        .request_shell(true)
        .await
        .map_err(|e| ProtocolError::Remote(e.to_string()))?;

    let (input_tx, mut input_rx) = tokio::sync::mpsc::unbounded_channel::<TerminalInput>();
    let (output_tx, output_rx) = tokio::sync::mpsc::unbounded_channel::<Vec<u8>>();

    tokio::spawn(async move {
        loop {
            tokio::select! {
                msg = channel.wait() => {
                    match msg {
                        Some(ChannelMsg::Data { data }) | Some(ChannelMsg::ExtendedData { data, .. }) => {
                            if output_tx.send(data.to_vec()).is_err() {
                                break;
                            }
                        }
                        Some(ChannelMsg::Eof) | Some(ChannelMsg::Close) | None => break,
                        _ => {}
                    }
                }
                input = input_rx.recv() => {
                    match input {
                        Some(TerminalInput::Data(bytes)) => {
                            if channel.data(&bytes[..]).await.is_err() {
                                break;
                            }
                        }
                        Some(TerminalInput::Resize { cols, rows }) => {
                            let _ = channel.window_change(cols, rows, 0, 0).await;
                        }
                        None => break, // input_tx dropped - caller is tearing this terminal down.
                    }
                }
            }
        }
        let _ = channel.close().await;
    });

    Ok(TerminalSession { input_tx, output_rx })
}
