#!/usr/bin/env python3
"""Smoke-tests persistent CLI sessions and streaming events with a fake claude binary."""
import json, os, stat, subprocess, tempfile, time, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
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
    send({"type":"system","subtype":"init","mcp_servers":[{"name":"omega","status":"connected"}]})
    send({"type":"stream_event","parent_tool_use_id":None,"index":0,"event":{"type":"message_start","message":{"id":"msg-" + str(pid)}}})
    send({"type":"stream_event","parent_tool_use_id":None,"index":0,"event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"hello "}}})
    send({"type":"assistant","parent_tool_use_id":None,"message":{"id":"msg-" + str(pid),"content":[{"type":"text","text":"hello world pid=" + str(pid)}]}})
    send({"type":"result","is_error":False,"result":"hello world pid=" + str(pid)})
'''


FAKE_AGY = r'''#!/usr/bin/env python3
import sys, json, os
if "--version" in sys.argv:
    print("1.0.0")
    sys.exit(0)
def send(obj):
    print(json.dumps(obj), flush=True)
pid = os.getpid()
for line in sys.stdin:
    try: msg = json.loads(line)
    except Exception: continue
    if msg.get("event") != "user":
        continue
    send({"event":"init","conversation_id":"conv-" + str(pid)})
    send({"event":"step_update","step_update":{"step_type":"agent_response","text_delta":"agy "}})
    send({"event":"result","result":{"status":"SUCCESS","response":"agy world pid=" + str(pid)}})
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
    docs = base / "docs"; cache = base / "cache"; docs.mkdir(); cache.mkdir()
    env = dict(os.environ); env["PATH"] = f"{fakebin}:{env.get('PATH', '')}"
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
    assert conn["result"]["connected"] and conn["result"]["connectionId"], conn
    connection_id = conn["result"]["connectionId"]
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
    assert all(e["payload"]["connectionId"] == connection_id and e["payload"]["vaultId"] == vid and e["payload"]["requestId"] == req1 for e in events1), events1
    pid1 = events1[1]["payload"]["text"].split("pid=")[1]

    req2 = str(uuid.uuid4())
    r2, events2 = send("ai_cli_send", {"providerId": "claude", "vaultId": vid, "requestId": req2, "text": "de novo"}, until_event="completed")
    assert r2["result"] == {"threadId": req2}, r2
    assert events2[1]["payload"]["text"].split("pid=")[1] == pid1, "persistent process should be reused"

    req_model = str(uuid.uuid4())
    rm, model_events = send("ai_cli_send", {"providerId": "claude", "vaultId": vid, "requestId": req_model, "text": "modelo", "model": "sonnet"}, until_event="completed")
    assert rm["result"] == {"threadId": req_model}, rm
    model_pid = next(e["payload"]["text"] for e in model_events if e["payload"]["kind"] == "message").split("pid=")[1]
    assert model_pid != pid1, "model change should restart the CLI process"

    agy_conn, _ = send("ai_cli_connect", {"providerId": "antigravity"})
    assert agy_conn["result"]["connected"], agy_conn
    req_agy = str(uuid.uuid4())
    ra, agy_events = send("ai_cli_send", {"providerId": "antigravity", "vaultId": vid, "requestId": req_agy, "text": "oi"}, until_event="completed")
    assert ra["result"] == {"threadId": req_agy}, ra
    assert [e["payload"]["kind"] for e in agy_events] == ["delta", "message", "completed"], agy_events
    assert agy_events[0]["payload"]["text"] == "agy " and agy_events[1]["payload"]["text"].startswith("agy world pid="), agy_events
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
    p.stdin.close(); p.wait(timeout=5)
    print("cli smoke ok: persistent connect/send streaming/reuse/model-restart/provider-switch/mcp-bridge/link-approval/cancel/disconnect")

if __name__ == "__main__":
    main()
