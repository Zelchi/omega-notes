#!/usr/bin/env python3
"""Idle CPU, streaming RSS and >200 MiB media range smoke for the Blood backend."""
import json, os, socket, subprocess, tempfile, time, uuid
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent.parent
BIN = ROOT / "omega-notes-backend"
SIZE = 210 * 1024 * 1024  # > 200 MiB

def rss_kb(pid: int) -> int:
    for line in Path(f"/proc/{pid}/status").read_text().splitlines():
        if line.startswith("VmRSS:"):
            return int(line.split()[1])
    return 0

def cpu_ticks(pid: int) -> int:
    fields = Path(f"/proc/{pid}/stat").read_text().split()
    return int(fields[13]) + int(fields[14])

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

def main():
    assert BIN.exists(), f"missing binary: {BIN}"
    if not Path("/proc/self/status").exists():
        print("stress smoke skipped: /proc unavailable")
        return
    with tempfile.TemporaryDirectory(prefix="omega-stress-") as tmp:
        base = Path(tmp)
        server = Server(base)
        try:
            lib = server.call("create_vault", {"name": "Stress"})
            vault_id = lib["result"]["vaults"][0]["id"]
            assert "error" not in server.call("switch_vault", {"vaultId": vault_id})

            # Give the backend a moment to settle, then measure idle CPU for 1.2 s.
            time.sleep(0.5)
            pid = server.proc.pid
            ticks_before = cpu_ticks(pid)
            time.sleep(1.2)
            idle_ticks = cpu_ticks(pid) - ticks_before
            assert idle_ticks <= 6, f"idle CPU too high: {idle_ticks} ticks in 1.2s"

            media_id = str(uuid.uuid4())
            videos = base / "docs" / "Ômega Notes" / "vaults" / vault_id / "videos"
            videos.mkdir(parents=True, exist_ok=True)
            media_path = videos / f"{media_id}.mp4"
            with open(media_path, "wb") as f:
                f.truncate(SIZE)
            url_res = server.call("note_media_stream_url", {"mediaId": media_id, "mediaType": "video"})
            assert "result" in url_res, url_res
            parsed = urlparse(url_res["result"])
            assert parsed.hostname == "127.0.0.1" and parsed.port

            baseline_rss = rss_kb(pid)
            peak_rss = baseline_rss
            sock = socket.create_connection((parsed.hostname, parsed.port), timeout=15)
            sock.sendall((f"GET {parsed.path} HTTP/1.1\r\nHost: {parsed.hostname}:{parsed.port}\r\nConnection: close\r\n\r\n").encode())
            buffer = b""
            header_end = -1
            body_bytes = 0
            total = 0
            while True:
                chunk = sock.recv(262144)
                if not chunk:
                    break
                if header_end < 0:
                    buffer += chunk
                    header_end = buffer.find(b"\r\n\r\n")
                    if header_end >= 0:
                        head = buffer[:header_end]
                        assert head.startswith(b"HTTP/1.1 200 OK"), head[:120]
                        assert f"Content-Length: {SIZE}".encode() in head, head[:200]
                        body_bytes = len(buffer) - header_end - 4
                        total = body_bytes
                        buffer = b""
                    continue
                total += len(chunk)
                if (total // (16 * 1024 * 1024)) != ((total - len(chunk)) // (16 * 1024 * 1024)) or total >= SIZE:
                    current = rss_kb(pid)
                    if current > peak_rss:
                        peak_rss = current
            sock.close()
            assert header_end >= 0, "missing response headers"
            assert total == SIZE, (total, SIZE)
            # Streaming must not buffer the whole package/video in memory.
            assert peak_rss < baseline_rss + 96 * 1024, f"RSS grew too much: {baseline_rss} -> {peak_rss} KiB"
            print(f"stress smoke ok: idle={idle_ticks} ticks/1.2s stream={SIZE} bytes rss={baseline_rss}->{peak_rss} KiB")
        finally:
            server.close()

if __name__ == "__main__":
    main()
