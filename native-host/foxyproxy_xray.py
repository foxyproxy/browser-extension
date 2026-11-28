#!/usr/bin/env python3
"""FoxyProxy Xray native messaging host.

Runs one Xray-core process per VLESS/VMess proxy requested by the FoxyProxy
extension. Each process exposes a local SOCKS5 inbound that the browser uses.

Messages (JSON, native messaging framing: 4-byte native-endian length + UTF-8):
  extension -> host
    {"action": "start", "id": "127.0.0.1:10808", "config": {...xray config...}}
    {"action": "stop", "id": "127.0.0.1:10808"}
    {"action": "version"}
  host -> extension
    {"action": "started", "id": ..., "pid": ...}
    {"action": "stopped", "id": ...}
    {"action": "exited", "id": ..., "error": "..."}
    {"action": "error", "id": ..., "error": "..."}
    {"action": "version", "host": "...", "xray": "..."}

When the extension closes the port (stdin EOF) or the host is terminated, all
Xray-core processes are stopped.

Xray-core is located in this order: $XRAY_PATH, "xray" in foxyproxy_xray.json
next to this file (written by the installer), xray on PATH, common locations.
Only the standard library is used; Python 3.6+.
"""

import collections
import json
import os
import shutil
import signal
import struct
import subprocess
import sys
import tempfile
import threading
import time

VERSION = '1.0.0'
HERE = os.path.dirname(os.path.abspath(__file__))
WINDOWS = os.name == 'nt'

lock = threading.Lock()
procs = {}  # id -> (Popen, config path)


def find_xray():
    candidates = [os.environ.get('XRAY_PATH')]
    try:
        with open(os.path.join(HERE, 'foxyproxy_xray.json'), encoding='utf-8-sig') as f:
            candidates.append(json.load(f).get('xray'))
    except (OSError, ValueError):
        pass
    candidates.append(shutil.which('xray'))
    candidates += [
        '/opt/homebrew/bin/xray', '/usr/local/bin/xray', '/usr/bin/xray',
        os.path.expanduser('~/.local/bin/xray'),
        os.path.join(HERE, 'xray.exe' if WINDOWS else 'xray'),
    ]
    for c in candidates:
        if c and os.path.isfile(c) and os.access(c, os.X_OK):
            return c
    return None


# ---------- native messaging I/O ----------
def read_message():
    raw = sys.stdin.buffer.read(4)
    if len(raw) < 4:
        return None
    length = struct.unpack('=I', raw)[0]
    data = sys.stdin.buffer.read(length)
    if len(data) < length:
        return None
    return json.loads(data.decode('utf-8'))


def send(message):
    data = json.dumps(message).encode('utf-8')
    with lock:
        sys.stdout.buffer.write(struct.pack('=I', len(data)))
        sys.stdout.buffer.write(data)
        sys.stdout.buffer.flush()


# ---------- process management ----------
def stop(pid_id, notify=True):
    entry = procs.pop(pid_id, None)
    if not entry:
        return
    proc, path = entry
    if proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            proc.kill()
    try:
        os.remove(path)
    except OSError:
        pass
    notify and send({'action': 'stopped', 'id': pid_id})


def stop_all():
    for i in list(procs):
        stop(i, notify=False)


def drain(proc, log):
    # keep reading so a full pipe never blocks Xray-core
    for line in iter(proc.stdout.readline, b''):
        log.append(line.decode('utf-8', 'replace').rstrip())


def tail(log):
    return '\n'.join(list(log)[-5:])


def watch(pid_id, proc, log, reader):
    proc.wait()
    reader.join(1)
    # still the current process for this id, i.e. not stopped on purpose
    entry = procs.get(pid_id)
    if entry and entry[0] is proc:
        procs.pop(pid_id, None)
        try:
            os.remove(entry[1])
        except OSError:
            pass
        send({'action': 'exited', 'id': pid_id, 'error': tail(log) or 'exit code %s' % proc.returncode})


def start(pid_id, config):
    stop(pid_id, notify=False)
    xray = find_xray()
    if not xray:
        send({'action': 'error', 'id': pid_id,
              'error': 'xray executable not found, set XRAY_PATH or re-run the installer'})
        return

    fd, path = tempfile.mkstemp(prefix='foxyproxy-xray-', suffix='.json')
    with os.fdopen(fd, 'w', encoding='utf-8') as f:
        json.dump(config, f)

    kwargs = {}
    if WINDOWS:
        kwargs['creationflags'] = 0x08000000  # CREATE_NO_WINDOW
    else:
        kwargs['start_new_session'] = True
    try:
        proc = subprocess.Popen([xray, 'run', '-c', path], stdin=subprocess.DEVNULL,
                                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, **kwargs)
    except OSError as e:
        os.remove(path)
        send({'action': 'error', 'id': pid_id, 'error': str(e)})
        return

    log = collections.deque(maxlen=20)
    reader = threading.Thread(target=drain, args=(proc, log), daemon=True)
    reader.start()

    # early failure, e.g. invalid config or port in use
    time.sleep(0.5)
    if proc.poll() is not None:
        reader.join(1)
        os.remove(path)
        send({'action': 'error', 'id': pid_id, 'error': tail(log) or 'exit code %s' % proc.returncode})
        return

    procs[pid_id] = (proc, path)
    threading.Thread(target=watch, args=(pid_id, proc, log, reader), daemon=True).start()
    send({'action': 'started', 'id': pid_id, 'pid': proc.pid})


def xray_version():
    xray = find_xray()
    if not xray:
        return None
    try:
        out = subprocess.run([xray, 'version'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=5)
        return out.stdout.decode('utf-8', 'replace').splitlines()[0]
    except (OSError, subprocess.SubprocessError, IndexError):
        return None


def main():
    def on_signal(*_):
        stop_all()
        sys.exit(0)

    for s in ('SIGTERM', 'SIGINT', 'SIGHUP'):
        hasattr(signal, s) and signal.signal(getattr(signal, s), on_signal)

    try:
        while True:
            message = read_message()
            if message is None:
                break
            action = message.get('action')
            pid_id = str(message.get('id', ''))
            if action == 'start' and pid_id and isinstance(message.get('config'), dict):
                start(pid_id, message['config'])
            elif action == 'stop' and pid_id:
                stop(pid_id)
            elif action == 'version':
                send({'action': 'version', 'host': VERSION, 'xray': xray_version()})
            else:
                send({'action': 'error', 'id': pid_id, 'error': 'invalid message'})
    finally:
        stop_all()


if __name__ == '__main__':
    main()
