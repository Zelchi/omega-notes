#!/usr/bin/env python3
"""Runs the Rust and Blood omega-notes backends side by side and compares replies/disk."""
import json, os, re, shutil, subprocess, sys, tempfile, time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
RUST = ROOT / "apps/desktop/backend/target/debug/omega-notes-backend"
BLOOD = ROOT / "apps/desktop/backend-blood/omega-notes-backend"
UUID_RE = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

FAKE_CODEX = r'''#!/usr/bin/env python3
import sys, json

def send(obj):
    print(json.dumps(obj), flush=True)

turns = 0
while True:
    line = sys.stdin.readline()
    if not line:
        break
    try:
        msg = json.loads(line)
    except Exception:
        continue
    i = msg.get("id")
    m = msg.get("method")
    p = msg.get("params") or {}
    if m == "initialize":
        send({"id": i, "result": {}})
    elif m == "account/read":
        send({"id": i, "result": {"account": {"type": "chatgpt", "email": "parity@example.com", "planType": "plus"}}})
    elif m == "account/login/start":
        send({"id": i, "result": {"authUrl": "https://auth.openai.com/parity"}})
    elif m == "model/list":
        send({"id": i, "result": {"data": [{"model": "gpt-5", "displayName": "GPT-5", "isDefault": True}], "nextCursor": None}})
    elif m == "config/read":
        send({"id": i, "result": {"config": {}}})
    elif m == "thread/start":
        send({"id": i, "result": {"thread": {"id": "thread-1"}}})
    elif m == "turn/start":
        turns += 1
        tid = "turn-" + str(turns)
        thread_id = p.get("threadId", "thread-1")
        text = (p.get("input") or [{}])[0].get("text", "")
        send({"id": i, "result": {"turn": {"id": tid}}})
        send({"method": "turn/started", "params": {"threadId": thread_id, "turn": {"id": tid}}})
        if text.startswith("link-approval:"):
            note_id = text.split(":", 1)[1]
            def call_tool(cid, name, args):
                send({"id": cid, "method": "item/tool/call", "params": {"threadId": thread_id, "turnId": tid, "tool": name, "arguments": args}})
                while True:
                    l = sys.stdin.readline()
                    if not l:
                        return None
                    m = json.loads(l)
                    if m.get("id") == cid:
                        return m
            read_reply = call_tool(9101, "read_note", {"noteId": note_id})
            read_text = read_reply["result"]["contentItems"][0]["text"]
            revision = json.loads(read_text).get("revision")
            link_reply = call_tool(9102, "link_note_mentions", {"noteId": note_id, "revision": revision, "mentions": [{"start": 4, "end": 10, "text": "agente", "targetId": note_id}]})
            link_text = link_reply["result"]["contentItems"][0]["text"]
            applied = json.loads(link_text).get("applied")
            send({"method": "item/agentMessage/delta", "params": {"threadId": thread_id, "turnId": tid, "itemId": "i1", "delta": "link-turn"}})
            send({"method": "item/completed", "params": {"threadId": thread_id, "turnId": tid, "item": {"type": "agentMessage", "id": "i1", "text": "link applied=" + str(applied)}}})
            send({"method": "turn/completed", "params": {"threadId": thread_id, "turn": {"id": tid, "status": "completed", "error": None}}})
            continue
        send({"method": "item/agentMessage/delta", "params": {"threadId": thread_id, "turnId": tid, "itemId": "i1", "delta": "ctx:" + text}})
        send({"method": "item/completed", "params": {"threadId": thread_id, "turnId": tid, "item": {"type": "agentMessage", "id": "i1", "text": "hello world"}}})
        send({"method": "turn/completed", "params": {"threadId": thread_id, "turn": {"id": tid, "status": "completed", "error": None}}})
'''

FAKE_CLAUDE = r'''#!/usr/bin/env python3
import sys, json, subprocess, time

def send(obj):
    print(json.dumps(obj), flush=True)

if "--version" in sys.argv:
    print("2.1.248 (Claude Code)")
    sys.exit(0)
if "auth" in sys.argv and "status" in sys.argv:
    print(json.dumps({"loggedIn": True}))
    sys.exit(0)

for line in sys.stdin:
    try:
        msg = json.loads(line)
    except Exception:
        continue
    if msg.get("type") != "user":
        continue
    text = msg.get("message", {}).get("content", [{}])[0].get("text", "")
    if text == "long":
        time.sleep(60)
        continue
    if text == "bridge":
        config_arg = sys.argv[sys.argv.index("--mcp-config") + 1]
        server = json.loads(config_arg)["mcpServers"]["omega"]
        cmd = [server["command"]] + server["args"]
        mcp = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        mcp.stdin.write(json.dumps({"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_notes","arguments":{}}}) + "\n"); mcp.stdin.flush()
        response = json.loads(mcp.stdout.readline())
        mcp.stdin.close(); mcp.wait(timeout=5)
        bridged = json.loads(response["result"]["content"][0]["text"])
        text = "bridge=" + json.dumps(bridged, sort_keys=True, separators=(",", ":"))
        send({"type":"assistant","parent_tool_use_id":None,"message":{"id":"msg-bridge","content":[{"type":"text","text":text}]}})
        send({"type":"result","is_error":False,"result":text})
        continue
    send({"type":"system","subtype":"init","mcp_servers":[{"name":"omega","status":"connected"}]})
    send({"type":"stream_event","parent_tool_use_id":None,"index":0,"event":{"type":"message_start","message":{"id":"msg-1"}}})
    send({"type":"stream_event","parent_tool_use_id":None,"index":0,"event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"hello "}}})
    send({"type":"assistant","parent_tool_use_id":None,"message":{"id":"msg-1","content":[{"type":"text","text":"hello world"}]}})
    send({"type":"result","is_error":False,"result":"hello world"})
'''


FAKE_OPENCODE = r'''#!/usr/bin/env python3
import sys, json, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

if "--version" in sys.argv:
    print("2.0.1")
    sys.exit(0)
if len(sys.argv) >= 3 and sys.argv[1] == "models":
    print("opencode/gpt-test\nopencode/big-pickle")
    sys.exit(0)
if len(sys.argv) >= 2 and sys.argv[1] == "debug":
    print(json.dumps([{"type":"document","info":{}}]))
    sys.exit(0)
if len(sys.argv) >= 2 and sys.argv[1] == "serve":
    port = int(sys.argv[sys.argv.index("--port") + 1])
    host = sys.argv[sys.argv.index("--hostname") + 1]
    lock = threading.Lock(); clients = []; sse_ready = threading.Event(); stop = threading.Event()
    def broadcast(events):
        payload = "".join("data: " + json.dumps(ev) + "\n\n" for ev in events).encode()
        with lock:
            for wfile in list(clients):
                try:
                    wfile.write(payload); wfile.flush()
                except Exception:
                    clients.remove(wfile)
    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        def log_message(self, fmt, *args): pass
        def reply(self, code, obj):
            body = json.dumps(obj).encode()
            self.send_response(code); self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body))); self.send_header("Connection", "close")
            self.end_headers(); self.wfile.write(body); self.close_connection = True
        def do_GET(self):
            if self.path == "/api/info": self.reply(200, {})
            elif self.path == "/api/event":
                self.send_response(200); self.send_header("Content-Type", "text/event-stream")
                self.send_header("Cache-Control", "no-cache"); self.send_header("Connection", "keep-alive")
                self.end_headers(); self.wfile.flush()
                with lock: clients.append(self.wfile)
                sse_ready.set()
                while not stop.is_set():
                    try: self.wfile.write(b": ping\n\n"); self.wfile.flush()
                    except Exception: break
                    time.sleep(0.1)
            elif self.path.startswith("/api/session/"): self.reply(200, {})
            else: self.reply(404, {"error":"not found"})
        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length) if length else b""
            try: body = json.loads(raw.decode() or "{}")
            except Exception: body = {}
            if self.path == "/api/session": self.reply(200, {"data":{"id":"ses_parity"}})
            elif self.path.endswith("/model"): self.reply(200, {})
            elif self.path.endswith("/interrupt"): self.reply(200, {})
            elif self.path.endswith("/prompt"):
                self.reply(200, {}); sse_ready.wait(2)
                sid = "ses_parity"
                broadcast([{"type":"message.updated","properties":{"sessionID":sid,"info":{"id":"msg_assistant","role":"assistant","sessionID":sid}}},
                    {"type":"message.part.delta","properties":{"sessionID":sid,"field":"text","messageID":"msg_assistant","partID":"part_1","delta":"opencode world"}},
                    {"type":"session.idle","properties":{"sessionID":sid}}])
            else: self.reply(404, {"error":"not found"})
        def do_DELETE(self): self.reply(200, {})
    try: ThreadingHTTPServer((host, port), Handler).serve_forever()
    except Exception: pass
    sys.exit(0)
'''

def norm(value):
    if isinstance(value, dict):
        out = {}
        for k, v in value.items():
            if k in ("updatedAt", "importedAt", "createdAt", "modifiedAt", "lastModifiedAt"):
                out[k] = "<time>"
            elif k == "remainingSeconds":
                out[k] = "<remaining>"
            elif k in ("id", "vaultId", "activeVaultId", "noteId", "connectionId", "changeToken") and isinstance(v, str):
                out[k] = "<uuid>" if UUID_RE.fullmatch(v) else v
            elif k == "referenceTitles" and isinstance(v, dict):
                out[k] = {("<uuid>" if UUID_RE.fullmatch(kk) else kk): norm(vv) for kk, vv in v.items()}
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
        value = UUID_RE.sub("<uuid>", value)
        return value
    return value

class Backend:
    def __init__(self, binary, root, env=None):
        (root / "docs").mkdir(parents=True, exist_ok=True)
        (root / "cache").mkdir(parents=True, exist_ok=True)
        self.root = root
        self.proc = subprocess.Popen(
            [str(binary), "--documents-dir", str(root / "docs"), "--cache-dir", str(root / "cache")],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=env,
        )
        self.next_id = 1
        self.aux_ids = set()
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

    def call_with_events(self, command, args=None, until_event=None):
        i = self.next_id
        self.next_id += 1
        self.proc.stdin.write(json.dumps({"id": i, "command": command, "args": args or {}}) + "\n")
        self.proc.stdin.flush()
        events = []
        response = None
        while response is None or (until_event and not any(e.get("payload", {}).get("kind") == until_event for e in events)):
            line = self.proc.stdout.readline()
            if not line:
                raise RuntimeError(f"{command}: backend closed: {self.proc.stderr.read()}")
            obj = json.loads(line)
            if obj.get("event") == "ai-event":
                events.append(obj)
            elif obj.get("event") == "ai-link-request":
                events.append(obj)
                payload = obj["payload"]
                aid = self.next_id
                self.next_id += 1
                self.aux_ids.add(aid)
                self.proc.stdin.write(json.dumps({"id": aid, "command": "complete_ai_link_request", "args": {"ticket": payload["ticket"], "connectionId": payload["connectionId"], "vaultId": payload["vaultId"], "requestId": payload["requestId"], "approved": True, "error": None}}) + "\n")
                self.proc.stdin.flush()
            elif obj.get("id") == i:
                response = obj
            elif obj.get("id") in self.aux_ids:
                self.aux_ids.discard(obj.get("id"))
            else:
                events.append(obj)
        return response, events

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
    stream_resp, stream_events = backend.call_with_events("stream_note_summaries", {"vaultId": vault_id, "observerId": "parity-observer", "resetObserverSnapshot": True, "external": True, "operationId": None, "onItem": {"__omegaChannel": "018f4f1a-7b2c-7abc-8def-0123456789ab"}})
    out.append(stream_resp)
    def stream_key(event):
        payload = event.get("payload", {})
        return (0, payload.get("data", {}).get("title", "")) if isinstance(payload, dict) and payload.get("event") == "item" else (1, "")
    stream_events.sort(key=stream_key)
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
    study_created = backend.call("create_note", {"noteTitle": "Estudo"})
    out.append(study_created)
    study_id = study_created["result"]["id"]
    study_document = json.loads(json.dumps(study_created["result"]["document"]))
    study_document["elements"][0]["text"] = "Linha um com muitas palavras para estudar e revisar o conteúdo com calma agora.\nLinha dois com muitas palavras para estudar e revisar o conteúdo com calma agora.\nLinha três com muitas palavras para estudar e revisar o conteúdo com calma agora.\nLinha quatro com muitas palavras para estudar e revisar o conteúdo com calma agora."
    out.append(backend.call("save_note", {"vaultId": vault_id, "noteId": study_id, "noteTitle": "Estudo", "document": study_document, "expectedNote": {"title": "Estudo", "document": study_created["result"]["document"]}}))
    study_request = "33333333-3333-7333-8333-333333333333"
    study_items = [{"itemId": "item-1", "candidateId": study_id, "noteId": study_id, "sourceIds": [study_id], "supportingNoteIds": []}]
    out.append(backend.call("prepare_study_context", {"vaultId": vault_id, "requestId": study_request, "items": study_items}))
    out.append(backend.call("validate_study_context", {"vaultId": vault_id, "requestId": study_request}))
    out.append(backend.call("release_study_context", {"requestId": study_request}))
    out.append(backend.call("validate_study_context", {"vaultId": vault_id, "requestId": study_request}))
    deck_id = "44444444-4444-7444-8444-444444444444"
    deck = {"id": deck_id, "kind": "flashcards", "title": "Deck parity", "createdAt": 1700000000000, "sourceNoteId": study_id, "items": [{"question": "Pergunta?", "answer": "Resposta", "options": [], "correctIndex": None, "explanation": "", "sources": [study_id]}]}
    out.append(backend.call("save_study", {"vaultId": vault_id, "study": deck}))
    invalid_deck = {"id": deck_id, "kind": "flashcards", "title": "Deck inválido", "createdAt": 1700000000000, "sourceNoteId": study_id, "items": []}
    out.append(backend.call("save_study", {"vaultId": vault_id, "study": invalid_deck}))
    out.append(backend.call("read_study", {"vaultId": vault_id, "studyId": deck_id, "kind": "flashcards"}))
    progress = {"items": [{"itemIndex": 0, "attempts": 1, "correct": 1, "timeouts": 0, "lastOutcome": "correct", "lastReviewedAt": 1700000000000, "dueAt": 1700086400000, "intervalDays": 1, "streak": 1}]}
    out.append(backend.call("save_study_progress", {"vaultId": vault_id, "studyId": deck_id, "kind": "flashcards", "progress": progress}))
    out.append(backend.call("read_study", {"vaultId": vault_id, "studyId": deck_id, "kind": "flashcards"}))
    studies_resp, studies_events = backend.call_with_events("read_studies", {"vaultId": vault_id, "onItem": {"__omegaChannel": "018f4f1a-7b2c-7abc-8def-0123456789ab"}})
    out.append(studies_resp)
    stream_events.extend(studies_events)
    out.append(backend.call("delete_study", {"vaultId": vault_id, "studyId": deck_id, "kind": "flashcards"}))
    return out, stream_events

def run_ai_flow(backend, vault_id):
    responses = []
    event_groups = []
    responses.append(backend.call_with_events("ai_connect")[0])
    responses.append(backend.call_with_events("ai_status")[0])
    responses.append(backend.call_with_events("ai_models")[0])
    responses.append(backend.call_with_events("ai_login")[0])
    chat = {"messages": [{"id": "old-1", "role": "user", "text": "previous context"}], "referenceTitles": {}, "draft": "", "model": "", "effort": "", "fast": False}
    responses.append(backend.call("save_ai_chat", {"vaultId": vault_id, "providerId": "codex", "chat": chat}))
    first_request = "11111111-1111-7111-8111-111111111111"
    r, events = backend.call_with_events("ai_send", {"vaultId": vault_id, "requestId": first_request, "text": "primeira", "fast": False}, until_event="completed")
    responses.append(r)
    event_groups.append(events)
    responses.append(backend.call("ai_steer", {"vaultId": vault_id, "requestId": first_request, "text": "mais"}))
    second_request = "22222222-2222-7222-8222-222222222222"
    r, events = backend.call_with_events("ai_send", {"vaultId": vault_id, "requestId": second_request, "text": "segunda", "fast": False}, until_event="completed")
    responses.append(r)
    event_groups.append(events)
    note_created = backend.call("create_note", {"noteTitle": "Alvo Link"}); responses.append(note_created)
    link_note_id = note_created["result"]["id"]
    link_doc = json.loads(json.dumps(note_created["result"]["document"]))
    link_doc["elements"][0]["text"] = "Ver agente confiável"
    responses.append(backend.call("save_note", {"vaultId": vault_id, "noteId": link_note_id, "noteTitle": "Alvo Link", "document": link_doc, "expectedNote": {"title": "Alvo Link", "document": note_created["result"]["document"]}}))
    req_link = "12121212-1212-7121-8121-121212121212"
    r, events = backend.call_with_events("ai_send", {"vaultId": vault_id, "requestId": req_link, "text": "link-approval:" + link_note_id, "fast": False}, until_event="completed")
    responses.append(r)
    event_groups.append(events)
    responses.append(backend.call_with_events("ai_cancel", {"vaultId": vault_id, "clear": False, "requestId": second_request})[0])
    responses.append(backend.call_with_events("ai_disconnect")[0])
    responses.append(backend.call_with_events("ai_status")[0])
    return responses, event_groups


def run_admin_flow(backend, vault_id, base):
    out = []
    out.append(backend.call("cancel_note_read", {"operationId": "99999999-9999-7999-8999-999999999999"}))
    changes = backend.call("notes_changes", {"vaultId": vault_id, "observerId": "admin-observer", "operationId": "99999999-9999-7999-8999-999999999998"})
    out.append(changes)
    token = changes.get("result", {}).get("changeToken") if isinstance(changes.get("result"), dict) else None
    if isinstance(token, str):
        out.append(backend.call("acknowledge_note_changes", {"observerId": "admin-observer", "changeToken": token}))
    notes = backend.call("list_notes", {}); out.append(notes)
    if notes.get("result", {}).get("notes"):
        out.append(backend.call("get_note", {"vaultId": vault_id, "noteId": notes["result"]["notes"][0]["id"], "operationId": None}))
    out.append(backend.call("list_deleted_notes", {}))
    out.append(backend.call("updater_ready", {}))
    out.append(backend.call("fetch_url_title", {"url": "http://127.0.0.1/titulo"}))
    out.append(backend.call("fetch_url_title", {"url": "not-a-url"}))
    out.append(backend.call("updater_check", {}))
    out.append(backend.call("updater_download", {"version": "99.0.0"}))
    out.append(backend.call("updater_install", {"version": "99.0.0"}))
    chat = {"messages": [], "referenceTitles": {}, "draft": "rascunho", "model": "sonnet", "effort": "low", "fast": False}
    out.append(backend.call("save_ai_chat", {"vaultId": vault_id, "providerId": "claude", "chat": chat}))
    out.append(backend.call("read_ai_chat", {"vaultId": vault_id, "providerId": "claude"}))
    out.append(backend.call("clear_ai_chats", {}))
    out.append(backend.call("read_ai_chat", {"vaultId": vault_id, "providerId": "claude"}))
    out.append(backend.call("ai_installed_providers", {}))
    out.append(backend.call("list_note_media", {}))
    imported_audio = backend.call("import_note_media", {"sourcePath": str(base / "song.mp3"), "mediaType": "audio"})
    out.append(imported_audio)
    if isinstance(imported_audio.get("result"), str):
        out.append(backend.call("delete_note_media", {"mediaId": imported_audio["result"], "mediaType": "audio"}))
    png = bytes([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3])
    png_path = base / "admin.png"; png_path.write_bytes(png)
    out.append(backend.call("import_note_image", {"sourcePath": str(png_path)}))
    out.append(backend.call("import_clipboard_image", {"bytes": list(png)}))
    out.append(backend.call("resolve_note_image_path", {"vaultId": vault_id, "imageId": "../../outside"}))
    card = {"id": "aaaaaaaa-aaaa-7aaa-8aaa-aaaaaaaaaaaa", "title": "Card Admin", "status": "toDo", "priority": "high", "labels": ["a", "b"], "dueDate": "2026-01-02", "noteId": None, "position": None, "createdAt": None, "updatedAt": None}
    card = {k: v for k, v in card.items() if v is not None}
    out.append(backend.call("save_kanban", {"vaultId": vault_id, "items": [card], "wipLimits": {"toDo": 3}}))
    out.append(backend.call("read_kanban", {"vaultId": vault_id}))
    task = {"id": "bbbbbbbb-bbbb-7bbb-8bbb-bbbbbbbbbbbb", "title": "Tarefa Admin", "completed": False, "position": 1}
    out.append(backend.call("save_pomodoro_tasks", {"vaultId": vault_id, "tasks": [task]}))
    out.append(backend.call("read_pomodoro_tasks", {"vaultId": vault_id}))
    out.append(backend.call("set_pomodoro_settings", {"focusMinutes": 30, "shortBreakMinutes": 6, "longBreakMinutes": 20, "cyclesBeforeLongBreak": 3}))
    out.append(backend.call("read_pomodoro_timer", {}))
    out.append(backend.call("start_pomodoro_timer", {}))
    out.append(backend.call("pause_pomodoro_timer", {}))
    out.append(backend.call("reset_pomodoro_timer", {}))
    out.append(backend.call("next_pomodoro_phase", {}))
    out.append(backend.call("initialize_pomodoro_timer", {"focusMinutes": 25, "shortBreakMinutes": 5, "longBreakMinutes": 15, "cyclesBeforeLongBreak": 4}))
    pdf = base / "admin.pdf"; pdf.write_bytes(b"%PDF-1.7\nminimal fixture")
    r = backend.call("import_pdf_document", {"vaultId": vault_id, "sourcePath": str(pdf), "title": "PDF Admin"}) ; out.append(r)
    doc_id = r["result"]["id"]
    out.append(backend.call("pdf_document_stream_url", {"vaultId": vault_id, "documentId": doc_id}))
    hid = "018f4f1a-7b2c-7abc-8def-abcdef012345"
    highlight = {"id": hid, "page": 1, "text": "admin", "rects": [{"x": 0.1, "y": 0.2, "width": 0.3, "height": 0.04}], "color": "yellow"}
    out.append(backend.call("add_pdf_highlight", {"vaultId": vault_id, "documentId": doc_id, "highlight": highlight}))
    updated = dict(highlight); updated["color"] = "green"; updated["text"] = "admin atualizado"
    out.append(backend.call("update_pdf_highlight", {"vaultId": vault_id, "documentId": doc_id, "highlight": updated}))
    out.append(backend.call("read_pdf_highlights", {"vaultId": vault_id, "documentId": doc_id}))
    out.append(backend.call("delete_pdf_highlight", {"vaultId": vault_id, "documentId": doc_id, "highlightId": hid}))
    out.append(backend.call("delete_pdf_document", {"vaultId": vault_id, "documentId": doc_id}))
    listed = backend.call("list_vaults"); out.append(listed)
    created = backend.call("create_vault", {"name": "AdminVault"}); out.append(created)
    admin_vault = next(v["id"] for v in created["result"]["vaults"] if v["name"] == "AdminVault")
    out.append(backend.call("rename_vault", {"vaultId": admin_vault, "vaultName": "Admin Renomeado"}))
    listed2 = backend.call("list_vaults"); out.append(listed2)
    ids = [v["id"] for v in listed2["result"]["vaults"]]
    out.append(backend.call("reorder_vaults", {"vaultIds": list(reversed(ids))}))
    out.append(backend.call("delete_vault", {"vaultId": admin_vault}))
    return out

def run_cli_flow(backend, vault_id):
    responses = []
    event_groups = []
    r, _ = backend.call_with_events("ai_cli_connect", {"providerId": "claude"})
    responses.append(r)
    responses.append(backend.call("ai_cli_models", {"providerId": "claude"}))
    responses.append(backend.call("ai_cli_login", {"providerId": "claude"}))
    req1 = "55555555-5555-7555-8555-555555555555"
    r, events = backend.call_with_events("ai_cli_send", {"providerId": "claude", "vaultId": vault_id, "requestId": req1, "text": "oi", "model": None, "effort": None, "purpose": "chat"}, until_event="completed")
    responses.append(r)
    event_groups.append(events)
    req2 = "66666666-6666-7666-8666-666666666666"
    r, events = backend.call_with_events("ai_cli_send", {"providerId": "claude", "vaultId": vault_id, "requestId": req2, "text": "de novo", "model": None, "effort": None, "purpose": "chat"}, until_event="completed")
    responses.append(r)
    event_groups.append(events)
    req3 = "77777777-7777-7777-8777-777777777777"
    r, events = backend.call_with_events("ai_cli_send", {"providerId": "claude", "vaultId": vault_id, "requestId": req3, "text": "bridge", "model": None, "effort": None, "purpose": "chat"}, until_event="completed")
    responses.append(r)
    event_groups.append(events)
    req4 = "88888888-8888-7888-8888-888888888888"
    r, events = backend.call_with_events("ai_cli_send", {"providerId": "claude", "vaultId": vault_id, "requestId": req4, "text": "modelo", "model": "sonnet", "effort": None, "purpose": "chat"}, until_event="completed")
    responses.append(r)
    event_groups.append(events)
    req_cancel = "99999999-aaaa-7aaa-8aaa-999999999999"
    r, events = backend.call_with_events("ai_cli_send", {"providerId": "claude", "vaultId": vault_id, "requestId": req_cancel, "text": "long", "model": "sonnet", "effort": None, "purpose": "chat"})
    responses.append(r)
    c, cancel_events = backend.call_with_events("ai_cli_cancel", {"providerId": "claude", "vaultId": vault_id, "clear": False, "requestId": req_cancel}, until_event="completed")
    responses.append(c)
    event_groups.append(cancel_events)
    responses.append(backend.call_with_events("ai_cli_disconnect", {"providerId": "claude"})[0])
    responses.append(backend.call_with_events("ai_cli_status", {"providerId": "claude"})[0])
    return responses, event_groups

def run_opencode_flow(backend, vault_id):
    responses = []
    event_groups = []
    responses.append(backend.call("ai_cli_connect", {"providerId": "opencode"}))
    responses.append(backend.call("ai_cli_models", {"providerId": "opencode"}))
    req1 = "abababab-abab-7bab-8bab-abababababab"
    r, events = backend.call_with_events("ai_cli_send", {"providerId": "opencode", "vaultId": vault_id, "requestId": req1, "text": "oi", "model": "opencode/gpt-test", "effort": None, "purpose": "chat"}, until_event="completed")
    responses.append(r); event_groups.append(events)
    req2 = "cdcdcdcd-cdcd-7dcd-8dcd-cdcdcdcdcdcd"
    r, events = backend.call_with_events("ai_cli_send", {"providerId": "opencode", "vaultId": vault_id, "requestId": req2, "text": "de novo", "model": "opencode/gpt-test", "effort": None, "purpose": "chat"}, until_event="completed")
    responses.append(r); event_groups.append(events)
    responses.append(backend.call_with_events("ai_cli_disconnect", {"providerId": "opencode"})[0])
    responses.append(backend.call_with_events("ai_cli_status", {"providerId": "opencode"})[0])
    return responses, event_groups

def run_mcp(binary, app_dir, vault_id):
    proc = subprocess.Popen([str(binary), "--ai-mcp", str(app_dir), vault_id], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    def ask(payload):
        proc.stdin.write(json.dumps(payload) + "\n")
        proc.stdin.flush()
        line = proc.stdout.readline()
        if not line:
            raise RuntimeError("mcp closed: " + proc.stderr.read())
        return json.loads(line)
    out = []
    out.append(norm(ask({"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})))
    out.append(norm(ask({"jsonrpc": "2.0", "id": 2, "method": "ping"})))
    listed = ask({"jsonrpc": "2.0", "id": 3, "method": "tools/list"})
    tools = sorted((tool["name"], norm(tool["annotations"])) for tool in listed["result"]["tools"])
    out.append(tools)
    listed_notes = ask({"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "list_notes", "arguments": {}}})
    text = listed_notes["result"]["content"][0]["text"]
    out.append(norm(json.loads(text)))
    missing = ask({"jsonrpc": "2.0", "id": 5, "method": "tools/call", "params": {"name": "read_note", "arguments": {"noteId": "00000000-0000-7000-8000-000000000000"}}})
    out.append(norm(missing))
    unknown = ask({"jsonrpc": "2.0", "id": 6, "method": "nope"})
    out.append(norm(unknown))
    proc.stdin.close(); proc.wait(timeout=10)
    return out

def main():
    if not RUST.exists():
        sys.exit(f"missing Rust backend: {RUST}")
    if not BLOOD.exists():
        sys.exit(f"missing Blood backend: {BLOOD}")
    base = Path(tempfile.mkdtemp(prefix="omega-parity-"))
    try:
        fakebin = base / "bin"
        fakebin.mkdir()
        codex = fakebin / "codex"
        codex.write_text(FAKE_CODEX)
        codex.chmod(0o755)
        claude = fakebin / "claude"
        claude.write_text(FAKE_CLAUDE)
        claude.chmod(0o755)
        opencode = fakebin / "opencode"
        opencode.write_text(FAKE_OPENCODE)
        opencode.chmod(0o755)
        terminal = fakebin / "x-terminal-emulator"
        terminal.write_text("#!/bin/sh\nexit 0\n")
        terminal.chmod(0o755)
        env = dict(os.environ)
        env["PATH"] = f"{fakebin}:{env.get('PATH', '')}"
        rust = Backend(RUST, base / "rust", env=env)
        blood = Backend(BLOOD, base / "blood", env=env)
        try:
            assert rust.ready == blood.ready == '{"ready":true}', (rust.ready, blood.ready)
            rr, rse = run_flow(rust, base)
            admin_r = None
            # Reuse the vault created by the base flow for AI parity.
            vaults = rust.call("list_vaults")
            rust_vault = vaults["result"]["vaults"][0]["id"] if vaults.get("result") else None
            br, bse = run_flow(blood, base)
            blood_vaults = blood.call("list_vaults")
            blood_vault = blood_vaults["result"]["vaults"][0]["id"] if blood_vaults.get("result") else None
            admin_r = run_admin_flow(rust, rust_vault, base)
            admin_b = run_admin_flow(blood, blood_vault, base)
            air, aie = run_ai_flow(rust, rust_vault)
            aib, aieb = run_ai_flow(blood, blood_vault)
            clir, clie = run_cli_flow(rust, rust_vault)
            clib, clieb = run_cli_flow(blood, blood_vault)
            ocr, oce = run_opencode_flow(rust, rust_vault)
            ocb, oceb = run_opencode_flow(blood, blood_vault)
            ocr, oce = run_opencode_flow(rust, rust_vault)
            ocb, oceb = run_opencode_flow(blood, blood_vault)
            rust_app_dir = base / "rust" / "docs" / "Ômega Notes Dev"
            blood_app_dir = base / "blood" / "docs" / "Ômega Notes"
            mcp_rust = run_mcp(RUST, rust_app_dir, rust_vault)
            mcp_blood = run_mcp(BLOOD, blood_app_dir, blood_vault)
        finally:
            rust.close(); blood.close()
        mismatches = 0
        if len(rr) != len(br) or len(rse) != len(bse) or len(air) != len(aib) or len(aie) != len(aieb) or len(clir) != len(clib) or len(clie) != len(clieb) or len(ocr) != len(ocb) or len(oce) != len(oceb):
            mismatches += 1
            print(f"COUNT MISMATCH: flows={len(rr)}/{len(br)} stream={len(rse)}/{len(bse)} ai={len(air)}/{len(aib)} events={len(aie)}/{len(aieb)} cli={len(clir)}/{len(clib)} cli_events={len(clie)}/{len(clieb)} opencode={len(ocr)}/{len(ocb)} oc_events={len(oce)}/{len(oceb)}")
        for i, (a, b) in enumerate(zip(rr, br)):
            na, nb = norm(a), norm(b)
            if na != nb:
                mismatches += 1
                print(f"MISMATCH #{i}\n  rust:  {json.dumps(na, ensure_ascii=False)}\n  blood: {json.dumps(nb, ensure_ascii=False)}")
        for i, (a, b) in enumerate(zip(rse, bse)):
            na, nb = norm(a), norm(b)
            if na != nb:
                mismatches += 1
                print(f"CHANNEL EVENT MISMATCH #{i}\n  rust:  {json.dumps(na, ensure_ascii=False)}\n  blood: {json.dumps(nb, ensure_ascii=False)}")
        for i, (a, b) in enumerate(zip(air, aib)):
            na, nb = norm(a), norm(b)
            if na != nb:
                mismatches += 1
                print(f"AI MISMATCH #{i}\n  rust:  {json.dumps(na, ensure_ascii=False)}\n  blood: {json.dumps(nb, ensure_ascii=False)}")
        for i, (ea, eb) in enumerate(zip(aie, aieb)):
            na, nb = norm(ea), norm(eb)
            if na != nb:
                mismatches += 1
                print(f"AI EVENT MISMATCH #{i}\n  rust:  {json.dumps(na, ensure_ascii=False)}\n  blood: {json.dumps(nb, ensure_ascii=False)}")
        for i, (a, b) in enumerate(zip(admin_r, admin_b)):
            na, nb = norm(a), norm(b)
            if na != nb:
                mismatches += 1
                print(f"ADMIN MISMATCH #{i}\n  rust:  {json.dumps(na, ensure_ascii=False)}\n  blood: {json.dumps(nb, ensure_ascii=False)}")
        for i, (a, b) in enumerate(zip(clir, clib)):
            na, nb = norm(a), norm(b)
            if na != nb:
                mismatches += 1
                print(f"CLI MISMATCH #{i}\n  rust:  {json.dumps(na, ensure_ascii=False)}\n  blood: {json.dumps(nb, ensure_ascii=False)}")
        for i, (ea, eb) in enumerate(zip(clie, clieb)):
            na, nb = norm(ea), norm(eb)
            if na != nb:
                mismatches += 1
                print(f"CLI EVENT MISMATCH #{i}\n  rust:  {json.dumps(na, ensure_ascii=False)}\n  blood: {json.dumps(nb, ensure_ascii=False)}")
        for i, (a, b) in enumerate(zip(ocr, ocb)):
            na, nb = norm(a), norm(b)
            if na != nb:
                mismatches += 1
                print(f"OPENCODE MISMATCH #{i}\n  rust:  {json.dumps(na, ensure_ascii=False)}\n  blood: {json.dumps(nb, ensure_ascii=False)}")
        for i, (ea, eb) in enumerate(zip(oce, oceb)):
            na, nb = norm(ea), norm(eb)
            if na != nb:
                mismatches += 1
                print(f"OPENCODE EVENT MISMATCH #{i}\n  rust:  {json.dumps(na, ensure_ascii=False)}\n  blood: {json.dumps(nb, ensure_ascii=False)}")
        for i, (a, b) in enumerate(zip(mcp_rust, mcp_blood)):
            if a != b:
                mismatches += 1
                print(f"MCP MISMATCH #{i}\n  rust:  {json.dumps(a, ensure_ascii=False)}\n  blood: {json.dumps(b, ensure_ascii=False)}")
        if mismatches:
            sys.exit(1)
        print(f"parity ok: {len(rr)} base commands + {len(admin_r)} admin commands + {len(rse)} channel events + {len(air)} AI responses + {sum(len(x) for x in aie)} AI events + {len(clir)} CLI responses + {sum(len(x) for x in clie)} CLI events + {len(ocr)} OpenCode responses + {sum(len(x) for x in oce)} OpenCode events + {len(mcp_rust)} MCP responses matched")
    finally:
        shutil.rmtree(base, ignore_errors=True)

if __name__ == "__main__":
    main()
