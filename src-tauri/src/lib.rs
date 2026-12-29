mod commands;
mod state;
mod updater_v2;

use state::AppState;
use tauri::{
    menu::{MenuBuilder, MenuItemBuilder},
    tray::TrayIconBuilder,
    Emitter, Manager,
};
use trm_core::transfer::EngineEvent;

/// `decorations: false` (custom titlebar) drops the native frame entirely on
/// Windows, including the rounded corners + drop shadow Windows 11 normally
/// gives every top-level window. DWM lets an app opt back into just the
/// corner rounding via `DWMWA_WINDOW_CORNER_PREFERENCE` - purely cosmetic
/// and safe to no-op if the call fails (older Windows, remote desktop, a
/// quirky driver), so no error is ever surfaced for it. Windows 10 has no
/// such attribute and silently ignores it, which matches the spec: it stays
/// square there.
#[cfg(target_os = "windows")]
fn apply_rounded_corners(window: &tauri::WebviewWindow) {
    use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND};

    if let Ok(hwnd) = window.hwnd() {
        let preference = DWMWCP_ROUND;
        unsafe {
            let _ = DwmSetWindowAttribute(
                hwnd,
                DWMWA_WINDOW_CORNER_PREFERENCE,
                &preference as *const _ as *const std::ffi::c_void,
                std::mem::size_of_val(&preference) as u32,
            );
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn apply_rounded_corners(_window: &tauri::WebviewWindow) {}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
/// Crash-loop protection + the self-swap's crash-repair pass - both run
/// before `tauri::Builder` is even constructed, so they catch a crash so
/// early the webview never loads. See `updater_v2::guardian`'s doc comment
/// for why this needs its own hand-rolled app-data path instead of Tauri's
/// resolver, and `updater_v2::mod`'s top-level note on what in this module
/// tree is genuinely verified vs. real-but-untested-on-Windows.
///
/// Returns `true` if this process should proceed to `tauri::Builder::default()`
/// normally, `false` if it just handed off to a rolled-back last-known-good
/// version (or tried to and failed) and must exit without ever showing a window.
fn run_startup_guardian() -> bool {
    use updater_v2::guardian::{self, StartupDecision};
    use updater_v2::swap;

    let version = env!("CARGO_PKG_VERSION");
    let Some(app_data_dir) = guardian::default_app_data_dir("com.trmconnect.app") else {
        return true; // can't even find where the journal/boot-state would live - proceed normally rather than block startup entirely
    };

    let _ = swap::repair_at_startup(&app_data_dir, version);

    let locked_version = match guardian::on_process_start(&app_data_dir, version) {
        StartupDecision::Proceed | StartupDecision::ProceedOnSecondChance => return true,
        StartupDecision::JustLocked { locked_version } => locked_version,
        StartupDecision::AlreadyLocked => version.to_string(),
    };

    let state = guardian::load(&app_data_dir);
    let Some(good_version) = state.good_versions.first() else {
        // No known-good version to fall back to (e.g. this is the very
        // first install and it's already crashing) - nothing safe to do
        // but let it proceed and show its own error UI/log as normal.
        return true;
    };
    let Ok(current_exe) = std::env::current_exe() else { return true };
    let Some(install_dir) = current_exe.parent() else { return true };
    let Some(app_name) = current_exe.file_name().and_then(|n| n.to_str()) else { return true };

    match swap::rollback_to_last_good(install_dir, app_name, &locked_version, good_version) {
        Ok(()) => false,
        Err(e) => {
            log::error!("rollback to last-known-good version {good_version} failed: {e:?}");
            true // the rollback itself failed - better to still try starting normally than to leave the user with nothing
        }
    }
}

pub fn run() {
    if !run_startup_guardian() {
        return;
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_os::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .setup(|app| {
            if let Some(window) = app.get_webview_window("main") {
                apply_rounded_corners(&window);
            }

            // Mirrors `run_startup_guardian`'s own ~"stayed up a bit"
            // window: once the app has actually been running this long
            // without the whole process dying, this version is confirmed
            // good - clears any crash-loop count and becomes an eligible
            // Time Machine entry. 5s, not "first frame rendered", on
            // purpose: a crash in the first few seconds of real use (not
            // just a successful paint) is exactly what this guards against.
            if let Some(app_data_dir) = updater_v2::guardian::default_app_data_dir("com.trmconnect.app") {
                let version = env!("CARGO_PKG_VERSION").to_string();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(std::time::Duration::from_secs(5)).await;
                    updater_v2::guardian::confirm_boot_success(&app_data_dir, &version);
                });
            }

            // Always on, not just in debug builds - a user hitting a real
            // bug in a release build is exactly who "Report a problem" (see
            // commands::diagnostics) needs a log file from. Rotates once a
            // file passes 5 MB, keeping the 5 most recent.
            app.handle().plugin(
                tauri_plugin_log::Builder::default()
                    .level(log::LevelFilter::Info)
                    .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepSome(5))
                    .max_file_size(5 * 1024 * 1024)
                    .build(),
            )?;

            // `AppState::new` builds the `TransferEngine`, which spawns its
            // background dispatcher via `tokio::spawn` and therefore needs
            // an entered Tokio runtime context - the setup closure itself
            // runs on Tauri's event loop thread, outside of one.
            let state = tauri::async_runtime::block_on(async { AppState::new() })?;
            let mut events = state.transfer_engine.subscribe();
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                loop {
                    match events.recv().await {
                        Ok(EngineEvent::Progress {
                            task_id,
                            transferred_bytes,
                            total_bytes,
                            speed_bps,
                            eta_secs,
                        }) => {
                            let _ = handle.emit(
                                "transfer://progress",
                                serde_json::json!({
                                    "taskId": task_id,
                                    "transferredBytes": transferred_bytes,
                                    "totalBytes": total_bytes,
                                    "speedBps": speed_bps,
                                    "etaSecs": eta_secs,
                                }),
                            );
                        }
                        Ok(EngineEvent::StatusChanged { task_id, status, error }) => {
                            let _ = handle.emit(
                                "transfer://status",
                                serde_json::json!({
                                    "taskId": task_id,
                                    "status": status,
                                    "error": error,
                                }),
                            );
                        }
                        Ok(EngineEvent::ChecksumComputed { task_id, checksum }) => {
                            let _ = handle.emit(
                                "transfer://checksum",
                                serde_json::json!({
                                    "taskId": task_id,
                                    "checksum": checksum,
                                }),
                            );
                        }
                        Ok(EngineEvent::QueueReordered) => {
                            let _ = handle.emit("transfer://queue-reordered", ());
                        }
                        Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                        Err(tokio::sync::broadcast::error::RecvError::Closed) => break,
                    }
                }
            });

            app.manage(state);
            app.manage(commands::beta_update::BetaUpdateState::new());
            app.manage(commands::tray::TrayState::new());

            // The tray icon reuses the app's own window icon (set in
            // tauri.conf.json's `bundle.icon`) rather than a second asset -
            // one less thing to keep in sync, and Windows scales it down
            // for the notification area fine on its own.
            let open_item = MenuItemBuilder::with_id("open", "Open TRM-Connect").build(app)?;
            let check_updates_item = MenuItemBuilder::with_id("check-updates", "Check for updates").build(app)?;
            let pause_all_item = MenuItemBuilder::with_id("pause-all", "Pause all transfers").build(app)?;
            let resume_all_item = MenuItemBuilder::with_id("resume-all", "Resume all transfers").build(app)?;
            let quit_item = MenuItemBuilder::with_id("quit", "Quit").build(app)?;
            let tray_menu = MenuBuilder::new(app)
                .item(&open_item)
                .separator()
                .item(&check_updates_item)
                .item(&pause_all_item)
                .item(&resume_all_item)
                .separator()
                .item(&quit_item)
                .build()?;

            TrayIconBuilder::with_id("main")
                .icon(app.default_window_icon().cloned().ok_or("no default window icon")?)
                .tooltip("TRM-Connect")
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "open" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }
                    "check-updates" => {
                        let _ = app.emit("tray://check-updates", ());
                    }
                    "pause-all" => {
                        let _ = app.emit("tray://pause-all-transfers", ());
                    }
                    "resume-all" => {
                        let _ = app.emit("tray://resume-all-transfers", ());
                    }
                    "quit" => {
                        app.state::<commands::tray::TrayState>().request_quit();
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.close();
                        } else {
                            app.exit(0);
                        }
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let tauri::tray::TrayIconEvent::Click {
                        button: tauri::tray::MouseButton::Left,
                        button_state: tauri::tray::MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let visible = window.is_visible().unwrap_or(false);
                            if visible {
                                let _ = window.hide();
                            } else {
                                let _ = window.show();
                                let _ = window.unminimize();
                                let _ = window.set_focus();
                            }
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::sites::list_sites,
            commands::sites::save_site,
            commands::sites::delete_site,
            commands::sites::take_healed_sites,
            commands::connection::connect_saved_site,
            commands::connection::quick_connect,
            commands::connection::disconnect,
            commands::connection::ping_site,
            commands::portable::is_portable_mode,
            commands::portable::set_portable_mode,
            commands::diagnostics::export_diagnostics,
            commands::diagnostics::get_diagnostics_info,
            commands::diagnostics::is_per_machine_install,
            commands::diagnostics::is_autostart_launch,
            commands::tray::take_quit_requested,
            commands::tray::set_tray_tooltip,
            commands::ssh_keys::list_ssh_keys,
            commands::ssh_keys::generate_ssh_key,
            commands::ssh_keys::import_ssh_key,
            commands::ssh_keys::rename_ssh_key,
            commands::ssh_keys::delete_ssh_key,
            commands::quick_access::known_folders,
            commands::quick_access::list_drives,
            commands::sync::diff_directories,
            commands::cloud_sync::cloud_sync_push,
            commands::cloud_sync::cloud_sync_pull,
            commands::browse::list_remote_dir,
            commands::browse::remote_canonicalize,
            commands::browse::remote_mkdir,
            commands::browse::remote_remove_file,
            commands::browse::remote_remove_dir,
            commands::browse::remote_remove_empty_dir,
            commands::browse::remote_rename,
            commands::browse::remote_chmod,
            commands::browse::remote_chmod_recursive,
            commands::browse::remote_stat,
            commands::browse::quick_look_remote,
            commands::browse::open_remote_in_external_editor,
            commands::terminal::open_terminal,
            commands::terminal::write_terminal,
            commands::terminal::resize_terminal,
            commands::terminal::close_terminal,
            commands::site_import::import_sites_from_file,
            commands::config_export::export_config,
            commands::config_export::import_config,
            commands::beta_update::check_beta_update,
            commands::beta_update::download_beta_update,
            commands::beta_update::install_beta_update,
            commands::update_v2::check_for_update_v2,
            commands::update_v2::download_and_stage_update_v2,
            commands::update_v2::apply_update_v2,
            commands::update_v2::handover_launch_token,
            commands::update_v2::receive_handover_state,
            commands::update_v2::report_handover_ready,
            commands::update_v2::list_time_machine_versions,
            commands::update_v2::switch_to_previous_version,
            commands::update_v2::needs_program_files_migration,
            commands::update_v2::migrate_off_program_files,
            commands::browse::read_text_preview,
            commands::browse::write_text_file,
            commands::browse::quick_look_save_remote,
            commands::browse::list_local_dir,
            commands::browse::local_mkdir,
            commands::browse::local_remove_file,
            commands::browse::local_remove_dir,
            commands::browse::local_remove_empty_dir,
            commands::browse::local_rename,
            commands::browse::local_home_dir,
            commands::browse::local_stat,
            commands::transfer::enqueue_download,
            commands::transfer::enqueue_upload,
            commands::transfer::list_transfers,
            commands::transfer::pause_transfer,
            commands::transfer::resume_transfer,
            commands::transfer::cancel_transfer,
            commands::transfer::retry_transfer,
            commands::transfer::pause_all_transfers,
            commands::transfer::resume_all_transfers,
            commands::transfer::cancel_all_transfers,
            commands::transfer::reorder_transfer,
            commands::transfer::prioritize_transfer,
            commands::transfer::set_global_bandwidth_limit,
            commands::transfer::set_max_concurrent_transfers,
            commands::transfer::set_transfer_bandwidth_limit,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
