#!/usr/bin/env python3
"""Runs the Rust and Blood omega-notes backends side by side and compares replies/disk."""
import json, re, shutil, subprocess, sys, tempfile, time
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
    if isinstance(value, str):
        if UUID_RE.fullmatch(value):
            return "<uuid>"
        value = re.sub(r"127\.0\.0\.1:\d+", "127.0.0.1:<port>", value)
        value = re.sub(r"/media/[0-9a-f-]{36}/", "/media/<token>/", value)
        value = re.sub(r"/audio/[0-9a-f-]{36}\.", "/audio/<uuid>.", value)
        value = re.sub(r"/music/[0-9a-f-]{36}/[0-9a-f-]{36}", "/music/<token>/<uuid>", value)
        return value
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

def run_flow(backend, base):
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
    time.sleep(0.02)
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
    audio = base / "song.mp3"
    audio.write_bytes(b"0123456789")
    r = backend.call("import_note_media", {"sourcePath": str(audio), "mediaType": "audio"})
    out.append(r)
    r = backend.call("note_media_stream_url", {"mediaId": r["result"], "mediaType": "audio"})
    out.append(r)
    pdf = base / "book.pdf"
    pdf.write_bytes(b"%PDF-1.7\nminimal fixture")
    out.append(backend.call("read_pdf_documents", {"vaultId": vault_id}))
    r = backend.call("import_pdf_document", {"vaultId": vault_id, "sourcePath": str(pdf), "title": "  Meu livro  "})
    out.append(r)
    doc_id = r["result"]["id"]
    out.append(backend.call("rename_pdf_document", {"vaultId": vault_id, "documentId": doc_id, "title": "Renomeado"}))
    out.append(backend.call("save_pdf_progress", {"vaultId": vault_id, "documentId": doc_id, "page": 2, "pageCount": 10}))
    out.append(backend.call("read_pdf_documents", {"vaultId": vault_id}))
    hid = "018f4f1a-7b2c-7abc-8def-0123456789ab"
    highlight = {"id": hid, "page": 2, "text": "trecho", "rects": [{"x": 0.1, "y": 0.2, "width": 0.3, "height": 0.04}]}
    out.append(backend.call("add_pdf_highlight", {"vaultId": vault_id, "documentId": doc_id, "highlight": highlight}))
    out.append(backend.call("read_pdf_highlights", {"vaultId": vault_id, "documentId": doc_id}))
    out.append(backend.call("delete_pdf_highlight", {"vaultId": vault_id, "documentId": doc_id, "highlightId": hid}))
    out.append(backend.call("delete_pdf_document", {"vaultId": vault_id, "documentId": doc_id}))
    out.append(backend.call("music_stream_url", {"url": "https://radio.example/live.mp3"}))
    out.append(backend.call("music_stream_url", {"url": "http://radio.example/live.mp3"}))
    out.append(backend.call("music_stream_url", {"url": "https://127.0.0.1/live.mp3"}))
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
            rr = run_flow(rust, base)
            br = run_flow(blood, base)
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
