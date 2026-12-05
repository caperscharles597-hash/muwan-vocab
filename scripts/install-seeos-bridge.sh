#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BRIDGE_SCRIPT="${SCRIPT_DIR}/seeos-bridge.py"
CONFIG_DIR="${HOME}/.config/muwan-vocab"
BRIDGE_ENV="${CONFIG_DIR}/bridge.env"
SYSTEMD_DIR="${HOME}/.config/systemd/user"
SEEOS_ENV="${HOME}/.local/share/seeos-web/.env"
GIST_FILENAME="muwan_vocab_data.json"

echo "=== 「暮湾词笺」→ 本机 SEEOS Inbox 自动收信桥接安装 ==="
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

echo "正在自动查找你账号下包含 ${GIST_FILENAME} 的私有 Gist..."
FOUND_GIST_ID="$(MUWAN_SETUP_TOKEN="${GH_TOKEN}" python3 - <<'PY'
import json, os, urllib.request
token = os.environ["MUWAN_SETUP_TOKEN"]
req = urllib.request.Request(
    "https://api.github.com/gists?per_page=100",
    headers={
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "User-Agent": "muwan-vocab-setup/1.0",
    },
)
with urllib.request.urlopen(req, timeout=20) as resp:
    gists = json.loads(resp.read().decode("utf-8"))
for g in gists:
    files = g.get("files") or {}
    if "muwan_vocab_data.json" in files:
        print(g.get("id", ""))
        break
PY
)"

if [ -n "${FOUND_GIST_ID}" ]; then
  GIST_ID="${FOUND_GIST_ID}"
  echo "已自动找到现有 Gist ID: ${GIST_ID}"
else
  echo "尚未找到 ${GIST_FILENAME}，正在为你自动创建一个私有 Gist..."
  GIST_ID="$(MUWAN_SETUP_TOKEN="${GH_TOKEN}" python3 - <<'PY'
import json, os, time, urllib.request
token = os.environ["MUWAN_SETUP_TOKEN"]
initial_data = {
    "schemaVersion": 2,
    "app": "muwan-vocab",
    "lastModified": int(time.time() * 1000),
    "lists": {},
    "inboxOutbox": [],
}
body = json.dumps({
    "description": "暮湾词笺 (Muwan Vocab) 跨设备单词与 SEEOS Inbox 同步数据",
    "public": False,
    "files": {
        "muwan_vocab_data.json": {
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
        "User-Agent": "muwan-vocab-setup/1.0",
    },
)
with urllib.request.urlopen(req, timeout=20) as resp:
    created = json.loads(resp.read().decode("utf-8"))
print(created.get("id", ""))
PY
)"
  echo "已自动创建私有 Gist！请记下这个 Gist ID（填入 iPhone / iPad 的「暮湾词笺」云同步设置中）："
  echo "  ${GIST_ID}"
fi

mkdir -p "${CONFIG_DIR}" "${SYSTEMD_DIR}"
umask 077
cat > "${BRIDGE_ENV}" <<EOF
MUWAN_GITHUB_TOKEN=${GH_TOKEN}
MUWAN_GIST_ID=${GIST_ID}
MUWAN_GIST_FILENAME=${GIST_FILENAME}
SEEOS_BASE_URL=http://127.0.0.1:8800
EOF
chmod 600 "${BRIDGE_ENV}"

cat > "${SYSTEMD_DIR}/muwan-seeos-bridge.service" <<EOF
[Unit]
Description=Muwan Vocab GitHub Gist to Local SEEOS Inbox Bridge
After=network-online.target seeos-v3-web.service

[Service]
Type=oneshot
ExecStart=/usr/bin/python3 ${BRIDGE_SCRIPT}
EOF

cat > "${SYSTEMD_DIR}/muwan-seeos-bridge.timer" <<EOF
[Unit]
Description=Poll Muwan Vocab Gist every 60s and deliver to local SEEOS Inbox

[Timer]
OnBootSec=20s
OnUnitActiveSec=60s
Persistent=true

[Install]
WantedBy=timers.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now muwan-seeos-bridge.timer

echo ""
echo "正在执行首次连通检查..."
python3 "${BRIDGE_SCRIPT}"

echo ""
echo "✅ 安装完成！每 60 秒自动检查 Gist 邮筒并直投至本机 SEEOS Inbox。"
echo "   在 iPhone / iPad 的「暮湾词笺」云同步中填入同一个 GitHub 令牌与 Gist ID（${GIST_ID}）即可。"
