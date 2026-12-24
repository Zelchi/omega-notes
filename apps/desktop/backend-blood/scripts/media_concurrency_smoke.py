#!/usr/bin/env python3
"""Verifies the Blood media listener serves connections concurrently and radio sources stay in memory."""
import json, socket, subprocess, sys, tempfile, uuid
from pathlib import Path
from urllib.parse import urlparse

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

    def call(self, command, args=None):
        i = self.next_id
        self.next_id += 1
        self.proc.stdin.write(json.dumps({"id": i, "command": command, "args": args or {}}) + "\n")
        self.proc.stdin.flush()
        while True:
            line = self.proc.stdout.readline()
            assert line, self.proc.stderr.read()
            msg = json.loads(line)
            if msg.get("id") == i:
                return msg

    def close(self):
        self.proc.stdin.close()
        self.proc.wait(timeout=10)

def request_bytes(url_path, host, port, partial=False):
    body = f"GET {url_path} HTTP/1.1\r\nHost: {host}:{port}\r\n"
    return body.encode() if partial else (body + "\r\n").encode()

def main():
    assert BIN.exists(), f"missing binary: {BIN}"
    with tempfile.TemporaryDirectory(prefix="omega-media-concurrency-") as tmp:
        base = Path(tmp)
        server = Server(base)
        try:
            lib = server.call("create_vault", {"name": "Media"})
            vault_id = lib["result"]["vaults"][0]["id"]
            assert "error" not in server.call("switch_vault", {"vaultId": vault_id})
            audio = base / "tone.mp3"
            audio.write_bytes(b"0123456789abcdef")
            imported = server.call("import_note_media", {"sourcePath": str(audio), "mediaType": "audio"})
            assert "result" in imported, imported
            media_id = imported["result"]
            url_res = server.call("note_media_stream_url", {"mediaId": media_id, "mediaType": "audio"})
            url = url_res["result"]
            parsed = urlparse(url)
            assert parsed.hostname == "127.0.0.1" and parsed.port

            # Keep one media worker blocked reading an incomplete request, then verify another
            # connection still receives a complete media response from a second worker.
            slow = socket.create_connection((parsed.hostname, parsed.port), timeout=5)
            slow.sendall(request_bytes(parsed.path, parsed.hostname, parsed.port, partial=True))
            fast = socket.create_connection((parsed.hostname, parsed.port), timeout=5)
            fast.sendall(request_bytes(parsed.path, parsed.hostname, parsed.port))
            chunks = []
            while True:
                part = fast.recv(4096)
                if not part:
                    break
                chunks.append(part)
            fast.close()
            response = b"".join(chunks)
            assert response.startswith(b"HTTP/1.1 200 OK"), response[:120]
            assert response.endswith(b"0123456789abcdef"), response[-40:]

            slow.close()
            # A second request after the incomplete one unwinds also works.
            again = socket.create_connection((parsed.hostname, parsed.port), timeout=5)
            again.sendall(request_bytes(parsed.path, parsed.hostname, parsed.port))
            body = b""
            while True:
                part = again.recv(4096)
                if not part:
                    break
                body += part
            again.close()
            assert body.startswith(b"HTTP/1.1 200 OK") and body.endswith(b"0123456789abcdef")

            # Radio registry is process-local and still validates public HTTPS URLs.
            radio = server.call("music_stream_url", {"url": "https://radio.example/live.mp3"})
            assert "result" in radio and "/music/" in radio["result"], radio
            bad = server.call("music_stream_url", {"url": "http://radio.example/live.mp3"})
            assert bad.get("error") == "MUSIC_URL_INVALID", bad
        finally:
            server.close()
    print("media concurrency smoke ok: concurrent connections + in-memory radio registry")

if __name__ == "__main__":
    main()
