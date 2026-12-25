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
/// `tauri signer sign`, so neither the server nor its admin token can approve a binary.
pub fn verify_update(installer: &[u8], signature: &str) -> Result<(), String> {
    verify_with_key(UPDATE_PUBKEY, installer, signature)
}

fn verify_with_key(pubkey: &str, installer: &[u8], signature: &str) -> Result<(), String> {
    if pubkey.trim().is_empty() {
        return Err("This build has no update key. Download the installer from the website instead.".to_string());
    }
    if signature.trim().is_empty() {
        return Err("This update is not signed, so it was not installed".to_string());
    }
    let key = PublicKey::decode(&unwrap_base64(pubkey)?).map_err(|e| format!("Bad update key: {e}"))?;
    let sig = Signature::decode(&unwrap_base64(signature)?).map_err(|e| format!("Bad update signature: {e}"))?;
    key.verify(installer, &sig, false)
        .map_err(|_| "Update signature does not match, so it was not installed".to_string())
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
    let mut child = crate::host::command(program)
        .arg(target)
        .spawn()
        .map_err(|e| format!("Could not open it: {e}"))?;
    std::thread::spawn(move || child.wait());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    // Throwaway key pair; the private half was discarded after signing "lumos test installer".
    const KEY: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDQzNEFFNjYxOTNFODc4QjIKUldTeWVPaVRZZVpLUTlPUWpJYXVjMmp5djJmcDhIeEIrVnVuc3VmUG1PWXBnQVFrbDUyNnJJWXYK";
    const SIG: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVTeWVPaVRZZVpLUTFWLzRFSEZiT0t3ckhjeHdicnFMcG5wZWtqWktISEg5VGc5QllWaWo1ZXdSYm9OeFhoRjFBZWF5dGJBMGk4dWh3WTJubU9ua1lmc1QvRmRWeDZvZkFJPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk4MTUyMDc4CWZpbGU6dC5iaW4KQXIzUHc1eUF1bDVEdnFXdnYwTzVJQzF5NHBxMzd6NFdJa3dscGx6ZVJaaEd6TmZtaTlqcDIyVlNDYUMwckpqbFhKR3dMYVRnc3M2SDM0Wkd6b1hJQXc9PQo=";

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
        assert_eq!(verify_with_key(KEY, data, SIG), Ok(()));
        assert!(verify_with_key(KEY, b"tampered installer", SIG).is_err());
        assert!(verify_with_key(KEY, data, "").is_err());
        assert!(verify_with_key(KEY, data, "garbage").is_err());
        assert!(verify_with_key("", data, SIG).is_err());
    }
}
