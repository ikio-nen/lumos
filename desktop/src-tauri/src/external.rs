// Guards for the two places where Lumos hands something to the system: opening links and running updates.

use base64::Engine;
use minisign_verify::{PublicKey, Signature};
use tauri::Url;

/// Public half of the update signing key (`tauri signer generate`). Empty means updates are refused.
const UPDATE_PUBKEY: &str = include_str!("../update-key.pub");

/// Accept https links, or plain http to this machine only. Returns the normalized URL.
pub fn checked_url(raw: &str) -> Result<Url, String> {
    let url = Url::parse(raw.trim()).map_err(|_| "Invalid URL".to_string())?;
    let allowed = match url.scheme() {
        "https" => true,
        "http" => matches!(url.host_str(), Some("localhost" | "127.0.0.1")),
        _ => false,
    };
    if allowed {
        Ok(url)
    } else {
        Err("Only HTTPS or localhost URLs may be opened".to_string())
    }
}

/// Check an installer against the built-in public key. The signature must be made offline with
/// `tauri signer sign --app-version`, so neither the server nor its admin token can approve a binary,
/// or pass off an old one as an update.
pub fn verify_update(installer: &[u8], signature: &str, current: &str) -> Result<(), String> {
    verify_with_key(UPDATE_PUBKEY, installer, signature, current)
}

fn verify_with_key(pubkey: &str, installer: &[u8], signature: &str, current: &str) -> Result<(), String> {
    if pubkey.trim().is_empty() {
        return Err("This build has no update key. Download the installer from the website instead.".to_string());
    }
    if signature.trim().is_empty() {
        return Err("This update is not signed, so it was not installed".to_string());
    }
    let key = PublicKey::decode(&unwrap_base64(pubkey)?).map_err(|e| format!("Bad update key: {e}"))?;
    let sig = Signature::decode(&unwrap_base64(signature)?).map_err(|e| format!("Bad update signature: {e}"))?;
    key.verify(installer, &sig, false)
        .map_err(|_| "Update signature does not match, so it was not installed".to_string())?;
    // The signature covers this comment too: tab-separated `name:value` fields.
    let signed = sig.trusted_comment().split('\t').find_map(|field| field.strip_prefix("version:"));
    match (signed.and_then(version_parts), version_parts(current)) {
        (Some(new), Some(old)) if new > old => Ok(()),
        (None, _) => Err("This update does not say which version it is, so it was not installed".to_string()),
        _ => Err("This update is not newer than your version, so it was not installed".to_string()),
    }
}

/// `1.10.2` as numbers, so versions compare correctly. None for anything else.
fn version_parts(version: &str) -> Option<[u64; 3]> {
    let parts: Option<Vec<u64>> = version.trim().split('.').map(|part| part.parse().ok()).collect();
    parts?.try_into().ok()
}

/// Tauri wraps minisign's text files in one more layer of base64.
fn unwrap_base64(value: &str) -> Result<String, String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(value.trim())
        .map_err(|_| "Update key or signature is not valid base64".to_string())?;
    String::from_utf8(bytes).map_err(|_| "Update key or signature is not valid text".to_string())
}

/// Open a checked URL or a verified file with its default handler. No shell parses the value.
#[cfg(target_os = "windows")]
pub fn shell_open(target: &str) -> Result<(), String> {
    use windows::core::{w, HSTRING, PCWSTR};
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let target = HSTRING::from(target);
    let code = unsafe {
        ShellExecuteW(None, w!("open"), &target, PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL)
    }
    .0 as isize;
    // ShellExecuteW reports success as any value above 32.
    if code > 32 {
        Ok(())
    } else {
        Err(format!("Windows could not open it (code {code})"))
    }
}

#[cfg(not(target_os = "windows"))]
pub fn shell_open(target: &str) -> Result<(), String> {
    let program = if cfg!(target_os = "macos") { "/usr/bin/open" } else { "xdg-open" };
    let child = crate::host::command(program)
        .arg(target)
        .spawn()
        .map_err(|e| format!("Could not open it: {e}"))?;
    check_opened(child)
}

/// A failed open exits at once with an error. A working one may stay around as long as the browser does.
#[cfg(not(target_os = "windows"))]
fn check_opened(mut child: std::process::Child) -> Result<(), String> {
    for _ in 0..20 {
        match child.try_wait() {
            Ok(Some(status)) if status.success() => return Ok(()),
            Ok(Some(status)) => return Err(format!("Could not open it ({status})")),
            _ => std::thread::sleep(std::time::Duration::from_millis(100)),
        }
    }
    std::thread::spawn(move || child.wait());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    // Throwaway key pairs; the private halves were discarded after signing "lumos test installer".
    // The first was signed with `--app-version 0.4.0`, the second without a version.
    const KEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IEJCQzMzN0U3RkEwRkRBODAKUldTQTJnLzY1emZEdXlBV3BtUWU5TVRHSnRkQUhPUHVpSE9zb3Vvd1pvY3Jvek1sYWRxZnpsSGYK";
    const SIG: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVTQTJnLzY1emZEdXpTeTJCMGdzUC8weVQxQlU1K3lhUlM4MEJtRmVoV2MrcXhVWVN3T2k1VHk4UUVnbVJxaDJKYjRNdTl2eEJvSzdIWWsvQ1RCOUVZWWJId2ZWM1U3UGdFPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk4MTk3OTAyCWZpbGU6dC5iaW4JdmVyc2lvbjowLjQuMApQZlJIVUx0V1RwdmsyaUoxZ2pIZWNFNnh5T1drNUczSG1qbjdlQXFNS25CVGFvRGpMbmpQVmhRa0wyUVhCa1A1S2FsTzZzaVdJTXprRmhTU3c0OHdBZz09Cg==";
    const UNVERSIONED_KEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDQzNEFFNjYxOTNFODc4QjIKUldTeWVPaVRZZVpLUTlPUWpJYXVjMmp5djJmcDhIeEIrVnVuc3VmUG1PWXBnQVFrbDUyNnJJWXYK";
    const UNVERSIONED_SIG: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVTeWVPaVRZZVpLUTFWLzRFSEZiT0t3ckhjeHdicnFMcG5wZWtqWktISEg5VGc5QllWaWo1ZXdSYm9OeFhoRjFBZWF5dGJBMGk4dWh3WTJubU9ua1lmc1QvRmRWeDZvZkFJPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk4MTUyMDc4CWZpbGU6dC5iaW4KQXIzUHc1eUF1bDVEdnFXdnYwTzVJQzF5NHBxMzd6NFdJa3dscGx6ZVJaaEd6TmZtaTlqcDIyVlNDYUMwckpqbFhKR3dMYVRnc3M2SDM0Wkd6b1hJQXc9PQo=";

    #[test]
    fn urls() {
        for ok in ["https://lumos.745482.xyz/a?b=1&c=2", "http://localhost:8787/", "http://127.0.0.1/"] {
            assert!(checked_url(ok).is_ok(), "{ok}");
        }
        for bad in [
            "http://localhost.evil.com/",
            "http://localhost@evil.com/",
            "http://example.com/",
            "file:///C:/Windows/System32/calc.exe",
            "calc.exe",
            "",
        ] {
            assert!(checked_url(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn update_signatures() {
        let data = b"lumos test installer";
        assert_eq!(verify_with_key(KEY, data, SIG, "0.3.9"), Ok(()));
        assert!(verify_with_key(KEY, b"tampered installer", SIG, "0.3.9").is_err());
        assert!(verify_with_key(KEY, data, "", "0.3.9").is_err());
        assert!(verify_with_key(KEY, data, "garbage", "0.3.9").is_err());
        assert!(verify_with_key("", data, SIG, "0.3.9").is_err());
    }

    #[test]
    fn refuses_updates_that_are_not_newer() {
        let data = b"lumos test installer"; // signed as 0.4.0
        assert!(verify_with_key(KEY, data, SIG, "0.4.0").is_err());
        assert!(verify_with_key(KEY, data, SIG, "0.10.0").is_err());
        let unversioned = verify_with_key(UNVERSIONED_KEY, data, UNVERSIONED_SIG, "0.3.9");
        assert!(unversioned.unwrap_err().contains("which version"));
    }

    #[cfg(not(target_os = "windows"))]
    #[test]
    fn notices_a_failed_open() {
        let run = |script: &str| {
            check_opened(std::process::Command::new("sh").args(["-c", script]).spawn().unwrap())
        };
        assert!(run("exit 0").is_ok());
        assert!(run("exit 3").is_err());
    }
}
