#!/usr/bin/env python3
"""
FINAL-K03 | 실사용 업무 데이터 읽기 전용 수집·검증 스크립트

- 원본 시트/캘린더/드라이브 수정 0건
- 산출물은 private-data/daily-ops/<timestamp>/ (.gitignore) 에만 저장
- stdout에는 비공개 값(제목·ID·금액·이메일·URL)을 제외한 건수/상태 요약만 출력
"""

import json
import os
import re
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path

try:
    import openpyxl
except ImportError:
    print("openpyxl required", file=sys.stderr)
    sys.exit(1)

KST = timezone(timedelta(hours=9))
ROOT = Path(__file__).resolve().parents[2]
WS_ROOT = ROOT.parent  # /workspace

CATEGORY_META = {
    "visit": {"key": "visit", "tag": "[방문]", "label": "방문 체험단", "ownerAgent": "kkoomi"},
    "living_product": {"key": "living_product", "tag": "[꼬미]", "label": "리빙 제품 체험단 마감", "ownerAgent": "kkoomi"},
    "beauty_product": {"key": "beauty_product", "tag": "[곰뎅]", "label": "뷰티 제품 체험단 마감", "ownerAgent": "gomdeng"},
    "health_product": {"key": "health_product", "tag": "[핏챌린저]", "label": "생활건강 체험단 마감", "ownerAgent": "fitchallenger"},
    "reporter": {"key": "reporter", "tag": "[기자단]", "label": "기자단 업무", "ownerAgent": None},
    "group_buy": {"key": "group_buy", "tag": "[공구]", "label": "공동구매 일정", "ownerAgent": None},
    "agency": {"key": "agency", "tag": "[대행]", "label": "블로그 대행 업무", "ownerAgent": None},
    "settlement": {"key": "settlement", "tag": "[정산]", "label": "정산 및 입금 일정", "ownerAgent": None},
    "personal": {"key": "personal", "tag": "[개인]", "label": "개인 일정", "ownerAgent": None},
    "kindergarten": {"key": "kindergarten", "tag": "[유치원]", "label": "키즈노트 공지 및 유치원 일정", "ownerAgent": "kkoomi"},
    "unconfirmed": {"key": "unconfirmed", "tag": None, "label": "미분류", "ownerAgent": None},
}


def classify_schedule_category(sources=None, campaign_type=None, content_channel=None, channel="", calendar_account=None, title=""):
    all_sources = [s for s in (sources or []) if s]
    t = str(title or "").strip()
    ch = str(channel or "").strip().lower()

    if any(s == "kidsnote" or s.startswith("kidsnote:") for s in all_sources) or re.search(r"\[유치원[^\]]*\]|유치원|키즈노트|등원\s*복장|원복", t):
        return CATEGORY_META["kindergarten"]
    if campaign_type == "visit" or "campaign:visit" in all_sources or (re.search(r"방문\s*체험단|레뷰\s*체험단", t) and "방문" in t):
        return CATEGORY_META["visit"]
    if campaign_type == "reporter" or "campaign:reporter" in all_sources or "기자단" in t:
        return CATEGORY_META["reporter"]
    if campaign_type == "group_buy" or "campaign:group_buy" in all_sources or re.search(r"\[[^\]]*공구[^\]]*\]|공동구매", t):
        return CATEGORY_META["group_buy"]
    if campaign_type == "brand_connect" or "campaign:brand_connect" in all_sources or re.search(r"정산|입금|배당", t):
        return CATEGORY_META["settlement"]
    if content_channel in ("dawon_agency", "bridgeworks_agency") or "content:dawon_agency" in all_sources or "content:bridgeworks_agency" in all_sources or re.search(r"\[대행\]|블로그\s*대행", t):
        return CATEGORY_META["agency"]
    if campaign_type == "product" or "campaign:product" in all_sources or re.search(r"\[[^\]]*체험단[^\]]*\]", t):
        if re.search(r"리빙|꼬미|living", ch) or "[꼬미]" in t:
            return CATEGORY_META["living_product"]
        if re.search(r"뷰티|곰뎅|beauty", ch) or "[곰뎅]" in t:
            return CATEGORY_META["beauty_product"]
        if re.search(r"생활건강|생건|핏챌린저|tatu1545|health", ch) or "[핏챌린저]" in t:
            return CATEGORY_META["health_product"]
        return CATEGORY_META["unconfirmed"]
    if calendar_account in ("xsangraalx", "primary") or "calendar:xsangraalx" in all_sources or "calendar:primary" in all_sources:
        return CATEGORY_META["personal"]
    return CATEGORY_META["unconfirmed"]


def format_category_title(title, tag):
    clean = str(title or "").strip() or "미확인"
    if not tag or clean.startswith(tag):
        return clean
    return f"{tag} {clean}"

def norm_date(val, default_year=None):
    if val is None:
        return None
    if isinstance(val, datetime):
        return val.strftime("%Y-%m-%d")
    s = str(val).strip()
    if not s:
        return None
    m = re.search(r"(\d{4})[-./\s]+(\d{1,2})[-./\s]+(\d{1,2})", s)
    if m:
        return f"{m.group(1)}-{int(m.group(2)):02d}-{int(m.group(3)):02d}"
    m2 = re.search(r"(?<!\d)(\d{1,2})/(\d{1,2})(?!\d)", s)
    if m2:
        mo, d = int(m2.group(1)), int(m2.group(2))
        if 1 <= mo <= 12 and 1 <= d <= 31:
            year = default_year or datetime.now(KST).year
            return f"{year}-{mo:02d}-{d:02d}"
    return None

# 일정 제목에서 빼고 보는 일반어 — 캘린더 접두사([공구 콘텐츠 마감] 등)와 같은 말은 상품명이 아닙니다.
TITLE_NOISE = re.compile(r"(체험단|방문|마감|공구|콘텐츠|리뷰|포스팅|일정|완료|제출|예정)")

def norm_title(title):
    """대괄호 접두사·일반어·공백을 걷어낸 제목 본문.
    선두의 [공구 콘텐츠 마감] 같은 접두사만 걷어내고, 상품명이 든 가운데·끝 대괄호
    ([오페라 립틴트], [원산지:페루])는 괄호만 구분자로 바꿔 내용을 남깁니다."""
    s = re.sub(r"^\s*(?:\[[^\]]*\]\s*)+", " ", str(title or ""))
    s = re.sub(r"[\[\]()<>{}「」『』]", " ", s)
    s = TITLE_NOISE.sub(" ", s)
    s = re.sub(r"[^0-9a-zA-Z가-힣]+", " ", s).lower()
    return re.sub(r"\s+", " ", s).strip()

def build_dedup_key(date_str, title):
    d = norm_date(date_str) or "undated"
    cleaned = norm_title(title).replace(" ", "")
    return f"{d}::{cleaned[:14] or 'untitled'}"

def build_dedup_tokens(title):
    tokens = [t for t in norm_title(title).split(" ") if len(t) >= 2]
    return list(dict.fromkeys(tokens))

def same_subject(a_tokens, b_tokens):
    """짧은 쪽 핵심어가 모두 긴 쪽에 들어 있으면 같은 건으로 봅니다.
    한 단어짜리 제목은 3자 이상일 때만 인정해 일반어 오병합을 막습니다."""
    if not a_tokens or not b_tokens:
        return False
    short, long = (a_tokens, b_tokens) if len(a_tokens) <= len(b_tokens) else (b_tokens, a_tokens)
    if len(short) == 1 and len(short[0]) < 3:
        return False
    long_set = set(long)
    return all(t in long_set for t in short)

def classify_bucket(due_date, completed, base_date, end_date=None, held=False):
    if completed:
        return "completed"
    if held:
        return None
    t = norm_date(due_date)
    if not t:
        return None
    dt = datetime.strptime(t, "%Y-%m-%d").date()
    bd = datetime.strptime(base_date, "%Y-%m-%d").date()
    diff = (dt - bd).days
    if diff < 0 and end_date:
        ed = norm_date(end_date)
        if ed:
            edt = datetime.strptime(ed, "%Y-%m-%d").date()
            ediff = (edt - bd).days
            if ediff == 0:
                return "due_today"
            if ediff > 0:
                return "this_week"
    if diff < 0:
        return "overdue"
    if diff == 0:
        return "due_today"
    if diff == 1:
        return "due_d1"
    if diff <= 3:
        return "due_d3"
    if diff <= 7:
        return "this_week"
    return None

def collect_campaigns(blog_xlsx: Path):
    wb = openpyxl.load_workbook(blog_xlsx, data_only=True)
    items = []
    counts_by_type = {k: 0 for k in ["product", "visit", "reporter", "purchase_review", "group_buy", "brand_connect", "other_crm"]}

    def add(item):
        items.append(item)
        counts_by_type[item["type"]] += 1

    # 1. 제품 (R4 header, R5+ data: B=번호, C=채널, D=발표, F=작성, G=마감, H=보고, J=체험단, K=제품명)
    s = wb["1. 제품"]
    for r in range(5, s.max_row + 1):
        title = s.cell(r, 11).value
        if not title:
            continue
        due = norm_date(s.cell(r, 7).value)
        rep = norm_date(s.cell(r, 8).value)
        pub = norm_date(s.cell(r, 6).value)
        add({
            "id": f"product-{r}", "type": "product", "channel": str(s.cell(r, 3).value or "unconfirmed"),
            "title": str(title), "dueDate": due, "visitDate": None,
            "completed": bool(rep or pub), "sourceRef": f"2026_blog_ops:1.제품:R{r}"
        })

    # 2. 방문 (R4 header, R5+ data: B=No., C=채널, E=방문, F=마감, G=작성, H=보고일, J=업체명)
    s = wb["2. 방문"]
    for r in range(5, s.max_row + 1):
        title = s.cell(r, 10).value
        if not title:
            continue
        visit = norm_date(s.cell(r, 5).value)
        due = norm_date(s.cell(r, 6).value)
        pub = norm_date(s.cell(r, 7).value)
        rep = norm_date(s.cell(r, 8).value)
        add({
            "id": f"visit-{r}", "type": "visit", "channel": str(s.cell(r, 3).value or "unconfirmed"),
            "title": str(title), "dueDate": due, "visitDate": visit,
            "completed": bool(rep or pub), "sourceRef": f"2026_blog_ops:2.방문:R{r}"
        })

    # 3. 공동구매 (R3 header, R4+ data: B=번호, C=채널, E=시작, F=종료, H=작성, J=제품명)
    s = wb["3. 공동구매"]
    for r in range(4, s.max_row + 1):
        title = s.cell(r, 10).value
        if not title:
            continue
        raw_end = str(s.cell(r, 6).value or "").strip()
        raw_pub = str(s.cell(r, 8).value or "").strip()
        is_canceled = ("취소" in raw_end) or ("보류" in raw_pub)
        due = norm_date(s.cell(r, 6).value)
        pub = norm_date(s.cell(r, 8).value)
        add({
            "id": f"group_buy-{r}", "type": "group_buy", "channel": str(s.cell(r, 3).value or "unconfirmed"),
            "title": str(title), "dueDate": due, "visitDate": None,
            "completed": bool(pub or is_canceled), "sourceRef": f"2026_blog_ops:3.공동구매:R{r}"
        })

    # 4. 기자단 (R4 header, R5+ data: B=번호, C=채널, D=의뢰일, E=작성일, F=보고일, J=타이틀, K=URL)
    s = wb["4. 기자단"]
    for r in range(5, s.max_row + 1):
        title = s.cell(r, 10).value
        url = s.cell(r, 11).value
        if not title and not url:
            continue
        pub = norm_date(s.cell(r, 5).value)
        rep = norm_date(s.cell(r, 6).value)
        add({
            "id": f"reporter-{r}", "type": "reporter", "channel": str(s.cell(r, 3).value or "unconfirmed"),
            "title": str(title or url), "dueDate": norm_date(s.cell(r, 4).value), "visitDate": None,
            "completed": bool(rep or pub), "sourceRef": f"2026_blog_ops:4.기자단:R{r}"
        })

    # 5. 구매평 (R4 header, R5+ data: B=번호, C=채널, H=마감, I=작성, J=보고, M=제품명)
    s = wb["5. 구매평"]
    for r in range(5, s.max_row + 1):
        title = s.cell(r, 13).value
        if not title:
            continue
        due = norm_date(s.cell(r, 8).value)
        pub = norm_date(s.cell(r, 9).value)
        rep = norm_date(s.cell(r, 10).value)
        add({
            "id": f"purchase_review-{r}", "type": "purchase_review", "channel": str(s.cell(r, 3).value or "unconfirmed"),
            "title": str(title), "dueDate": due, "visitDate": None,
            "completed": bool(rep or pub), "sourceRef": f"2026_blog_ops:5.구매평:R{r}"
        })

    # 6. crm (R4 header, R5+ data: C=작성일, D=채널, G=체험단)
    s = wb["6. crm"]
    for r in range(5, s.max_row + 1):
        title = s.cell(r, 7).value
        if not title:
            continue
        pub = norm_date(s.cell(r, 3).value)
        add({
            "id": f"other_crm-{r}", "type": "other_crm", "channel": str(s.cell(r, 4).value or "unconfirmed"),
            "title": str(title), "dueDate": None, "visitDate": None,
            "completed": bool(pub), "sourceRef": f"2026_blog_ops:6.crm:R{r}"
        })

    # 8. 브컨 정산 (R2 header, R3+ data: B..H 뷰티 / J..P 리빙)
    s = wb["8. 브컨 정산"]
    for r in range(3, s.max_row + 1):
        for col_off in (2, 10):
            title = s.cell(r, col_off + 3).value
            if not title:
                continue
            status_txt = str(s.cell(r, col_off + 1).value or "")
            due = norm_date(s.cell(r, col_off + 6).value)
            add({
                "id": f"brand_connect-{r}-{col_off}", "type": "brand_connect",
                "channel": str(s.cell(r, col_off).value or "unconfirmed"),
                "title": str(title), "dueDate": due, "visitDate": None,
                "completed": ("완료" in status_txt),
                "sourceRef": f"2026_blog_ops:8.브컨정산:R{r}"
            })

    return items, counts_by_type

def map_status(raw, has_body=False):
    k = re.sub(r"\s+", "", str(raw or ""))
    mapping = {
        "작성예정": "planned", "대기": "planned", "초안": "planned",
        "작성완료": "drafted", "원고완료": "drafted", "보유": "drafted",
        "검수필요": "review_needed", "수정필요": "review_needed",
        "발행예정": "scheduled", "발행대기": "scheduled", "예약완료": "scheduled", "임시저장": "scheduled",
        "발행완료": "published", "완료": "published",
        "보류": "hold",
    }
    if k in mapping:
        return mapping[k]
    return "drafted" if (has_body and not k) else "unconfirmed"

def collect_contents(beauty_xlsx: Path, living_xlsx: Path, edu_xlsx: Path, dawon_xlsx: Path):
    items = []
    counts_by_channel = {
        "beauty_blog": 0, "living_blog": 0, "education_crm": 0,
        "dawon_agency": 0, "bridgeworks_agency": 0
    }

    for channel, path in [("beauty_blog", beauty_xlsx), ("living_blog", living_xlsx)]:
        wb = openpyxl.load_workbook(path, data_only=True)
        s = wb["콘텐츠관리"]
        for r in range(2, s.max_row + 1):
            cid = s.cell(r, 1).value
            title = s.cell(r, 12).value or s.cell(r, 9).value or s.cell(r, 7).value
            if not cid and not title:
                continue
            st = map_status(s.cell(r, 2).value, bool(s.cell(r, 13).value))
            img_st = str(s.cell(r, 17).value or "unconfirmed").strip() or "unconfirmed"
            # 25열 자동체크 — 이 시트의 검수 단계 기록입니다(정확한 검수 판정은 '운영 검수' 시트).
            chk_st = str(s.cell(r, 25).value or "").strip() or None
            items.append({
                "id": str(cid or f"{channel}-{r}"), "channel": channel, "manuscriptId": str(cid or ""),
                "title": str(title or "미확인"), "status": st, "imageStatus": img_st, "checkStatus": chk_st,
                "scheduledDate": norm_date(s.cell(r, 5).value),
                "sourceRef": f"{channel}:콘텐츠관리:R{r}"
            })
            counts_by_channel[channel] += 1

    # Education CRM (스픽 + 스터디파이)
    wb = openpyxl.load_workbook(edu_xlsx, data_only=True)
    s = wb["콘텐츠관리"]
    for r in range(2, s.max_row + 1):
        cid = s.cell(r, 1).value
        if not cid:
            continue
        has_body = bool(s.cell(r, 12).value)
        st = "drafted" if has_body else "planned"
        img_url = s.cell(r, 14).value
        checks = [str(s.cell(r, c).value or "").strip() for c in range(16, 20)]
        review_st = "미완료" if any("미완료" in c for c in checks) else ("완료" if all(c for c in checks) else "unconfirmed")
        items.append({
            "id": str(cid), "channel": "education_crm", "manuscriptId": str(cid),
            "title": str(s.cell(r, 9).value or s.cell(r, 7).value or cid), "status": st,
            "imageStatus": "준비완료" if img_url else "미등록", "reviewStatus": review_st,
            "scheduledDate": None, "sourceRef": f"education_crm:콘텐츠관리:R{r}"
        })
        counts_by_channel["education_crm"] += 1

    # Dawon Agency
    wb = openpyxl.load_workbook(dawon_xlsx, data_only=True)
    s = wb["원고 후보"]
    for r in range(2, s.max_row + 1):
        cid = s.cell(r, 1).value
        if not cid:
            continue
        st = map_status(s.cell(r, 3).value, bool(s.cell(r, 11).value))
        img_plan = bool(s.cell(r, 13).value)
        rev_st = str(s.cell(r, 16).value or "unconfirmed").strip() or "unconfirmed"
        items.append({
            "id": str(cid), "channel": "dawon_agency", "manuscriptId": str(cid),
            "title": str(s.cell(r, 8).value or s.cell(r, 5).value or cid), "status": st,
            "imageStatus": "구성안있음" if img_plan else "미등록", "reviewStatus": rev_st,
            "scheduledDate": norm_date(s.cell(r, 2).value),
            "sourceRef": f"dawon_agency:원고후보:R{r}"
        })
        counts_by_channel["dawon_agency"] += 1

    # Bridgeworks Agency: unconfirmed (no dedicated manuscript sheet)
    return items, counts_by_channel

def main():
    base_date = datetime.now(KST).strftime("%Y-%m-%d")
    audit_dir = WS_ROOT / "downloads/audit_20261202"
    if audit_dir.exists():
        campaigns, camp_counts = collect_campaigns(audit_dir / "blog_ops.xlsx")
        contents, cont_counts = collect_contents(
            audit_dir / "beauty_blog.xlsx",
            audit_dir / "living_blog.xlsx",
            audit_dir / "speak_edu.xlsx",
            audit_dir / "dawon_agency.xlsx",
        )
        cal_paths = [("xsangraalx", "downloads/audit_20261202/cal_xsangraalx.json"), ("poniq2027", "downloads/audit_20261202/cal_poniq2027.json")]
    else:
        campaigns, camp_counts = collect_campaigns(WS_ROOT / "downloads/blog_ops_crm_check.xlsx")
        contents, cont_counts = collect_contents(
            WS_ROOT / "downloads/beauty_auto_check.xlsx",
            WS_ROOT / "downloads/living_auto_check.xlsx",
            WS_ROOT / "downloads/speak_auto_after.xlsx",
            WS_ROOT / "downloads/dawon_check.xlsx",
        )
        cal_paths = [("xsangraalx", "downloads/cal_xsangraalx.json"), ("poniq2027", "downloads/cal_poniq2027.json")]

    cal_events = []
    for acc, fn in cal_paths:
        p = WS_ROOT / fn
        if p.exists():
            d = json.loads(p.read_text(encoding="utf-8"))
            for ev in d.get("data", {}).get("events", []):
                dt = norm_date((ev.get("start") or {}).get("date") or (ev.get("start") or {}).get("dateTime"))
                ed_raw = (ev.get("end") or {}).get("date")
                ed = None
                if ed_raw and dt and ed_raw > dt:
                    ed = (datetime.strptime(ed_raw, "%Y-%m-%d").date() - timedelta(days=1)).strftime("%Y-%m-%d")
                elif (ev.get("end") or {}).get("dateTime"):
                    ed = norm_date((ev.get("end") or {}).get("dateTime"))
                if dt:
                    cal_events.append({"id": ev.get("id"), "summary": ev.get("summary"), "date": dt, "endDate": ed, "account": acc})

    # Merge & deduplicate unified schedule
    merged = {}
    raw_schedule_count = 0

    def find_subject_match(date, title):
        """같은 날짜에서 제목 핵심어가 겹치는 기존 항목을 찾습니다(완료 건 우선)."""
        tokens = build_dedup_tokens(title)
        if not date or not tokens:
            return None
        candidates = [k for k, v in merged.items() if v["date"] == date and same_subject(tokens, build_dedup_tokens(v["title"]))]
        if not candidates:
            return None
        for k in candidates:
            if merged[k]["completed"]:
                return k
        return candidates[0]

    for ev in cal_events:
        raw_schedule_count += 1
        k = build_dedup_key(ev["date"], ev["summary"])
        if k not in merged:
            k = find_subject_match(ev["date"], ev["summary"]) or k
        merged.setdefault(k, {"dedupKey": k, "title": ev["summary"], "date": ev["date"], "endDate": ev.get("endDate"), "completed": False, "sources": [], "channels": []})
        merged[k]["sources"].append(f"calendar:{ev['account']}")

    kn_path = ROOT / "private-data/kidsnote/latest.json"
    kn_notices = []
    if kn_path.exists():
        kn_data = json.loads(kn_path.read_text(encoding="utf-8"))
        kn_notices = kn_data.get("notices", [])
        for kn in kn_notices:
            dt = norm_date(kn.get("eventDate") or kn.get("dueDate"))
            if not dt:
                continue
            raw_schedule_count += 1
            k = build_dedup_key(dt, kn["title"])
            if k not in merged:
                k = find_subject_match(dt, kn["title"]) or k
            merged.setdefault(k, {"dedupKey": k, "title": kn["title"], "date": dt, "endDate": None, "completed": bool(kn.get("completed")), "held": kn.get("status") == "canceled", "sources": [], "channels": []})
            if "kidsnote" not in merged[k]["sources"]:
                merged[k]["sources"].append("kidsnote")

    for c in campaigns:
        cat = classify_schedule_category(campaign_type=c["type"], channel=c["channel"], title=c["title"])
        c["categoryKey"] = cat["key"]
        c["categoryTag"] = cat["tag"]
        c["badge"] = cat["tag"]
        c["ownerAgent"] = cat["ownerAgent"]
        c["displayTitle"] = format_category_title(c["title"], cat["tag"])
        dt = c["dueDate"] or c["visitDate"]
        if not dt:
            continue
        raw_schedule_count += 1
        k = build_dedup_key(dt, c["title"])
        if k not in merged:
            k = find_subject_match(dt, c["title"]) or k
        merged.setdefault(k, {"dedupKey": k, "title": c["title"], "date": dt, "endDate": None, "completed": c["completed"], "held": bool(c.get("cancelled")), "sources": [], "channels": []})
        merged[k]["sources"].append(f"campaign:{c['type']}")
        if c.get("channel") and c["channel"] not in merged[k]["channels"]:
            merged[k]["channels"].append(c["channel"])
        merged[k]["completed"] = merged[k]["completed"] or c["completed"]
        merged[k]["held"] = merged[k].get("held", False) or bool(c.get("cancelled"))

    buckets = {b: 0 for b in ["due_today", "due_d1", "due_d3", "overdue", "this_week", "completed"]}
    by_category = {}
    unified_list = []
    for item in merged.values():
        ch_hint = item.get("channels", [""])[0] if item.get("channels") else ""
        cat = classify_schedule_category(sources=item["sources"], channel=ch_hint, title=item["title"])
        item["categoryKey"] = cat["key"]
        item["categoryTag"] = cat["tag"]
        item["badge"] = cat["tag"]
        item["ownerAgent"] = cat["ownerAgent"]
        item["displayTitle"] = format_category_title(item["title"], cat["tag"])
        b = classify_bucket(item["date"], item["completed"], base_date, item.get("endDate"))
        item["bucket"] = b
        if b:
            buckets[b] += 1
        if not item["completed"] and not item.get("held"):
            by_category[cat["key"]] = by_category.get(cat["key"], 0) + 1
        unified_list.append(item)

    general_kn_notices = [n for n in kn_notices if not norm_date(n.get("eventDate") or n.get("dueDate")) and n.get("status") != "canceled"]
    review_needed = [c for c in contents if c["status"] == "review_needed"]
    today_todos = [u for u in unified_list if u["bucket"] == "due_today" and not u["completed"]]
    imminent = [u for u in unified_list if not u["completed"] and u["bucket"] in ("overdue", "due_today", "due_d1", "due_d3")]

    ts = datetime.now(KST).strftime("%Y%m%d-%H%M%S")
    out_dir = ROOT / "private-data/daily-ops" / ts
    out_dir.mkdir(parents=True, exist_ok=True)
    snapshot = {
        "observedAt": datetime.now(KST).isoformat(),
        "baseDate": base_date,
        "sourceStatus": {
            "campaigns_7_types": "connected",
            "beauty_blog": "connected",
            "living_blog": "connected",
            "education_crm": "connected",
            "dawon_agency": "connected",
            "bridgeworks_agency": "unconfirmed",
            "google_calendar": "connected",
            "kidsnote": "connected" if kn_path.exists() else "unconfirmed",
        },
        "summary": {
            "campaignsByType": camp_counts,
            "contentsByChannel": cont_counts,
            "scheduleRawCount": raw_schedule_count,
            "scheduleDedupCount": len(unified_list),
            "scheduleDuplicatesRemoved": raw_schedule_count - len(unified_list),
            "scheduleBuckets": buckets,
            "scheduleByCategory": by_category,
            "ceoBriefing": {
                "todayTodos": len(today_todos),
                "imminentDeadlines": len(imminent),
                "reviewNeeded": len(review_needed),
                "kindergartenNotices": len(general_kn_notices),
            },
        },
        "campaigns": campaigns,
        "contents": contents,
        "kindergartenNotices": general_kn_notices,
        "unifiedSchedule": unified_list,
    }
    (out_dir / "daily-ops-snapshot.json").write_text(json.dumps(snapshot, ensure_ascii=False, indent=2), encoding="utf-8")
    # Print safe non-sensitive summary only
    print(json.dumps({"savedTo": str(out_dir.relative_to(ROOT)), "sourceStatus": snapshot["sourceStatus"], "summary": snapshot["summary"]}, ensure_ascii=False, indent=2))

if __name__ == "__main__":
    main()
