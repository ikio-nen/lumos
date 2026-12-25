# Lumos Engineering Rules

1. **Windows Tauri/Rust builds**: Always set `RUST_MIN_STACK=16777216` and `CARGO_BUILD_JOBS=1` before `cargo test` or `npm run tauri:build` on Windows to avoid `rustc` stack overflow / heap corruption crashes.
2. **Settings persistence parity**: Whenever adding or renaming a field in `desktop/src/types.ts` (`AppSettings`), add the exact matching snake_case field (and default) in `desktop/src-tauri/src/settings.rs` in the same change. Otherwise Rust drops the unknown field on save and resets the UI slider/toggle.
3. **SMTC timeline safety**: Keep monotonic per-track position tracking in `desktop/src-tauri/src/smtc.rs`; never re-introduce a short (e.g. 30s) `LastUpdatedTime` cutoff that snaps lyrics back to `0.0` mid-song.
4. **Public docs & secrets hygiene**: Never commit `.dev.vars`, `local-setup/`, `reference/`, or `.exe` installers. Never print secret values or internal Cloudflare/Wrangler provisioning steps in `README.md` or public web pages (`/docs`, `/listen`). Preserve required MIT/BSD-3/OFL license notices inside `LICENSE`.
