# 📣 SNS 성과관리 — 27개 채널 현황판 (`#sns`)

`https://xsangraalx.github.io/pickle-office/#sns` 탭의 화면·데이터 계약입니다.
2026-11-28 최종 확정·정정된 **27개 채널 목록**을 플랫폼 그룹별로 보여 줍니다.

## 원칙

1. **공개 저장소에는 채널 데이터가 없다.** `index.html` 에는 화면 코드만 있고, 채널 이름·핸들·URL·수치는
   로그인한 허용 계정이 Firebase Realtime Database **`/officeData/sns/channel_board`** 에서만 읽습니다.
   (규칙 `.read` 가 최종 차단. `docs/rtdb-rules.json`)
2. **원본은 비공개 저장소** `xsangraalx/pickle-ops` 의 `office-data/data/sns-channels.json` 입니다.
   `build_data.py` 가 공개 지표(`data/metrics/public-feed.json`)·키챌(`data/metrics/keyword-challenge.json`)과
   합쳐 `data/sns-metrics.json` 을 만들고, `push_rtdb.py` 가 `/officeData` 로 올립니다.
3. **수치를 지어내지 않는다.** 자동 수집이 없는 채널은 숫자 대신 수집 상태만 표시합니다.
4. **플랫폼 사이 값을 합산하지 않는다.** 27개는 6개 그룹(네이버 블로그 8 · 네이버 기타 6 · 인스타그램 5 ·
   티스토리 2 · 페이스북 2 · 유튜브·틱톡·스레드 4)으로만 나누고, 합계는 “채널 수”로만 셉니다.

## 상태 배지 (수집 상태)

| 배지 | 뜻 | 판단 근거 |
| --- | --- | --- |
| `운영중` | 공개 RSS·공개 방문자수를 **자동 수집**해 실제 수치가 붙는 채널 | `public-feed.json` 에 해당 `feed_key` 있음 |
| `부분 연동` | 일부 지표만 자동 (예: 네이버 인플루언서 키챌 공개 페이지) | `keyword-challenge.json` 의 `kc_key` |
| `수동 관리` | 공개 API 가 없어 관리자 화면에서 손으로 확인 | 티스토리 통계, 클립 공개 영상 수 |
| `연동 대기` | 수집 대상에 아직 없는 채널 — RSS·방문자 수집 확장 또는 수동 확인부터 | `feed_key` 없음 |
| `공식 API 필요` | 플랫폼 공식 API 연결이 있어야 자동화 | Instagram Graph API · Facebook Page Insights · TikTok Display · Threads API · 스마트스토어 센터 API |

상단 요약 타일은 위 상태별 **채널 수**(2026-11-30 기준 `운영중 3 · 부분 연동 2 · 수동 관리 3 · 연동 대기 7 · 공식 API 필요 12`)이고,
플랫폼 필터 칩은 그룹 단위로 카드를 걸러 냅니다.

## `/officeData/sns` 스키마 (`channel_board`)

```json
{
  "channel_board": {
    "total": 27,
    "linked": 5,
    "source": "비공개 원본(회신 문서) — 예시 값",
    "updated_at": "2026-11-30T04:25:00+09:00",
    "as_of": { "feed": "2026-11-29T20:39:40+09:00", "keyword_challenge": "2026-11-29T20:39:53+09:00" },
    "by_status": [
      { "status": "운영중", "count": 3 },
      { "status": "부분 연동", "count": 2 },
      { "status": "수동 관리", "count": 3 },
      { "status": "연동 대기", "count": 7 },
      { "status": "공식 API 필요", "count": 12 }
    ],
    "groups": [
      {
        "id": "naver-blog", "label": "네이버 블로그", "short": "네이버 블로그", "count": 8,
        "channels": [
          {
            "id": "nb-beauty", "group": "naver-blog", "name": "뷰티",
            "handle": "…", "topic": "피부케어 · 바디케어 · 헤어 · 메이크업",
            "owner": "곰뎅", "owner_id": "gomdeng",
            "status": "운영중", "collect": "RSS · 공개 방문자수 자동 수집",
            "latest_post_at": "2026-11-29T00:00+09:00",
            "metrics": [
              { "k": "7일 발행", "v": "16편", "sub": "RSS" },
              { "k": "방문자", "v": "14,995명", "sub": "11.25~11.29" }
            ]
          }
        ]
      }
    ]
  }
}
```

- 그룹 `id` 6개: `naver-blog` · `naver-etc` · `instagram` · `tistory` · `facebook` · `video`.
- 채널 카드 필드: `name` · `handle` · `topic` · `owner`(+`owner_id`) · `status` · `collect` ·
  `metrics[]`(없으면 빈 배열 → 화면은 `수치 미연동 · <collect>`) · `note` · `need` · `owner_note` · `latest_post_at`.
- `feed_key` 가 있는 채널에는 04 카드용 상세 값이 함께 옵니다 — `index`(블스피 추정/실측·세부 지표),
  `visitors_7d`(주간 Visit 배열) · `visitors_total` · `visitor_window` · `visitors_avg_done` ·
  `publish_7d` · `publish_total`· `avatar` · `agent_id`. 화면은 이 값이 없으면 숫자를 만들지 않고
  `미동기화` · `–` 로 그립니다.
- `metrics[].sub` 는 기준(기간·조회 시각)이고, `직전값` 이면 자동 수집이 실패해 이전 값이 남아 있다는 뜻입니다.
- `sns.channels`(기존 04·05·06 이 쓰는 운영 채널 4건)와 `sns.keyword_challenge` 는 그대로 두고, 현황판은 `channel_board` 만 더합니다.

## 04 · 05 섹션 (2026-11-30 이동)

- `📣 SNS 현황` 탭은 위에서부터 **04 블로그별 블로그 지수 + 방문자수**(네이버 블로그 8개 카드) →
  **05 키워드 챌린지 · 키챌 레이더** → **27개 채널 현황판** 순서입니다. 비서현황 탭에서 두 섹션은 빠졌습니다.
- 04 카드는 `channel_board.groups[naver-blog].channels` 8건을 그대로 그립니다. 그룹 `id` 가 `naver-blog` 인
  그룹을 우선 찾고, 없으면 이름에 `블로그` 가 든 그룹을 씁니다. 실측이 없는 채널은 `미동기화`(지수·방문자)와
  세부 지표 `–` 로만 표시합니다.
- 27개 채널 현황판에서는 **네이버 블로그 그룹을 다시 그리지 않습니다**(04 카드와 중복). 플랫폼 필터 칩의
  `네이버 블로그` 를 누르면 04 카드로 스크롤합니다. 요약 타일의 27개·상태별 채널 수에는 그대로 포함됩니다.
- 두 섹션의 동기화 버튼과 `/syncState/04`·`/syncState/05` 상태 배너는 그대로 SNS 탭 안에서 동작합니다.

## 등록·확인 절차

```bash
cd repos/pickle-ops/office-data
# data/sns-channels.json 수정 (채널·상태·수집 방법)
python3 scripts/build_data.py            # -> data/sns-metrics.json 의 channel_board
python3 scripts/build_data.py --check    # 최신인지 검사
python3 scripts/push_rtdb.py             # RTDB /officeData/sns 반영 (weeklySchedule 보존)
```

- 새 채널이 자동 수집 대상이 되면 `sns-channels.json` 의 해당 채널에 `feed_key`(또는 `kc_key`)를 넣고
  `status` 를 `운영중`/`부분 연동` 으로 바꿉니다. 수집 스크립트에 그 채널을 추가하기 전에는 바꾸지 않습니다.
- 채널 ID·핸들·URL 은 **공개 저장소(`xsangraalx/pickle-office`) 커밋·지시방 글에 적지 않습니다.**
- 자동 수집이 실패하면 `build_data.py` 는 직전 값을 `직전값` 표시로 유지하고, 값이 없으면 상태만 남깁니다.
