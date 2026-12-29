use crate::state::AppState;
use tauri::{AppHandle, Emitter, Manager, State};
use trm_core::protocol::TerminalInput;

async fn get_client(
    state: &State<'_, AppState>,
    connection_id: &str,
) -> Result<std::sync::Arc<crate::state::ActiveConnection>, String> {
    state
        .connections
        .lock()
        .await
        .get(connection_id)
        .cloned()
        .ok_or_else(|| format!("no such connection: {connection_id}"))
}

/// Opens an interactive shell over `connection_id`'s existing SSH session
/// (SFTP/SCP only) and starts forwarding its output as `terminal://data`
/// events. Returns a terminal id to pass to `write_terminal`/
/// `resize_terminal`/`close_terminal`.
#[tauri::command]
pub async fn open_terminal(
    app: AppHandle,
    state: State<'_, AppState>,
    connection_id: String,
    cols: u32,
    rows: u32,
) -> Result<String, String> {
    let conn = get_client(&state, &connection_id).await?;
    let mut client = conn.client.lock().await;
    let session = client.open_terminal(cols, rows).await.map_err(|e| e.to_string())?;
    drop(client);

    let terminal_id = uuid::Uuid::new_v4().to_string();
    state.terminals.lock().await.insert(terminal_id.clone(), session.input_tx);

    let mut output_rx = session.output_rx;
    let forward_id = terminal_id.clone();
    let terminals_state_handle = app.clone();
    tauri::async_runtime::spawn(async move {
        while let Some(chunk) = output_rx.recv().await {
            let _ = terminals_state_handle.emit(
                "terminal://data",
                serde_json::json!({ "terminalId": forward_id, "data": chunk }),
            );
        }
        let _ = terminals_state_handle.emit("terminal://closed", serde_json::json!({ "terminalId": forward_id }));
        if let Some(st) = terminals_state_handle.try_state::<AppState>() {
            st.terminals.lock().await.remove(&forward_id);
        }
    });

    Ok(terminal_id)
}

/// Writes raw bytes (keystrokes, pasted text) to an open terminal's shell.
#[tauri::command]
pub async fn write_terminal(state: State<'_, AppState>, terminal_id: String, data: Vec<u8>) -> Result<(), String> {
    let terminals = state.terminals.lock().await;
    let tx = terminals.get(&terminal_id).ok_or_else(|| "terminal already closed".to_string())?;
    tx.send(TerminalInput::Data(data)).map_err(|_| "terminal already closed".to_string())
}

/// Tells the remote shell the local terminal widget resized.
#[tauri::command]
pub async fn resize_terminal(state: State<'_, AppState>, terminal_id: String, cols: u32, rows: u32) -> Result<(), String> {
    let terminals = state.terminals.lock().await;
    let tx = terminals.get(&terminal_id).ok_or_else(|| "terminal already closed".to_string())?;
    tx.send(TerminalInput::Resize { cols, rows }).map_err(|_| "terminal already closed".to_string())
}

/// Ends an open terminal: dropping its input sender closes the remote shell
/// (see `ssh_session::open_terminal`'s doc comment), which ends the
/// `open_terminal` forwarding task above and emits the final `terminal://closed`.
#[tauri::command]
pub async fn close_terminal(state: State<'_, AppState>, terminal_id: String) -> Result<(), String> {
    state.terminals.lock().await.remove(&terminal_id);
    Ok(())
}
