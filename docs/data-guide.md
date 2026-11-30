# 데이터 필드 안내

현황판은 **담당자별 파트 JSON** 을 병합한 결과 두 파일로 움직입니다.
모든 시각은 `Asia/Seoul` 기준이며, `2026-11-29T01:30:00+09:00` 같은 ISO 8601 형식을 씁니다.

> **2026-11-29 이전**: 이 파일들은 공개 저장소 `pickle-office` 에 있었습니다(공개 URL로 누구나 열람).
> **지금**: 비공개 저장소 `xsangraalx/pickle-ops` 의 **`office-data/`** 에 있고, 화면은 Google 로그인(허용 계정) 후
> Firebase RTDB `/officeData` 에서만 읽습니다. 공개 저장소에는 데이터 파일이 없습니다.

```
office-data/data/parts/common.json          공통 값
office-data/data/parts/{gomdeng,kkoomi,porori,chati,mungchi}.json   담당자별 파트
office-data/data/metrics/public-feed.json   공개 지표 자동 수집 결과
        │  python3 office-data/scripts/build_data.py
        ▼
office-data/data/office-state.json          화면용 (자동 생성)
office-data/data/sns-metrics.json           화면용 (자동 생성)
        │  python3 office-data/scripts/push_rtdb.py
        ▼
Firebase RTDB /officeData                   화면은 로그인 후에만 읽음 (규칙: 허용 계정 3개)
```

**직접 고치는 파일은 `data/parts/` 안의 자기 파트 하나뿐입니다.**
`data/office-state.json` · `data/sns-metrics.json` 은 생성물이라 손으로 고쳐도 다음 병합에서 사라집니다.
`index.html` 에 데이터를 심는 단계(구 `embed_data.py`)는 없어졌습니다.

---

## 1. 파트 파일 (담당자별)

```json
{
  "part": "kkoomi",
  "name": "꼬미",
  "updated_at": "2026-11-29T04:45:00+09:00",
  "agent": { "…에이전트 카드…" },
  "provenance": ["이 사람이 확인한 실데이터 한 줄"],
  "routines": [{ "…루틴…" }],
  "approvals": [{ "…승인 대기 항목…" }],
  "deadlines": [{ "…마감 일정…" }],
  "blockers": [{ "…막힌 루틴…" }],
  "radar": { "living": { "…레이더…" }, "new_campaigns": { "…신규 체험단…" } },
  "manuscripts": [{ "…원고 시리즈…" }],
  "channels": [{ "…SNS 채널…" }],
  "keyword_challenge": [{ "topic": "리빙", "joined": 5, "target": 8, "owner": "꼬미", "sample": true }],
  "pending_members": []
}
```

| 필드 | 병합 결과에서 가는 곳 |
| --- | --- |
| `agent` | `office-state.json` 의 `agents[]` (순서는 `common.agent_order`) — `quota_status`·`quota_label` 도 함께 넘어갑니다 |
| `provenance[]` | `provenance.live[]` (공통 문구 다음, 담당자 순서대로 이어 붙임) |
| `routines[]` | `routines[]` — `time` 오름차순 정렬 |
| `approvals[]` | `approvals.items[]` — `마감 임박` → `발행 대기` → `확인 필요` → 마감일 순. `counts` 는 `kind` 로 자동 계산 |
| `deadlines[]` | `deadlines[]` — 마감일 오름차순 |
| `blockers[]` | `blockers[]` |
| `radar.*` | `radar` — 같은 키는 먼저 읽은 파트가 이김(`departure` → `living` → `new_campaigns`) |
| `manuscripts[]` | `manuscripts.series[]`, `total`·`published` 는 시리즈 합계로 자동 계산 |
| `channels[]` | `sns-metrics.json` 의 `channels[]` (순서는 `common.channel_order`) |
| `keyword_challenge[]` | `keyword_challenge.topics[]`, 합계 자동 계산 |
| `pending_members[]` | `pending_members[]` — `quota_status`·`quota_label` 도 함께 넘어갑니다 (2026-11-29 조직 개편 뒤로는 빈 배열 — 뭉치는 `parts/mungchi.json` 의 `agent`) |
| `updated_at` | `generated_at` 후보 (파트·공통·수집 결과 중 가장 최근 시각) |

### agent.title · agent.dept · agent.duty — 조직도 (2026-11-29 개편)

```json
"agent": {
  "id": "gomdeng", "name": "곰뎅", "…": "…",
  "title": "CEO",
  "dept": "경영총괄실",
  "duty": "전체 업무 총괄 및 내부 결재"
}
```

| 필드 | 화면 |
| --- | --- |
| `title` | 이름 옆 직책 배지 — `CEO` · `CMO` · `팀장` · `CSO` · `COO` |
| `dept` | 이름 아래 소속 부서 (조직현황 카드 · 상세 패널 · 디오라마 아래 설명) |
| `duty` | 이름 아래 핵심 담당 업무 한 줄 |

- 다섯 명 고정입니다: 곰뎅 `CEO`/경영총괄실 · 꼬미 `CMO`/콘텐츠마케팅부 · 포로리 `팀장`/콘텐츠사업부 ·
  채티 `CSO`/전략기획실 · 뭉치 `COO`/운영지원실. `room`(데스크 01~04) 표기는 더 쓰지 않습니다.
- `common.office.org_note` 에 **“최종 의사결정권과 사업 운영 승인 권한은 대표님(사용자)에게 있으며,
  직책은 AI 비서 내부 역할 구분 명칭입니다.”** 문구를 두고, 화면은 조직현황 카드 아래에 그대로 보여 줍니다.
- 직책은 표기입니다. 업무 분담·자동화 권한은 각 파트의 루틴·승인·마감·채널 데이터 그대로입니다.

### agent.quota_status · agent.quota_label — 잔여 사용량 배지 (선택)

피클 앱의 일일 사용량(%)은 스크립트로 읽어 올 수 없습니다. 그래서 한 피클이 사용량 소진으로
멈췄을 때는 **다른 피클이 그 담당자의 파트 JSON** 에 아래 두 값을 적어 줍니다.
두 필드를 비우면 `normal`(여유)로 채워집니다.

```json
"agent": {
  "id": "gomdeng", "name": "곰뎅", "…": "…",
  "quota_status": "exhausted",
  "quota_label": "소진 · 휴식"
}
```

| `quota_status` | 화면 (이름표 위 작은 배지) |
| --- | --- |
| `normal` (기본) | 은은한 세이지 점 + `여유` |
| `low` | 주황 점 + `얼마 안 남음` |
| `exhausted` | 눈에 띄는 주황·빨강 배지 + `소진 · 휴식` (점이 천천히 깜빡임) |

- `quota_label` 을 비우면 상태별 기본 문구를 씁니다. 직접 적으면 그 문구를 그대로 씁니다(예: `50% 남음`).
- 모르는 값은 `normal` 로 처리됩니다.
- `data/parts/mungchi.json`(뭉치 자리)에도 같은 두 필드를 씁니다.
- 배지는 이름표 위쪽에 작게 붙어 캐릭터 얼굴을 가리지 않습니다. `Pickle Office 조직현황` 카드와
  디오라마 아래 설명에도 같은 값이 칩으로 나옵니다.

### 새 항목을 넣을 때

- `id` 는 파트 안에서 겹치지 않게 붙입니다(`a1`, `a2`, `r-0830` 처럼).
- 승인 대기·마감·루틴에는 `owner` 를 반드시 넣습니다. 캐릭터 필터가 `owner` 로 거릅니다.
- 승인 버튼은 **실행이 아니라 전달 문구 복사**입니다. 화면에도 `문구 복사`로 표시되고, 복사한 문구를 담당 비서에게 붙여넣어야 진행됩니다.
- 마감 `due` 는 `YYYY-MM-DD`. 화면은 **마감일이 남은 일정을 5일 제한 없이 전부** 보여 주고(마감일 오름차순), **날짜가 지난 미완료 건은 '마감 초과'로 따로 남깁니다**(숨기지 않음).
- **이미 완료된 블로그 체험단 건은 03 대시보드 목록에 표시하지 않습니다.** 판정은 `completed: true` 또는 `status`/`stage`/`label` 의 완료 문구(`완료`, `완료 확인`, `포스팅 완료`, `발행 완료`, `등록 완료`, `제출 완료`, `마감`, `done`, `completed`)이고, `마감 임박`·`예정`·`미완료`는 완료가 아닙니다.
- 마감에는 `completed`(끝났으면 `true`)와 `deliverables[]` 를 넣으면 **발행 완료 / 플랫폼 제출 완료**를 따로 보여 줍니다.
- 루틴에는 `time`(`HH:MM`)·`last_run`(`MM-DD HH:MM`)을 꼭 적습니다. **예정 시각이 지나고 그날 실행 기록이 없으면 화면이 '오늘 회차 기록 없음'으로 표시**합니다(정상으로 두지 않음).
  - `cadence: "48h"` 는 2일 간격 작업이라 매일 판정에서 뺍니다.
  - 다른 루틴에 통합해 없어진 루틴은 지우지 말고 `retired: true` 로 남깁니다(화면에서 숨기고 안내만).
- 끝난 승인 항목은 파트에서 지웁니다.
- **체험단 등록 완료 판정은 시트 H열**: 「2026 블로그 운영 현황」의 `1. 제품`·`2. 방문` 시트에서 **H열(`1. 제품` = `보고`, `2. 방문` = `보고일`)에 날짜가 적혀 있으면 등록 완료**입니다(2026-11-29 대표님 지시).
  등록 완료 건은 `deadlines`·`approvals`에 넣지 않습니다(화면에 마감으로 표시하지 않음). H열이 빈 건만 마감 목록에 남기고 `note`에 시트 행과 보고 미기재 사실을 적습니다.
  03 동기화(`sync_worker.py`)는 파트에 남아 있는 `completed: true` 마감을 목록에서 빼고 `pickle-ops/campaigns/deadlines-archive.json`에 보관합니다.

### channels[] — 채널 하나

```json
{
  "id": "living-main", "kind": "blog",
  "name": "리빙", "handle": "비공개",
  "topic": "리빙 · 푸드 · 방문 체험단",
  "owner": "꼬미", "agent_id": "kkoomi", "accent": "sky",
  "avatar": "assets/agents/kkoomi.webp",
  "feed_key": "living",
  "publish_7d": [7,5,3,4,3,2,0], "publish_total": 24, "publish_target": 7,
  "index": { "score": 71, "label": "최적1", "sample": false },
  "visitors_7d": [null,null,null,null,null,null,null], "visitors_total": null,
  "drafts": 0,
  "note_base": "블스피 11-27 실측 최적1(71점)",
  "sample": false
}
```

- `feed_key`(`beauty` · `living` · `health`)를 적으면 `public-feed.json` 의 발행량·방문자가
  `publish_7d` · `publish_total` · `visitors_7d` · `visitors_total` 에 자동으로 덮입니다.
  `feed_key` 가 없는 채널(클립 등)은 파트에 적은 값을 그대로 씁니다.
- `note_base` 는 사람이 쓴 설명입니다. 병합할 때 자동 수집 수치가 앞에 붙어 `note` 가 됩니다.
- `handle` 은 공개 저장소 규칙상 `비공개` 로 둡니다. 실제 ID 는 Actions Secrets 에만 있습니다.
- `kind`: `blog` 는 06(발행)과 04(지수·방문자)에, `clip` 은 06(발행) 에만 나옵니다.
- 순서는 `index.html` 의 `WEEK_ORDER`·`BLOG_ORDER` 가 정합니다. 채널을 추가하면 그 목록에도
  id 를 넣어 주세요.

### index — 블로그 지수(블스피 등 비공식)

```json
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
}
```

- `score`·`label` 은 **실측** 값을 씁니다. 추정값은 `estimate` 에 두어 비교 줄에만 나타납니다.
- `metrics[].value` 는 0~100 또는 `null`(사이트가 값을 주지 않은 항목 → 화면에 `–`).
- `25`·`20` 처럼 낮은 항목은 그대로 두고, 섹션 하단 각주에 `비공식 추정` 문구를 유지합니다.

---

## 2. `data/parts/common.json`

| 필드 | 설명 |
| --- | --- |
| `schema_version` | 데이터 형식 버전 |
| `updated_at` | 공통 문구를 마지막으로 고친 시각 |
| `timezone` | 표시 시간대 |
| `office` | 이름·한 줄 소개·멤버 수·조직 안내 문구(`org_note`)·부서 목록·데이터 출처 저장소 |
| `agent_order` | `agents[]` 순서 |
| `channel_order` | `channels[]` 순서 (클립까지) |
| `feed_labels` | 자동 수집 결과 한 줄에 쓸 채널 이름 (`beauty`/`living`/`health`) |
| `provenance` | 모두에게 해당하는 실데이터 문구 — **2026-11-29 대표님 지시로 화면에서는 숨겼습니다**(데이터는 그대로 전달) |
| `provenance_sample` | 샘플 값 설명 (하단 카드 — 같이 숨김) |
| `week` | 주간 창 — 수집 결과의 `week` 가 있으면 그쪽이 우선 |
| `keyword_challenge` | 주제별 키챌 제목·기간, `extra_topics`(담당 없는 주제) |
| `approvals_sample` | 승인함 샘플 여부 |
| `blockers` | 공통 경고등 |
| `pending_members` | 비어 있음 (2026-11-29 조직 개편 — 뭉치는 `parts/mungchi.json` 의 `agent`) |
| `links` | 화면의 **오류 항목 바로가기**가 쓰는 개인 시트 목록 (아래) |

### `links.sheets` — 오류 항목의 시트 딥링크 (2026-11-30)

```json
"links": { "sheets": {
  "living": { "label": "리빙 블로그 자동화", "id": "<시트ID>",
              "tabs": [{ "name": "콘텐츠관리", "gid": 0 }, { "name": "운영 검수", "gid": 2000111801 }] },
  "beauty": { "label": "뷰티 블로그 자동화", "id": "<시트ID>", "tabs": [{ "name": "콘텐츠관리", "gid": 0 }] },
  "health": { "label": "5. 생건_tatu1545 운영시트", "id": "<시트ID>", "tabs": [] }
} }
```

- `tabs` 값은 그 탭의 **gid**(주소의 `#gid=`)입니다. 두 자동화 시트의 `콘텐츠관리` 처럼 gid 가 **0** 인 탭은
  `0` 으로 적습니다(그 문서에서는 그 탭이 0번입니다).
- **탭은 목록(`[{name, gid}]`)으로 적습니다** — RTDB 키에는 `.` 을 쓸 수 없어 `1. 제품` 같은 탭 이름을 키로 둘 수 없습니다.
- 화면은 오류 문장에 탭 이름(+바로 뒤 셀 주소 `AG7` 같은 것)이 보이면
  `https://docs.google.com/spreadsheets/d/<id>/edit?gid=<gid>#gid=<gid>&range=<셀>` 을 만들어 새 탭으로 엽니다.
  담당자별 기본 시트는 `kkoomi→living`, `gomdeng→beauty`, `porori→health` 입니다.
- gid 가 **0** 인 탭은 Google Sheets 가 주소의 `range` 를 무시합니다 — 탭은 그대로 열리지만 셀까지는 잡히지 않습니다
  (2026-11-30 실제 확인). 그런 탭은 탭 단위 이동으로 동작합니다.
- 이 노드는 **로그인한 허용 계정에만** 내려가는 `/officeData/office/links` 에만 싣습니다(공개 저장소·GitHub Pages 금지).
  시트 ID·gid 를 바꿔야 할 때는 여기만 고치고 `scripts/build_data.py` → `scripts/push_rtdb.py` 를 돌립니다.

---

## 3. `data/metrics/public-feed.json` — 자동 수집 결과

`scripts/fetch_public_metrics.py` 가 씁니다. **사람이 고치지 않습니다.**

```json
{
  "fetched_at": "2026-11-29T04:34:04+09:00",
  "source": "네이버 블로그 공개 RSS · 공개 방문자수(비로그인 조회)",
  "week": { "start": "2026-11-23", "end": "2026-11-29", "dates": ["11.23", "…"] },
  "channels": {
    "living": {
      "ok": true,
      "publish_7d": [7,5,3,4,3,2,0], "publish_total": 24,
      "latest_post_at": "2026-11-28T05:30+09:00",
      "visitors_7d": [null,null,3643,4182,3746,3727,549], "visitors_total": 15847,
      "visitor_window": "11.25~11.29", "visitor_days": 5, "visitors_ok": true
    },
    "health": { "ok": true, "visitors_ok": false,
                "visitors_note": "방문자수 비공개(공개 API 미제공)" }
  }
}
```

- 키는 **채널 키**만 씁니다. 블로그 ID 는 저장소 어디에도 남지 않습니다(환경변수로만 입력).
- 수집이 실패한 채널은 직전 값을 유지하고 `stale_publish` / `stale_visitors` 를 붙입니다.
  화면에는 `(직전값)` 으로 표시됩니다.
- 주는 월요일 시작입니다. `week` 가 바뀌면 각 채널 배열도 새 주 기준으로 다시 채워집니다.

### 실행

```bash
BLOG_ID_BEAUTY=... BLOG_ID_LIVING=... BLOG_ID_HEALTH=... \
  python3 scripts/fetch_public_metrics.py      # -> data/metrics/public-feed.json
python3 scripts/build_data.py                  # -> data/office-state.json, data/sns-metrics.json
python3 scripts/embed_data.py                  # -> index.html 임베드 사본
python3 scripts/build_data.py --check          # 생성 파일이 최신인지 검사(다르면 종료코드 1)
```

GitHub Actions(`.github/workflows/update-metrics.yml`)가 KST 06:00 · 12:00 · 18:00 · 23:50 에
같은 순서를 자동으로 돌립니다. 파트 JSON 만 푸시하면 `sync-data.yml` 이 병합·임베드만 다시 합니다.

---

## 4. 병합 결과 — `data/office-state.json`

| 필드 | 설명 |
| --- | --- |
| `generated_at` | 파트·공통·수집 결과 중 가장 최근 시각 (화면 하단) |
| `provenance.live` | 자동 수집 한 줄 + 공통 문구 + 담당자별 문구 |
| `agents[]` | 캐릭터 카드 |
| `pending_members[]` | 예전 백업 자리(뭉치). 2026-11-29 이후 빈 배열 — 뭉치는 `agents[]` 의 `COO` |
| `routines[]` | 정기 루틴 — `state`: `ok`(초록) · `warn`(노랑) · `late`/`fail`(빨강) · `wait`(회색). 화면은 `time`·`last_run` 으로 **오늘 회차 미기록**을 다시 계산합니다 |
| `approvals` | `counts` 자동 계산 + `items` |
| `radar` | `departure`(뷰티 Top3 이탈) · `living`(리빙 키챌 순위) · `new_campaigns`(48시간 신규) |
| `blockers[]` | 막힌 루틴 경고등 — `tone`: `danger` · `warn` · `info`, `type: "policy"` 는 막힘 건수에서 제외 |
| `deadlines[]` | 체험단 마감 — **마감일이 남은 일정 전부** + **지난 미완료는 `마감 초과`** · **완료 건은 표시하지 않음** |
| `manuscripts` | 자동화 원고 — `topics[]`(주제별 `ready` 보유 · `published` 발행완료 · `hold` 보류 · `need` 주당 필요량) 로 표를 그리고 상태(생성 필요/부족/충분)는 화면이 계산 |

### approvals.items[]

```json
{ "id": "a1", "kind": "마감 임박", "title": "아**셀 1차 (레뷰)",
  "owner": "곰뎅", "due": "2026-11-29", "ask": "원고 등록 마감 — 발행 완료 여부 확인" }
```

- `kind`: `마감 임박` | `발행 대기` | `확인 필요` (그 밖의 값은 '확인 필요' 색)
- `due` 가 있으면 D-day 자동 계산, 비우면 '상시'.

### deadlines[] — 마감 일정 (발행 / 플랫폼 제출 구분)

```json
{ "campaign": "천*재", "platform": "브랜드커넥트", "owner": "꼬미",
  "due": "2026-11-29", "status": "클립 미업로드", "deliverable": "블로그 1편 + 네이버 클립 1건",
  "completed": false,
  "deliverables": [
    { "name": "블로그 후기", "publish": "발행 완료", "submit": "제출 완료", "note": "11-24 00:00 발행" },
    { "name": "네이버 클립", "publish": "미발행", "submit": "미제출", "note": "11-24~29 업로드 0건" }
  ] }
```

- `deliverables[]`: 산출물별로 **발행**(`publish`)과 **체험단 플랫폼 제출**(`submit`)을 따로 적습니다.
  값은 `발행 완료` · `미발행` · `제출 완료` · `미제출` · `확인 불가` — 화면은 `미*`/`확인 불가` 를 색으로 구분합니다.
- `completed: true` 면 지난 날짜여도 '마감 초과'에 넣지 않고 완료로 봅니다.
- `deliverables` 가 없는 옛 항목은 `status` 문구만 보여 줍니다(곰뎅 파트처럼 옛 형식이 남아 있어도 화면은 깨지지 않음).

### radar

```json
"radar": {
  "departure": { "channel": "뷰티", "owner": "곰뎅", "label": "Top3 이탈 키워드",
                 "window": "11-27 03:01 회차", "sample": false,
                 "items": [{ "topic": "바리깡추천 3→9위", "keywords": 6, "delta": -6 }] },
  "living": { "channel": "리빙", "owner": "꼬미", "linked": true, "items": [] },
  "new_campaigns": { "channel": "리빙", "owner": "꼬미", "live": 0,
                     "live_at": "2026-11-29T00:15:00+09:00",
                     "live_source": "pickle-ops · campaigns/latest.json",
                     "by_platform": [{ "platform": "레뷰", "count": 3 }] }
}
```

- 레이더 담당은 `owner` 로 정해집니다 — 뷰티는 곰뎅, 리빙은 꼬미.
- `items` 가 비고 `linked: false` 면 `note` 를 그대로 보여 줍니다.
- `new_campaigns.live` 는 `pickle-ops` 스캔 결과의 실제 건수입니다.

---

## 5. 병합 결과 — `data/sns-metrics.json`

| 필드 | 설명 |
| --- | --- |
| `week` | 주간 창 (수집 결과가 있으면 그 값) |
| `channels[]` | 채널 + 발행량·지수·방문자·`note` |
| `keyword_challenge` | `topics[]` · `total_joined` · `total_target` · `states[]` · `missing` 자동 계산 |

- `publish_7d`: 요일별 발행 개수. 모르는 값은 `null` → 표에 `–`.
- `visitors_7d`: 일별 방문자. `null` 이면 점선 막대.
- `visitors_avg_done`: **전일까지 확정된 날만** 더해 나눈 일평균(오늘은 집계 중이라 제외). 화면도 `visitors_7d` 와 `week.start` 로 같은 값을 다시 계산합니다.
- `visitor_done_days`: 그 일평균에 들어간 일수.
- `index.score` 가 `null` 이면 "미동기화"로 표시되고 막대가 점선이 됩니다.
- `sample: false` 인 채널은 표에서 연한 초록 배경으로 강조됩니다.

### keyword_challenge — 실데이터·미수집 구분

```json
{ "topic": "리빙", "joined": null, "target": null, "owner": "꼬미",
  "state": "미수집", "sample": false, "note": "누적 839개(11-26 마지막 수집)" }
```

- `state`: `실데이터` · `미수집` · `조회 실패` · `샘플`. 없으면 `sample` 값으로 추론합니다.
- `joined`/`target` 이 `null` 이면 화면은 **0 이 아니라 `—`** 로 그리고 `미수집` 딱지를 붙입니다.
- 주제가 섞여 있으면 합계 옆에 `미수집 N개 주제` 가 따라붙습니다. **0건과 미수집을 섞지 않습니다.**

---

## 6. 공개 저장소 마스킹 규칙

이 저장소는 공개입니다. 값을 적을 때:

| 대상 | 쓰는 법 |
| --- | --- |
| 블로그 ID·핸들 | `handle` 은 `비공개`. 실제 ID 는 Actions Secrets 에만 |
| 개인 시트 ID·탭 gid | 공개 저장소 금지 — 로그인한 허용 계정에만 내려가는 `/officeData/office/links` 에만 (`links.sheets`) |
| 실제 업체·캠페인명 | 가운데를 `*` 로 — `아**셀 1차`, `천*재`, `다*`, `통****상` |
| 금액·정산 | 쓰지 않음 |
| 가족·건강·인증·고객 정보 | 쓰지 않음 |

마스킹은 화면·문서·예시·커밋 메시지 모두에 똑같이 적용합니다.

---

## 7. AI Learning Hub — 별도 저장소 `/learningHub`

학습 항목은 이 현황판 데이터(`/officeData`)에 섞지 않고 **Firebase RTDB `/learningHub`** 에 따로 둡니다.
원본은 노션 `AI Learning Hub` DB 이고, 화면은 승인 계정에서만 읽습니다. 스키마·URL 중복 방지·공통 등록 규칙은
`docs/learning-hub.md` 에 있습니다. 공개 저장소에는 학습 데이터도 개인 메모도 두지 않습니다.

## 8. RTDB `/officeData/weeklySchedule` — 이번 주 일정 스트립

구글 캘린더(오늘 포함 7일, 모든 캘린더) 일정을 화면의 `📅 이번 주 일정` 카드가 읽는 노드입니다.
**개인·가족 일정 원문이 들어가므로 공개 저장소·GitHub Pages 에는 절대 두지 않고**, 로그인한 허용 계정에만
읽히는 RTDB 한 곳에만 저장합니다(화면은 `/officeData.json` 을 인증 토큰으로 한 번에 받습니다).

```json
{
  "v": 1,
  "source": "google_calendar",
  "timezone": "Asia/Seoul",
  "window": { "start": "2026-11-29", "end": "2026-12-05", "days": 7 },
  "days": [
    { "date": "2026-11-30", "dow": "월", "events": [
      { "id": "…", "summary": "[공구 준비] 케어셀라 공구 원고·촬영컷 점검 (12/1 00:00 오픈)",
        "short": "케어셀라 공구 원고·촬영컷 점검", "time": "10:00", "allDay": false },
      { "id": "…", "summary": "등원 복장: 원복", "short": "등원 복장: 원복", "time": "", "allDay": true }
    ] }
  ],
  "eventCount": 7,
  "generatedAt": "2026-11-29T21:59:01+09:00"
}
```

- `days` 는 창 안의 7일을 모두 담고(일정 없는 날은 `events: []`), `events[]` 는 시작 시각 오름차순입니다.
- `summary` 는 캘린더 원문(툴팁), `short` 는 화면 칩용으로 줄인 이름입니다. `time` 은 종일 일정이면 빈 문자열입니다.
- `03` 체험단 마감 `리뷰 마감 N건` 은 일정 데이터가 아니라 `/officeData.office.deadlines` 에서 그 날짜·미완료 건으로
  화면이 계산합니다.
- `push_rtdb.py` 가 `/officeData` 를 통째로 PUT 하므로, 일정 갱신은 그 업로드 **뒤에** PATCH 로 다시 채웁니다
  (지수연 님 워크스페이스의 동기화 워커가 `weekly_schedule.py` 로 처리). 캘린더 읽기가 실패하면 직전 값을 지우지
  않고 그대로 둡니다.
