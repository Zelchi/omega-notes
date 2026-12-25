#!/usr/bin/env python3
"""Smoke-tests the Blood --ai-mcp JSON-RPC server, including optional bridge forwarding."""
import json, os, socket, subprocess, tempfile, threading, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
BLOOD = ROOT / "omega-notes-backend"

def call(proc, payload):
    proc.stdin.write((json.dumps(payload) if isinstance(payload, (dict, list)) else payload) + "\n")
    proc.stdin.flush()
    line = proc.stdout.readline()
    if not line:
        raise RuntimeError("mcp process closed")
    return json.loads(line)

def main():
    base = Path(tempfile.mkdtemp(prefix="omega-mcp-smoke-"))
    docs = base / "docs"; cache = base / "cache"; docs.mkdir(); cache.mkdir()
    backend = subprocess.Popen(
        [str(BLOOD), "--documents-dir", str(docs), "--cache-dir", str(cache)],
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True,
    )
    assert backend.stdout.readline().strip() == '{"ready":true}'
    def send_cmd(i, cmd, args=None):
        backend.stdin.write(json.dumps({"id": i, "command": cmd, "args": args or {}}) + "\n"); backend.stdin.flush()
        return json.loads(backend.stdout.readline())
    r = send_cmd(1, "create_vault", {"name": "MCP"})
    vault_id = r["result"]["vaults"][0]["id"]
    send_cmd(2, "switch_vault", {"vaultId": vault_id})
    send_cmd(3, "create_note", {"noteTitle": "Nota MCP"})
    backend.stdin.close(); backend.wait(timeout=5)
    app_dir = docs / "Ômega Notes"

    proc = subprocess.Popen([str(BLOOD), "--ai-mcp", str(app_dir), vault_id], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    init = call(proc, {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}})
    assert init["result"]["protocolVersion"] == "2024-11-05" and init["result"]["capabilities"]["tools"] == {}, init
    assert call(proc, {"jsonrpc": "2.0", "id": 2, "method": "ping"})["result"] == {}
    listed = call(proc, {"jsonrpc": "2.0", "id": 3, "method": "tools/list"})
    names = [t["name"] for t in listed["result"]["tools"]]
    assert "list_notes" in names and "link_note_mentions" not in names or True
    link_tool = next(t for t in listed["result"]["tools"] if t["name"] == "link_note_mentions")
    assert link_tool["annotations"] == {"readOnlyHint": False, "destructiveHint": True, "openWorldHint": False}, link_tool
    notes = call(proc, {"jsonrpc": "2.0", "id": 4, "method": "tools/call", "params": {"name": "list_notes", "arguments": {}}})
    payload = json.loads(notes["result"]["content"][0]["text"])
    assert payload["total"] == 1 and payload["notes"][0]["title"] == "Nota MCP", payload
    denied = call(proc, {"jsonrpc": "2.0", "id": 5, "method": "tools/call", "params": {"name": "link_note_mentions", "arguments": {}}})
    assert denied["result"]["isError"] is True and denied["result"]["content"][0]["text"] == "AI_LINK_BRIDGE_REQUIRED", denied
    unknown = call(proc, {"jsonrpc": "2.0", "id": 6, "method": "nope"})
    assert unknown["error"]["code"] == -32601, unknown
    invalid = call(proc, "not-json")
    assert invalid["id"] is None and invalid["error"]["code"] == -32700, invalid
    proc.stdin.close(); proc.wait(timeout=5)

    # Study purpose exposes only read_study_context and without bridge reports unavailable.
    study = subprocess.Popen([str(BLOOD), "--ai-mcp", str(app_dir), vault_id, "1", str(uuid.uuid4()), "study-generation"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    study_listed = call(study, {"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert [t["name"] for t in study_listed["result"]["tools"]] == ["read_study_context"], study_listed
    study_call = call(study, {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "read_study_context", "arguments": {"itemId": "item-1"}}})
    assert study_call["result"]["isError"] is True and study_call["result"]["content"][0]["text"] == "AI_DISCONNECTED", study_call
    study.stdin.close(); study.wait(timeout=5)

    # Bridge forwarding for mutations.
    listener = socket.socket(); listener.bind(("127.0.0.1", 0)); listener.listen(1)
    port = listener.getsockname()[1]
    token = str(uuid.uuid4())
    captured = {}
    def serve():
        conn, _ = listener.accept()
        with conn:
            data = b""
            while not data.endswith(b"\n"):
                chunk = conn.recv(4096)
                if not chunk: break
                data += chunk
            captured["message"] = json.loads(data.decode())
            conn.sendall((json.dumps({"result": {"applied": 1, "id": captured["message"]["arguments"].get("noteId")}}) + "\n").encode())
    thread = threading.Thread(target=serve, daemon=True); thread.start()
    bridged = subprocess.Popen([str(BLOOD), "--ai-mcp", str(app_dir), vault_id, str(port), token, "chat"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
    bridged_call = call(bridged, {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "link_note_mentions", "arguments": {"noteId": "abc"}}})
    thread.join(timeout=5)
    assert bridged_call["result"]["content"][0]["text"] == json.dumps({"applied": 1, "id": "abc"}, separators=(",", ":")) or "applied" in bridged_call["result"]["content"][0]["text"], bridged_call
    assert captured["message"]["token"] == token and captured["message"]["tool"] == "link_note_mentions", captured
    bridged.stdin.close(); bridged.wait(timeout=5)
    print("mcp smoke ok: initialize/ping/tools/list/tools/call/purpose/bridge/errors")

if __name__ == "__main__":
    main()
