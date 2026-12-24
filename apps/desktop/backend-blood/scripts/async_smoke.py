#!/usr/bin/env python3
"""Verifies long commands run asynchronously on the Blood backend and do not block the protocol."""
import json, os, subprocess, sys, tempfile, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BIN = ROOT / "omega-notes-backend"

class Server:
    def __init__(self, base: Path):
        self.proc = subprocess.Popen(
            [str(BIN), "--documents-dir", str(base / "docs"), "--cache-dir", str(base / "cache")],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        )
        self.next_id = 1
        ready = json.loads(self.proc.stdout.readline())
        assert ready == {"ready": True}, ready

    def send(self, command, args=None):
        i = self.next_id
        self.next_id += 1
        self.proc.stdin.write(json.dumps({"id": i, "command": command, "args": args or {}}) + "\n")
        self.proc.stdin.flush()
        return i

    def read_until(self, ids, stop_event=None):
        responses = {}
        events = []
        while not set(ids).issubset(responses):
            line = self.proc.stdout.readline()
            assert line, self.proc.stderr.read()
            msg = json.loads(line)
            if "id" in msg and msg["id"] in ids:
                responses[msg["id"]] = msg
            else:
                events.append(msg)
        return responses, events

    def close(self):
        self.proc.stdin.close()
        self.proc.wait(timeout=10)

def main():
    assert BIN.exists(), f"missing binary: {BIN}"
    with tempfile.TemporaryDirectory(prefix="omega-async-smoke-") as tmp:
        server = Server(Path(tmp))
        try:
            vault_id = server.read_until([server.send("create_vault", {"name": "Async"})])[0][1]["result"]["vaults"][0]["id"]
            server.read_until([server.send("switch_vault", {"vaultId": vault_id})])
            for i in range(60):
                server.read_until([server.send("create_note", {"noteTitle": f"Nota {i}"})])

            channel = str(uuid.uuid4())
            stream_id = server.send("stream_note_summaries", {
                "vaultId": vault_id,
                "observerId": str(uuid.uuid4()),
                "resetObserverSnapshot": True,
                "external": False,
                "operationId": str(uuid.uuid4()),
                "onItem": {"__omegaChannel": channel},
            })
            list_id = server.send("list_vaults", {})
            order = []
            responses = {}
            events = []
            while len(responses) < 2:
                line = server.proc.stdout.readline()
                assert line, server.proc.stderr.read()
                msg = json.loads(line)
                if msg.get("id") == stream_id:
                    responses[stream_id] = msg
                    order.append("stream")
                elif msg.get("id") == list_id:
                    responses[list_id] = msg
                    order.append("list")
                else:
                    events.append(msg)
            assert stream_id in responses and list_id in responses
            assert order[0] == "list", f"expected list_vaults to complete before long stream command, got {order}"
            assert responses[list_id].get("result", {}).get("vaults")
            stream_events = [e["payload"] for e in events if e.get("channel") == channel]
            assert stream_events[0]["event"] == "item"
            assert stream_events[-1]["event"] == "complete"
            assert len(stream_events) == 61, len(stream_events)  # 60 notes + complete
        finally:
            server.close()
    print("async smoke ok: long stream command does not block protocol dispatch")

if __name__ == "__main__":
    main()
