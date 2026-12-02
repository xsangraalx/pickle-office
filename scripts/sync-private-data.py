#!/usr/bin/env python3
"""VILLAGE-V1.2-P | 구글 시트 → RTDB /private 동기화 (읽기 전용)

원본 구글 시트를 **읽기만** 해서 AI Village 가 쓰는 두 노드를 갱신합니다.

    python3 scripts/sync-private-data.py --dry-run     # 미리보기(업로드 없음)
    python3 scripts/sync-private-data.py               # /private/mandalart · /private/dailyOps 갱신

- 만다라트: '2027 만다라트'(B2:J10 9×9) + '2027 KPI 관리' → 64목표 · 12 KPI · 버킷 40칸 구조
- 수익: '2026 수익현황'(월별 실적) + '2027 전체 수익현황'(월별 요약, SUMIFS 결과) → 월별 records
- 시트 수식·서식은 건드리지 않습니다. 값만 읽습니다.
- 자격 증명: /workspace/secrets/pickle-office-rtdb.json (PICKLE_RTDB_AUTH 로 변경 가능)

이 스크립트를 주기 실행(스케줄)에 걸면 시트 수정이 다음 실행에서 반영됩니다.
JSON 은 고정 운영 데이터가 아니라 이 동기화의 결과물입니다.
"""
from __future__ import annotations

import copy
import json
import subprocess
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
import push_rtdb as rtdb  # noqa: E402

KST = timezone(timedelta(hours=9))
SHEET_ID = "1x6WS8iPeAALTxmSFoKsaEtGlH-uKWEeuYCFHSHfOhw0"  # [메인] 수익화전략_만다라트
TAB_MANDALART = "2027 만다라트"
TAB_KPI = "2027 KPI 관리"
TAB_REV_2027 = "2027 전체 수익현황"
TAB_REV_2026 = "2026 수익현황"

AREAS = [
    ("수익 안정화", (0, 0)), ("콘텐츠 자산", (0, 1)), ("자체 브랜드", (0, 2)),
    ("시스템 경영", (1, 0)), ("마케팅 대행", (1, 2)), ("재무 안정성", (2, 0)),
    ("시간 자율성", (2, 1)), ("학습·역량", (2, 2)),
]
SUMMARY = {
    "수익 안정화": ("월 사업 순이익 250만 원 3개월 연속", "#1·#2·#3·#12", "2031 1,000만의 지속성 검증"),
    "콘텐츠 자산": ("확정 정산 130만/월 · 재고 100건 발행", "#5·#6·#7·#2", "콘텐츠 350만의 기반(시간 비례 최저)"),
    "자체 브랜드": ("개당 순이익 13,000원 · 연 500개", "#8·#9", "브랜드 450만 — 검증할 가설"),
    "시스템 경영": ("자동화 95% · 개입 10분/건 · SOP 5개", "#11·#4", "주 20h로 1,000만을 만드는 유일 경로"),
    "마케팅 대행": ("반복계약 2곳 · 순수익 70만 · 마진 45%", "#10", "대행 150만 — 검증할 가설"),
    "재무 안정성": ("완충자금 6개월 · 현금흐름표 12/12", "#12·#1", "자유형 사업가의 전제 조건"),
    "시간 자율성": ("주 20시간 이하 · 고정 업무일 3일", "#4·#11", "주 20시간 — 장기 목표"),
    "학습·역량": ("분기 도구 1개 + 월 1권 적용 1건", "#11(절감 시간)", "판단의 질 = 의사결정자 역할"),
}
BUCKET_IDS = [f"B{i:02d}" for i in range(1, 41)]


def log(message: str) -> None:
    print(message, file=sys.stderr)


def sheets_get(tab: str, area: str) -> list[list]:
    """gog 로 시트 값을 읽는다(읽기 전용). 실패는 예외로 올린다."""
    cmd = ["gog", "--readonly", "sheets", "get", SHEET_ID, f"'{tab}'!{area}", "--render", "UNFORMATTED_VALUE"]
    out = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    text = out.stdout or ""
    start = text.find("{")
    if start < 0:
        raise RuntimeError(f"gog 실패({tab}!{area}): {out.stderr[:200]}")
    envelope = json.loads(text[start:text.rfind("}") + 1])
    if not envelope.get("ok"):
        raise RuntimeError(f"gog 오류({tab}!{area}): {envelope.get('code')}")
    return envelope["data"].get("values", [])


def num(value):
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)):
        return value
    text = str(value).replace(",", "").replace("원", "").strip()
    try:
        return float(text) if "." in text else int(text)
    except ValueError:
        return None


def cell(text) -> dict:
    raw = str(text or "").strip()
    mark = None
    if raw[:1] in ("●", "○"):
        mark, raw = raw[0], raw[1:].strip()
    return {"mark": mark, "text": raw or None}


def block_cells(grid, bi, bj) -> list[dict]:
    out = []
    for r in range(bi * 3, bi * 3 + 3):
        for c in range(bj * 3, bj * 3 + 3):
            if r == 4 and c == 4:
                continue
            if r == bi * 3 + 1 and c == bj * 3 + 1:
                continue
            out.append(cell(grid[r][c] if r < len(grid) and c < len(grid[r]) else ""))
    return out


def build_mandalart(existing=None) -> dict:
    """시트 9×9 → /private/mandalart.

    확정본(goals 64 · buckets 40)이 이미 있으면 **구조를 그대로 두고 제목만** 시트 값으로 맞춘다.
    목표 ID·KPI·담당자·버킷 연결은 건드리지 않는다(목표 재설계 금지).
    """
    grid = sheets_get(TAB_MANDALART, "B2:J10")
    if len(grid) != 9 or any(len(row) < 9 for row in grid):
        raise RuntimeError("만다라트 격자 크기가 9×9 가 아닙니다")
    cells_by_area = [block_cells(grid, bi, bj) for _, (bi, bj) in AREAS]
    if isinstance(existing, dict) and isinstance(existing.get("goals"), list) and len(existing["goals"]) == 64:
        payload = copy.deepcopy(existing)
        by_key = {}
        for goal in payload["goals"]:
            try:
                by_key[(int(goal.get("area")), int(goal.get("slot") or 0))] = goal
            except (TypeError, ValueError):
                continue
        changed = 0
        for area_index, cells in enumerate(cells_by_area, start=1):
            for slot, item in enumerate(cells, start=1):
                goal = by_key.get((area_index, slot))
                if goal is None:
                    continue
                if item["text"] and item["text"] != goal.get("title"):
                    goal["title"] = item["text"]
                    changed += 1
                goal["mark"] = item["mark"]
        payload["updatedAt"] = datetime.now(KST).isoformat(timespec="seconds")
        payload["version"] = payload.get("version") or "3.0"
        payload["approval"] = payload.get("approval") if payload.get("approval") not in (None, "pending") else "approved"
        source = dict(payload.get("source") or {})
        source.update({"spreadsheetTitle": "[메인] 수익화전략_만다라트", "tabs": [TAB_MANDALART], "readOnly": True, "mergedAt": payload["updatedAt"], "titlesChanged": changed})
        payload["source"] = source
        log(f"확정본 구조 유지 — 제목 갱신 {changed}칸, 목표 {len(payload['goals'])} · 버킷 {len(payload.get('buckets') or [])}")
        return payload
    areas = []
    for idx, (name, (bi, bj)) in enumerate(AREAS):
        goal, refs, hypothesis = SUMMARY.get(name, ("", "", ""))
        areas.append({
            "index": idx + 1, "name": name, "goal": goal, "kpiRefs": refs,
            "hypothesis2031": hypothesis, "cells": cells_by_area[idx],
        })
    kpi_rows = []
    try:
        raw = sheets_get(TAB_KPI, "A6:I18")
        for row in raw[1:]:
            row = list(row) + [""] * (9 - len(row))
            if not str(row[0]).strip():
                continue
            kpi_rows.append({
                "no": num(row[0]),
                "name": str(row[1] or "").strip(),
                "type": str(row[2] or "").strip(),
                "definition": str(row[3] or "").strip(),
                "target": str(row[4] or "").strip() or None,
                "method": str(row[5] or "").strip(),
                "automation": str(row[6] or "").strip(),
                "source": str(row[7] or "").strip(),
                "baseDate": str(row[8] or "").strip(),
            })
    except Exception as exc:  # KPI 탭이 없어도 만다라트는 올린다
        log(f"KPI 탭 읽기 건너뜀: {exc}")
    kept_buckets = []
    if isinstance(existing, dict) and isinstance(existing.get("buckets"), list):
        kept_buckets = copy.deepcopy(existing["buckets"])
    buckets = kept_buckets if len(kept_buckets) == 40 else [{"bucketId": bid, "title": None, "goal_ids": []} for bid in BUCKET_IDS]
    return {
        "schema": "village.v1.mandalart",
        "version": "3.0",
        "year": 2027,
        "center": str(grid[4][4]).replace("\n", " "),
        "areas": areas,
        "buckets": buckets,
        "kpi": kpi_rows,
        "source": {
            "spreadsheetTitle": "[메인] 수익화전략_만다라트",
            "tabs": [TAB_MANDALART, TAB_KPI],
            "excludedTabs": [{"title": "버킷/목표", "reason": "시트 기준문: 2026 만다라트·버킷/목표는 기록으로 보존하고 참조하지 않음"}],
            "readOnly": True,
        },
        "updatedAt": datetime.now(KST).isoformat(timespec="seconds"),
    }


def build_revenue_records() -> list[dict]:
    records: list[dict] = []
    # 2026 — 월별 실적(합계 행) + 근로/투자 분리
    try:
        rows = sheets_get(TAB_REV_2026, "A1:O38")
        def row(n):
            r = rows[n - 1] if n - 1 < len(rows) else []
            return list(r) + [""] * (15 - len(r))
        goal_row, actual_row = row(5), row(7)
        for m in range(1, 13):
            col = m + 2  # C=연간합계, D=1월 …
            actual, goal = num(actual_row[col]), num(goal_row[col])
            if actual is None and goal is None:
                continue
            business = sum((num(row(n)[col]) or 0) for n in (15, 23, 29, 33, 36, 37))
            earned = num(row(35)[col]) or 0
            investment = num(row(34)[col]) or 0
            records.append({
                "status": "connected", "revenueBasis": "gross",
                "year": 2026, "month": f"2026-{m:02d}",
                "monthlyGoal": goal, "actualAmount": actual,
                "expectedRevenue": None, "confirmedRevenue": None, "actualDeposit": None,
                "byIncomeType": {"earned": earned, "business": business, "investment": investment},
                "source": TAB_REV_2026,
            })
    except Exception as exc:
        log(f"2026 수익현황 읽기 건너뜀: {exc}")
    # 2027 — 1구역 월별 요약(SUMIFS 결과). 원장이 비면 0으로 기록된 값이다(실패 아님).
    try:
        rows = sheets_get(TAB_REV_2027, "A6:O23")
        def row(n):
            r = rows[n - 6] if 6 <= n <= 23 and n - 6 < len(rows) else []
            return list(r) + [""] * (15 - len(r))
        for m in range(1, 13):
            col = m + 2
            net, goal = num(row(19)[col]), num(row(21)[col])
            if net is None and goal is None:
                continue
            records.append({
                "status": "connected", "revenueBasis": "net_profit",
                "year": 2027, "month": f"2027-{m:02d}",
                "monthlyGoal": goal, "actualAmount": net,
                "expectedRevenue": None, "confirmedRevenue": None, "actualDeposit": None,
                "byIncomeType": {
                    "earned": num(row(23)[col]) or 0,
                    "business": (num(row(17)[col]) or 0) - (num(row(18)[col]) or 0),
                    "investment": None,
                },
                "source": TAB_REV_2027,
            })
    except Exception as exc:
        log(f"2027 전체 수익현황 읽기 건너뜀: {exc}")
    return records


def rtdb_get(path: str):
    token = rtdb.auth_suffix()
    url = rtdb.BASE + path + ".json" + token
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"Accept": "application/json"}), timeout=30) as resp:
            raw = resp.read().decode("utf-8", "replace")
        return json.loads(raw) if raw else None
    except Exception:
        return None


def rtdb_put(path: str, payload) -> int:
    url = rtdb.BASE + path + ".json" + rtdb.auth_suffix()
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(url, data=body, method="PUT", headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=45) as resp:
        return resp.status


def main() -> int:
    dry = "--dry-run" in sys.argv[1:]
    existing_mandalart = rtdb_get("/private/mandalart")
    mandalart = build_mandalart(existing_mandalart)
    revenue_records = build_revenue_records()
    existing = rtdb_get("/private/dailyOps") or {}
    daily = dict(existing)
    daily.update({
        "observedAt": datetime.now(KST).isoformat(timespec="seconds"),
        "revenueRecords": revenue_records,
        "revenueFetchFailed": False,
    })
    daily.setdefault("snsMetrics", {})
    daily.setdefault("campaigns", [])
    daily.setdefault("contents", [])
    daily.setdefault("secondaryBlogs", [])
    daily.setdefault("influencerKeywordChallenge", None)
    summary = {
        "mandalartAreas": len(mandalart["areas"]),
        "mandalartGoals": sum(len(a["cells"]) for a in mandalart["areas"]),
        "buckets": len(mandalart["buckets"]),
        "kpi": len(mandalart["kpi"]),
        "revenueRecords": len(revenue_records),
        "revenueMonths": [r["month"] for r in revenue_records],
    }
    log(json.dumps(summary, ensure_ascii=False))
    if dry:
        log("dry-run — 업로드하지 않았습니다")
        return 0
    print("PUT /private/mandalart", rtdb_put("/private/mandalart", mandalart))
    print("PUT /private/dailyOps", rtdb_put("/private/dailyOps", daily))
    return 0


if __name__ == "__main__":
    sys.exit(main())
