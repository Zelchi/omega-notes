use serde_json::{json, Value};
use std::{
    collections::HashMap,
    io::{BufRead, BufReader, Write},
    path::Path,
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicU64, Ordering},
        mpsc, Arc, Mutex,
    },
    thread,
    time::Duration,
};

const READY_TIMEOUT: Duration = Duration::from_secs(30);
const REQUEST_TIMEOUT: Duration = Duration::from_secs(15 * 60);

type PendingMap = Arc<Mutex<HashMap<u64, mpsc::SyncSender<Result<Value, String>>>>>;

pub struct SidecarBackend {
    child: Mutex<Child>,
    stdin: Mutex<Option<ChildStdin>>,
    pending: PendingMap,
    next_id: AtomicU64,
}

fn fail_all_pending(pending: &PendingMap, message: &str) {
    let entries = match pending.lock() {
        Ok(mut map) => map.drain().map(|(_, sender)| sender).collect::<Vec<_>>(),
        Err(_) => Vec::new(),
    };
    for sender in entries {
        let _ = sender.send(Err(message.to_owned()));
    }
}

impl SidecarBackend {
    /// Starts the Blood JSON-lines backend as a child process. Event/channel lines are passed to
    /// `on_message`; RPC responses are correlated by request id.
    pub fn spawn(
        executable: &Path,
        args: &[String],
        on_message: Box<dyn Fn(Value) + Send + Sync>,
    ) -> Result<Self, String> {
        let mut child = Command::new(executable)
            .args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit())
            .spawn()
            .map_err(|error| format!("Não foi possível iniciar o backend Blood: {error}"))?;
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| "Backend Blood sem stdin".to_string())?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| "Backend Blood sem stdout".to_string())?;
        let pending: PendingMap = Arc::new(Mutex::new(HashMap::new()));
        let (ready_tx, ready_rx) = mpsc::sync_channel::<Result<(), String>>(1);
        let reader_pending = Arc::clone(&pending);
        let on_message: Arc<dyn Fn(Value) + Send + Sync> = Arc::from(on_message);
        thread::spawn(move || {
            let mut reader = BufReader::new(stdout);
            let mut line = String::new();
            loop {
                line.clear();
                match reader.read_line(&mut line) {
                    Ok(0) => break,
                    Ok(_) => {}
                    Err(_) => break,
                }
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                let message: Value = match serde_json::from_str(trimmed) {
                    Ok(value) => value,
                    Err(_) => continue,
                };
                if message.get("ready").and_then(Value::as_bool) == Some(true) {
                    let _ = ready_tx.send(Ok(()));
                    continue;
                }
                if let Some(error) = message.get("protocolError").and_then(Value::as_str) {
                    fail_all_pending(&reader_pending, error);
                    let _ = ready_tx.send(Err(error.to_owned()));
                    break;
                }
                if message.get("event").is_some() || message.get("channel").is_some() {
                    on_message(message);
                    continue;
                }
                if let Some(id) = message.get("id").and_then(Value::as_u64) {
                    let sender = match reader_pending.lock() {
                        Ok(mut map) => map.remove(&id),
                        Err(_) => None,
                    };
                    if let Some(sender) = sender {
                        let result = match message.get("error").and_then(Value::as_str) {
                            Some(error) => Err(error.to_owned()),
                            None => Ok(message.get("result").cloned().unwrap_or(Value::Null)),
                        };
                        let _ = sender.send(result);
                    }
                }
            }
            fail_all_pending(&reader_pending, "O backend Blood encerrou");
            let _ = ready_tx.send(Err("O backend Blood encerrou antes de ficar pronto".into()));
        });
        match ready_rx.recv_timeout(READY_TIMEOUT) {
            Ok(Ok(())) => Ok(Self {
                child: Mutex::new(child),
                stdin: Mutex::new(Some(stdin)),
                pending,
                next_id: AtomicU64::new(1),
            }),
            Ok(Err(error)) => {
                let _ = child.kill();
                let _ = child.wait();
                Err(error)
            }
            Err(_) => {
                let _ = child.kill();
                let _ = child.wait();
                Err("Tempo esgotado aguardando o backend Blood".into())
            }
        }
    }

    pub fn invoke_sync(&self, command: String, args: Value) -> Result<Value, String> {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let (tx, rx) = mpsc::sync_channel(1);
        self.pending
            .lock()
            .map_err(|_| "Backend Blood indisponível".to_string())?
            .insert(id, tx);
        let line = json!({"id": id, "command": command, "args": args}).to_string() + "\n";
        let write_result = {
            let mut guard = self
                .stdin
                .lock()
                .map_err(|_| "Backend Blood indisponível".to_string())?;
            match guard.as_mut() {
                Some(stdin) => stdin
                    .write_all(line.as_bytes())
                    .and_then(|()| stdin.flush())
                    .map_err(|error| format!("Backend Blood indisponível: {error}")),
                None => Err("Backend Blood encerrado".into()),
            }
        };
        if let Err(error) = write_result {
            if let Ok(mut map) = self.pending.lock() {
                map.remove(&id);
            }
            return Err(error);
        }
        match rx.recv_timeout(REQUEST_TIMEOUT) {
            Ok(result) => result,
            Err(_) => {
                if let Ok(mut map) = self.pending.lock() {
                    map.remove(&id);
                }
                Err(format!("Backend timeout: {command}"))
            }
        }
    }

    pub fn shutdown(&self) {
        if let Ok(mut stdin) = self.stdin.lock() {
            let _ = stdin.take();
        }
        if let Ok(mut child) = self.child.lock() {
            for _ in 0..50 {
                match child.try_wait() {
                    Ok(Some(_)) => return,
                    Ok(None) => thread::sleep(Duration::from_millis(100)),
                    Err(_) => break,
                }
            }
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

impl Drop for SidecarBackend {
    fn drop(&mut self) {
        self.shutdown();
    }
}

#[cfg(test)]
mod tests {
    use super::SidecarBackend;
    use serde_json::{json, Value};
    use std::{
        path::PathBuf,
        sync::{Arc, Mutex},
        time::{SystemTime, UNIX_EPOCH},
    };

    fn backend_binary() -> Option<PathBuf> {
        if let Some(path) = std::env::var_os("OMEGA_TEST_BACKEND_BIN").map(PathBuf::from) {
            if path.is_file() {
                return Some(path);
            }
        }
        let suffix = std::env::consts::EXE_SUFFIX;
        let manifest = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
        let candidates = [
            manifest.join(format!(
                "../../backend/target/debug/omega-notes-backend{suffix}"
            )),
            manifest.join(format!(
                "../../backend/target/release/omega-notes-backend{suffix}"
            )),
        ];
        candidates.into_iter().find(|path| path.is_file())
    }

    #[test]
    fn sidecar_protocol_round_trip_and_event_forwarding() {
        let Some(binary) = backend_binary() else {
            return;
        };
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let root = std::env::temp_dir().join(format!("omega-tauri-sidecar-{nonce}"));
        let documents = root.join("docs");
        let cache = root.join("cache");
        let args = vec![
            "--documents-dir".to_owned(),
            documents.display().to_string(),
            "--cache-dir".to_owned(),
            cache.display().to_string(),
        ];
        let events: Arc<Mutex<Vec<Value>>> = Arc::new(Mutex::new(Vec::new()));
        let captured = Arc::clone(&events);
        let sidecar = SidecarBackend::spawn(
            &binary,
            &args,
            Box::new(move |message| captured.lock().unwrap().push(message)),
        )
        .expect("spawn sidecar");
        let library = sidecar
            .invoke_sync("list_vaults".into(), json!({}))
            .expect("list_vaults");
        assert!(library.get("vaults").and_then(Value::as_array).is_some());
        let created = sidecar
            .invoke_sync("create_vault".into(), json!({"name":"Sidecar"}))
            .expect("create_vault");
        assert_eq!(created["vaults"][0]["name"], "Sidecar");
        let error = sidecar
            .invoke_sync("not_a_command".into(), json!({}))
            .expect_err("unknown command fails");
        assert!(error.contains("Unknown backend command"));
        sidecar.shutdown();
        let _ = std::fs::remove_dir_all(root);
    }
}
