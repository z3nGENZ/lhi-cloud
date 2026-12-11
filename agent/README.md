# LHI Agent

Lightweight Linux hardware monitoring agent for **LHI Cloud** (Linux Hardware
Intelligence). One Python file, standard library only — no pip installs.

## What it collects

Hostname, OS/kernel, CPU model/cores/usage/load, RAM, disk usage,
temperatures, network throughput, uptime, and SMART disk health when
`smartctl` (smartmontools) is installed. It is read-only: it never changes
your system, opens no listening port except the optional local dashboard
(bound to 127.0.0.1 only), and only sends data out in `--push` mode to the
URL you give it.

## Quick start

```sh
unzip lhi-agent.zip && cd lhi-agent
python3 lhi_agent.py            # one JSON snapshot in your terminal
python3 lhi_agent.py --serve 8765
# open http://127.0.0.1:8765 in your browser
```

## Install (optional, no sudo)

```sh
./install.sh            # copies agent to ~/.local/bin/lhi-agent
./install.sh --service  # also runs dashboard as a systemd user service
```

## Push to LHI Cloud / your own API

```sh
lhi-agent --push https://your-api.example/metrics --token YOUR_TOKEN
```

Posts the same JSON every 30 seconds (`--interval` to change).

## Requirements

Linux or Windows with Python 3.8+. macOS not supported yet.

## Windows

1. Install Python 3 from https://www.python.org/downloads/ (tick "Add python.exe to PATH").
2. Download `lhi-agent.zip`, unzip it.
3. Run: `python lhi_agent.py --serve 8765` and open http://127.0.0.1:8765
   Or install: `powershell -ExecutionPolicy Bypass -File .\install.ps1`
   (copies to %LOCALAPPDATA%\LHI, adds a desktop shortcut, no admin needed).

On Windows, CPU/RAM/disk/network/uptime are collected via stdlib/ctypes.
Temperatures and SMART report unknown/n-a (no stdlib API; SMART needs
smartmontools + admin).
SMART detail may need `sudo` and the `smartmontools` package; without it
SMART reports "unknown" and everything else still works.

## Uninstall

```sh
systemctl --user disable --now lhi-agent.service 2>/dev/null
rm -f ~/.local/bin/lhi-agent ~/.config/systemd/user/lhi-agent.service
```
