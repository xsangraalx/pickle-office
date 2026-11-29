#!/usr/bin/env python3
"""화면용 JSON 두 개를 Firebase Realtime Database `/officeData` 로 올립니다.

데이터 원본은 비공개 저장소 `xsangraalx/pickle-ops` 의 `office-data/` 입니다. 이 파일은 편의용 사본입니다.

공개 저장소(pickle-office)와 GitHub Pages 에는 업무 데이터를 두지 않습니다.
화면(index.html)은 Google 로그인으로 허용 계정이 확인된 뒤에만 이 노드를 읽습니다.

    cd /workspace/pickle-ops/office-data
    python3 scripts/build_data.py      # 파트 JSON 병합 -> data/office-state.json · data/sns-metrics.json
    python3 scripts/push_rtdb.py       # 병합 결과를 RTDB /officeData 로 업로드
    python3 scripts/push_rtdb.py --dry-run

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


def main() -> int:
    dry = "--dry-run" in sys.argv[1:]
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
    return 0


if __name__ == "__main__":
    sys.exit(main())
