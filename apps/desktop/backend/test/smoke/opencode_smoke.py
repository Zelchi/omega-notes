#!/usr/bin/env python3
"""Smoke-tests persistent OpenCode v2 server integration with a fake opencode binary."""
import json, os, stat, subprocess, tempfile, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BLOOD = ROOT / "omega-notes-backend"

FAKE = r'''#!/usr/bin/env python3
import sys, json, os, threading, time, base64
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

def log(event):
    path = os.environ.get("FAKE_OPENCODE_LOG")
    if path:
        with open(path, "a") as f:
            f.write(event + "\n")

if "--version" in sys.argv:
    print("2.6.6")
    sys.exit(0)
if len(sys.argv) >= 3 and sys.argv[1] == "models":
    print("opencode/gpt-test\nopencode/big-pickle\nopencode/free-free")
    sys.exit(0)
if len(sys.argv) >= 2 and sys.argv[1] == "debug":
    log("debug:" + str("--standalone" in sys.argv))
    print(json.dumps([{
        "type": "document",
        "path": "fake-user-config",
        "info": {
            "providers": {
                "opencode-test": {
                    "name": "Fake",
                    "package": "@opencode/ai/providers/openai-compatible",
                    "settings": {"baseURL": "http://127.0.0.1:9/v1", "apiKey": "***"},
                    "models": {"gpt-test": {}},
                },
            },
            "model": "opencode-go/gpt-test",
        },
    }]))
    sys.exit(0)
if len(sys.argv) >= 2 and sys.argv[1] == "serve":
    port = int(sys.argv[sys.argv.index("--port") + 1])
    host = sys.argv[sys.argv.index("--hostname") + 1]
    password = os.environ.get("OPENCODE_PASSWORD", "")
    try:
        config = json.loads(os.environ.get("OPENCODE_CONFIG_CONTENT", "{}"))
    except Exception:
        config = {}
    permissions = config.get("permissions", [])
    rules = {rule.get("action"): rule.get("effect") for rule in permissions if isinstance(rule, dict)}
    servers = config.get("mcp", {}).get("servers", {})
    omega = servers.get("omega", {}) if isinstance(servers, dict) else {}
    system = config.get("agents", {}).get("omega", {}).get("system", "")
    omega_command = omega.get("command")
    config_ok = (
        rules.get("*") == "deny"
        and rules.get("omega_list_notes") == "allow"
        and "omega_read_study_context" not in rules
        and isinstance(omega_command, list) and len(omega_command) == 7
        and all(isinstance(part, str) for part in omega_command)
        and isinstance(omega_command[0], str) and bool(omega_command[0])
        and omega_command[1] == "--ai-mcp"
        and omega_command[4].isdigit()
        and omega.get("codemode") is False
        and "args" not in omega
        and omega.get("protocol") == "legacy"
        and isinstance(system, str) and "note assistant" in system
        and "opencode-test" in (config.get("providers") or {})
        and config.get("model") == "opencode-go/gpt-test"
    )
    log("serve:" + json.dumps({
        "has_password": bool(password),
        "legacy_password": bool(os.environ.get("OPENCODE_SERVER_PASSWORD")),
        "username_env": os.environ.get("OPENCODE_SERVER_USERNAME", ""),
        "config_ok": config_ok,
    }))

    lock = threading.Lock()
    clients = []
    sse_ready = threading.Event()
    stop = threading.Event()
    expected_auth = "Basic " + base64.b64encode(("opencode:" + password).encode()).decode()

    def authorized(handler):
        return bool(password) and handler.headers.get("Authorization") == expected_auth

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
        def reply_empty(self, code):
            self.send_response(code)
            self.send_header("Content-Length", "0")
            self.send_header("Connection", "close")
            self.end_headers()
            self.close_connection = True
        def unauthorized(self):
            self.reply(401, {"_tag": "UnauthorizedError", "message": "Authentication required"})
        def do_GET(self):
            if not authorized(self):
                self.unauthorized(); return
            path = urlparse(self.path).path
            if path == "/api/info":
                self.reply(200, {"version": "2.6.6", "capabilities": {"persistentPty": True}})
            elif path == "/api/event":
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
                        self.wfile.write(b": heartbeat\n\n"); self.wfile.flush()
                    except Exception:
                        break
                    time.sleep(0.1)
            elif path == "/api/session/ses_smoke":
                self.reply(200, {"data": {"id": "ses_smoke"}})
            elif path == "/api/provider":
                self.reply(200, {"location": {"directory": os.getcwd()}, "data": [
                    {"id": "opencode-go", "name": "OpenCode Go", "activation": "enabled"},
                    {"id": "opencode", "name": "OpenCode", "activation": "auto"},
                ]})
            elif path == "/api/model":
                self.reply(200, {"location": {"directory": os.getcwd()}, "data": [
                    {"id": "gpt-test", "providerID": "opencode-go", "enabled": True},
                    {"id": "hidden-model", "providerID": "opencode-go", "enabled": False},
                    {"id": "paid-model", "providerID": "opencode", "enabled": True},
                    {"id": "free-model-free", "providerID": "opencode", "enabled": True},
                ]})
            else:
                self.reply(404, {"_tag": "NotFoundError", "message": "not found"})
        def do_POST(self):
            if not authorized(self):
                self.unauthorized(); return
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length) if length else b""
            try: body = json.loads(raw.decode() or "{}")
            except Exception: body = {}
            path = urlparse(self.path).path
            if path == "/api/session":
                log("session")
                self.reply(200, {"data": {"id": "ses_smoke"}})
            elif path == "/api/session/ses_smoke/model":
                model = body.get("model", {})
                log("model:" + str(model.get("providerID", "")) + "/" + str(model.get("id", "")))
                self.reply_empty(204)
            elif path == "/api/session/ses_smoke/interrupt":
                log("interrupt")
                self.reply(200, {"interrupted": True})
            elif path == "/api/session/ses_smoke/prompt":
                text = body.get("text", "")
                log("prompt:" + text)
                command_text = text.split("\n\nCurrent user message:\n", 1)[-1]
                message_id = body.get("id", "msg_smoke")
                self.reply(200, {"data": {"id": message_id, "sessionID": "ses_smoke", "type": "user"}})
                sse_ready.wait(2)
                sid = "ses_smoke"
                assistant = {"sessionID": sid, "assistantMessageID": "msg_assistant", "ordinal": 0}
                if command_text == "fail":
                    broadcast([
                        {"type": "session.execution.started", "data": {"sessionID": sid}},
                        {"type": "session.execution.failed", "data": {"sessionID": sid, "error": {"type": "provider.auth", "message": "Invalid API key provided", "status": 401}}},
                    ])
                elif command_text == "long":
                    broadcast([
                        {"type": "session.text.delta", "data": {**assistant, "delta": "working "}},
                    ])
                elif command_text == "leak":
                    broadcast([
                        {"type": "session.text.delta", "data": {**assistant, "delta": "Vou consultar.<tool_c"}},
                        {"type": "session.text.delta", "data": {**assistant, "delta": "alls:6124c78e><tool_call:6124c78e>functions.search_notes<arg_key:6124c78e>query</arg_key:6124c78e><arg_value:6124c78e>Cataclisma</arg_value:6124c78e></tool_call:6124c78e></tool_calls:6124c78e>"}},
                        {"type": "session.execution.succeeded", "data": {"sessionID": sid}},
                    ])
                else:
                    broadcast([
                        {"type": "session.text.started", "data": assistant},
                        {"type": "session.text.delta", "data": {**assistant, "delta": "opencode world"}},
                        {"type": "session.text.ended", "data": {**assistant, "text": "opencode world"}},
                        {"type": "session.execution.succeeded", "data": {"sessionID": sid}},
                    ])
            else:
                self.reply(404, {"_tag": "NotFoundError", "message": "not found"})
        def do_DELETE(self):
            if not authorized(self):
                self.unauthorized(); return
            if urlparse(self.path).path.startswith("/api/session/"):
                log("delete")
                self.reply_empty(204)
            else:
                self.reply(404, {"_tag": "NotFoundError", "message": "not found"})
    ThreadingHTTPServer.daemon_threads = True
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
    for key in ["OPENCODE_PASSWORD", "OPENCODE_SERVER_PASSWORD", "OPENCODE_SERVER_USERNAME", "OPENCODE_CONFIG", "OPENCODE_CONFIG_CONTENT", "OPENCODE_CONFIG_DIR"]:
        env.pop(key, None)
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
    assert [m["id"] for m in models["result"]] == ["opencode-go/gpt-test"], models
    r, _ = send("create_vault", {"name": "OC"})
    vid = r["result"]["vaults"][0]["id"]
    send("switch_vault", {"vaultId": vid})
    saved_chat, _ = send("save_ai_chat", {"vaultId": vid, "providerId": "opencode", "chat": {"messages": [{"id": "old-1", "role": "user", "text": "contexto antigo"}], "referenceTitles": {}, "draft": "", "model": "", "effort": "", "fast": False}})
    assert saved_chat.get("result") is None, saved_chat

    req1 = str(uuid.uuid4())
    r1, events1 = send("ai_cli_send", {"providerId": "opencode", "vaultId": vid, "requestId": req1, "text": "oi", "model": "opencode-go/gpt-test"}, until_event="completed")
    assert r1["result"] == {"threadId": req1}, r1
    assert [e["payload"]["kind"] for e in events1] == ["delta", "completed"], events1
    assert events1[0]["payload"]["text"] == "opencode world" and events1[0]["payload"]["itemId"] == "msg_assistant:0", events1
    assert events1[1]["payload"]["status"] == "completed" and events1[1]["payload"]["failed"] is False, events1
    lines = log_file.read_text().splitlines()
    assert "debug:True" in lines, lines
    serve = [json.loads(line[6:]) for line in lines if line.startswith("serve:")]
    chat_serve = [entry for entry in serve if entry["config_ok"]]
    assert len(serve) == 2 and len(chat_serve) == 1, serve
    assert chat_serve[0]["has_password"] and chat_serve[0]["legacy_password"] and chat_serve[0]["username_env"] == "", chat_serve
    assert all(entry["has_password"] and entry["legacy_password"] and entry["username_env"] == "" for entry in serve), serve
    assert "model:opencode-go/gpt-test" in lines, lines

    req2 = str(uuid.uuid4())
    r2, events2 = send("ai_cli_send", {"providerId": "opencode", "vaultId": vid, "requestId": req2, "text": "de novo", "model": "opencode-go/gpt-test"}, until_event="completed")
    assert r2["result"] == {"threadId": req2}, r2
    assert [e["payload"]["kind"] for e in events2] == ["delta", "completed"], events2

    req_fail = str(uuid.uuid4())
    r_fail, fail_events = send("ai_cli_send", {"providerId": "opencode", "vaultId": vid, "requestId": req_fail, "text": "fail", "model": "opencode-go/gpt-test"}, until_event="completed")
    assert r_fail["result"] == {"threadId": req_fail}, r_fail
    assert [e["payload"]["kind"] for e in fail_events] == ["completed"], fail_events
    failed = fail_events[0]["payload"]
    assert failed["status"] == "failed" and failed["failed"] is True, failed
    assert failed["errorCode"] == "AI_OPENCODE_AUTH_FAILED" and failed["errorDetail"] == "Invalid API key provided", failed

    req3 = str(uuid.uuid4())
    req_leak = str(uuid.uuid4())
    r_leak, leak_events = send("ai_cli_send", {"providerId": "opencode", "vaultId": vid, "requestId": req_leak, "text": "leak", "model": "opencode-go/gpt-test"}, until_event="completed")
    assert r_leak["result"] == {"threadId": req_leak}, r_leak
    assert [e["payload"]["kind"] for e in leak_events] == ["delta", "completed"], leak_events
    assert leak_events[0]["payload"]["text"] == "Vou consultar.", leak_events
    leaked = leak_events[1]["payload"]
    assert leaked["status"] == "failed" and leaked["failed"] is True, leaked
    assert leaked["errorCode"] == "AI_OPENCODE_TOOL_CALL_LEAK", leaked
    assert all("<tool_call" not in (e["payload"].get("text") or "") and "<arg_key" not in (e["payload"].get("text") or "") for e in leak_events), leak_events

    req3 = str(uuid.uuid4())
    r3, _ = send("ai_cli_send", {"providerId": "opencode", "vaultId": vid, "requestId": req3, "text": "long", "model": "opencode-go/gpt-test"})
    assert r3["result"] == {"threadId": req3}, r3
    cancel, cancel_events = send("ai_cli_cancel", {"providerId": "opencode", "vaultId": vid, "clear": False, "requestId": req3}, until_event="completed")
    assert cancel["result"] is None, cancel
    assert any(e["payload"].get("status") == "interrupted" and e["payload"].get("failed") is False for e in cancel_events), cancel_events
    lines = log_file.read_text().splitlines()
    assert lines.count("session") == 2, lines
    assert lines.count("model:opencode-go/gpt-test") == 2, lines
    assert lines.count("delete") == 1, lines
    assert sum(1 for line in lines if line.startswith("prompt:")) == 5, lines
    assert any(line == "interrupt" for line in lines), lines
    prompts = [line[len("prompt:"):] for line in lines if line.startswith("prompt:")]
    assert len(prompts) == 5, prompts
    assert "Previous conversation from this vault" in prompts[0] and "contexto antigo" in log_file.read_text(), prompts[0]
    assert prompts[1] == "de novo", prompts[1]

    disc, _ = send("ai_cli_disconnect", {"providerId": "opencode"})
    assert disc["result"] is None, disc
    status, _ = send("ai_cli_status", {"providerId": "opencode"})
    assert status["error"] == "AI_DISCONNECTED", status
    p.stdin.close(); p.wait(timeout=5)
    print("opencode smoke ok: v2 auth/config/model/session/sse streaming/error/cancel/disconnect")

if __name__ == "__main__":
    main()
