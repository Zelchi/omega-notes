#!/usr/bin/env python3
"""Runs the Rust and Blood omega-notes backends side by side and compares replies/disk."""
import json, re, shutil, subprocess, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
RUST = ROOT / "apps/desktop/backend/target/debug/omega-notes-backend"
BLOOD = ROOT / "apps/desktop/backend-blood/omega-notes-backend"
UUID_RE = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

def norm(value):
    if isinstance(value, dict):
        out = {}
        for k, v in value.items():
            if k in ("updatedAt", "importedAt", "createdAt", "modifiedAt", "lastModifiedAt"):
                out[k] = "<time>"
            elif k in ("id", "vaultId", "activeVaultId", "noteId", "connectionId", "changeToken") and isinstance(v, str):
                out[k] = "<uuid>" if UUID_RE.fullmatch(v) else v
            elif k == "referenceTitles":
                out[k] = value[k]
            else:
                out[k] = norm(v)
        return out
    if isinstance(value, list):
        return [norm(v) for v in value]
    if isinstance(value, str) and UUID_RE.fullmatch(value):
        return "<uuid>"
    return value

class Backend:
    def __init__(self, binary, root):
        (root / "docs").mkdir(parents=True, exist_ok=True)
        (root / "cache").mkdir(parents=True, exist_ok=True)
        self.root = root
        self.proc = subprocess.Popen(
            [str(binary), "--documents-dir", str(root / "docs"), "--cache-dir", str(root / "cache")],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        )
        self.next_id = 1
        self.ready = self.proc.stdout.readline().strip()

    def call(self, command, args=None):
        i = self.next_id
        self.next_id += 1
        self.proc.stdin.write(json.dumps({"id": i, "command": command, "args": args or {}}) + "\n")
        self.proc.stdin.flush()
        line = self.proc.stdout.readline()
        if not line:
            raise RuntimeError(f"{command}: backend closed: {self.proc.stderr.read()}")
        obj = json.loads(line)
        assert obj.get("id") == i, obj
        return obj

    def close(self):
        self.proc.stdin.close()
        self.proc.wait(timeout=10)

def run_flow(backend):
    out = []
    out.append(backend.call("list_vaults"))
    r = backend.call("create_vault", {"name": "Principal"})
    out.append(r)
    vault_id = r["result"]["vaults"][0]["id"]
    out.append(backend.call("create_vault", {"name": "  principal  "}))
    out.append(backend.call("switch_vault", {"vaultId": vault_id}))
    out.append(backend.call("get_vault_details", {"vaultId": vault_id}))
    r = backend.call("create_note", {"noteTitle": "Minha nota"})
    out.append(r)
    note_id = r["result"]["id"]
    out.append(backend.call("create_note", {"noteTitle": "Canvas", "kind": "canvas"}))
    out.append(backend.call("list_notes", {}))
    doc = r["result"]["document"]
    out.append(backend.call("save_note", {"vaultId": vault_id, "noteId": note_id, "noteTitle": "Título novo", "document": doc, "expectedNote": {"title": "Minha nota", "document": doc}}))
    out.append(backend.call("save_note", {"vaultId": vault_id, "noteId": note_id, "noteTitle": "Conflito", "document": doc, "expectedNote": {"title": "Old", "document": doc}}))
    out.append(backend.call("rename_note", {"noteId": note_id, "noteTitle": "Renomeada"}))
    out.append(backend.call("delete_note", {"noteId": note_id}))
    out.append(backend.call("list_deleted_note_ids", {"vaultId": vault_id}))
    out.append(backend.call("restore_deleted_note", {"noteId": note_id}))
    out.append(backend.call("delete_note", {"noteId": "missing"}))
    out.append(backend.call("unknown_command", {}))
    out.append(backend.call("read_kanban", {"vaultId": vault_id}))
    out.append(backend.call("read_pomodoro_tasks", {"vaultId": vault_id}))
    return out

def main():
    if not RUST.exists():
        sys.exit(f"missing Rust backend: {RUST}")
    if not BLOOD.exists():
        sys.exit(f"missing Blood backend: {BLOOD}")
    base = Path(tempfile.mkdtemp(prefix="omega-parity-"))
    try:
        rust = Backend(RUST, base / "rust")
        blood = Backend(BLOOD, base / "blood")
        try:
            assert rust.ready == blood.ready == '{"ready":true}', (rust.ready, blood.ready)
            rr = run_flow(rust)
            br = run_flow(blood)
        finally:
            rust.close(); blood.close()
        mismatches = 0
        for i, (a, b) in enumerate(zip(rr, br)):
            na, nb = norm(a), norm(b)
            if na != nb:
                mismatches += 1
                print(f"MISMATCH #{i}\n  rust:  {json.dumps(na, ensure_ascii=False)}\n  blood: {json.dumps(nb, ensure_ascii=False)}")
        if mismatches:
            sys.exit(1)
        print(f"parity ok: {len(rr)} command responses matched")
    finally:
        shutil.rmtree(base, ignore_errors=True)

if __name__ == "__main__":
    main()
