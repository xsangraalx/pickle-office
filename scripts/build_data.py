#!/usr/bin/env python3
"""담당자별 파트 JSON 을 병합해 화면용 JSON 두 개를 만듭니다.

  data/parts/common.json    모두가 함께 쓰는 값(사무실 정보·주간·공통 문구)
  data/parts/gomdeng.json   곰뎅 담당 (뷰티 · 클립 · 인스타)
  data/parts/kkoomi.json    꼬미 담당 (리빙 · 푸드 · 취합)
  data/parts/porori.json    포로리 담당 (생활건강 원고)
  data/parts/chati.json     채티 담당 (전략 · 대량 원고)
  data/metrics/public-feed.json  블로그 공개 지표 자동 수집 결과(스크립트가 씀)

  -> data/office-state.json
  -> data/sns-metrics.json

담당자는 **자기 파트 파일 하나만** 고칩니다. 화면용 JSON 두 개는 이 스크립트가
매번 새로 만들기 때문에, 여러 사람이 동시에 작업해도 같은 줄을 두고 충돌하지 않습니다.

    python3 scripts/build_data.py           # 병합해서 쓰기
    python3 scripts/build_data.py --check   # 지금 파일이 최신인지 검사(다르면 종료코드 1)
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PARTS = ROOT / "data" / "parts"
FEED = ROOT / "data" / "metrics" / "public-feed.json"
OUT_OFFICE = ROOT / "data" / "office-state.json"
OUT_SNS = ROOT / "data" / "sns-metrics.json"
KST = timezone(timedelta(hours=9))

PART_ORDER_DEFAULT = ["gomdeng", "kkoomi", "porori", "chati"]
CHANNEL_ORDER_DEFAULT = ["beauty-main", "living-main", "health-main", "clip-short"]
KIND_ORDER = {"마감 임박": 0, "발행 대기": 1, "확인 필요": 2}
RADAR_ORDER = ["departure", "living", "new_campaigns"]

# 캐릭터 카드의 잔여 사용량 배지 (선택 필드)
#   quota_status : normal | low | exhausted   (없거나 모르는 값이면 normal)
#   quota_label  : 화면에 그대로 쓰는 짧은 문구 (없으면 상태별 기본 문구)
# 피클 앱의 일일 사용량은 자동으로 읽어 올 수 없어서, 사용량이 소진돼 멈춘 피클이 있으면
# 다른 피클이 그 담당자의 파트 JSON 에 두 필드를 적어 주는 방식입니다.
QUOTA_STATUSES = ("normal", "low", "exhausted")
QUOTA_LABELS = {"normal": "여유", "low": "얼마 안 남음", "exhausted": "소진 · 휴식"}


def load(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def parse_ts(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=KST)
    return dt


def fmt(ts: datetime) -> str:
    return ts.astimezone(KST).isoformat(timespec="seconds")


def num(n) -> str:
    return "{:,}".format(int(n))


def with_quota(item: dict) -> dict:
    """캐릭터 카드·연결 예정 자리에 잔여 사용량 값을 채워 넣습니다 (원본은 건드리지 않음)."""
    out = dict(item)
    status = str(out.get("quota_status") or "normal").strip().lower()
    if status not in QUOTA_STATUSES:
        status = "normal"
    label = str(out.get("quota_label") or "").strip() or QUOTA_LABELS[status]
    out["quota_status"] = status
    out["quota_label"] = label
    return out


def feed_line(key: str, entry: dict, label: str) -> str:
    """공개 지표 자동 수집 결과 한 줄 (블로그 ID 는 쓰지 않습니다)."""
    at = entry.get("fetched_at", "")
    publish = entry.get("publish_total")
    visitors = entry.get("visitors_total")
    bits = []
    if publish is not None:
        bits.append("RSS 7일 %d편" % publish)
    if visitors is not None:
        win = entry.get("visitor_window", "")
        bits.append("방문자 %s명 %s" % (num(visitors), "(%s)" % win if win else ""))
    else:
        bits.append("방문자 비공개")
    stamp = "%s %s" % (at[5:10], at[11:16]) if len(at) >= 16 else ""
    if stamp:
        bits.append("%s 갱신" % stamp)
    return "공개 지표 자동 수집 — %s %s" % (label, " · ".join(bits))


def main() -> int:
    check_only = "--check" in sys.argv[1:]

    common = load(PARTS / "common.json")
    part_order = common.get("agent_order") or PART_ORDER_DEFAULT
    parts = []
    for pid in part_order:
        path = PARTS / ("%s.json" % pid)
        if path.exists():
            parts.append(load(path))

    feed = {}
    if FEED.exists():
        feed = load(FEED)

    # ---------------- generated_at : 파일들 중 가장 최근 시각 ----------------
    stamps = [parse_ts(common.get("updated_at"))]
    stamps += [parse_ts(p.get("updated_at")) for p in parts]
    stamps.append(parse_ts(feed.get("fetched_at")))
    stamps = [s for s in stamps if s]
    generated_at = fmt(max(stamps)) if stamps else fmt(datetime.now(KST))

    # ---------------- office-state.json ----------------
    feed_channels = feed.get("channels", {})
    feed_at = feed.get("fetched_at")

    provenance: list[str] = []
    for key, meta in common.get("feed_labels", {}).items():
        entry = dict(feed_channels.get(key, {}))
        if not entry:
            continue
        entry["fetched_at"] = feed_at
        provenance.append(feed_line(key, entry, meta))
    provenance += common.get("provenance", [])
    for part in parts:
        provenance += part.get("provenance", [])

    agents = [with_quota(p["agent"]) for p in parts if p.get("agent")]
    pending: list[dict] = list(common.get("pending_members", []))
    for part in parts:
        pending += part.get("pending_members", [])
    pending = [with_quota(m) for m in pending]

    routines: list[dict] = []
    for part in parts:
        routines += part.get("routines", [])
    routines.sort(key=lambda r: r.get("time", "99:99"))

    approval_items: list[dict] = []
    for part in parts:
        approval_items += part.get("approvals", [])
    approval_items.sort(key=lambda a: (KIND_ORDER.get(a.get("kind"), 9), a.get("due") or "9999"))
    approvals = {
        "sample": common.get("approvals_sample", False),
        "counts": {
            "deadline_soon": sum(1 for a in approval_items if a.get("kind") == "마감 임박"),
            "publish_pending": sum(1 for a in approval_items if a.get("kind") == "발행 대기"),
            "check_needed": sum(1 for a in approval_items if a.get("kind") not in ("마감 임박", "발행 대기")),
        },
        "items": approval_items,
    }

    radar: dict = {}
    for key in RADAR_ORDER:
        for part in parts:
            value = part.get("radar", {}).get(key)
            if value is not None and key not in radar:
                radar[key] = value
        if key in common.get("radar", {}):
            radar.setdefault(key, common["radar"][key])

    blockers: list[dict] = list(common.get("blockers", []))
    for part in parts:
        blockers += part.get("blockers", [])

    deadlines: list[dict] = []
    for part in parts:
        deadlines += part.get("deadlines", [])
    deadlines.sort(key=lambda d: (d.get("due") or "9999", d.get("campaign", "")))

    series: list[dict] = []
    topics: list[dict] = []
    ms_notes: list[str] = []
    for part in parts:
        ms = part.get("manuscripts")
        if isinstance(ms, dict):
            series += ms.get("series", [])
            topics += ms.get("topics", [])
            if ms.get("note"):
                ms_notes.append(ms["note"])
        elif isinstance(ms, list):
            series += ms
    if topics:
        manuscripts = {
            "total": sum(int(t.get("ready") or 0) + int(t.get("published") or 0) + int(t.get("hold") or 0) for t in topics),
            "published": sum(int(t.get("published") or 0) for t in topics),
            "ready": sum(int(t.get("ready") or 0) for t in topics),
            "hold": sum(int(t.get("hold") or 0) for t in topics),
            "sample": any(t.get("sample") for t in topics),
            "topics": topics,
            "series": series,
            "note": " · ".join(ms_notes),
        }
    else:
        manuscripts = {
            "total": sum(int(s.get("count", 0)) for s in series),
            "published": sum(int(s.get("published", 0)) for s in series),
            "sample": any(s.get("sample") for s in series),
            "series": series,
        }

    office_state = {
        "schema_version": common.get("schema_version", "1.0.0"),
        "generated_at": generated_at,
        "timezone": common.get("timezone", "Asia/Seoul"),
        "office": common["office"],
        "provenance": {
            "live": provenance,
            "sample": common.get("provenance_sample", ""),
        },
        "agents": agents,
        "pending_members": pending,
        "routines": routines,
        "approvals": approvals,
        "radar": radar,
        "blockers": blockers,
        "deadlines": deadlines,
        "manuscripts": manuscripts,
    }

    # ---------------- sns-metrics.json ----------------
    channel_order = common.get("channel_order") or CHANNEL_ORDER_DEFAULT
    channels_by_id: dict[str, dict] = {}
    for part in parts:
        for ch in part.get("channels", []):
            channels_by_id[ch["id"]] = ch
    for ch in common.get("channels", []):
        channels_by_id.setdefault(ch["id"], ch)

    channels: list[dict] = []
    for cid in channel_order:
        src = channels_by_id.get(cid)
        if not src:
            continue
        ch = {k: v for k, v in src.items() if k not in ("feed_key", "note_base", "note")}
        note_base = src.get("note_base", "") or src.get("note", "")
        feed_key = src.get("feed_key")
        metrics = dict(feed_channels.get(feed_key, {})) if feed_key else {}
        if metrics:
            for field in ("publish_7d", "publish_total", "visitors_7d", "visitors_total", "visitor_window", "visitor_days", "visitors_avg_done", "visitor_done_days", "visitor_through_today"):
                if metrics.get(field) is not None:
                    ch[field] = metrics[field]
            bits = []
            if metrics.get("publish_total") is not None:
                bits.append("RSS 7일 %d편%s" % (metrics["publish_total"], " (직전값)" if metrics.get("stale_publish") else ""))
            if metrics.get("visitors_total") is not None:
                bits.append(
                    "방문자 %s명%s%s"
                    % (
                        num(metrics["visitors_total"]),
                        " (%s)" % metrics["visitor_window"] if metrics.get("visitor_window") else "",
                        " (직전값)" if metrics.get("stale_visitors") else "",
                    )
                )
            elif metrics.get("visitors_ok") is False:
                note = metrics.get("visitors_note") or ""
                ch["visitors_state"] = "비공개" if "비공개" in note else "미수집"
                bits.append("방문자 %s" % ch["visitors_state"])
            if bits:
                ch["note"] = " · ".join(bits) + (" · " + note_base if note_base else "")
        if not ch.get("note") and note_base:
            ch["note"] = note_base
        channels.append(ch)

    kc_common = dict(common.get("keyword_challenge", {}))
    topics: list[dict] = []
    for part in parts:
        topics += part.get("keyword_challenge", [])
    topics += kc_common.pop("extra_topics", [])
    keyword_challenge = dict(kc_common)
    keyword_challenge["topics"] = topics
    keyword_challenge["total_joined"] = sum(int(t.get("joined") or 0) for t in topics)
    keyword_challenge["total_target"] = sum(int(t.get("target") or 0) for t in topics)
    # 주제별 상태: 실데이터 · 미수집 · 조회 실패 · 샘플 — 0과 미수집을 섞지 않기 위해 따로 남깁니다.
    kc_states = [t.get("state") or ("샘플" if t.get("sample", True) else "실데이터") for t in topics]
    keyword_challenge["states"] = kc_states
    keyword_challenge["sample"] = any(s == "샘플" for s in kc_states)
    keyword_challenge["missing"] = sum(1 for s in kc_states if s in ("미수집", "조회 실패"))

    sns = {
        "schema_version": common.get("schema_version", "1.0.0"),
        "generated_at": generated_at,
        "timezone": common.get("timezone", "Asia/Seoul"),
        "week": feed.get("week") or common["week"],
        "channels": channels,
        "keyword_challenge": keyword_challenge,
    }

    office_text = json.dumps(office_state, ensure_ascii=False, indent=2) + "\n"
    sns_text = json.dumps(sns, ensure_ascii=False, indent=2) + "\n"

    if check_only:
        changed = []
        if not OUT_OFFICE.exists() or OUT_OFFICE.read_text(encoding="utf-8") != office_text:
            changed.append("data/office-state.json")
        if not OUT_SNS.exists() or OUT_SNS.read_text(encoding="utf-8") != sns_text:
            changed.append("data/sns-metrics.json")
        if changed:
            print("최신 상태가 아닙니다:", ", ".join(changed))
            return 1
        print("ok: 병합 결과가 파일과 같습니다")
        return 0

    OUT_OFFICE.write_text(office_text, encoding="utf-8")
    OUT_SNS.write_text(sns_text, encoding="utf-8")
    print(
        "merged %2d parts -> data/office-state.json (에이전트 %d · 루틴 %d · 승인 %d · 마감 %d)"
        % (len(parts), len(agents), len(routines), len(approval_items), len(deadlines))
    )
    print("merged %2d parts -> data/sns-metrics.json (채널 %d)" % (len(parts), len(channels)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
