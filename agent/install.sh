#!/bin/sh
# LHI Agent installer - no sudo needed. Usage: ./install.sh [--service]
set -eu
DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
mkdir -p "$HOME/.local/bin"
cp "$DIR/lhi_agent.py" "$HOME/.local/bin/lhi-agent"
chmod +x "$HOME/.local/bin/lhi-agent"
echo "Installed: $HOME/.local/bin/lhi-agent"
if [ "${1:-}" = "--service" ]; then
  mkdir -p "$HOME/.config/systemd/user"
  cat > "$HOME/.config/systemd/user/lhi-agent.service" <<EOF
[Unit]
Description=LHI Agent local dashboard
After=network.target
[Service]
ExecStart=/usr/bin/python3 $HOME/.local/bin/lhi-agent --serve 8765
Restart=on-failure
[Install]
WantedBy=default.target
EOF
  systemctl --user daemon-reload
  systemctl --user enable --now lhi-agent.service
  echo "Service running. Dashboard: http://127.0.0.1:8765"
fi
echo ""
echo "Try it:"
echo "  lhi-agent                  # one JSON snapshot"
echo "  lhi-agent --serve 8765     # dashboard at http://127.0.0.1:8765"
echo "  lhi-agent --push https://your-api.example/metrics --token YOUR_TOKEN"
echo "(If 'lhi-agent' is not found, add ~/.local/bin to your PATH.)"
