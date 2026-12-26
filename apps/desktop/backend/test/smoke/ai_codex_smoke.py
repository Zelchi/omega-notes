#!/usr/bin/env python3
"""Smoke-tests the Blood Codex app-server client using a fake `codex` binary."""
import json, os, stat, subprocess, tempfile, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BLOOD = ROOT / "omega-notes-backend"

FAKE = r'''#!/usr/bin/env python3
import sys, json

def send(obj):
    print(json.dumps(obj), flush=True)

def read_msg():
    line = sys.stdin.readline()
    if not line:
        return None
    try:
        return json.loads(line)
    except Exception:
        return None

def call_tool(tid, thread_id, turn_id, name, args):
    send({'id':tid,'method':'item/tool/call','params':{'threadId':thread_id,'turnId':turn_id,'tool':name,'arguments':args}})
    while True:
        reply = read_msg()
        if reply is None:
            return None
        if reply.get('id') == tid:
            return reply

while True:
    msg = read_msg()
    if msg is None:
        break
    i=msg.get('id'); m=msg.get('method')
    if m=='initialize':
        send({'id':i,'result':{}})
    elif m=='account/read':
        send({'id':i,'result':{'account':{'type':'chatgpt','email':'a@b.c','planType':'plus'}}})
    elif m=='account/login/start':
        send({'id':i,'result':{'authUrl':'https://auth.openai.com/login'}})
    elif m=='model/list':
        send({'id':i,'result':{'data':[{'model':'gpt-5','displayName':'GPT-5','isDefault':True,'defaultReasoningEffort':'medium','supportedReasoningEfforts':[{'reasoningEffort':'low'},{'reasoningEffort':'medium'},{'reasoningEffort':'high'}],'serviceTiers':[{'id':'fast'}]}]}})
    elif m=='config/read':
        send({'id':i,'result':{'config':{'mcp_servers':{'local':{'command':'npx','args':['server']},'remote':{'url':'https://mcp.example'}}}}})
    elif m=='thread/start':
        params = msg.get('params', {})
        cfg = params.get('config', {})
        servers = cfg.get('mcp_servers', {})
        local = servers.get('local', {})
        remote = servers.get('remote', {})
        dev = params.get('developerInstructions', '')
        base = params.get('baseInstructions', '')
        instructions_ok = ('This thread is bound by the host' in dev
                           and ('note assistant' in base or 'structured study material' in base
                                or 'evaluate one study answer' in base))
        if (local.get('enabled') is not False or local.get('command') != 'npx'
                or remote.get('enabled') is not False or remote.get('url') != 'https://mcp.example'
                or cfg.get('features.fast_mode') is not True or cfg.get('web_search') != 'disabled'
                or not instructions_ok):
            send({'id':i,'error':{'message':'MCP_CONFIG_BAD'}})
        else:
            thread_id = 'thread-' + str(i)
            send({'id':i,'result':{'thread':{'id':thread_id}}})
    elif m=='turn/start':
        params = msg.get('params', {})
        text = params.get('input', [{}])[0].get('text', '')
        thread_id = params.get('threadId', 'thread-1')
        if text == 'turn_error':
            send({'id':i,'result':{'turn':{'id':'turn-error'}}})
            send({'method':'turn/completed','params':{'threadId':thread_id,'turn':{'id':'turn-error','status':'failed','error':{'message':'usage limit reached','codexErrorInfo':'usageLimitExceeded'}}}})
            continue
        if text == 'empty':
            send({'id':i,'result':{'turn':{'id':'turn-empty'}}})
            send({'method':'turn/completed','params':{'threadId':thread_id,'turn':{'id':'turn-empty','status':'completed','error':None}}})
            continue
        if text == 'rpc_error':
            send({'id':i,'error':{'message':'bad request','codexErrorInfo':'badRequest'}})
            continue
        if text == 'disconnect':
            send({'id':i,'result':{'turn':{'id':'turn-disconnect'}}})
            sys.exit(0)
        if text == 'estudo':
            send({'id':i,'result':{'turn':{'id':'turn-study'}}})
            study_reply=call_tool(110, thread_id, 'turn-study', 'read_study_context', {'itemId':'item-1'})
            study_text=study_reply['result']['contentItems'][0]['text'] if study_reply else 'missing'
            send({'method':'item/agentMessage/delta','params':{'threadId':thread_id,'turnId':'turn-study','itemId':'i-study','delta':'study '}})
            send({'method':'item/completed','params':{'threadId':thread_id,'turnId':'turn-study','item':{'type':'agentMessage','id':'i-study','text':'study result '+study_text}}})
            send({'method':'turn/completed','params':{'threadId':thread_id,'turn':{'id':'turn-study','status':'completed','error':None}}})
            continue
        if text == 'long':
            send({'id':i,'result':{'turn':{'id':'turn-long'}}})
            send({'method':'turn/started','params':{'threadId':thread_id,'turn':{'id':'turn-long'}}})
            send({'method':'item/agentMessage/delta','params':{'threadId':thread_id,'turnId':'turn-long','itemId':'i-long','delta':'working '}})
            while True:
                sub = read_msg()
                if sub is None:
                    break
                m2 = sub.get('method'); i2 = sub.get('id')
                if m2 == 'turn/steer':
                    send({'id':i2,'result':{'turnId':sub['params']['expectedTurnId']}})
                    steer_text = sub['params']['input'][0]['text']
                    send({'method':'item/agentMessage/delta','params':{'threadId':thread_id,'turnId':'turn-long','itemId':'i-long','delta':'steered:'+steer_text}})
                elif m2 == 'turn/interrupt':
                    send({'id':i2,'result':{}})
                    send({'method':'turn/completed','params':{'threadId':thread_id,'turn':{'id':'turn-long','status':'interrupted','error':None}}})
                    break
            continue
        send({'id':i,'result':{'turn':{'id':'turn-1'}}})
        reply=call_tool(99, thread_id, 'turn-1', 'list_notes', {})
        tool_text=reply['result']['contentItems'][0]['text'] if reply else 'missing'
        note_id=json.loads(tool_text)['notes'][0]['id']
        read_reply=call_tool(98, thread_id, 'turn-1', 'read_note', {'noteId': note_id})
        read_text=read_reply['result']['contentItems'][0]['text'] if read_reply else '{}'
        revision=json.loads(read_text).get('revision')
        link_reply=call_tool(97, thread_id, 'turn-1', 'link_note_mentions', {'noteId': note_id, 'revision': revision, 'mentions': [{'start': 4, 'end': 10, 'text': 'agente', 'targetId': note_id}]})
        link_text=link_reply['result']['contentItems'][0]['text'] if link_reply else 'missing'
        send({'method':'item/agentMessage/delta','params':{'threadId':thread_id,'turnId':'turn-1','itemId':'i0','delta':'ctx:'+text}})
        send({'method':'item/agentMessage/delta','params':{'threadId':thread_id,'turnId':'turn-1','itemId':'i1','delta':'hello '}})
        send({'method':'item/completed','params':{'threadId':thread_id,'turnId':'turn-1','item':{'type':'agentMessage','id':'i1','text':'hello world '+tool_text+'\nLINK '+link_text}}})
        send({'method':'turn/completed','params':{'threadId':thread_id,'turn':{'id':'turn-1','status':'completed','error':None}}})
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
    def send(cmd, args=None, until_event=None):
        nonlocal next_id
        next_id += 1
        p.stdin.write(json.dumps({"id": next_id, "command": cmd, "args": args or {}}) + "\n")
        p.stdin.flush()
        events = []
        response = None
        while response is None or (until_event and not any(e.get("event") == "ai-event" and e.get("payload", {}).get("kind") == until_event for e in events)):
            obj = json.loads(p.stdout.readline())
            if obj.get("event") == "ai-event":
                events.append(obj)
            elif obj.get("event") == "ai-link-request":
                events.append(obj)
                payload = obj["payload"]
                approval_id = 900000 + len(events)
                p.stdin.write(json.dumps({"id": approval_id, "command": "complete_ai_link_request", "args": {"ticket": payload["ticket"], "connectionId": payload["connectionId"], "vaultId": payload["vaultId"], "requestId": payload["requestId"], "approved": True, "error": None}}) + "\n")
                p.stdin.flush()
            elif obj.get("id") == next_id:
                response = obj
        return response, events

    r, _ = send("ai_connect")
    assert r["result"]["connected"] and r["result"]["authenticated"], r
    r, _ = send("ai_status")
    assert r["result"]["email"] == "a@b.c", r
    r, _ = send("ai_models")
    assert r["result"][0]["id"] == "gpt-5", r
    assert r["result"][0]["defaultEffort"] == "medium" and r["result"][0]["efforts"] == ["low", "medium", "high"] and r["result"][0]["serviceTiers"] == ["fast"], r
    r, _ = send("ai_login")
    assert r["result"] == "https://auth.openai.com/login", r
    r, _ = send("create_vault", {"name": "V"})
    vid = r["result"]["vaults"][0]["id"]
    send("switch_vault", {"vaultId": vid})
    r, _ = send("create_note", {"noteTitle": "Nota Ferramenta"})
    note_id = r["result"]["id"]
    original_document = r["result"]["document"]
    edited_document = json.loads(json.dumps(original_document))
    edited_document["elements"][0]["text"] = "Ver agente confiável"
    saved = send("save_note", {"vaultId": vid, "noteId": note_id, "noteTitle": "Nota Ferramenta", "document": edited_document, "expectedNote": {"title": "Nota Ferramenta", "document": original_document}})
    assert saved[0].get("result"), saved[0]
    save, _ = send("save_ai_chat", {"vaultId": vid, "providerId": "codex", "chat": {"messages": [{"id": "old-1", "role": "user", "text": "previous context"}], "referenceTitles": {}, "draft": "", "model": "", "effort": "", "fast": False}})
    assert save.get("result") is None, save
    r, events = send("ai_send", {"vaultId": vid, "requestId": str(uuid.uuid4()), "text": "oi"}, until_event="completed")
    assert r["result"]["threadId"].startswith("thread-"), r
    link_requests = [e for e in events if e.get("event") == "ai-link-request"]
    assert len(link_requests) == 1, link_requests
    ai_events = [e for e in events if e.get("event") == "ai-event"]
    kinds = [e["payload"]["kind"] for e in ai_events]
    assert kinds == ["delta", "delta", "message", "completed"], kinds
    assert "Previous conversation from this vault" in ai_events[0]["payload"]["text"] and "previous context" in ai_events[0]["payload"]["text"], ai_events[0]
    assert ai_events[1]["payload"]["text"] == "hello ", ai_events[1]
    message_text = ai_events[2]["payload"]["text"]
    assert message_text.startswith("hello world "), ai_events[2]
    list_text, link_text = message_text[len("hello world "):].split("\nLINK ", 1)
    tool_payload = json.loads(list_text)
    assert tool_payload["total"] == 1 and tool_payload["notes"][0]["id"] == note_id, tool_payload
    link_payload = json.loads(link_text)
    assert link_payload["applied"] == 1 and link_payload["id"] == note_id and link_payload["links"][0]["label"] == "agente", link_payload
    assert ai_events[3]["payload"]["status"] == "completed", ai_events[3]
    assert r["result"]["threadId"].startswith("thread-"), r
    study_note = send("create_note", {"noteTitle": "Estudo"})[0]["result"]
    study_id = study_note["id"]
    study_document = json.loads(json.dumps(study_note["document"]))
    study_document["elements"][0]["text"] = "Linha um com muitas palavras para estudar e revisar o conteúdo com calma agora.\nLinha dois com muitas palavras para estudar e revisar o conteúdo com calma agora.\nLinha três com muitas palavras para estudar e revisar o conteúdo com calma agora.\nLinha quatro com muitas palavras para estudar e revisar o conteúdo com calma agora."
    study_saved = send("save_note", {"vaultId": vid, "noteId": study_id, "noteTitle": "Estudo", "document": study_document, "expectedNote": {"title": "Estudo", "document": study_note["document"]}})
    assert study_saved[0].get("result"), study_saved[0]
    study_request = "33333333-3333-7333-8333-333333333333"
    prepared = send("prepare_study_context", {"vaultId": vid, "requestId": study_request, "items": [{"itemId": "item-1", "candidateId": study_id, "noteId": study_id, "sourceIds": [study_id], "supportingNoteIds": []}]})
    assert prepared[0].get("result") is None, prepared[0]
    study_send, study_events = send("ai_send", {"vaultId": vid, "requestId": study_request, "text": "estudo", "purpose": "study-generation", "fast": False}, until_event="completed")
    assert study_send["result"]["threadId"].startswith("thread-"), study_send
    study_ai_events = [e for e in study_events if e.get("event") == "ai-event"]
    assert [e["payload"]["kind"] for e in study_ai_events] == ["delta", "message", "completed"], study_ai_events
    assert "prepared-study-context" in study_ai_events[1]["payload"]["text"] and "\"sourceId\":\"N1\"" in study_ai_events[1]["payload"]["text"], study_ai_events[1]
    released = send("release_study_context", {"requestId": study_request})
    assert released[0].get("result") is None, released[0]
    for text, code, detail in [
        ("turn_error", "AI_CODEX_LIMIT_REACHED", "usage limit reached"),
        ("empty", "AI_EMPTY_RESPONSE", None),
    ]:
        req = str(uuid.uuid4())
        r, err_events = send("ai_send", {"vaultId": vid, "requestId": req, "text": text}, until_event="completed")
        assert r["result"]["threadId"].startswith("thread-"), r
        ai_err = [e["payload"] for e in err_events if e.get("event") == "ai-event"]
        completed = [e for e in ai_err if e["kind"] == "completed"][-1]
        assert completed["status"] == "failed" and completed["failed"] is True and completed["errorCode"] == code, completed
        if detail is not None:
            assert completed["errorDetail"] == detail, completed
    rpc_req = str(uuid.uuid4())
    rpc_res, _ = send("ai_send", {"vaultId": vid, "requestId": rpc_req, "text": "rpc_error"})
    rpc_error = json.loads(rpc_res["error"])
    assert rpc_error["code"] == "AI_CODEX_REQUEST_REJECTED" and rpc_error["detail"] == "bad request", rpc_error
    long_request = str(uuid.uuid4())
    r, _ = send("ai_send", {"vaultId": vid, "requestId": long_request, "text": "long"})
    assert r["result"]["threadId"].startswith("thread-"), r
    r, _ = send("ai_steer", {"vaultId": vid, "requestId": long_request, "text": "more"})
    assert r["result"] == {"turnId": "turn-long"}, r
    r, cancel_events = send("ai_cancel", {"vaultId": vid, "clear": False, "requestId": long_request}, until_event="completed")
    assert r["result"] is None, r
    cancel_ai_events = [e for e in cancel_events if e.get("event") == "ai-event"]
    cancel_kinds = [e["payload"]["kind"] for e in cancel_ai_events]
    assert "completed" in cancel_kinds, cancel_kinds
    assert any(e["payload"].get("status") == "interrupted" for e in cancel_ai_events), cancel_ai_events
    r, _ = send("ai_steer", {"vaultId": vid, "requestId": long_request, "text": "late"})
    assert r["error"] == "AI_TURN_FINISHED", r
    disc_request = str(uuid.uuid4())
    r, disc_events = send("ai_send", {"vaultId": vid, "requestId": disc_request, "text": "disconnect"}, until_event="completed")
    assert r["result"]["threadId"].startswith("thread-"), r
    disc_payloads = [e["payload"] for e in disc_events if e.get("event") == "ai-event"]
    disc_completed = [e for e in disc_payloads if e["kind"] == "completed"][-1]
    assert disc_completed["status"] == "failed" and disc_completed["errorCode"] == "AI_DISCONNECTED", disc_completed
    extra_disconnect = json.loads(p.stdout.readline())
    assert extra_disconnect.get("event") == "ai-event" and extra_disconnect["payload"]["kind"] == "disconnected", extra_disconnect
    p.stdin.close(); p.wait(timeout=5)
    print("ai codex smoke ok: persistent connect/status/models/send/history/tool-call/link-approval/study-context/steer/cancel/errors/disconnect")

if __name__ == "__main__":
    main()
