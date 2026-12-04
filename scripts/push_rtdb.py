#!/usr/bin/env python3
"""화면용 JSON 두 개를 Firebase Realtime Database `/officeData` 로 올립니다.

데이터 원본은 비공개 저장소 `xsangraalx/pickle-ops` 의 `office-data/` 입니다. 이 파일은 편의용 사본입니다.

공개 저장소(pickle-office)와 GitHub Pages 에는 업무 데이터를 두지 않습니다.
화면(index.html)은 Google 로그인으로 허용 계정이 확인된 뒤에만 이 노드를 읽습니다.

    cd /workspace/pickle-ops/office-data
    python3 scripts/build_data.py      # 파트 JSON 병합 -> data/office-state.json · data/sns-metrics.json
    python3 scripts/push_rtdb.py       # 병합 결과를 RTDB /officeData 로 업로드
    python3 scripts/push_rtdb.py --dry-run
    python3 scripts/push_rtdb.py --no-keep   # 화면 상태(notificationState·weeklyScheduleHidden) 보존 생략

자격 증명(워크스페이스 비공개, 저장소에는 절대 넣지 않음):
    /workspace/secrets/pickle-office-rtdb.json
    {"type": "secret", "secret": "<Realtime Database 시크릿>"}          또는
    {"type": "service_account", "project_id": ..., "client_email": ..., "private_key": ...}

경로는 PICKLE_RTDB_AUTH 환경변수로 바꿀 수 있습니다.
"""
from __future__ import annotations

import base64
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(os.environ.get("PICKLE_DATA_DIR", "/workspace/pickle-ops/office-data")).resolve()
BASE = "https://gomdeng-pickle-office-default-rtdb.asia-southeast1.firebasedatabase.app"
OFFICE = ROOT / "data" / "office-state.json"
SNS = ROOT / "data" / "sns-metrics.json"
KST = timezone(timedelta(hours=9))
AUTH_PATH = Path(os.environ.get("PICKLE_RTDB_AUTH", "/workspace/secrets/pickle-office-rtdb.json"))


def load_auth():
    cfg = json.loads(AUTH_PATH.read_text(encoding="utf-8"))
    if cfg.get("type") == "secret" and cfg.get("secret"):
        return "secret", cfg["secret"]
    if cfg.get("private_key") and cfg.get("client_email"):
        return "service_account", cfg
    raise SystemExit("unsupported credential file: " + str(AUTH_PATH))


def b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()


def mint(account: dict) -> str:
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding

    now = int(time.time())
    header = {"alg": "RS256", "typ": "JWT"}
    claims = {
        "iss": account["client_email"],
        "scope": "https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email",
        "aud": "https://oauth2.googleapis.com/token",
        "iat": now,
        "exp": now + 3600,
    }
    signing = b64(json.dumps(header).encode()) + "." + b64(json.dumps(claims).encode())
    key = serialization.load_pem_private_key(account["private_key"].encode(), password=None)
    signature = key.sign(signing.encode(), padding.PKCS1v15(), hashes.SHA256())
    body = urllib.parse.urlencode({
        "grant_type": "urn:ietf:params:oauth:grant-type:jwt-bearer",
        "assertion": signing + "." + b64(signature),
    }).encode()
    request = urllib.request.Request("https://oauth2.googleapis.com/token", data=body,
                                     headers={"Content-Type": "application/x-www-form-urlencoded"})
    with urllib.request.urlopen(request, timeout=25) as response:
        return json.loads(response.read().decode("utf-8"))["access_token"]


def auth_suffix() -> str:
    kind, value = load_auth()
    if kind == "secret":
        return "?auth=" + urllib.parse.quote(value, safe="")
    return "?access_token=" + urllib.parse.quote(mint(value), safe="")


# PUT 이 지우면 안 되는, 화면이 직접 쓰는 노드. PUT 전에 읽어 두었다가 뒤에 PATCH 로 되돌립니다.
KEEP_NODES = ("notificationState", "weeklyScheduleHidden")


def get_node(path: str):
    url = BASE + path + ".json" + auth_suffix()
    try:
        with urllib.request.urlopen(url, timeout=30) as response:
            return json.loads(response.read().decode("utf-8") or "null")
    except (urllib.error.HTTPError, urllib.error.URLError, ValueError) as error:
        print("GET %s 실패 %s" % (path, error))
        return None


def patch_node(path: str, value) -> bool:
    url = BASE + path + ".json" + auth_suffix()
    body = json.dumps(value, ensure_ascii=False).encode("utf-8")
    request = urllib.request.Request(url, data=body, method="PATCH",
                                     headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            print("PATCH %s %d · %d bytes" % (path, response.status, len(body)))
            return 200 <= response.status < 300
    except urllib.error.HTTPError as error:
        print("PATCH %s 실패 %s %s" % (path, error.code, error.read(300).decode("utf-8", "replace")))
        return False


def main() -> int:
    dry = "--dry-run" in sys.argv[1:]
    keep = "--keep" in sys.argv[1:] or "--no-keep" not in sys.argv[1:]
    office = json.loads(OFFICE.read_text(encoding="utf-8"))
    sns = json.loads(SNS.read_text(encoding="utf-8"))
    payload = {
        "office": office,
        "sns": sns,
        "pushedAt": datetime.now(KST).isoformat(timespec="seconds"),
        "pushedBy": os.environ.get("PICKLE_PUSHED_BY", "꼬미"),
        "schema": 1,
    }
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    print("officeData payload %d bytes · generated_at %s" % (len(body), office.get("generated_at")))
    if dry:
        print("dry-run — 업로드하지 않았습니다")
        return 0
    # 통합 알림센터 읽음·숨김(/officeData/notificationState)과 일정 숨김은 화면이 쓰는 값입니다.
    # 이 스크립트는 /officeData 를 통째로 PUT 하므로, 먼저 읽어 두었다가 업로드 뒤에 되돌립니다.
    kept = {}
    if keep:
        for node in KEEP_NODES:
            value = get_node("/officeData/" + node)
            if value is not None:
                kept[node] = value
                print("keep /officeData/%s · %d bytes" % (node, len(json.dumps(value, ensure_ascii=False))))
    url = BASE + "/officeData.json" + auth_suffix()
    request = urllib.request.Request(url, data=body, method="PUT",
                                     headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            text = response.read(400).decode("utf-8", "replace")
            print("PUT /officeData", response.status, text[:120])
    except urllib.error.HTTPError as error:
        print("PUT /officeData 실패", error.code, error.read(500).decode("utf-8", "replace"))
        return 2
    for node, value in kept.items():
        if not patch_node("/officeData/" + node, value):
            print("주의 — /officeData/%s 보존 실패(다음 업로드 전에 화면에서 다시 저장됩니다)" % node)
    return 0


if __name__ == "__main__":
    sys.exit(main())
