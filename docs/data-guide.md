# 데이터 필드 안내

현황판은 JSON 두 개로 움직입니다. 모든 시각은 `Asia/Seoul` 기준이며,
`2026-11-29T01:30:00+09:00` 같은 ISO 8601 형식을 씁니다.

수정 후에는 반드시 `python3 scripts/embed_data.py` 를 실행하세요.

---

## 1. `data/office-state.json`

| 필드 | 설명 |
| --- | --- |
| `schema_version` | 데이터 형식 버전 |
| `generated_at` | 이 파일을 만든 시각 (화면 하단에 표시) |
| `timezone` | 표시 시간대 |
| `office` | 이름·한 줄 소개·데스크 수·데이터 출처 저장소 |
| `provenance.live` | 실제 확인된 값 목록 (하단 카드) |
| `provenance.sample` | 샘플 값 설명 (하단 카드) |
| `agents[]` | 캐릭터 4명 |
| `pending_members[]` | 아직 연결되지 않은 자리(뭉치) — 연결 예정 표시 |
| `routines[]` | 정기 루틴 3개 |
| `approvals` | 승인 대기함 |
| `radar` | 키챌·체험단 레이더 |
| `blockers[]` | 막힌 루틴 경고등 |
| `deadlines[]` | 체험단 마감 일정 |
| `manuscripts` | 자동화 원고 누적 |

### agents[]

```json
{
  "id": "porori",
  "name": "포로리",
  "animal": "다람쥐",
  "emoji": "🐿️",
  "accent": "green",
  "avatar": "assets/agents/porori.webp",
  "room": "데스크 03",
  "role": "서브 블로그 반자동화",
  "scope": "생활건강 원고·이미지 적재",
  "status": "작업 중",
  "status_tone": "work",
  "task": "원고 001~016 초안 완료 · 017번 키워드 중복 점검",
  "reports": ["...", "..."]
}
```

- `accent`: `red` | `sky` | `green` | `ai` — 카드·핀의 포인트 색을 정합니다.
- `avatar`: `assets/agents/` 아래 이미지 경로. 320×320 정사각형을 권장합니다.
- 캐릭터의 디오라마 위치는 `index.html` 의 `PINS` 객체에서 퍼센트로 지정합니다
  (`{ "porori": { "x": 25, "y": 61 } }`). 이미지를 바꾸면 이 값도 함께 맞춰 주세요.
- 방 영역(`ROOMS`)은 `x`·`y` 만 있으면 작은 라벨 핀으로, `w`·`h` 를 함께 주면 디오라마 위에
  넓은 점선 방 영역으로 그립니다. 뭉치 자리가 `w`/`h` 를 쓰는 예입니다.

### pending_members[]

```json
{
  "id": "mungchi",
  "name": "뭉치",
  "room": "뭉치",
  "seat": "뭉치 자리",
  "role": "연결 예정",
  "status": "연결 예정",
  "status_tone": "wait",
  "eta": "오전",
  "note": "오전에 Pickle 연결 예정 · 자리와 이름표만 먼저 잡아 둠",
  "sample": false
}
```

- 아직 연결되지 않은 자리입니다. 디오라마에는 점선 방 영역과 `연결 예정` 이름표,
  데스크 목록에는 점선 카드로 나타납니다.
- 실제로 연결되면 이 항목을 `agents[]` 로 옵기고 `PINS` 에 위치를 넣으세요.

### routines[]

```json
{
  "id": "r-0840", "time": "08:40", "name": "체험단 스캔", "owner": "곰뎅",
  "state": "ok", "state_text": "정상",
  "last_run": "08:41:05", "took": "2분 11초",
  "detail": "신규 후보 6건 수집 → 승인 대기 6건",
  "sample": false
}
```

- `state`: `ok`(초록) | `warn`(노랑) | `late`(빨강) | `fail`(빨강) | `wait`(회색)
- 화면은 현재 시각과 비교해 "다음 루틴"을 자동으로 강조합니다.

### approvals

```json
"approvals": {
  "sample": true,
  "counts": { "deadline_soon": 3, "publish_pending": 2, "check_needed": 5 },
  "items": [
    { "id": "a1", "kind": "마감 임박", "title": "수분 크림 리뷰 (레뷰)",
      "owner": "곰뎅", "due": "2026-11-29", "ask": "사진 6장 최종 선택 승인" }
  ]
}
```

- `kind`: `마감 임박` | `발행 대기` | `확인 필요` (그 밖의 값은 '확인 필요' 색으로 표시)
- `due`가 있으면 D-day가 자동 계산됩니다. 비워 두면 '상시'로 표시됩니다.

### radar

```json
"radar": {
  "departure": {
    "channel": "뷰티", "owner": "곰뎅",
    "label": "Top3 이탈 키워드", "window": "최근 7일", "sample": false,
    "items": [{ "topic": "생활건강", "keywords": 12, "delta": 3 }]
  },
  "living": {
    "channel": "리빙", "owner": "꼬미",
    "label": "리빙 키챌 순위", "window": "최근 7일", "sample": false,
    "linked": false,
    "note": "리빙 키챌 순위가 아직 연결되지 않았습니다",
    "items": []
  },
  "new_campaigns": {
    "channel": "리빙", "owner": "꼬미",
    "live": 0, "live_at": "2026-11-29T00:15:00+09:00",
    "live_source": "pickle-ops · campaigns/latest.json",
    "sample_candidates": 6,
    "by_platform": [{ "platform": "레뷰", "count": 3 }]
  }
}
```

- 채널별 레이더는 `owner` 로 담당자가 정해집니다 — `뷰티` 는 곰뎅, `리빙` 은 꼬미입니다.
  화면의 캐릭터 필터를 누르면 그 담당자 채널의 레이더만 보입니다.
- `items` 가 비어 있고 `linked: false` 면 수치가 아직 없다는 뜻으로 `note` 를 그대로 보여 줍니다.
- `departure.items` 최대 3개를 권장합니다(막대는 최댓값 기준 상대 폭).
- `new_campaigns.live` 는 `pickle-ops` 스캔 결과의 실제 건수이고, 담당은 `owner`(꼬미)입니다.

### blockers[]

```json
{ "routine": "레뷰 체험단 스캔", "type": "session", "label": "세션 만료",
  "since": "2026-11-26", "detail": "재로그인 대기", "action": "대표님 1회 재로그인",
  "owner": "곰뎅", "tone": "danger", "sample": true }
```

- `tone`: `danger` | `warn` | `info`
- `type: "policy"` 는 "설계상 차단"으로, 막힘 건수에서 제외됩니다.

### deadlines[]

```json
{ "campaign": "수분 크림 리뷰", "platform": "레뷰", "owner": "곰뎅",
  "due": "2026-11-29", "status": "마감 임박",
  "deliverable": "블로그 1편 · 사진 6장", "sample": true }
```

### manuscripts

```json
"manuscripts": {
  "total": 16, "published": 0, "sample": false,
  "series": [{ "name": "생활건강", "range": "001~016",
               "count": 16, "published": 0, "owner": "포로리", "sample": false }],
  "sample_series": [{ "name": "뷰티 (메인)", "count": 12, "published": 4, "owner": "곰뎅" }]
}
```

- `series.range` 의 시작 번호부터 `count` 개까지 번호 칩을 자동 생성합니다.

---

## 2. `data/sns-metrics.json`

### week

```json
"week": { "label": "최근 7일", "start": "2026-11-23", "end": "2026-11-29",
          "days": ["월","화","수","목","금","토","일"],
          "dates": ["11.23","11.24","11.25","11.26","11.27","11.28","11.29"] }
```

월요일 시작 기준입니다. 주가 바뀌면 `start`·`end`·`dates` 를 함께 옮기고
각 채널의 `publish_7d`·`visitors_7d` 배열도 7칸으로 맞춰 주세요.

### channels[]

```json
{
  "id": "health-main", "kind": "blog",
  "name": "생활건강", "handle": "비공개",
  "topic": "스포츠 테이핑 · 운동정보 · 생활건강 · 식단정보",
  "owner": "포로리", "agent_id": "porori", "accent": "green",
  "avatar": "assets/agents/porori.webp",
  "publish_7d": [0,0,0,0,0,0,0], "publish_total": 0, "publish_target": 3,
  "index": {
    "score": 71, "label": "최적1", "sample": false,
    "source": "블스피", "as_of": "2026-11-27",
    "disclaimer": "비공식 추정 서비스 값 — 네이버 공식 지표가 아닙니다.",
    "estimate": { "grade": "최적1", "level": 9, "score": 83.6, "percentile": "상위 13%" },
    "measured": { "grade": "최적1", "score": 71 },
    "metrics": [
      { "key": "정확매칭 색인", "value": 100 },
      { "key": "색인지연", "value": 100 },
      { "key": "체인", "value": 100 },
      { "key": "통합검색 노출", "value": 25 },
      { "key": "주제 일관성", "value": 20 }
    ]
  },
  "visitors_7d": [null,null,null,null,null,null,null], "visitors_total": null,
  "drafts": 16, "note": "원고 001~016 초안 완료 · 발행 0편", "sample": false
}
```

- `kind`: `blog` 는 7번(발행)과 9번(지수·방문자)에 모두, `clip` 은 7번에만 나옵니다.
- 배열 순서는 화면 순서와 무관합니다 — 7번(발행 수량)은 `index.html` 의 `WEEK_ORDER`(뷰티 > 리빙 > 생활건강 > 클립),
  9번(지수)은 `BLOG_ORDER` 순으로 정렬되니, 채널을 추가하면 그 목록에 id 를 넣어 주세요.
- `publish_7d`: 요일별 발행 개수. 모르는 값은 `null` → 표에 `–`로 표시됩니다.
- `index.score`: 0~100. `null` 이면 "미동기화"로 표시되고 막대가 점선이 됩니다.
- `index` 세부 필드 — 외부 블로그 지수 사이트(블스피) 값을 옮길 때 씁니다. 모두 선택 사항이며,
  없으면 그 줄이 그려지지 않습니다.
  - `source`·`as_of`: 출처 이름과 기준일. 화면에 `기준 2026-11-27 블스피(비공식)`으로 찍힙니다.
  - `estimate`: 사이트가 추정한 등급·점수. `{ grade, level, score, percentile }` — `percentile` 은
    `"상위 13%"` 같은 문자열 또는 `null`.
  - `measured`: 같은 날 실측(집계) 등급·점수. `{ grade, score }`.
  - `metrics`: 세부 지표 배열. `[{ key, value }]` 이고 `value` 는 0~100 또는 `null`(사이트가 값을
    주지 않은 항목 → 화면에 `–`). 권장 순서는 정확매칭 색인 · 색인지연 · 체인 · 통합검색 노출 · 주제 일관성.
  - `index.score`(막대·큰 숫자)는 **실측** 점수를 넣고, `label` 도 실측 등급을 씁니다. 추정값은
    `estimate` 에 두어 비교 줄에만 나타납니다. 블스피는 비공식 추정 서비스이므로
    `disclaimer` 와 섹션 하단 각주에 그 사실을 함께 적습니다.
- `visitors_7d`: 일별 방문자. `null` 이면 점선 막대로 표시됩니다.
- `sample: false` 인 채널은 표에서 연한 초록 배경으로 강조됩니다.

### keyword_challenge

```json
"keyword_challenge": {
  "label": "주제별 키워드 챌린지 참여 수량",
  "window": "이번 주 (11.23~11.29)", "sample": true,
  "total_joined": 21, "total_target": 36,
  "topics": [{ "topic": "생활건강", "joined": 8, "target": 12, "owner": "포로리" }]
}
```

---

## 샘플 값을 실데이터로 바꿀 때

1. 해당 블록의 `"sample": true` → `false` (또는 배열 항목이면 그 채널/항목만).
2. 화면 태그가 **샘플 → 실데이터**로 바뀌는지 확인합니다.
3. `generated_at` 을 갱신합니다.
4. `python3 scripts/embed_data.py` 실행 후 커밋합니다.
