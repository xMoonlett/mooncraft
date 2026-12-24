#!/usr/bin/env python3
"""MoonCraft status logger.

Pings a Minecraft server once a minute and writes status.json (next to this
script by default) with up to 30 days of online sessions. The website widget
reads that file. Any time not covered by a session counts as offline, so time
when the PC is off or this script isn't running shows up as offline too.

No player names or counts are ever written. Python 3.8+, standard library only.

Usage:
    python mc_status_logger.py                          # 127.0.0.1:25565
    python mc_status_logger.py --server-dir /path/to/MoonCraftServer
    python mc_status_logger.py --host 127.0.0.1 --port 25570
    python mc_status_logger.py --once                   # one check, then exit
"""
import argparse
import json
import os
import socket
import struct
import sys
import time

KEEP_DAYS = 30
LOCK_PORT = 47565  # held on localhost so only one logger runs at a time


def _varint(n):
    out = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        out.append(b | (0x80 if n else 0))
        if not n:
            return bytes(out)


def _read_varint(sock):
    value = 0
    for shift in range(0, 35, 7):
        b = sock.recv(1)
        if not b:
            raise ConnectionError("closed")
        value |= (b[0] & 0x7F) << shift
        if not b[0] & 0x80:
            return value
    raise ValueError("varint too long")


def is_online(host, port, timeout=5.0, tcp_only=False):
    """True if the server answers a Server List Ping (or just accepts a TCP
    connection when tcp_only is set). Whitelist doesn't affect this."""
    try:
        with socket.create_connection((host, port), timeout=timeout) as s:
            if tcp_only:
                return True
            s.settimeout(timeout)
            name = host.encode("utf-8")
            handshake = (b"\x00" + _varint(767) + _varint(len(name)) + name
                         + struct.pack(">H", port) + _varint(1))
            s.sendall(_varint(len(handshake)) + handshake + b"\x01\x00")
            length = _read_varint(s)
            packet_id = _read_varint(s)
            return length > 1 and packet_id == 0
    except (OSError, ValueError):
        return False


def read_server_properties(server_dir):
    """Returns (host, port, status_enabled) from server.properties."""
    props = {}
    with open(os.path.join(server_dir, "server.properties"), encoding="utf-8",
              errors="replace") as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                props[k.strip()] = v.strip()
    host = props.get("server-ip") or "127.0.0.1"
    if host in ("0.0.0.0", "::"):
        host = "127.0.0.1"
    port = int(props.get("server-port") or 25565)
    status_enabled = props.get("enable-status", "true").lower() != "false"
    return host, port, status_enabled


def load(path):
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        sessions = [[int(a), int(b)] for a, b in data.get("sessions", [])]
        return {"tracking_since": int(data["tracking_since"]), "sessions": sessions}
    except (OSError, ValueError, KeyError, TypeError):
        return None


def save(path, data):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, separators=(",", ":"))
    for attempt in range(5):  # Windows can refuse while the web server reads it
        try:
            os.replace(tmp, path)
            return
        except PermissionError:
            time.sleep(0.2)
    os.replace(tmp, path)


def record(state, online, now, interval):
    """Fold one check result into the state and return the JSON to publish."""
    sessions = state["sessions"]
    if online:
        # A session continues if the last good ping was recent; a longer gap
        # (server down, PC off, logger stopped) starts a new session.
        if sessions and now - sessions[-1][1] <= max(3 * interval, 180):
            sessions[-1][1] = now
        else:
            sessions.append([now, now])
    cutoff = now - KEEP_DAYS * 86400
    sessions[:] = [s for s in sessions if s[1] >= cutoff]
    return {
        "version": 1,
        "interval": interval,
        "tracking_since": max(state["tracking_since"], cutoff),
        "updated": now,
        "online": online,
        "sessions": sessions,
    }


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--server-dir", help="Minecraft server folder; host/port are read from its server.properties")
    ap.add_argument("--host", help="server address (default 127.0.0.1)")
    ap.add_argument("--port", type=int, help="server port (default 25565)")
    ap.add_argument("--interval", type=int, default=60, help="seconds between checks (default 60)")
    ap.add_argument("--output", default=os.path.join(here, "status.json"), help="where to write status.json")
    ap.add_argument("--tcp-only", action="store_true", help="only check that the port accepts connections")
    ap.add_argument("--once", action="store_true", help="check once and exit")
    args = ap.parse_args()

    host, port, tcp_only = "127.0.0.1", 25565, args.tcp_only
    if args.server_dir:
        host, port, status_enabled = read_server_properties(args.server_dir)
        tcp_only = tcp_only or not status_enabled
    host = args.host or host
    port = args.port or port
    interval = max(10, args.interval)

    lock = socket.socket()  # kept open until the process ends
    if not args.once:
        try:
            lock.bind(("127.0.0.1", LOCK_PORT))
        except OSError:
            sys.exit("The status logger is already running.")

    state = load(args.output) or {"tracking_since": int(time.time()), "sessions": []}
    print(f"Checking {host}:{port} every {interval}s -> {args.output}", flush=True)

    last = None
    while True:
        online = is_online(host, port, tcp_only=tcp_only)
        now = int(time.time())
        try:
            save(args.output, record(state, online, now, interval))
        except OSError as e:
            print(f"could not write {args.output}: {e}", file=sys.stderr, flush=True)
        if online != last:
            print(time.strftime("%Y-%m-%d %H:%M:%S"), "ONLINE" if online else "OFFLINE", flush=True)
            last = online
        if args.once:
            return
        time.sleep(interval)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        pass
