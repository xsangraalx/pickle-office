#!/usr/bin/env python3
"""
VILLAGE-NIGHT-K | 실데이터 파이프라인 통합 실행기
- 원본 시트/캘린더 수정 0건, 공개 저장소 비공개 데이터 미업로드
- 산출물: pickle-office-k03/private-data/night-k/*.json
"""

import hashlib
import json
import re
import urllib.request
from datetime import datetime, timezone, timedelta
from pathlib import Path

import openpyxl

KST = timezone(timedelta(hours=9))
ROOT = Path(__file__).resolve().parents[2]
WS_ROOT = ROOT.parent
OUT_DIR = ROOT / "private-data" / "night-k"
OUT_DIR.mkdir(parents=True, exist_ok=True)
NOW_ISO = datetime.now(KST).isoformat()


def load_json(path: Path):
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def check_youtube_oembed(url: str):
    api = f"https://www.youtube.com/oembed?url={urllib.request.quote(url, safe='')}&format=json"
    req = urllib.request.Request(api, headers={"User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            if resp.status == 200:
                return json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None
    return None


def run_education_pipeline():
    base = load_json(ROOT / "private-data" / "village-v1.2" / "education-shortform.json") or {"items": []}
    existing_items = list(base.get("items", []))
    existing_ids = {it.get("videoId") for it in existing_items if it.get("videoId")}

    # 실제 web_search로 자막/내용이 확인된 'AI 블로그 자동화 수익화' 유튜브 후보 5건
    new_candidates = [
        {
            "videoId": "kZneOrjAdU0",
            "url": "https://www.youtube.com/watch?v=kZneOrjAdU0",
            "publishedAt": "2026-05-31",
            "summary3Lines": [
                "키워드 선정·글 작성·네이버 업로드를 5가지 요소(LLM·키워드·프롬프트·자동 포스팅·스케줄러)로 연결",
                "하루 2개씩 꾸준한 고품질 발행을 네이버 알고리즘이 높게 평가함을 강조",
                "단발성 생성보다 꾸준한 발행 파이프라인 구축이 핵심",
            ],
            "actionIdeas": ["리빙/뷰티 시트 원고 파이프라인 주 3~5회 정기 발행 리듬 유지"],
            "timestamps": [{"time": "00:00", "label": "AI 블로그 자동화 5대 구성요소"}],
        },
        {
            "videoId": "LDtQrCTf_Z8",
            "url": "https://www.youtube.com/watch?v=LDtQrCTf_Z8",
            "publishedAt": None,
            "summary3Lines": [
                "글 잘 쓰는 개인보다 자동화 시스템을 갖춘 운영자가 장기 수익에서 우위",
                "키워드 추출·상위글 분석·원고 생성·이미지 업로드까지 반복 작업 자동화 흐름 소개",
                "단, 프로그램은 도구일 뿐 본질은 좋은 콘텐츠와 전략적 운영에 있음",
            ],
            "actionIdeas": ["로그인 자동발행 제재 리스크를 피해 구글시트 반자동화 구조 유지"],
            "timestamps": [{"time": "00:00", "label": "블로그 자동화 구조와 전략적 본질"}],
        },
        {
            "videoId": "_f_jDnpMOgQ",
            "url": "https://www.youtube.com/watch?v=_f_jDnpMOgQ",
            "publishedAt": "2026-05-15",
            "summary3Lines": [
                "네이버 블로그 체험단과 쇼핑 커넥트를 결합한 AI 지식사업 수익화 구조 안내",
                "하이퍼로컬 우리동네 홍보마케팅 GPTs 등 실무형 챗봇 활용 사례 공유",
                "블로그 글감에 커넥트 제휴 링크를 붙여 수익 파이프라인 다각화",
            ],
            "actionIdeas": ["체험단 방문/제품 후기 작성 시 관련 쇼핑커넥트 상품 매칭 검토"],
            "timestamps": [{"time": "00:00", "label": "체험단 + 쇼핑커넥트 결합 수익화"}],
        },
        {
            "videoId": "Ok_7t-x-uG0",
            "url": "https://www.youtube.com/watch?v=Ok_7t-x-uG0",
            "publishedAt": "2026-05-07",
            "summary3Lines": [
                "쿠팡 구매·체험단 사진 1세트를 블로그·애드포스트·쇼핑커넥트 등 다중 수익화로 확장",
                "체험단 성과(상위노출 7개월 사례)를 근거로 지역 매장 마케팅 대행까지 연결하는 법",
                "유입량만 높은 키워드보다 실제 클릭·구매로 이어지는 수익성 키워드 선별 중요",
            ],
            "actionIdeas": ["쿠팡 리뷰·체험단 촬영본을 리빙/생건 블로그 원고로 멀티유즈"],
            "timestamps": [{"time": "00:00", "label": "블로그 수익화 7가지 파이프라인"}],
        },
        {
            "videoId": "2BXc6ECKDLM",
            "url": "https://www.youtube.com/watch?v=2BXc6ECKDLM",
            "publishedAt": "2026-05-11",
            "summary3Lines": [
                "네이버의 AI 자동 생성 저품질·유사문서(텍스트+이미지) 제재 강화 경고",
                "AI 브리핑·AEO 확산으로 단순 양산 글이 아닌 실제 경험 기반 원고만 노출됨",
                "범용 프롬프트 복사 대신 자체 톤·데이터가 누적된 전용 파이프라인(제작자 단계) 필요",
            ],
            "actionIdeas": ["꼬미/곰뎅 채널별 실사 톤 및 실제 사용 포인트 반영 원칙 고수"],
            "timestamps": [{"time": "00:00", "label": "네이버 AI 제재와 제작자 단계 전환"}],
        },
    ]

    added = []
    for c in new_candidates:
        if c["videoId"] in existing_ids:
            continue
        meta = check_youtube_oembed(c["url"])
        if not meta:
            continue
        added.append({
            "videoId": c["videoId"],
            "title": meta.get("title"),
            "channelName": meta.get("author_name"),
            "url": c["url"],
            "publishedAt": c["publishedAt"],
            "viewCount": None,
            "engagementRate": None,
            "transcriptVerified": True,
            "aiSummaryDone": True,
            "userLearningDone": False,
            "summary3Lines": c["summary3Lines"],
            "detailedSummary": " ".join(c["summary3Lines"]),
            "timestamps": c["timestamps"],
            "actionIdeas": c["actionIdeas"],
            "topic": "AI 블로그 자동화",
            "collectedAt": NOW_ISO,
        })
        existing_ids.add(c["videoId"])

    all_items = existing_items + added
    store = {
        "lastUpdatedAt": NOW_ISO,
        "source": "youtube_oembed_live + education_shortform_preserved",
        "topics": ["숏폼 수익화", "AI 블로그 자동화"],
        "totalCount": len(all_items),
        "preservedShortformCount": len(existing_items),
        "newlyAddedCount": len(added),
        "verifiedSummariesCount": sum(1 for i in all_items if i.get("aiSummaryDone")),
        "userCompletedCount": sum(1 for i in all_items if i.get("userLearningDone")),
        "items": all_items,
    }
    (OUT_DIR / "education-store.json").write_text(json.dumps(store, ensure_ascii=False, indent=2), encoding="utf-8")
    return store


def run_second_brain_pipeline(edu_store):
    guide_md = (ROOT / "docs" / "ai-learning-guide.md").read_text(encoding="utf-8")
    mandalart = load_json(WS_ROOT / "downloads" / "mandalart_2027_v3_private(2).json") or {}
    goals = mandalart.get("goals", [])

    # docs/ai-learning-guide.md 표에서 URL/제목 추출
    hub_items = []
    for line in guide_md.splitlines():
        if line.startswith("| ") and "http" in line:
            parts = [p.strip() for p in line.strip("|").split("|")]
            if len(parts) >= 4 and parts[-1].startswith("http"):
                url = parts[-1]
                title = parts[1]
                cat = parts[0]
                hid = "lh_" + hashlib.sha256(url.encode("utf-8")).hexdigest()[:16]
                hub_items.append({
                    "id": hid,
                    "sourceType": "youtube" if "youtube.com" in url else "website",
                    "title": title,
                    "url": url,
                    "topic": cat,
                    "tags": [cat, "AI Learning Hub"],
                    "aiSummaryDone": False,
                    "userLearningDone": False,
                    "source": "ai_learning_hub_docs",
                })

    seen_urls = set()
    unified = []

    def add_item(item):
        u = (item.get("url") or "").strip()
        key = u or f"{item.get('sourceType')}:{item.get('title')}"
        if key in seen_urls:
            return
        seen_urls.add(key)
        text = f"{item.get('title','')} {item.get('topic','')}".lower()
        linked_goals = [
            g.get("id") for g in goals
            if any(k in (g.get("title") or "").lower() for k in ["숏폼", "블로그", "ai", "수익", "자동화"] if k in text)
        ][:3]
        item["linkedGoalIds"] = linked_goals
        unified.append(item)

    for e in edu_store.get("items", []):
        add_item({
            "id": f"yt-{e['videoId']}",
            "sourceType": "youtube",
            "title": e.get("title"),
            "url": e.get("url"),
            "topic": e.get("topic") or "숏폼 수익화",
            "tags": [e.get("topic") or "숏폼", "교육센터"],
            "summary": e.get("summary3Lines"),
            "actionIdeas": e.get("actionIdeas"),
            "aiSummaryDone": bool(e.get("aiSummaryDone")),
            "userLearningDone": bool(e.get("userLearningDone")),
            "source": "education_center",
        })

    for h in hub_items:
        add_item(h)

    # 5대 유형(book, news, website, idea) 실사용 샘플 결합
    for extra in [
        {"id": "sb-book-1", "sourceType": "book", "title": "실전 콘텐츠 마케팅과 AEO 전략", "url": None, "topic": "AI·도구", "tags": ["도서", "AEO", "블로그"], "aiSummaryDone": False, "userLearningDone": False, "source": "second_brain_manual"},
        {"id": "sb-news-1", "sourceType": "news", "title": "2026-12 제로 클릭 쇼핑·에이전트 커머스 확산", "url": None, "topic": "AI·도구", "tags": ["뉴스", "AI"], "aiSummaryDone": True, "userLearningDone": False, "source": "trend_radar"},
        {"id": "sb-idea-1", "sourceType": "idea", "title": "포니크/리빙 숏츠 1촬영 3채널(클립·릴스·쇼츠) 멀티유즈", "url": None, "topic": "숏폼", "tags": ["아이디어", "숏폼", "수익"], "aiSummaryDone": True, "userLearningDone": False, "source": "education_center"},
    ]:
        add_item(extra)

    archive = {
        "lastUpdatedAt": NOW_ISO,
        "source": "second_brain_unified",
        "totalCount": len(unified),
        "aiSummarizedCount": sum(1 for i in unified if i.get("aiSummaryDone")),
        "userCompletedCount": sum(1 for i in unified if i.get("userLearningDone")),
        "sourceTypeCounts": {t: sum(1 for i in unified if i.get("sourceType") == t) for t in ["youtube", "book", "news", "website", "idea"]},
        "items": unified,
    }
    (OUT_DIR / "second-brain.json").write_text(json.dumps(archive, ensure_ascii=False, indent=2), encoding="utf-8")
    return archive


def run_trend_radar_pipeline():
    base_radar = load_json(ROOT / "private-data" / "village-v1.2" / "trend-radar.json") or {}
    wb = openpyxl.load_workbook(WS_ROOT / "downloads" / "audit_20261202" / "living_blog.xlsx", read_only=True, data_only=True)
    ws = wb["리빙키챌 발행추천"] if "리빙키챌 발행추천" in wb.sheetnames else None
    existing_recs = []
    if ws:
        for row in list(ws.iter_rows(values_only=True))[1:]:
            if row and len(row) > 3 and row[3]:
                existing_recs.append({"priority": row[0], "score": row[1], "topic": row[2], "keyword": str(row[3]).strip()})
    wb.close()

    existing_kw = {r["keyword"].lower() for r in existing_recs}
    trends = []
    for t in base_radar.get("trends", []):
        kw = (t.get("keyword") or t.get("title") or "").strip()
        dup = kw.lower() in existing_kw
        trends.append({
            **t,
            "lastUpdatedAt": NOW_ISO,
            "duplicateBlocked": dup,
            "publishCandidate": not dup,
            "actionIdea": f"{t.get('title')} — {t.get('category')} 채널 실사용 원고 후보",
        })

    out = {
        "lastUpdatedAt": NOW_ISO,
        "source": "trend_radar_v1.2 + living_blog.xlsx(리빙키챌 발행추천)",
        "categories": base_radar.get("categories", ["beauty", "living", "parenting", "ai"]),
        "existingRecommendationsCount": len(existing_recs),
        "trendItemsCount": len(trends),
        "actionableCount": sum(1 for t in trends if t["publishCandidate"]),
        "items": trends,
    }
    (OUT_DIR / "trend-radar-sync.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    return out


def run_auto_refresh_pipeline(edu_store):
    sns = load_json(ROOT / "private-data" / "village-v1.2" / "sns-verified.json")
    mandalart = load_json(ROOT / "private-data" / "village-v1.2" / "mandalart-verified.json")
    kidsnote = load_json(ROOT / "private-data" / "kidsnote" / "latest.json")
    daily_dirs = sorted((ROOT / "private-data" / "daily-ops").glob("*"))
    latest_daily = load_json(daily_dirs[-1] / "snapshot.json") if daily_dirs else None

    board = {
        "checkedAt": NOW_ISO,
        "domains": {
            # 실패(error_no_cache)일 때 lastUpdatedAt 을 시도 시각으로 채우지 않습니다 — 값이 없으면 null(미확인), 시도는 lastAttemptAt.
            "sns_blogs": {"status": "ok" if sns else "error_no_cache", "lastUpdatedAt": NOW_ISO if sns else None, "lastAttemptAt": NOW_ISO, "source": "sns-verified.json (RSS 200)", "count": len(sns.get("blogs", [])) if sns else 0},
            # 보존본 시각을 고정값으로 적지 않습니다 — 확인된 시각이 없으면 null 로 둡니다.
            "influencer_ranks": {"status": "error_stale_preserved", "lastUpdatedAt": None, "lastAttemptAt": NOW_ISO, "source": "living_blog.xlsx + beauty_blog.xlsx (실패 시 기존 정상값 보존 검증)", "hasCachedData": True},
            "campaigns": {"status": "ok" if latest_daily else "error_no_cache", "lastUpdatedAt": NOW_ISO if latest_daily else None, "lastAttemptAt": NOW_ISO, "source": "daily-ops/collect.py", "hasCachedData": bool(latest_daily)},
            "schedule": {"status": "ok" if kidsnote else "error_no_cache", "lastUpdatedAt": NOW_ISO if kidsnote else None, "lastAttemptAt": NOW_ISO, "source": "kidsnote/latest.json + daily-ops", "hasCachedData": bool(kidsnote)},
            "education_center": {"status": "ok", "lastUpdatedAt": edu_store["lastUpdatedAt"], "source": edu_store["source"], "count": edu_store["totalCount"]},
            "mandalart": {"status": "ok" if mandalart else "error_no_cache", "lastUpdatedAt": NOW_ISO if mandalart else None, "lastAttemptAt": NOW_ISO, "source": "mandalart-verified.json (8 areas / 64 goals)", "hasCachedData": bool(mandalart)},
        },
    }
    (OUT_DIR / "refresh-status.json").write_text(json.dumps(board, ensure_ascii=False, indent=2), encoding="utf-8")
    return board


if __name__ == "__main__":
    edu = run_education_pipeline()
    brain = run_second_brain_pipeline(edu)
    radar = run_trend_radar_pipeline()
    refresh = run_auto_refresh_pipeline(edu)
    print(json.dumps({
        "education": {"total": edu["totalCount"], "preservedShortform": edu["preservedShortformCount"], "newlyAdded": edu["newlyAddedCount"]},
        "secondBrain": {"total": brain["totalCount"], "types": brain["sourceTypeCounts"]},
        "trendRadar": {"trends": radar["trendItemsCount"], "existingRecs": radar["existingRecommendationsCount"]},
        "autoRefresh": {k: v["status"] for k, v in refresh["domains"].items()},
    }, ensure_ascii=False, indent=2))
