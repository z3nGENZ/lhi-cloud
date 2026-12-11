#!/usr/bin/env python3
"""LHI Agent - Linux Hardware Intelligence, lightweight monitoring agent.

Python 3 standard library only. No pip dependencies.
Modes:
  python3 lhi_agent.py                 print one JSON snapshot
  python3 lhi_agent.py --serve 8765    local dashboard at http://127.0.0.1:8765
  python3 lhi_agent.py --push URL --token TOKEN   POST JSON every 30s
Read-only: collects metrics, never changes the system. Outbound only in push mode.
"""
import argparse, json, os, platform, shutil, socket, subprocess, sys, time
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

VERSION = "0.2.0"
IS_WINDOWS = platform.system() == "Windows"

def read(path):
    try:
        with open(path) as f: return f.read()
    except Exception: return ""

# ---------- Windows (stdlib only, via ctypes) ----------
def _win_cpu_times():
    import ctypes
    class FT(ctypes.Structure):
        _fields_=[("lo",ctypes.c_uint32),("hi",ctypes.c_uint32)]
    idle,kern,user=FT(),FT(),FT()
    if not ctypes.windll.kernel32.GetSystemTimes(ctypes.byref(idle),ctypes.byref(kern),ctypes.byref(user)):
        return 0,0
    conv=lambda f:(f.hi<<32)|f.lo
    return conv(kern)+conv(user), conv(idle)

def _win_meminfo():
    import ctypes
    class MS(ctypes.Structure):
        _fields_=[("dwLength",ctypes.c_uint32),("dwMemoryLoad",ctypes.c_uint32),
                  ("ullTotalPhys",ctypes.c_uint64),("ullAvailPhys",ctypes.c_uint64),
                  ("ullTotalPageFile",ctypes.c_uint64),("ullAvailPageFile",ctypes.c_uint64),
                  ("ullTotalVirtual",ctypes.c_uint64),("ullAvailVirtual",ctypes.c_uint64),
                  ("ullAvailExtendedVirtual",ctypes.c_uint64)]
    ms=MS(); ms.dwLength=ctypes.sizeof(MS)
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(ms))
    total,avail=ms.ullTotalPhys,ms.ullAvailPhys; used=total-avail
    return {"total_bytes":total,"used_bytes":used,"available_bytes":avail,
            "used_percent":round(100.0*used/total,1) if total else 0}

def _win_net_counters():
    rx=tx=0; ifaces=[]
    try:
        out=subprocess.run(["netstat","-e"],capture_output=True,text=True,timeout=10).stdout
        for line in out.splitlines():
            parts=line.split()
            if len(parts)>=3 and parts[0].lower()=="bytes":
                rx,tx=int(parts[1]),int(parts[2])
                ifaces=[{"interface":"total","rx_bytes":rx,"tx_bytes":tx}]
    except Exception: pass
    return rx,tx,ifaces

def _win_uptime():
    try:
        import ctypes
        return int(ctypes.windll.kernel32.GetTickCount64()/1000)
    except Exception: return None

def cpu_times():
    if IS_WINDOWS: return _win_cpu_times()
    for line in read("/proc/stat").splitlines():
        if line.startswith("cpu "):
            v = [int(x) for x in line.split()[1:]]
            return sum(v), v[3] + (v[4] if len(v) > 4 else 0)
    return 0, 0

def cpu_usage(sample=0.5):
    t1, i1 = cpu_times(); time.sleep(sample); t2, i2 = cpu_times()
    dt, di = t2 - t1, i2 - i1
    return round(100.0 * (1 - di / dt), 1) if dt > 0 else 0.0

def cpu_model():
    for line in read("/proc/cpuinfo").splitlines():
        if line.lower().startswith("model name"):
            return line.split(":", 1)[1].strip()
    return platform.processor() or "unknown"

def meminfo():
    if IS_WINDOWS:
        try: return _win_meminfo()
        except Exception: return {"total_bytes":0,"used_bytes":0,"available_bytes":0,"used_percent":0}
    d = {}
    for line in read("/proc/meminfo").splitlines():
        p = line.split(":")
        if len(p) == 2:
            try: d[p[0].strip()] = int(p[1].split()[0]) * 1024
            except Exception: pass
    total = d.get("MemTotal", 0); avail = d.get("MemAvailable", d.get("MemFree", 0))
    used = total - avail
    return {"total_bytes": total, "used_bytes": used, "available_bytes": avail,
            "used_percent": round(100.0 * used / total, 1) if total else 0}

def disk(path=None):
    if path is None: path = os.environ.get("SystemDrive","C:")+"\\" if IS_WINDOWS else "/"
    try:
        u = shutil.disk_usage(path)
        return {"path": path, "total_bytes": u.total, "used_bytes": u.used,
                "free_bytes": u.free, "used_percent": round(100.0 * u.used / u.total, 1) if u.total else 0}
    except Exception:
        return {"path": path, "error": "unavailable"}

def temperatures():
    if IS_WINDOWS: return []  # no stdlib thermal API on Windows; reported honestly as n/a
    out = []
    base = "/sys/class/thermal"
    try:
        for name in sorted(os.listdir(base)):
            if name.startswith("thermal_zone"):
                raw = read(os.path.join(base, name, "temp")).strip()
                typ = read(os.path.join(base, name, "type")).strip() or name
                if raw.isdigit():
                    out.append({"sensor": typ, "celsius": round(int(raw) / 1000.0, 1)})
    except Exception: pass
    hw = "/sys/class/hwmon"
    try:
        for dev in sorted(os.listdir(hw)):
            d = os.path.join(hw, dev)
            chip = read(os.path.join(d, "name")).strip() or dev
            for f in sorted(os.listdir(d)):
                if f.startswith("temp") and f.endswith("_input"):
                    raw = read(os.path.join(d, f)).strip()
                    label = read(os.path.join(d, f.replace("_input", "_label"))).strip() or f
                    if raw.lstrip("-").isdigit():
                        out.append({"sensor": chip + ":" + label, "celsius": round(int(raw) / 1000.0, 1)})
    except Exception: pass
    return out

def net_counters():
    if IS_WINDOWS: return _win_net_counters()
    rx = tx = 0; ifaces = []
    for line in read("/proc/net/dev").splitlines()[2:]:
        if ":" not in line: continue
        name, rest = line.split(":", 1); name = name.strip()
        v = rest.split()
        if name == "lo" or len(v) < 9: continue
        r, t = int(v[0]), int(v[8]); rx += r; tx += t
        ifaces.append({"interface": name, "rx_bytes": r, "tx_bytes": t})
    return rx, tx, ifaces

def smart():
    if IS_WINDOWS:
        return {"status":"unknown","reason":"SMART on Windows needs smartmontools/admin; not read by stdlib agent"}
    exe = shutil.which("smartctl")
    if not exe:
        return {"status": "unknown", "reason": "smartctl not installed (install smartmontools)"}
    devices = []
    try:
        for name in sorted(os.listdir("/dev")):
            if (name.startswith("nvme") and name.count("n") == 1 and "p" not in name) or \
               (name.startswith("sd") and len(name) == 3):
                devices.append("/dev/" + name)
    except Exception: pass
    results = []
    for dev in devices[:8]:
        try:
            p = subprocess.run([exe, "-H", dev], capture_output=True, text=True, timeout=10)
            txt = p.stdout + p.stderr
            health = "unknown"
            if "PASSED" in txt or "OK" in txt: health = "passed"
            elif "FAILED" in txt: health = "failed"
            results.append({"device": dev, "health": health})
        except Exception:
            results.append({"device": dev, "health": "unknown"})
    return {"status": "ok" if results else "unknown", "devices": results,
            "note": "SMART may need root/sudo for full detail"}

def collect():
    rx1, tx1, _ = net_counters(); usage = cpu_usage(0.5); rx2, tx2, ifaces = net_counters()
    load = os.getloadavg() if hasattr(os, "getloadavg") else (0, 0, 0)
    temps = temperatures()
    return {
        "agent": "lhi-agent", "version": VERSION,
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "hostname": socket.gethostname(),
        "os": {"system": platform.system(), "release": platform.release(),
               "machine": platform.machine(),
               "distro": (platform.platform() if IS_WINDOWS else read("/etc/os-release").split("PRETTY_NAME=")[-1].split("\n")[0].strip('"') if "PRETTY_NAME=" in read("/etc/os-release") else "" )},
        "cpu": {"model": cpu_model(), "cores": os.cpu_count() or 0,
                "usage_percent": usage, "load_1m": round(load[0], 2),
                "load_5m": round(load[1], 2), "load_15m": round(load[2], 2)},
        "memory": meminfo(),
        "disk": disk(),
        "temperatures": temps,
        "max_temperature_celsius": max([t["celsius"] for t in temps], default=None),
        "network": {"rx_bytes_per_sec": max(0, int((rx2 - rx1) / 0.5)),
                    "tx_bytes_per_sec": max(0, int((tx2 - tx1) / 0.5)),
                    "interfaces": ifaces},
        "smart": smart(),
        "uptime_seconds": _win_uptime() if IS_WINDOWS else (int(float(read("/proc/uptime").split()[0])) if read("/proc/uptime") else None),
    }

PAGE = """<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>LHI Agent - local dashboard</title>
<style>body{font-family:system-ui,sans-serif;background:#F6F6F5;color:#0A0B0E;margin:0;padding:24px}
.card{background:#fff;border:1px solid #DFE1E6;border-radius:16px;padding:20px;max-width:760px;margin:0 auto}
h1{font-size:22px} .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.tile{background:#0A0B0E;color:#F6F6F5;border-radius:12px;padding:14px}.tile b{font-size:24px;display:block}
.tile span{color:#A4AAB8;font-size:12px;text-transform:uppercase;letter-spacing:.08em}
pre{background:#F6F6F5;border-radius:12px;padding:12px;overflow:auto;font-size:12px}</style></head>
<body><div class="card"><h1 id="host">LHI Agent</h1><p id="meta">Loading...</p>
<div class="grid" id="tiles"></div><h3>Raw JSON</h3><pre id="raw"></pre></div>
<script>
async function tick(){try{const d=await(await fetch('/api/metrics')).json();
document.getElementById('host').textContent='LHI Agent - '+d.hostname;
document.getElementById('meta').textContent=d.os.distro+' | kernel '+d.os.release+' | '+d.timestamp;
const gb=b=>(b/1073741824).toFixed(1)+' GiB';
const tiles=[['CPU',d.cpu.usage_percent+'%'],['Cores',d.cpu.cores],['Load 1m',d.cpu.load_1m],
['RAM',d.memory.used_percent+'%'],['RAM used',gb(d.memory.used_bytes)],['Disk',d.disk.used_percent+'%'],
['Temp',d.max_temperature_celsius==null?'n/a':d.max_temperature_celsius+' C'],
['Net down',(d.network.rx_bytes_per_sec/1024).toFixed(0)+' KiB/s'],
['Net up',(d.network.tx_bytes_per_sec/1024).toFixed(0)+' KiB/s']];
document.getElementById('tiles').innerHTML=tiles.map(t=>'<div class="tile"><span>'+t[0]+'</span><b>'+t[1]+'</b></div>').join('');
document.getElementById('raw').textContent=JSON.stringify(d,null,2);}catch(e){}}
tick();setInterval(tick,3000);
</script></body></html>"""

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/api/metrics"):
            body = json.dumps(collect()).encode(); ctype = "application/json"
        else:
            body = PAGE.encode(); ctype = "text/html; charset=utf-8"
        self.send_response(200); self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body))); self.end_headers()
        self.wfile.write(body)
    def log_message(self, *a): pass

def main():
    ap = argparse.ArgumentParser(description="LHI Agent - Linux hardware monitoring")
    ap.add_argument("--serve", type=int, metavar="PORT", help="local dashboard port, e.g. 8765")
    ap.add_argument("--push", metavar="URL", help="POST metrics JSON to this URL every --interval seconds")
    ap.add_argument("--token", default="", help="bearer token for --push")
    ap.add_argument("--interval", type=int, default=30, help="push interval seconds (default 30)")
    a = ap.parse_args()
    if a.serve:
        print(f"LHI Agent dashboard: http://127.0.0.1:{a.serve}  (Ctrl+C to stop)")
        HTTPServer(("127.0.0.1", a.serve), Handler).serve_forever()
    elif a.push:
        print(f"LHI Agent pushing to {a.push} every {a.interval}s (Ctrl+C to stop)")
        while True:
            try:
                data = json.dumps(collect()).encode()
                req = urllib.request.Request(a.push, data=data, method="POST",
                    headers={"Content-Type": "application/json",
                             **({"Authorization": "Bearer " + a.token} if a.token else {})})
                with urllib.request.urlopen(req, timeout=15) as r:
                    print(time.strftime("%H:%M:%S"), "pushed, HTTP", r.status, flush=True)
            except Exception as e:
                print(time.strftime("%H:%M:%S"), "push failed:", e, flush=True)
            time.sleep(max(5, a.interval))
    else:
        print(json.dumps(collect(), indent=2))

if __name__ == "__main__":
    main()
