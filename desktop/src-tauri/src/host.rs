// Runs small system tools (perl, caffeinate, parec, xdg-open) and stops the long-lived ones on exit.

use std::collections::HashMap;
use std::process::{Child, ChildStdout, Command, Stdio};
use std::sync::Mutex;

static CHILDREN: Mutex<Option<HashMap<&'static str, Child>>> = Mutex::new(None);

/// A system command that does not inherit the libraries bundled inside our AppImage.
pub fn command(program: &str) -> Command {
    let mut cmd = Command::new(program);
    // We force X11 for our own overlay; programs we launch should use the desktop's default.
    cmd.env_remove("GDK_BACKEND").env_remove("WEBKIT_DISABLE_DMABUF_RENDERER");
    if std::env::var_os("APPIMAGE").is_some() {
        for var in ["LD_LIBRARY_PATH", "GDK_PIXBUF_MODULE_FILE", "GIO_MODULE_DIR", "GTK_PATH"] {
            cmd.env_remove(var);
        }
    }
    cmd
}

/// Start a long-lived helper, replacing any earlier one with the same name.
pub fn start(name: &'static str, mut cmd: Command) -> std::io::Result<Option<ChildStdout>> {
    stop(name);
    let mut child = cmd.stdin(Stdio::null()).stderr(Stdio::null()).spawn()?;
    let stdout = child.stdout.take();
    if let Ok(mut guard) = CHILDREN.lock() {
        guard.get_or_insert_with(HashMap::new).insert(name, child);
    }
    Ok(stdout)
}

pub fn stop(name: &str) {
    let child = CHILDREN.lock().ok().and_then(|mut g| g.as_mut()?.remove(name));
    if let Some(mut child) = child {
        let _ = child.kill();
        let _ = child.wait();
    }
}

pub fn stop_all() {
    let children = CHILDREN.lock().ok().and_then(|mut g| g.take()).unwrap_or_default();
    for mut child in children.into_values() {
        let _ = child.kill();
        let _ = child.wait();
    }
}
