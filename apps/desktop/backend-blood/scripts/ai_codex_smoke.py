#!/usr/bin/env python3
"""Smoke-tests the Blood Codex app-server client using a fake `codex` binary."""
import json, os, stat, subprocess, tempfile, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BLOOD = ROOT / "omega-notes-backend"

FAKE = r'''#!/usr/bin/env python3
import sys, json
for line in sys.stdin:
    try: msg=json.loads(line)
    except Exception: continue
    i=msg.get('id'); m=msg.get('method')
    if m=='initialize':
        print(json.dumps({'id':i,'result':{}}), flush=True)
    elif m=='account/read':
        print(json.dumps({'id':i,'result':{'account':{'type':'chatgpt','email':'a@b.c','planType':'plus'}}}), flush=True)
    elif m=='model/list':
        print(json.dumps({'id':i,'result':{'data':[{'model':'gpt-5','displayName':'GPT-5','isDefault':True}]}}), flush=True)
    elif m=='thread/start':
        print(json.dumps({'id':i,'result':{'thread':{'id':'thread-1'}}}), flush=True)
    elif m=='turn/start':
        print(json.dumps({'id':i,'result':{'turn':{'id':'turn-1'}}}), flush=True)
        print(json.dumps({'method':'item/agentMessage/delta','params':{'threadId':'thread-1','turnId':'turn-1','itemId':'i1','delta':'hello '}}), flush=True)
        print(json.dumps({'method':'item/completed','params':{'threadId':'thread-1','turnId':'turn-1','item':{'type':'agentMessage','id':'i1','text':'hello world'}}}), flush=True)
        print(json.dumps({'method':'turn/completed','params':{'threadId':'thread-1','turn':{'id':'turn-1','status':'completed','error':None}}}), flush=True)
'''

def main():
    base = Path(tempfile.mkdtemp(prefix="omega-ai-smoke-"))
    fakebin = base / "bin"; fakebin.mkdir()
    codex = fakebin / "codex"
    codex.write_text(FAKE)
    codex.chmod(codex.stat().st_mode | stat.S_IXUSR | stat.S_IXGRP | stat.S_IXOTH)
    (base / "docs").mkdir(); (base / "cache").mkdir()
    env = dict(os.environ); env["PATH"] = f"{fakebin}:{env['PATH']}"
    p = subprocess.Popen(
        [str(BLOOD), "--documents-dir", str(base / "docs"), "--cache-dir", str(base / "cache")],
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env=env,
    )
    assert p.stdout.readline().strip() == '{"ready":true}'
    next_id = 0
    def send(cmd, args=None):
        nonlocal next_id
        next_id += 1
        p.stdin.write(json.dumps({"id": next_id, "command": cmd, "args": args or {}}) + "\n")
        p.stdin.flush()
        events = []
        while True:
            obj = json.loads(p.stdout.readline())
            if obj.get("event") == "ai-event":
                events.append(obj)
            elif obj.get("id") == next_id:
                return obj, events

    r, _ = send("ai_connect")
    assert r["result"]["connected"] and r["result"]["authenticated"], r
    r, _ = send("ai_status")
    assert r["result"]["email"] == "a@b.c", r
    r, _ = send("ai_models")
    assert r["result"][0]["model"] == "gpt-5", r
    r, _ = send("create_vault", {"name": "V"})
    vid = r["result"]["vaults"][0]["id"]
    send("switch_vault", {"vaultId": vid})
    r, events = send("ai_send", {"vaultId": vid, "requestId": str(uuid.uuid4()), "text": "oi"})
    assert r["result"] == {"threadId": "thread-1"}, r
    kinds = [e["payload"]["kind"] for e in events]
    assert kinds == ["delta", "message", "completed"], kinds
    assert events[0]["payload"]["text"] == "hello "
    assert events[1]["payload"]["text"] == "hello world"
    assert events[2]["payload"]["status"] == "completed"
    r, _ = send("ai_steer", {"vaultId": vid, "requestId": str(uuid.uuid4()), "text": "oi"})
    assert r["error"] == "AI_TURN_FINISHED", r
    p.stdin.close(); p.wait(timeout=5)
    print("ai codex smoke ok: connect/status/models/send streamed 3 events")

if __name__ == "__main__":
    main()
