//! "Seamless switch": TRM-Connect's own self-update mechanism, replacing
//! the NSIS-installer-driven flow `tauri-plugin-updater` ran in 1.1.x.
//! From 1.2.0 on, an update never launches an installer, shows a window,
//! or triggers UAC - the installer stays only for the very first install.
//!
//! ## Why both `latest.json` and `update-v2.json` get published
//! `latest.json` (plus the regular NSIS/MSI installer assets) keeps
//! getting published by CI so an install still on 1.1.x or older - which
//! only knows `tauri-plugin-updater`'s format - can still find *an*
//! update and get onto 1.2.0 the old way, once. From then on it's fully
//! on the new mechanism and never touches `latest.json` again. See
//! `mod.rs`'s sibling modules for each piece; `manifest.rs` is the only
//! one safe to fully trust without a real Windows run (pure parsing/
//! verification logic, unit-tested here on every platform CI runs on).
//!
//! ## What this pass actually implements vs. documents as a gap
//! Built, with real logic and unit tests wherever the logic itself is
//! platform-independent (manifest verification, the journal's state
//! machine, the crash-guardian's counter, the handover protocol's
//! message schema): the full mechanism as specified. The Windows-only
//! parts - the live file swap of a *running* executable, and the actual
//! named-pipe transport between two running processes - are real,
//! `#[cfg(windows)]` implementations, but this sandbox has no Windows
//! machine to run them on. They are unverified beyond compiling and
//! passing a code review; treat every `#[cfg(windows)]` function in this
//! module tree as needing a real pass on real Windows (ideally via the
//! CI E2E job `C7` sets up) before it ever reaches a real user, per the
//! explicit risk this was built under.
pub mod guardian;
pub mod handover;
pub mod journal;
pub mod manifest;
pub mod migrate;
pub mod swap;
