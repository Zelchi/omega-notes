#!/usr/bin/env python3
"""Verifies long commands run asynchronously on the Blood backend and do not block the protocol."""
import json, os, subprocess, sys, tempfile, uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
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

    def send_batch(self, commands):
        ids = []
        lines = []
        for command, args in commands:
            i = self.next_id
            self.next_id += 1
            ids.append(i)
            lines.append(json.dumps({"id": i, "command": command, "args": args or {}}))
        self.proc.stdin.write("\n".join(lines) + "\n")
        self.proc.stdin.flush()
        return ids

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
    note_count = 200
    with tempfile.TemporaryDirectory(prefix="omega-async-smoke-") as tmp:
        base = Path(tmp)
        server = Server(base)
        try:
            vault_id = server.read_until([server.send("create_vault", {"name": "Async"})])[0][1]["result"]["vaults"][0]["id"]
            server.read_until([server.send("switch_vault", {"vaultId": vault_id})])
            seed_id = server.send("create_note", {"noteTitle": "Nota 0"})
            seed_note = server.read_until([seed_id])[0][seed_id]["result"]
            notes_dir = base / "docs" / "Ômega Notes" / "vaults" / vault_id / "notes"
            template = json.loads((notes_dir / f"{seed_note['id']}.omega").read_text(encoding="utf-8"))
            filler = "Texto de carga para garantir leitura assíncrona real do stream. " * 256
            template["document"]["elements"][0]["text"] = filler
            (notes_dir / f"{seed_note['id']}.omega").write_text(json.dumps(template), encoding="utf-8")
            for i in range(1, note_count):
                note_id = str(uuid.uuid4())
                note = dict(template, id=note_id, title=f"Nota {i}")
                (notes_dir / f"{note_id}.omega").write_text(json.dumps(note), encoding="utf-8")
            cache_path = notes_dir / ".note-summaries.json"
            if cache_path.exists():
                cache_path.unlink()

            channel = str(uuid.uuid4())
            stream_id, list_id = server.send_batch([
                ("stream_note_summaries", {
                    "vaultId": vault_id,
                    "observerId": str(uuid.uuid4()),
                    "resetObserverSnapshot": True,
                    "external": False,
                    "operationId": str(uuid.uuid4()),
                    "onItem": {"__omegaChannel": channel},
                }),
                ("list_vaults", {}),
            ])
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
            assert len(stream_events) == note_count + 1, len(stream_events)
        finally:
            server.close()
    print("async smoke ok: long stream command does not block protocol dispatch")

if __name__ == "__main__":
    main()
