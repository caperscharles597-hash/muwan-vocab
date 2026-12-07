#!/usr/bin/env python3
"""
Local background bridge: Private GitHub Gist (venrin_data.json / legacy muwan_vocab_data.json)
-> local SEEOS Inbox.
- Zero third-party dependencies (Python 3 stdlib only).
- Zero Tailscale, zero Muse relay: polls the user's private Gist for undelivered
  `inboxOutbox` entries and posts them straight into http://127.0.0.1:8800/api/v1/review-inbox.
- Backward-compatible with legacy ~/.config/muwan-vocab/bridge.env.
- Strictly never prints or logs any API tokens.
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

CONFIG_DIR = Path.home() / ".config" / "venrin"
LEGACY_CONFIG_DIR = Path.home() / ".config" / "muwan-vocab"
BRIDGE_ENV_PATH = CONFIG_DIR / "bridge.env"
LEGACY_BRIDGE_ENV_PATH = LEGACY_CONFIG_DIR / "bridge.env"
DELIVERED_LEDGER_PATH = CONFIG_DIR / "delivered_ids.json"
LEGACY_DELIVERED_LEDGER_PATH = LEGACY_CONFIG_DIR / "delivered_ids.json"
SEEOS_ENV_PATH = Path.home() / ".local" / "share" / "seeos-web" / ".env"

DEFAULT_GIST_FILENAME = "venrin_data.json"
LEGACY_GIST_FILENAME = "muwan_vocab_data.json"
DEFAULT_SEEOS_BASE_URL = "http://127.0.0.1:8800"
ALLOWED_CATEGORIES = {"体会", "日记", "想法"}


def parse_env_file(path: Path) -> dict[str, str]:
    result: dict[str, str] = {}
    if not path.exists():
        return result
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        k = k.strip()
        v = v.strip()
        if len(v) >= 2 and v[0] == v[-1] and v[0] in ("'", '"'):
            v = v[1:-1]
        if k:
            result[k] = v
    return result


def load_ledger() -> dict[str, dict]:
    merged: dict[str, dict] = {}
    for p in (LEGACY_DELIVERED_LEDGER_PATH, DELIVERED_LEDGER_PATH):
        if p.exists():
            try:
                data = json.loads(p.read_text(encoding="utf-8"))
                if isinstance(data, dict):
                    merged.update(data)
            except Exception:
                pass
    return merged


def save_ledger(ledger: dict[str, dict]) -> None:
    CONFIG_DIR.mkdir(parents=True, exist_ok=True)
    tmp = DELIVERED_LEDGER_PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps(ledger, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(DELIVERED_LEDGER_PATH)


def http_json(url: str, *, method: str = "GET", headers: dict[str, str], body: dict | None = None, timeout: int = 20) -> dict:
    data = json.dumps(body, ensure_ascii=False).encode("utf-8") if body is not None else None
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw.strip() else {}


def fetch_gist_payloads(token: str, gist_id: str, preferred_filename: str) -> list[tuple[str, dict]]:
    url = f"https://api.github.com/gists/{gist_id}?_t={int(time.time() * 1000)}"
    headers = {
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "User-Agent": "venrin-seeos-bridge/2.1",
    }
    gist = http_json(url, headers=headers)
    files = gist.get("files") or {}

    candidates: list[str] = []
    for name in (preferred_filename, DEFAULT_GIST_FILENAME, LEGACY_GIST_FILENAME):
        if name and name not in candidates and name in files:
            candidates.append(name)

    results: list[tuple[str, dict]] = []
    for resolved_name in candidates:
        file_obj = files.get(resolved_name)
        if not file_obj:
            continue
        content = file_obj.get("content") or ""
        if file_obj.get("truncated") and file_obj.get("raw_url"):
            raw_req = urllib.request.Request(
                f"{file_obj['raw_url']}?_t={int(time.time() * 1000)}",
                headers={"User-Agent": "venrin-seeos-bridge/2.1"},
            )
            with urllib.request.urlopen(raw_req, timeout=20) as resp:
                content = resp.read().decode("utf-8")
        if not content.strip():
            continue
        parsed = json.loads(content)
        if isinstance(parsed, dict):
            results.append((resolved_name, parsed))
    return results


def patch_gist_payload(token: str, gist_id: str, filename: str, payload: dict) -> None:
    url = f"https://api.github.com/gists/{gist_id}"
    headers = {
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
        "User-Agent": "venrin-seeos-bridge/2.0",
    }
    http_json(
        url,
        method="PATCH",
        headers=headers,
        body={
            "files": {
                filename: {
                    "content": json.dumps(payload, ensure_ascii=False, indent=2),
                }
            }
        },
    )


def post_to_local_seeos(base_url: str, seeos_token: str, item: dict) -> dict:
    category = str(item.get("category") or "").strip()[:40]
    body = {
        "title": str(item.get("title") or "").strip()[:120],
        "raw_body": str(item.get("raw_body") or "").strip()[:20000],
        "event_date": str(item.get("event_date") or "").strip(),
        "category": category,
        "source": "Venrin",
        "status": "pending",
    }
    headers = {
        "Authorization": f"Bearer {seeos_token}",
        "Content-Type": "application/json",
    }
    return http_json(f"{base_url.rstrip('/')}/api/v1/review-inbox", method="POST", headers=headers, body=body)


def run_once() -> int:
    bridge_env = parse_env_file(LEGACY_BRIDGE_ENV_PATH)
    bridge_env.update(parse_env_file(BRIDGE_ENV_PATH))

    gh_token = (
        os.environ.get("VENRIN_GITHUB_TOKEN")
        or os.environ.get("MUWAN_GITHUB_TOKEN")
        or bridge_env.get("VENRIN_GITHUB_TOKEN")
        or bridge_env.get("MUWAN_GITHUB_TOKEN", "")
    )
    gist_id = (
        os.environ.get("VENRIN_GIST_ID")
        or os.environ.get("MUWAN_GIST_ID")
        or bridge_env.get("VENRIN_GIST_ID")
        or bridge_env.get("MUWAN_GIST_ID", "")
    )
    filename = (
        os.environ.get("VENRIN_GIST_FILENAME")
        or os.environ.get("MUWAN_GIST_FILENAME")
        or bridge_env.get("VENRIN_GIST_FILENAME")
        or bridge_env.get("MUWAN_GIST_FILENAME")
        or DEFAULT_GIST_FILENAME
    )
    seeos_base = os.environ.get("SEEOS_BASE_URL") or bridge_env.get("SEEOS_BASE_URL") or DEFAULT_SEEOS_BASE_URL

    if not gh_token or not gist_id:
        print("Bridge not configured: missing VENRIN_GITHUB_TOKEN or VENRIN_GIST_ID in ~/.config/venrin/bridge.env", file=sys.stderr)
        return 1

    seeos_env = parse_env_file(SEEOS_ENV_PATH)
    seeos_token = os.environ.get("SEEOS_API_TOKEN") or seeos_env.get("SEEOS_API_TOKEN", "")
    if not seeos_token:
        print("SEEOS_API_TOKEN not found in /home/kk/.local/share/seeos-web/.env", file=sys.stderr)
        return 1

    payloads = fetch_gist_payloads(gh_token, gist_id, filename)
    if not payloads:
        return 0

    ledger = load_ledger()

    for active_filename, payload in payloads:
        outbox = payload.get("inboxOutbox")
        if not isinstance(outbox, list) or not outbox:
            continue

        pending = [
            it
            for it in outbox
            if isinstance(it, dict)
            and it.get("id")
            and not it.get("deliveredAt")
            and str(it.get("raw_body") or "").strip()
        ]
        if not pending:
            continue

        newly_delivered: dict[str, dict] = {}

        for item in pending:
            item_id = str(item["id"])
            if item_id in ledger:
                newly_delivered[item_id] = ledger[item_id]
                continue

            try:
                resp = post_to_local_seeos(seeos_base, seeos_token, item)
            except urllib.error.HTTPError as exc:
                print(f"SEEOS Inbox POST failed for {item_id}: HTTP {exc.code}", file=sys.stderr)
                continue
            except Exception as exc:
                print(f"SEEOS Inbox unreachable for {item_id}: {exc.__class__.__name__}", file=sys.stderr)
                return 0  # Local SEEOS may still be booting; retry on next timer tick

            record = {
                "deliveredAt": int(time.time() * 1000),
                "seeosItemId": resp.get("id"),
            }
            ledger[item_id] = record
            save_ledger(ledger)
            newly_delivered[item_id] = record
            print(f"Delivered {item_id} ({active_filename}) -> SEEOS Inbox ({record['seeosItemId']})")

        if not newly_delivered:
            continue

        # Re-fetch latest Gist before PATCH so concurrent word list changes on iPhone/iPad are preserved
        refreshed = dict(fetch_gist_payloads(gh_token, gist_id, active_filename))
        latest = refreshed.get(active_filename) or payload
        latest_outbox = latest.get("inboxOutbox")
        if isinstance(latest_outbox, list):
            max_ts = int(latest.get("lastModified") or 0)
            for entry in latest_outbox:
                eid = str(entry.get("id") or "")
                if eid in newly_delivered:
                    rec = newly_delivered[eid]
                    entry["deliveredAt"] = rec["deliveredAt"]
                    if rec.get("seeosItemId"):
                        entry["seeosItemId"] = rec["seeosItemId"]
                    max_ts = max(max_ts, int(rec["deliveredAt"]))
            latest["lastModified"] = max_ts
            patch_gist_payload(gh_token, gist_id, active_filename, latest)

    return 0


if __name__ == "__main__":
    raise SystemExit(run_once())
