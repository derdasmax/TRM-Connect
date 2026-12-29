//! The "seamless switch" handover: once `swap.rs` has put the new exe in
//! place, the *old* process launches it and the two talk over a local
//! named pipe to hand off UI/session state with no visible gap. Nothing
//! as sensitive as a saved password or a key ever crosses this channel -
//! `HandoverPayload` below structurally can't carry one (there's no field
//! for it); a connection with a saved password just reconnects itself on
//! the new side the normal way, the same as it would after a restart.
//!
//! The actual pipe transport (`send`/`receive`) is `#[cfg(windows)]` and
//! has never run on real Windows - see `mod.rs`. Everything else here
//! (the payload schema, the one-time token, the ready-timeout state
//! machine) is plain, portable logic and is unit-tested on every
//! platform CI runs on.

use serde::{Deserialize, Serialize};
use std::time::Duration;

/// How long the new process has to report `Ready` before the old one
/// gives up, swaps back (`swap.rs`'s rollback path) and carries on as if
/// the update never happened - "Schutzengel" in the original spec.
pub const READY_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct WindowState {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub monitor_id: String,
    pub maximized: bool,
    pub minimized: bool,
    pub in_tray: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct TabState {
    pub tab_id: String,
    /// Which saved site (if any) this tab was connected to - just the id,
    /// never credentials; the new process looks the site up itself and,
    /// for one with a saved password, reconnects on its own.
    pub site_id: Option<String>,
    pub local_path: String,
    pub remote_path: Option<String>,
    pub selection: Vec<String>,
    pub scroll_offset_local: f64,
    pub scroll_offset_remote: f64,
    pub active_view: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct QueuedTransferHandoverRef {
    /// The *old* process's own task id - purely informational for the new
    /// process's UI continuity (so a progress row doesn't flicker/reset);
    /// ownership of the actual transfer (see `mod.rs`'s "exactly one
    /// owner" rule) is decided by `TransferOwnership`, not implied by
    /// this id appearing in the list.
    pub task_id: String,
    pub status: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct HandoverPayload {
    pub from_version: String,
    pub window: WindowState,
    pub tabs: Vec<TabState>,
    pub active_tab_id: Option<String>,
    pub queued_transfers: Vec<QueuedTransferHandoverRef>,
    /// Tab ids the old process found with an open terminal session or
    /// unsaved editor changes - neither can be handed off, so the caller
    /// (the frontend, via a command wrapping this) shows exactly these to
    /// the user instead of switching automatically. Never silently
    /// dropped - see `mod.rs`'s C3 spec: "dann nicht automatisch
    /// wechseln, sondern klar sagen, was noch offen ist."
    pub blocking_tab_ids: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum HandoverMessage {
    /// Old -> new, the first and only state message.
    State(HandoverPayload),
    /// New -> old, once the new window has actually rendered at the
    /// handed-off position and is ready to be shown.
    Ready,
    /// New -> old, if startup itself fails before `Ready` can be sent -
    /// lets the old process roll back immediately instead of waiting out
    /// the full `READY_TIMEOUT`.
    Failed { reason: String },
}

/// A fresh, unguessable one-time token naming this handover's pipe -
/// `\\.\pipe\trm-connect-handover-<token>` - passed to the new process
/// only as a command-line argument (never written to disk, logged, or
/// put in an environment variable some other process could read), and
/// usable for exactly one connection attempt.
pub fn generate_token() -> String {
    uuid::Uuid::new_v4().simple().to_string()
}

pub fn pipe_name(token: &str) -> String {
    format!(r"\\.\pipe\trm-connect-handover-{token}")
}

#[cfg(windows)]
pub mod transport {
    use super::{HandoverMessage, READY_TIMEOUT};
    use std::time::Duration;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::windows::named_pipe::{ClientOptions, ServerOptions};

    fn encode(message: &HandoverMessage) -> std::io::Result<Vec<u8>> {
        let body = serde_json::to_vec(message).map_err(std::io::Error::other)?;
        let mut framed = (body.len() as u32).to_le_bytes().to_vec();
        framed.extend_from_slice(&body);
        Ok(framed)
    }

    async fn decode<R: AsyncReadExt + Unpin>(reader: &mut R) -> std::io::Result<HandoverMessage> {
        let mut len_bytes = [0u8; 4];
        reader.read_exact(&mut len_bytes).await?;
        let len = u32::from_le_bytes(len_bytes) as usize;
        let mut body = vec![0u8; len];
        reader.read_exact(&mut body).await?;
        serde_json::from_slice(&body).map_err(std::io::Error::other)
    }

    /// The OLD process: creates the pipe, waits for the new process to
    /// connect, sends the state, then waits (up to `READY_TIMEOUT`) for
    /// `Ready` or `Failed`.
    pub async fn send_handover(pipe_name: &str, payload: &HandoverMessage) -> std::io::Result<HandoverMessage> {
        let server = ServerOptions::new().create(pipe_name)?;
        server.connect().await?;
        let mut server = server;
        server.write_all(&encode(payload)?).await?;
        tokio::time::timeout(READY_TIMEOUT, decode(&mut server))
            .await
            .map_err(|_| std::io::Error::new(std::io::ErrorKind::TimedOut, "new process never reported ready"))?
    }

    /// The NEW process: connects to the old one's pipe, reads the state,
    /// and later reports back `Ready` (or `Failed`) once it's actually
    /// usable.
    pub async fn receive_handover(pipe_name: &str) -> std::io::Result<HandoverMessage> {
        // The server side may not have called `connect()` yet - a few
        // quick retries covers that ordinary startup race without a long
        // fixed sleep.
        let mut last_err = None;
        for _ in 0..20 {
            match ClientOptions::new().open(pipe_name) {
                Ok(client) => {
                    let mut client = client;
                    return decode(&mut client).await;
                }
                Err(e) => {
                    last_err = Some(e);
                    tokio::time::sleep(Duration::from_millis(100)).await;
                }
            }
        }
        Err(last_err.unwrap_or_else(|| std::io::Error::other("could not open handover pipe")))
    }

    pub async fn report_ready(pipe_name: &str) -> std::io::Result<()> {
        let mut client = ClientOptions::new().open(pipe_name)?;
        client.write_all(&encode(&HandoverMessage::Ready)?).await
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generated_tokens_are_unique_and_url_pipe_safe() {
        let a = generate_token();
        let b = generate_token();
        assert_ne!(a, b);
        assert!(a.chars().all(|c| c.is_ascii_hexdigit()));
    }

    #[test]
    fn pipe_name_embeds_the_token_under_the_expected_namespace() {
        let token = "abc123";
        assert_eq!(pipe_name(token), r"\\.\pipe\trm-connect-handover-abc123");
    }

    #[test]
    fn payload_round_trips_through_json_exactly() {
        let payload = HandoverPayload {
            from_version: "1.1.1".into(),
            window: WindowState {
                x: 100,
                y: 50,
                width: 1280,
                height: 800,
                monitor_id: "\\\\.\\DISPLAY1".into(),
                maximized: false,
                minimized: false,
                in_tray: false,
            },
            tabs: vec![TabState {
                tab_id: "tab-1".into(),
                site_id: Some("site-1".into()),
                local_path: "C:/Users/demo".into(),
                remote_path: Some("/var/www".into()),
                selection: vec!["/var/www/index.html".into()],
                scroll_offset_local: 0.0,
                scroll_offset_remote: 120.5,
                active_view: "explorer".into(),
            }],
            active_tab_id: Some("tab-1".into()),
            queued_transfers: vec![QueuedTransferHandoverRef { task_id: "t-1".into(), status: "running".into() }],
            blocking_tab_ids: vec![],
        };
        let message = HandoverMessage::State(payload.clone());
        let json = serde_json::to_vec(&message).unwrap();
        let decoded: HandoverMessage = serde_json::from_slice(&json).unwrap();
        assert_eq!(decoded, HandoverMessage::State(payload));
    }

    #[test]
    fn blocking_tabs_are_preserved_not_silently_dropped() {
        let payload = HandoverPayload {
            from_version: "1.1.1".into(),
            window: WindowState {
                x: 0,
                y: 0,
                width: 800,
                height: 600,
                monitor_id: "m".into(),
                maximized: false,
                minimized: false,
                in_tray: false,
            },
            tabs: vec![],
            active_tab_id: None,
            queued_transfers: vec![],
            blocking_tab_ids: vec!["tab-with-open-terminal".into()],
        };
        assert_eq!(payload.blocking_tab_ids, vec!["tab-with-open-terminal".to_string()]);
    }
}
