#!/usr/bin/env python3
"""네이버 블로그 '공개' 지표(최근 7일 발행량 · 최근 5일 방문자수)를 로그인 없이 수집합니다.

  - 발행량  : https://rss.blog.naver.com/{blog_id}.xml        (공개 RSS)
  - 방문자수: https://blog.naver.com/NVisitorgp4Ajax.nhn?blogId={blog_id}

이 저장소는 공개입니다. 그래서 블로그 ID 는 **이 파일에도, 워크플로우에도, 커밋에도**
적지 않습니다. 오직 환경변수로만 받습니다.

    BLOG_ID_BEAUTY   뷰티(메인) 블로그 ID
    BLOG_ID_LIVING   리빙 블로그 ID
    BLOG_ID_HEALTH   생활건강 블로그 ID

로컬에서 한 번 돌릴 때:

    BLOG_ID_BEAUTY=... BLOG_ID_LIVING=... BLOG_ID_HEALTH=... \
      python3 scripts/fetch_public_metrics.py

결과는 `data/metrics/public-feed.json` 에 채널 키(beauty/living/health)로만 남습니다.
수집에 실패한 채널은 직전 값을 그대로 두고 `ok: false` 로 표시합니다(대시보드가 비지 않도록).
"""
from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FEED_PATH = ROOT / "data" / "metrics" / "public-feed.json"
KST = timezone(timedelta(hours=9))

# 채널 키 -> (표시 이름, 환경변수 이름)
CHANNELS = {
    "beauty": ("뷰티", "BLOG_ID_BEAUTY"),
    "living": ("리빙", "BLOG_ID_LIVING"),
    "health": ("생활건강", "BLOG_ID_HEALTH"),
}
UA = "Mozilla/5.0 (compatible; pickle-office-metrics/1.0)"

DAY_NAMES = ["월", "화", "수", "목", "금", "토", "일"]


def now_kst() -> datetime:
    return datetime.now(KST)


def week_of(today: date) -> dict:
    """월요일 시작 주간 창(월~일)."""
    start = today - timedelta(days=today.weekday())
    end = start + timedelta(days=6)
    return {
        "label": "최근 7일",
        "start": start.isoformat(),
        "end": end.isoformat(),
        "days": DAY_NAMES,
        "dates": [
            "%d.%02d" % ((start + timedelta(days=i)).month, (start + timedelta(days=i)).day)
            for i in range(7)
        ],
        "note": "주간 집계는 월요일 시작 기준입니다.",
    }


def http_get(url: str, timeout: int = 25) -> tuple[int, bytes]:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as e:  # 204 등
        return e.code, b""
    except (urllib.error.URLError, TimeoutError, OSError):
        return 0, b""


def clean_err(msg: str, blog_id: str) -> str:
    """로그·파일에 블로그 ID 가 남지 않도록 지웁니다."""
    if not blog_id:
        return msg
    return msg.replace(blog_id, "<blog_id>").strip()


def fetch_publish(blog_id: str, week: dict) -> tuple[dict, str | None]:
    """공개 RSS 로 주간 일별 발행 편수를 셉니다."""
    status, body = http_get("https://rss.blog.naver.com/%s.xml" % blog_id)
    if status != 200 or not body:
        return {}, "RSS 응답 없음(HTTP %s)" % (status or "-")
    text = body.decode("utf-8", "replace")
    items = re.findall(r"<item>(.*?)</item>", text, re.S)
    if not items:
        return {}, "RSS 항목 0건"

    counts = [0] * 7
    start = date.fromisoformat(week["start"])
    end = date.fromisoformat(week["end"])
    latest = None
    for item in items:
        m = re.search(r"<pubDate>([^<]+)</pubDate>", item)
        if not m:
            continue
        try:
            dt = parsedate_to_datetime(m.group(1).strip())
        except (TypeError, ValueError):
            continue
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=KST)
        d = dt.astimezone(KST).date()
        if latest is None or d > latest[0]:
            latest = (d, dt.astimezone(KST))
        if start <= d <= end:
            counts[d.weekday()] += 1
    out = {
        "publish_7d": counts,
        "publish_total": sum(counts),
        "rss_items": len(items),
    }
    if latest:
        out["latest_post_at"] = latest[1].isoformat(timespec="minutes")
    return out, None


def fetch_visitors(blog_id: str, week: dict) -> tuple[dict, str | None]:
    """공개 방문자수 XML(최근 5일)을 읽어 주간 배열에 채웁니다."""
    status, body = http_get("https://blog.naver.com/NVisitorgp4Ajax.nhn?blogId=%s" % blog_id)
    if status == 204 or (status == 200 and not body.strip()):
        return {}, "방문자수 비공개(공개 API 미제공)"
    if status != 200:
        return {}, "방문자수 응답 없음(HTTP %s)" % (status or "-")
    text = body.decode("utf-8", "replace")
    pairs = re.findall(r'<visitorcnt\s+id="(\d{8})"\s+cnt="(\d+)"', text)
    if not pairs:
        return {}, "방문자수 형식 해석 실패"

    by_day = {}
    for ymd, cnt in pairs:
        d = date(int(ymd[0:4]), int(ymd[4:6]), int(ymd[6:8]))
        by_day[d] = int(cnt)

    start = date.fromisoformat(week["start"])
    arr = []
    for i in range(7):
        d = start + timedelta(days=i)
        arr.append(by_day.get(d))
    filled = [v for v in arr if v is not None]
    today = now_kst().date()
    labels = [
        "%d.%02d" % ((start + timedelta(days=i)).month, (start + timedelta(days=i)).day)
        for i in range(7)
        if arr[i] is not None
    ]
    window = ""
    window_days = [d for i, d in enumerate(start + timedelta(days=i) for i in range(7)) if arr[i] is not None]
    if window_days:
        window = "%d.%02d~%d.%02d" % (
            window_days[0].month, window_days[0].day,
            window_days[-1].month, window_days[-1].day,
        )
    return {
        "visitors_7d": arr,
        "visitors_total": sum(filled) if filled else None,
        "visitor_days": len(filled),
        "visitor_window": window,
        "visitor_through_today": bool(arr[today.weekday()] is not None) if today.weekday() < 7 else False,
        # 일평균은 오늘(집계 중)을 빼고 전일까지 확정된 날만으로 계산합니다.
        "visitors_avg_done": (
            round(sum(v for i, v in enumerate(arr) if v is not None and start + timedelta(days=i) < today)
                  / max(1, len([v for i, v in enumerate(arr) if v is not None and start + timedelta(days=i) < today])))
            if any(v is not None and start + timedelta(days=i) < today for i, v in enumerate(arr)) else None
        ),
        "visitor_done_days": len([v for i, v in enumerate(arr) if v is not None and start + timedelta(days=i) < today]),
    }, None


def main() -> int:
    today = now_kst()
    week = week_of(today.date())

    previous = {}
    if FEED_PATH.exists():
        try:
            previous = json.loads(FEED_PATH.read_text(encoding="utf-8")).get("channels", {})
        except (ValueError, OSError):
            previous = {}

    channels: dict[str, dict] = {}
    any_ok = False
    for key, (label, env_name) in CHANNELS.items():
        blog_id = os.environ.get(env_name, "").strip()
        prev = previous.get(key, {})
        entry: dict = {"label": label}
        if not blog_id:
            entry.update(prev)
            entry.update({"ok": False, "note": "환경변수 %s 미설정" % env_name})
            channels[key] = entry
            print("%-8s skip: %s 미설정" % (key, env_name))
            continue

        publish, perr = fetch_publish(blog_id, week)
        time.sleep(0.6)
        visitors, verr = fetch_visitors(blog_id, week)

        ok = not perr
        entry.update({"ok": ok})
        if publish:
            entry.update(publish)
        elif prev:
            for k in ("publish_7d", "publish_total", "latest_post_at"):
                if k in prev:
                    entry[k] = prev[k]
            entry["stale_publish"] = True
        if perr:
            entry["publish_error"] = clean_err(perr, blog_id)
        if visitors:
            entry.update(visitors)
        else:
            if prev.get("visitors_total") is not None:
                entry["visitors_7d"] = prev.get("visitors_7d")
                entry["visitors_total"] = prev.get("visitors_total")
                entry["visitor_window"] = prev.get("visitor_window")
                entry["visitor_days"] = prev.get("visitor_days")
                entry["visitors_avg_done"] = prev.get("visitors_avg_done")
                entry["visitor_done_days"] = prev.get("visitor_done_days")
                entry["stale_visitors"] = True
            else:
                entry["visitors_7d"] = [None] * 7
                entry["visitors_total"] = None
                entry["visitor_days"] = 0
            entry["visitors_ok"] = False
            entry["visitors_note"] = clean_err(verr or "방문자수 수집 실패", blog_id)
        if visitors:
            entry["visitors_ok"] = True

        any_ok = any_ok or ok
        channels[key] = entry
        print(
            "%-8s RSS 7일 %2d편 · 방문자 %s"
            % (
                key,
                entry.get("publish_total", 0),
                ("%d명(%s)" % (entry["visitors_total"], entry.get("visitor_window", "")))
                if entry.get("visitors_total") is not None
                else "수집 불가",
            )
        )

    feed = {
        "schema_version": "1.0.0",
        "fetched_at": today.isoformat(timespec="seconds"),
        "timezone": "Asia/Seoul",
        "source": "네이버 블로그 공개 RSS · 공개 방문자수(비로그인 조회)",
        "week": week,
        "channels": channels,
    }

    # 값이 하나도 안 바뀌었으면 fetched_at 도 그대로 둔다 — 커밋이 쌓이지 않도록.
    if previous and previous == channels:
        try:
            old = json.loads(FEED_PATH.read_text(encoding="utf-8"))
            if old.get("week") == week:
                feed["fetched_at"] = old.get("fetched_at", feed["fetched_at"])
        except (ValueError, OSError):
            pass
    FEED_PATH.parent.mkdir(parents=True, exist_ok=True)
    FEED_PATH.write_text(json.dumps(feed, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("wrote", FEED_PATH.relative_to(ROOT))
    return 0 if any_ok else 1


if __name__ == "__main__":
    sys.exit(main())
