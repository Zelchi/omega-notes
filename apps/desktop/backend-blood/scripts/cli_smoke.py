#!/usr/bin/env python3
"""Smoke-tests persistent CLI sessions and streaming events with a fake claude binary."""
import json, os, stat, subprocess, tempfile, time, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BLOOD = ROOT / "omega-notes-backend"

FAKE = r'''#!/usr/bin/env python3
import sys, json, os, time

def send(obj):
    print(json.dumps(obj), flush=True)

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


def main():
    base = Path(tempfile.mkdtemp(prefix="omega-cli-smoke-"))
    fakebin = base / "bin"; fakebin.mkdir()
    claude = fakebin / "claude"
    claude.write_text(FAKE)
    claude.chmod(claude.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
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
            elif obj.get("id") == rid: response = obj
        return response, events

    conn, _ = send("ai_cli_connect", {"providerId": "claude"})
    assert conn["result"]["connected"] and conn["result"]["connectionId"], conn
    connection_id = conn["result"]["connectionId"]
    r, _ = send("create_vault", {"name": "CLI"})
    vid = r["result"]["vaults"][0]["id"]
    send("switch_vault", {"vaultId": vid})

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
    print("cli smoke ok: persistent connect/send streaming/reuse/cancel/disconnect")

if __name__ == "__main__":
    main()
