#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BRIDGE_SCRIPT="${SCRIPT_DIR}/seeos-bridge.py"
CONFIG_DIR="${HOME}/.config/venrin"
BRIDGE_ENV="${CONFIG_DIR}/bridge.env"
SYSTEMD_DIR="${HOME}/.config/systemd/user"
SEEOS_ENV="${HOME}/.local/share/seeos-web/.env"
GIST_FILENAME="venrin_data.json"

echo "=== Venrin → 本机 SEEOS Inbox 自动收信桥接安装 ==="
echo ""

if [ ! -f "${SEEOS_ENV}" ] || ! grep -q '^SEEOS_API_TOKEN=' "${SEEOS_ENV}"; then
  echo "错误：未在 ${SEEOS_ENV} 中找到 SEEOS_API_TOKEN，请确认本机 SEEOS 服务已配置。" >&2
  exit 1
fi

read -rsp "请粘贴你的 GitHub 令牌（ghp_...，输入时不显示字符，粘贴后直接回车）: " GH_TOKEN
echo ""
GH_TOKEN="$(echo -n "${GH_TOKEN}" | tr -d '[:space:]')"
if [ -z "${GH_TOKEN}" ]; then
  echo "错误：GitHub 令牌不能为空。" >&2
  exit 1
fi

echo "正在自动查找你账号下包含 venrin_data.json / muwan_vocab_data.json 的私有 Gist..."
FOUND_INFO="$(VENRIN_SETUP_TOKEN="${GH_TOKEN}" python3 - <<'PY'
import json, os, urllib.request
token = os.environ["VENRIN_SETUP_TOKEN"]
req = urllib.request.Request(
    "https://api.github.com/gists?per_page=100",
    headers={
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "User-Agent": "venrin-setup/2.0",
    },
)
with urllib.request.urlopen(req, timeout=20) as resp:
    gists = json.loads(resp.read().decode("utf-8"))
for target in ("venrin_data.json", "muwan_vocab_data.json"):
    for g in gists:
        files = g.get("files") or {}
        if target in files:
            print(f"{g.get('id', '')}|{target}")
            raise SystemExit(0)
PY
)"

if [ -n "${FOUND_INFO}" ]; then
  GIST_ID="${FOUND_INFO%%|*}"
  GIST_FILENAME="${FOUND_INFO#*|}"
  echo "已自动找到现有 Gist ID: ${GIST_ID}（文件：${GIST_FILENAME}）"
else
  echo "尚未找到同步文件，正在为你自动创建一个私有 Gist..."
  GIST_ID="$(VENRIN_SETUP_TOKEN="${GH_TOKEN}" python3 - <<'PY'
import json, os, time, urllib.request
token = os.environ["VENRIN_SETUP_TOKEN"]
initial_data = {
    "schemaVersion": 2,
    "app": "venrin",
    "lastModified": int(time.time() * 1000),
    "lists": {},
    "inboxOutbox": [],
}
body = json.dumps({
    "description": "Venrin 跨设备学习与 SEEOS Inbox 同步数据",
    "public": False,
    "files": {
        "venrin_data.json": {
            "content": json.dumps(initial_data, ensure_ascii=False, indent=2),
        }
    },
}, ensure_ascii=False).encode("utf-8")
req = urllib.request.Request(
    "https://api.github.com/gists",
    data=body,
    method="POST",
    headers={
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "User-Agent": "venrin-setup/2.0",
    },
)
with urllib.request.urlopen(req, timeout=20) as resp:
    created = json.loads(resp.read().decode("utf-8"))
print(created.get("id", ""))
PY
)"
  echo "已自动创建私有 Gist！请记下这个 Gist ID（填入 iPhone / iPad 的 Venrin 云同步设置中）："
  echo "  ${GIST_ID}"
fi

mkdir -p "${CONFIG_DIR}" "${SYSTEMD_DIR}"
umask 077
cat > "${BRIDGE_ENV}" <<EOF
VENRIN_GITHUB_TOKEN=${GH_TOKEN}
VENRIN_GIST_ID=${GIST_ID}
VENRIN_GIST_FILENAME=${GIST_FILENAME}
SEEOS_BASE_URL=http://127.0.0.1:8800
EOF
chmod 600 "${BRIDGE_ENV}"

cat > "${SYSTEMD_DIR}/venrin-seeos-bridge.service" <<EOF
[Unit]
Description=Venrin GitHub Gist to Local SEEOS Inbox Bridge
After=network-online.target seeos-v3-web.service

[Service]
Type=oneshot
ExecStart=/usr/bin/python3 ${BRIDGE_SCRIPT}
EOF

cat > "${SYSTEMD_DIR}/venrin-seeos-bridge.timer" <<EOF
[Unit]
Description=Poll Venrin Gist on boot and every 60s to deliver to local SEEOS Inbox

[Timer]
OnStartupSec=15s
OnCalendar=*-*-* *:*:00
AccuracySec=5s
Persistent=true

[Install]
WantedBy=timers.target
EOF

# Disable legacy timer if present so it does not poll twice
systemctl --user disable --now muwan-seeos-bridge.timer >/dev/null 2>&1 || true

systemctl --user daemon-reload
systemctl --user enable --now venrin-seeos-bridge.timer

echo ""
echo "正在执行首次连通检查..."
python3 "${BRIDGE_SCRIPT}"

echo ""
echo "✅ 安装完成！每 60 秒自动检查 Gist 邮筒并直投至本机 SEEOS Inbox。"
echo "   在 iPhone / iPad 的 Venrin 云同步中填入同一个 GitHub 令牌与 Gist ID（${GIST_ID}）即可。"
