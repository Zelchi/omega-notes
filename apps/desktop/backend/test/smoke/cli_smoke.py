#!/usr/bin/env python3
"""Smoke-tests persistent CLI sessions and streaming events with a fake claude binary."""
import json, os, stat, subprocess, tempfile, time, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BLOOD = ROOT / "omega-notes-backend"

FAKE = r'''#!/usr/bin/env python3
import sys, json, os, time, subprocess, socket

def send(obj):
    print(json.dumps(obj), flush=True)

def mcp_call(config_arg, name, arguments):
    server = json.loads(config_arg)["mcpServers"]["omega"]
    cmd = [server["command"]] + server["args"]
    mcp = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    mcp.stdin.write(json.dumps({"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":name,"arguments":arguments}}) + "\n"); mcp.stdin.flush()
    response = json.loads(mcp.stdout.readline())
    mcp.stdin.close(); mcp.wait(timeout=5)
    return json.loads(response["result"]["content"][0]["text"])

if "--version" in sys.argv:
    print("2.1.248 (Claude Code)")
    sys.exit(0)
if len(sys.argv) >= 3 and sys.argv[1] == "auth" and sys.argv[2] == "status":
    print(json.dumps({"loggedIn": True}))
    sys.exit(0)

def claude_flags_ok():
    try:
        args = sys.argv
        allowed = args[args.index("--allowedTools") + 1]
        prompt = args[args.index("--system-prompt") + 1]
        return ("mcp__omega__list_notes" in allowed
                and "mcp__omega__read_study_context" not in allowed
                and "note assistant" in prompt
                and "--restricted" in args
                and "--setting-sources" not in args
                and "--input-format" in args
                and os.environ.get("CLAUDE_CODE_DISABLE_AUTO_MEMORY") == "1")
    except Exception:
        return False

pid = os.getpid()
for line in sys.stdin:
    try:
        msg = json.loads(line)
    except Exception:
        continue
    if msg.get("type") != "user":
        continue
    text = msg.get("message", {}).get("content", [{}])[0].get("text", "")
    if text == "link":
        config_arg = sys.argv[sys.argv.index("--mcp-config") + 1]
        server = json.loads(config_arg)["mcpServers"]["omega"]
        args = server["args"]
        port = int(args[3]); token = args[4]
        listed = mcp_call(config_arg, "list_notes", {})
        note_id = listed["notes"][0]["id"]
        read = mcp_call(config_arg, "read_note", {"noteId": note_id})
        revision = read["revision"]
        with socket.create_connection(("127.0.0.1", port), timeout=10) as sock:
            sock.sendall((json.dumps({"token": token, "tool": "link_note_mentions", "arguments": {"noteId": note_id, "revision": revision, "mentions": [{"start": 4, "end": 10, "text": "agente", "targetId": note_id}]}}) + "\n").encode())
            data = b""
            while not data.endswith(b"\n"):
                chunk = sock.recv(4096)
                if not chunk: break
                data += chunk
        result = json.loads(data.decode())
        if "result" not in result:
            out = "link-error=" + str(result.get("error"))
        else:
            out = "link=" + json.dumps(result["result"], ensure_ascii=False, separators=(",", ":"))
        send({"type":"assistant","parent_tool_use_id":None,"message":{"id":"msg-link","content":[{"type":"text","text":out}]}})
        send({"type":"result","is_error":False,"result":out})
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
        bridged_text = json.dumps(bridged, ensure_ascii=False, separators=(",", ":"))
        send({"type":"assistant","parent_tool_use_id":None,"message":{"id":"msg-bridge","content":[{"type":"text","text":"bridge=" + bridged_text}]}})
        send({"type":"result","is_error":False,"result":"bridge=" + bridged_text})
        continue
    if text == "long":
        send({"type":"stream_event","parent_tool_use_id":None,"index":0,"event":{"type":"message_start","message":{"id":"msg-long"}}})
        send({"type":"stream_event","parent_tool_use_id":None,"index":0,"event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"working "}}})
        time.sleep(60)
        continue
    if text == "empty":
        if claude_flags_ok():
            send({"type":"system","subtype":"init","mcp_servers":[{"name":"omega","status":"connected"}]})
        send({"type":"result","is_error":False,"result":""})
        continue
    if text == "limit":
        send({"type":"result","is_error":True,"subtype":"rate_limit","result":"usage limit reached"})
        continue
    if text == "mcpfail":
        send({"type":"system","subtype":"init","mcp_servers":[{"name":"omega","status":"failed"}]})
        time.sleep(10)
        continue
    if text == "mcperror":
        send({"type":"system","subtype":"init","mcp_server_errors":[{"name":"omega","type":"invalid_config","message":"bad config"}],"mcp_servers":[]})
        time.sleep(10)
        continue
    if text == "mcpnone":
        send({"type":"system","subtype":"init","mcp_servers":[]})
        time.sleep(10)
        continue
    if text == "api429":
        send({"type":"result","is_error":True,"subtype":"success","result":"API Error: request throttled","api_error_status":429})
        continue
    send({"type":"system","subtype":"init","mcp_servers":[{"name":"omega","status":"connected"}]})
    send({"type":"stream_event","parent_tool_use_id":None,"index":0,"event":{"type":"message_start","message":{"id":"msg-" + str(pid)}}})
    send({"type":"stream_event","parent_tool_use_id":None,"index":0,"event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"hello "}}})
    flags = " flags=" + ("yes" if claude_flags_ok() else "no")
    send({"type":"assistant","parent_tool_use_id":None,"message":{"id":"msg-" + str(pid),"content":[{"type":"text","text":"hello world pid=" + str(pid) + flags}]}})
    send({"type":"result","is_error":False,"result":"hello world pid=" + str(pid) + flags})
'''


FAKE_AGY = r'''#!/usr/bin/env python3
import sys, json, os
if "--version" in sys.argv:
    print("1.6.4")
    sys.exit(0)
if "models" in sys.argv[1:]:
    print("gemini-2.5-pro  Gemini 2.5 Pro", flush=True)
    print("bad", flush=True)
    print("gemini-2.5-pro duplicate", flush=True)
    sys.exit(0)
def send(obj):
    print(json.dumps(obj), flush=True)
pid = os.getpid()
cwd = os.getcwd()
env_flags = "env=%s,%s,%s,%s args=%s" % (
    os.environ.get("AGY_CLI_DISABLE_AUTO_UPDATE"),
    os.environ.get("NO_COLOR"),
    "present" if "ANTIGRAVITY_GEMINI_DIR" in os.environ else "absent",
    os.environ.get("AGY_CLI_FORCE_FILE_TOKEN_STORAGE", "unset"),
    "underscore" if "--gemini_dir" in sys.argv and "--gemini-dir" not in sys.argv else "bad",
)
for line in sys.stdin:
    try: msg = json.loads(line)
    except Exception: continue
    if msg.get("event") != "user":
        continue
    text = (msg.get("message") or {}).get("content", "")
    if text == "empty":
        send({"event":"result","result":{"status":"SUCCESS","response":""}})
        continue
    if text == "limit":
        send({"event":"result","result":{"status":"ERROR","error":"HTTP 429 quota exceeded"}})
        continue
    send({"event":"init","conversation_id":"conv-" + str(pid)})
    send({"event":"step_update","step_update":{"step_type":"agent_response","text_delta":"agy "}})
    send({"event":"result","result":{"status":"SUCCESS","response":"agy world pid=" + str(pid) + " cwd=" + cwd + " " + env_flags}})
'''


def main():
    base = Path(tempfile.mkdtemp(prefix="omega-cli-smoke-"))
    fakebin = base / "bin"; fakebin.mkdir()
    claude = fakebin / "claude"
    claude.write_text(FAKE)
    claude.chmod(claude.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
    agy = fakebin / "agy"
    agy.write_text(FAKE_AGY)
    agy.chmod(agy.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
    profile = base / "profile"
    (profile / "antigravity-cli").mkdir(parents=True)
    (profile / "config").mkdir()
    profile_settings = profile / "antigravity-cli" / "settings.json"
    profile_settings.write_text(json.dumps({"modelProvider":"gemini","model":"gemini-test","effort":"high","useG1Credits":True}))
    profile_token = profile / "antigravity-cli" / "antigravity-oauth-token"
    profile_token.write_text("token-secret")
    profile_token_unified = profile / "antigravity-cli" / "antigravity-oauth-token-unified"
    profile_token_unified.write_text("unified-token-secret")
    profile_token_session = profile / "antigravity-cli" / "antigravity-oauth-token-unified-session"
    profile_token_session.write_text("session-secret")
    profile_config = profile / "config" / "config.json"
    profile_config.write_text(json.dumps({"userSettings":{"enableAdc":True}}))
    docs = base / "docs"; cache = base / "cache"; docs.mkdir(); cache.mkdir()
    env = dict(os.environ); env["PATH"] = f"{fakebin}:{env.get('PATH', '')}"
    env["ANTIGRAVITY_GEMINI_DIR"] = str(profile)
    p = subprocess.Popen([str(BLOOD), "--documents-dir", str(docs), "--cache-dir", str(cache)],
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env=env)
    assert p.stdout.readline().strip() == '{"ready":true}'
    next_id = 0
    def send(cmd, args=None, until_event=None):
        nonlocal next_id
        next_id += 1
        rid = next_id
        p.stdin.write(json.dumps({"id": rid, "command": cmd, "args": args or {}}) + "\n"); p.stdin.flush()
        events = []; response = None
        while response is None or (until_event and not any(e.get("event") == "ai-event" and e["payload"]["kind"] == until_event for e in events)):
            line = p.stdout.readline()
            if not line: raise RuntimeError("backend closed")
            obj = json.loads(line)
            if obj.get("event") == "ai-event": events.append(obj)
            elif obj.get("event") == "ai-link-request":
                events.append(obj)
                payload = obj["payload"]
                approval_id = 910000 + len(events)
                p.stdin.write(json.dumps({"id": approval_id, "command": "complete_ai_link_request", "args": {"ticket": payload["ticket"], "connectionId": payload["connectionId"], "vaultId": payload["vaultId"], "requestId": payload["requestId"], "approved": True, "error": None}}) + "\n")
                p.stdin.flush()
            elif obj.get("id") == rid: response = obj
        return response, events

    conn, _ = send("ai_cli_connect", {"providerId": "claude"})
    assert conn["result"]["connected"] and conn["result"]["authenticated"] and conn["result"]["connectionId"], conn
    connection_id = conn["result"]["connectionId"]
    claude_status, _ = send("ai_cli_status", {"providerId": "claude"})
    assert claude_status["result"]["connected"] and claude_status["result"]["authenticated"], claude_status
    r, _ = send("create_vault", {"name": "CLI"})
    vid = r["result"]["vaults"][0]["id"]
    send("switch_vault", {"vaultId": vid})
    created = send("create_note", {"noteTitle": "Nota CLI"})[0]["result"]
    cli_note_id = created["id"]
    cli_doc = json.loads(json.dumps(created["document"]))
    cli_doc["elements"][0]["text"] = "Ver agente confiável"
    saved = send("save_note", {"vaultId": vid, "noteId": cli_note_id, "noteTitle": "Nota CLI", "document": cli_doc, "expectedNote": {"title": "Nota CLI", "document": created["document"]}})
    assert saved[0].get("result"), saved[0]

    req1 = str(uuid.uuid4())
    r1, events1 = send("ai_cli_send", {"providerId": "claude", "vaultId": vid, "requestId": req1, "text": "oi"}, until_event="completed")
    assert r1["result"] == {"threadId": req1}, r1
    assert [e["payload"]["kind"] for e in events1] == ["delta", "message", "completed"], events1
    assert events1[0]["payload"]["text"] == "hello " and events1[1]["payload"]["text"].startswith("hello world pid="), events1
    assert events1[1]["payload"]["text"].endswith(" flags=yes"), events1
    assert all(e["payload"]["connectionId"] == connection_id and e["payload"]["vaultId"] == vid and e["payload"]["requestId"] == req1 for e in events1), events1
    claude_workspace = docs / "Ômega Notes" / "vaults" / vid / "ia" / "claude-workspace"
    assert claude_workspace.is_dir(), f"missing claude workspace {claude_workspace}"
    pid1 = events1[1]["payload"]["text"].split("pid=")[1].split()[0]

    req2 = str(uuid.uuid4())
    r2, events2 = send("ai_cli_send", {"providerId": "claude", "vaultId": vid, "requestId": req2, "text": "de novo"}, until_event="completed")
    assert r2["result"] == {"threadId": req2}, r2
    assert events2[1]["payload"]["text"].split("pid=")[1].split()[0] == pid1, "persistent process should be reused"

    req_model = str(uuid.uuid4())
    rm, model_events = send("ai_cli_send", {"providerId": "claude", "vaultId": vid, "requestId": req_model, "text": "modelo", "model": "sonnet"}, until_event="completed")
    assert rm["result"] == {"threadId": req_model}, rm
    model_pid = next(e["payload"]["text"] for e in model_events if e["payload"]["kind"] == "message").split("pid=")[1]
    assert model_pid != pid1, "model change should restart the CLI process"

    agy_conn, _ = send("ai_cli_connect", {"providerId": "antigravity"})
    assert agy_conn["result"]["connected"], agy_conn
    models_res, _ = send("ai_cli_models", {"providerId": "antigravity"})
    model_ids = [item["id"] for item in models_res["result"]]
    assert model_ids == ["", "gemini-2.5-pro"], models_res
    req_agy = str(uuid.uuid4())
    ra, agy_events = send("ai_cli_send", {"providerId": "antigravity", "vaultId": vid, "requestId": req_agy, "text": "oi"}, until_event="completed")
    assert ra["result"] == {"threadId": req_agy}, ra
    assert [e["payload"]["kind"] for e in agy_events] == ["delta", "message", "completed"], agy_events
    assert agy_events[0]["payload"]["text"] == "agy " and agy_events[1]["payload"]["text"].startswith("agy world pid="), agy_events
    agy_root = docs / "Ômega Notes" / ".key" / "antigravity" / vid
    agy_message = agy_events[1]["payload"]["text"]
    assert f"cwd={agy_root}" in agy_message and "env=true,1,absent,true args=underscore" in agy_message, agy_message
    settings_text = (agy_root / "state" / "antigravity-cli" / "settings.json").read_text()
    settings = json.loads(settings_text)
    assert settings["modelProvider"] == "gemini" and settings["model"] == "gemini-test" and settings["effort"] == "high" and settings["useG1Credits"] is True, settings
    assert "useAiCredits" not in settings, settings
    assert "mcp(omega/list_notes)" in settings["permissions"]["allow"] and "mcp(omega/read_study_context)" not in settings["permissions"]["allow"], settings["permissions"]
    for token_name, expected in [("antigravity-oauth-token", "token-secret"), ("antigravity-oauth-token-unified", "unified-token-secret"), ("antigravity-oauth-token-unified-session", "session-secret")]:
        token_copy = agy_root / "state" / "antigravity-cli" / token_name
        assert token_copy.read_text() == expected
        assert stat.S_IMODE(token_copy.stat().st_mode) == 0o600, oct(token_copy.stat().st_mode)
    adc_config = json.loads((agy_root / "state" / "config" / "config.json").read_text())
    assert adc_config == {"userSettings": {"enableAdc": True}}, adc_config
    mcp_config = json.loads((agy_root / "state" / "config" / "mcp_config.json").read_text())
    omega_mcp = mcp_config["mcpServers"]["omega"]
    assert "read_study_context" in omega_mcp["disabledTools"] and "list_notes" not in omega_mcp["disabledTools"], omega_mcp
    assert omega_mcp["tools"]["list_notes"]["eager"] is True and "read_study_context" not in omega_mcp["tools"], omega_mcp
    agent_text = (agy_root / "state" / "config" / "agents" / "omega.md").read_text()
    assert "excludeDefaultComponents: true" in agent_text and "inheritCustomizations: true" in agent_text, agent_text

    # Stale hooks and a fresh session: configure cleans the workspace before recreating config.
    hooks_file = agy_root / "state" / "config" / "hooks.json"
    hooks_file.write_text("stale")
    req_agy2 = str(uuid.uuid4())
    ra2, agy_events2 = send("ai_cli_send", {"providerId": "antigravity", "vaultId": vid, "requestId": req_agy2, "text": "de novo", "model": "gemini-test"}, until_event="completed")
    assert ra2["result"] == {"threadId": req_agy2}, ra2
    agy_message2 = next(e["payload"]["text"] for e in agy_events2 if e["payload"]["kind"] == "message")
    assert f"cwd={agy_root}" in agy_message2, agy_message2
    assert not hooks_file.exists(), "stale hooks.json should be removed"

    # Invalid profile settings fail configure with AI_STORAGE_FAILED and clean the workspace.
    profile_settings.write_text("{invalid")
    req_agy_bad = str(uuid.uuid4())
    bad_res, _ = send("ai_cli_send", {"providerId": "antigravity", "vaultId": vid, "requestId": req_agy_bad, "text": "falha"})
    assert bad_res.get("error") == "AI_STORAGE_FAILED", bad_res
    assert list(agy_root.iterdir()) == [], list(agy_root.iterdir())
    profile_settings.write_text(json.dumps({"modelProvider":"gemini","model":"gemini-test","effort":"high","useG1Credits":True}))
    req_agy3 = str(uuid.uuid4())
    ra3, agy_events3 = send("ai_cli_send", {"providerId": "antigravity", "vaultId": vid, "requestId": req_agy3, "text": "recuperado"}, until_event="completed")
    assert ra3["result"] == {"threadId": req_agy3}, ra3
    assert any(e["payload"]["kind"] == "completed" for e in agy_events3), agy_events3
    for text, code in [("empty", "AI_ANTIGRAVITY_EMPTY_RESPONSE"), ("limit", "AI_ANTIGRAVITY_LIMIT_REACHED")]:
        req_case = str(uuid.uuid4())
        rc, case_events = send("ai_cli_send", {"providerId": "antigravity", "vaultId": vid, "requestId": req_case, "text": text}, until_event="completed")
        assert rc["result"] == {"threadId": req_case}, rc
        completed = next(e["payload"] for e in case_events if e.get("event") == "ai-event" and e["payload"]["kind"] == "completed")
        assert completed["status"] == "failed" and completed["failed"] is True and completed["errorCode"] == code, completed
    send("ai_cli_disconnect", {"providerId": "antigravity"})

    req_bridge = str(uuid.uuid4())
    rb, bridge_events = send("ai_cli_send", {"providerId": "claude", "vaultId": vid, "requestId": req_bridge, "text": "bridge"}, until_event="completed")
    assert rb["result"] == {"threadId": req_bridge}, rb
    bridge_message = next(e["payload"]["text"] for e in bridge_events if e["payload"]["kind"] == "message")
    bridge_payload = json.loads(bridge_message[len("bridge="):])
    assert bridge_payload["total"] == 1 and bridge_payload["notes"][0]["title"] == "Nota CLI", bridge_payload

    req_link = str(uuid.uuid4())
    rl, link_events = send("ai_cli_send", {"providerId": "claude", "vaultId": vid, "requestId": req_link, "text": "link"}, until_event="completed")
    assert rl["result"] == {"threadId": req_link}, rl
    assert any(e.get("event") == "ai-link-request" for e in link_events), link_events
    link_message = next(e["payload"]["text"] for e in link_events if e.get("event") == "ai-event" and e["payload"]["kind"] == "message")
    assert link_message.startswith("link="), link_message
    link_payload = json.loads(link_message[len("link="):])
    assert link_payload["applied"] == 1 and link_payload["links"][0]["label"] == "agente", link_payload

    for text, code in [("empty", "AI_CLAUDE_EMPTY_RESPONSE"), ("limit", "AI_CLAUDE_LIMIT_REACHED"), ("mcpfail", "AI_CLAUDE_MCP_FAILED"), ("mcperror", "AI_CLAUDE_MCP_FAILED"), ("mcpnone", "AI_CLAUDE_MCP_FAILED"), ("api429", "AI_CLAUDE_LIMIT_REACHED")]:
        req_case = str(uuid.uuid4())
        rc, case_events = send("ai_cli_send", {"providerId": "claude", "vaultId": vid, "requestId": req_case, "text": text}, until_event="completed")
        assert rc["result"] == {"threadId": req_case}, rc
        completed = next(e["payload"] for e in case_events if e.get("event") == "ai-event" and e["payload"]["kind"] == "completed")
        assert completed["status"] == "failed" and completed["failed"] is True and completed["errorCode"] == code, completed

    req3 = str(uuid.uuid4())
    r3, _ = send("ai_cli_send", {"providerId": "claude", "vaultId": vid, "requestId": req3, "text": "long"})
    assert r3["result"] == {"threadId": req3}, r3
    cancel, cancel_events = send("ai_cli_cancel", {"providerId": "claude", "vaultId": vid, "clear": False, "requestId": req3}, until_event="completed")
    assert cancel["result"] is None, cancel
    assert any(e["payload"].get("status") == "interrupted" for e in cancel_events), cancel_events

    disc, _ = send("ai_cli_disconnect", {"providerId": "claude"})
    assert disc["result"] is None, disc
    status = send("ai_cli_status", {"providerId": "claude"})[0]
    assert status["error"] == "AI_DISCONNECTED", status
    cleared, _ = send("clear_ai_chats", {})
    assert cleared.get("result") is None, cleared
    assert not (docs / "Ômega Notes" / ".key" / "antigravity").exists(), "antigravity private workspace should be removed"
    assert not claude_workspace.exists(), "claude workspace should be removed"
    p.stdin.close(); p.wait(timeout=5)
    print("cli smoke ok: persistent connect/send streaming/reuse/model-restart/provider-switch/antigravity-env-cleanup/clear-chats/mcp-bridge/link-approval/cancel/disconnect")

if __name__ == "__main__":
    main()
