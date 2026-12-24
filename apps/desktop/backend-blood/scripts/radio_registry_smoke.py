#!/usr/bin/env python3
"""Checks long-lived in-memory radio station registration and repeated media streaming."""
import json, os, socket, subprocess, tempfile, time, uuid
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
        assert json.loads(self.proc.stdout.readline()) == {"ready": True}
    def call(self, command, args=None):
        i = self.next_id; self.next_id += 1
        self.proc.stdin.write(json.dumps({"id": i, "command": command, "args": args or {}}) + "\n")
        self.proc.stdin.flush()
        while True:
            line = self.proc.stdout.readline()
            assert line, self.proc.stderr.read()
            msg = json.loads(line)
            if msg.get("id") == i: return msg
    def close(self):
        self.proc.stdin.close(); self.proc.wait(timeout=10)

def request_audio(host, port, path):
    s = socket.create_connection((host, port), timeout=5)
    s.sendall(f"GET {path} HTTP/1.1\r\nHost: {host}:{port}\r\nRange: bytes=0-1023\r\nConnection: close\r\n\r\n".encode())
    data = b""
    while True:
        part = s.recv(8192)
        if not part: break
        data += part
    s.close()
    return data

def rss_kib(pid: int) -> int:
    try:
        for line in Path(f"/proc/{pid}/status").read_text().splitlines():
            if line.startswith("VmRSS:"):
                return int(line.split()[1])
    except OSError:
        pass
    return 0

def main():
    assert BIN.exists(), f"missing binary: {BIN}"
    soak_seconds = max(6.0, min(60.0, float(os.environ.get("OMEGA_RADIO_SOAK_SECONDS", "15"))))
    with tempfile.TemporaryDirectory(prefix="omega-radio-smoke-") as tmp:
        base = Path(tmp); server = Server(base)
        try:
            vault = server.call("create_vault", {"name": "Radio"})["result"]["vaults"][0]["id"]
            assert "error" not in server.call("switch_vault", {"vaultId": vault})
            # Register 80 stations across the lifetime of the process: the registry is
            # in-memory, capped at 32, and must never create the old disk registry file.
            for i in range(80):
                res = server.call("music_stream_url", {"url": f"https://radio.example/live-{i}.mp3"})
                assert "result" in res and f"/music/" in res["result"], res
                assert "error" not in res
            assert not list(base.rglob(".media-remote.json")), "radio registry leaked to disk"

            rss_before = rss_kib(server.proc.pid)
            media_id = str(uuid.uuid4())
            audios = base / "docs" / "Ômega Notes" / "vaults" / vault / "audios"
            audios.mkdir(parents=True, exist_ok=True)
            (audios / f"{media_id}.mp3").write_bytes(bytes(range(256)) * 64)
            url = server.call("note_media_stream_url", {"mediaId": media_id, "mediaType": "audio"})["result"]
            p = urlparse(url)
            # Repeated ranged playback over the soak window exercises sustained streaming without leaking connections.
            deadline = time.monotonic() + soak_seconds
            count = 0
            while time.monotonic() < deadline:
                response = request_audio(p.hostname, p.port, p.path)
                assert response.startswith(b"HTTP/1.1 206 Partial Content"), response[:100]
                assert response.endswith(bytes(range(256)) * 4), response[-120:]
                count += 1
            assert count >= int(soak_seconds * 10), count
            bad = server.call("music_stream_url", {"url": "http://radio.example/live.mp3"})
            assert bad.get("error") == "MUSIC_URL_INVALID", bad
            rss_after = rss_kib(server.proc.pid)
            if rss_before and rss_after:
                assert rss_after - rss_before < 64 * 1024, (rss_before, rss_after)
                rss_note = f" rss={rss_before}->{rss_after} KiB"
            else:
                rss_note = ""
            print(f"radio smoke ok: 80 stations registered in memory; {count} ranged streams in {soak_seconds:g}s{rss_note}")
        finally:
            server.close()

if __name__ == "__main__":
    main()
