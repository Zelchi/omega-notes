#!/usr/bin/env python3
"""Smoke-tests persistent OpenCode server integration with a fake opencode binary."""
import json, os, stat, subprocess, tempfile, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BLOOD = ROOT / "omega-notes-backend"

FAKE = r'''#!/usr/bin/env python3
import sys, json, os, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

def log(event):
    path = os.environ.get("FAKE_OPENCODE_LOG")
    if path:
        with open(path, "a") as f:
            f.write(event + "\n")

if "--version" in sys.argv:
    print("2.0.1")
    sys.exit(0)
if len(sys.argv) >= 3 and sys.argv[1] == "models":
    print("opencode/gpt-test\nopencode/big-pickle\nopencode/free-free")
    sys.exit(0)
if len(sys.argv) >= 2 and sys.argv[1] == "debug":
    print(json.dumps([{"type":"document","info":{}}]))
    sys.exit(0)
if len(sys.argv) >= 2 and sys.argv[1] == "serve":
    port = int(sys.argv[sys.argv.index("--port") + 1])
    host = sys.argv[sys.argv.index("--hostname") + 1]
    lock = threading.Lock()
    clients = []
    sse_ready = threading.Event()
    stop = threading.Event()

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
        def log_message(self, fmt, *args):
            pass
        def reply(self, code, obj):
            body = json.dumps(obj).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Connection", "close")
            self.end_headers()
            self.wfile.write(body)
            self.close_connection = True
        def do_GET(self):
            if self.path == "/api/info":
                self.reply(200, {})
            elif self.path == "/api/event":
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream")
                self.send_header("Cache-Control", "no-cache")
                self.send_header("Connection", "keep-alive")
                self.end_headers()
                self.wfile.flush()
                with lock:
                    clients.append(self.wfile)
                sse_ready.set()
                while not stop.is_set():
                    try:
                        self.wfile.write(b": ping\n\n"); self.wfile.flush()
                    except Exception:
                        break
                    time.sleep(0.1)
            elif self.path.startswith("/api/session/"):
                self.reply(200, {})
            else:
                self.reply(404, {"error": "not found"})
        def do_POST(self):
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length) if length else b""
            try: body = json.loads(raw.decode() or "{}")
            except Exception: body = {}
            if self.path == "/api/session":
                log("session")
                self.reply(200, {"data": {"id": "ses_smoke"}})
            elif self.path.endswith("/model"):
                log("model:" + str(body.get("model", {}).get("id", "")))
                self.reply(200, {})
            elif self.path.endswith("/interrupt"):
                log("interrupt")
                self.reply(200, {})
            elif self.path.endswith("/prompt"):
                text = body.get("text", "")
                log("prompt:" + text)
                self.reply(200, {})
                sse_ready.wait(2)
                sid = "ses_smoke"
                assistant = {"sessionID": sid, "info": {"id": "msg_assistant", "role": "assistant", "sessionID": sid}}
                broadcast([
                    {"type": "message.updated", "properties": assistant},
                    {"type": "message.part.delta", "properties": {"sessionID": sid, "field": "text", "messageID": "msg_assistant", "partID": "part_1", "delta": "working " if text == "long" else "opencode world"}},
                ])
                if text != "long":
                    broadcast([{"type": "session.idle", "properties": {"sessionID": sid}}])
            else:
                self.reply(404, {"error": "not found"})
        def do_DELETE(self):
            self.reply(200, {})
    try:
        ThreadingHTTPServer((host, port), Handler).serve_forever()
    except Exception:
        pass
    sys.exit(0)
'''


def main():
    base = Path(tempfile.mkdtemp(prefix="omega-opencode-smoke-"))
    fakebin = base / "bin"; fakebin.mkdir()
    opencode = fakebin / "opencode"
    opencode.write_text(FAKE)
    opencode.chmod(opencode.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
    docs = base / "docs"; cache = base / "cache"; docs.mkdir(); cache.mkdir()
    log_file = base / "opencode.log"
    env = dict(os.environ); env["PATH"] = f"{fakebin}:{env.get('PATH', '')}"; env["FAKE_OPENCODE_LOG"] = str(log_file)
    p = subprocess.Popen([str(BLOOD), "--documents-dir", str(docs), "--cache-dir", str(cache)],
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env=env)
    assert p.stdout.readline().strip() == '{"ready":true}'
    next_id = 0
    def send(cmd, args=None, until_event=None):
        nonlocal next_id
        next_id += 1; rid = next_id
        p.stdin.write(json.dumps({"id": rid, "command": cmd, "args": args or {}}) + "\n"); p.stdin.flush()
        events = []; response = None
        while response is None or (until_event and not any(e.get("event") == "ai-event" and e["payload"]["kind"] == until_event for e in events)):
            line = p.stdout.readline()
            if not line: raise RuntimeError("backend closed")
            obj = json.loads(line)
            if obj.get("event") == "ai-event": events.append(obj)
            elif obj.get("id") == rid: response = obj
        return response, events

    conn, _ = send("ai_cli_connect", {"providerId": "opencode"})
    assert conn["result"]["connected"], conn
    models, _ = send("ai_cli_models", {"providerId": "opencode"})
    assert [m["id"] for m in models["result"]] == ["opencode/gpt-test"], models
    r, _ = send("create_vault", {"name": "OC"})
    vid = r["result"]["vaults"][0]["id"]
    send("switch_vault", {"vaultId": vid})

    req1 = str(uuid.uuid4())
    r1, events1 = send("ai_cli_send", {"providerId": "opencode", "vaultId": vid, "requestId": req1, "text": "oi", "model": "opencode/gpt-test"}, until_event="completed")
    assert r1["result"] == {"threadId": req1}, r1
    assert [e["payload"]["kind"] for e in events1] == ["delta", "completed"], events1
    assert events1[0]["payload"]["text"] == "opencode world" and events1[0]["payload"]["itemId"] == "part_1", events1
    assert events1[1]["payload"]["status"] == "completed" and events1[1]["payload"]["failed"] is False, events1

    req2 = str(uuid.uuid4())
    r2, events2 = send("ai_cli_send", {"providerId": "opencode", "vaultId": vid, "requestId": req2, "text": "de novo", "model": "opencode/gpt-test"}, until_event="completed")
    assert r2["result"] == {"threadId": req2}, r2
    assert [e["payload"]["kind"] for e in events2] == ["delta", "completed"], events2
    lines = log_file.read_text().splitlines()
    assert lines.count("session") == 1, lines
    assert sum(1 for line in lines if line.startswith("prompt:")) == 2, lines

    req3 = str(uuid.uuid4())
    r3, _ = send("ai_cli_send", {"providerId": "opencode", "vaultId": vid, "requestId": req3, "text": "long", "model": "opencode/gpt-test"})
    assert r3["result"] == {"threadId": req3}, r3
    cancel, cancel_events = send("ai_cli_cancel", {"providerId": "opencode", "vaultId": vid, "clear": False, "requestId": req3}, until_event="completed")
    assert cancel["result"] is None, cancel
    assert any(e["payload"].get("status") == "interrupted" for e in cancel_events), cancel_events
    assert any(line == "interrupt" for line in log_file.read_text().splitlines())

    disc, _ = send("ai_cli_disconnect", {"providerId": "opencode"})
    assert disc["result"] is None, disc
    status, _ = send("ai_cli_status", {"providerId": "opencode"})
    assert status["error"] == "AI_DISCONNECTED", status
    p.stdin.close(); p.wait(timeout=5)
    print("opencode smoke ok: persistent server/session/sse streaming/reuse/cancel/disconnect")

if __name__ == "__main__":
    main()
