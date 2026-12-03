# /private 최소권한 규칙 변경 승인 요청서 (2026-12-03)

> 상태: **제안(PROPOSAL) — 라이브 규칙은 변경하지 않았습니다.**
> 실행은 대표님 승인 후 단일 담당자(포로리)가 한 번만 합니다.
> 이 문서는 공개 저장소에 두므로 UID·이메일 원문은 적지 않습니다(`<OWNER_UID>` 자리표시자).

## 1. 현재 라이브 (2026-12-03 02:4x 실측 · 서비스 계정 `GET /.settings/rules.json`)

```json
"private": {
  ".read": false,
  ".write": false,
  "mandalart": { ".read": false, ".write": false },
  "metrics":   { ".read": false, ".write": false },
  "meta":      { ".read": false, ".write": false }
}
```

데이터는 있으나 규칙이 전부 닫혀 있습니다(키·크기만 확인, 값 미열람):

| 경로 | 크기 | 키 수 |
| --- | --- | --- |
| `/private/mandalart` | 59,171 B | 15 |
| `/private/dailyOps` | 18,059 B | 11 |
| `/private/metrics` · `/private/meta` · `/private/health` · `/private/saju` | 없음(null) | — |

## 2. 브라우저가 실제로 쓰는 경로 (코드 전수 확인)

- 읽기: `js/village-final.src.js` `PRIVATE_PATHS = { mandalart: '/private/mandalart', dailyOps: '/private/dailyOps' }` → ID Token으로 `GET`, 메모리 캐시(UID|경로).
- 쓰기: **0건**. 브라우저가 쓰는 곳은 `/messages`(POST·PATCH)와 `/meta`(PATCH)뿐입니다(`modules/p1/*` 포함 전수 grep).
- 동기화는 서비스 계정(규칙 우회)이 하므로 화면에 쓰기 권한이 필요 없습니다.

## 3. 제안 diff — `private` 노드만 교체 (다른 노드는 손대지 않음)

```json
"private": {
  ".read": "auth != null && auth.uid === '<OWNER_UID>'",
  ".write": false
}
```

- 하위 `mandalart`·`metrics`·`meta`의 `false` 오버라이드는 **함께 제거**합니다.
  Firebase RTDB는 **상위 `.read` 허용이 하위로 상속**되고, 하위 `false`로 회수할 수 없습니다.
  남겨 두면 "여기는 차단됨"으로 오해만 만들고 실제 효력은 0입니다.
- `.write: false` 유지가 최소권한의 핵심입니다. 편집이 필요해지면 그때 경로 단위로 엽니다
  (예: `/private/mandalart/buckets/$id`만). 지금은 그런 요구가 없습니다.
- `<OWNER_UID>`는 마을에 실제로 로그인하는 계정 1개로 확정해야 합니다(대표님 결정 필요).
  Firebase Auth 사용자는 2명이며, 둘 다 같은 사용자 소유입니다. **어느 계정으로 마을에 들어가는지**
  확정되면 그 UID 하나만 엽니다. 나머지 계정은 401 → 화면은 `owner_required`로 표시합니다(빈값 대체 없음).
- 서비스 계정에 관리자 권한을 새로 주지 않습니다(기존 키 그대로, GET만 사용).

## 4. 규칙만 바꾸면 안 되는 이유 — UI 게이트가 따로 막습니다

`integration/access-control/policy.mjs:267-274` — `PRIVATE_AREA_IDS`(mandalart·revenue·investment·lifehouse)는
`OWNER_SCOPE`가 **설정돼야** 열립니다. 현재 배포 번들은 `config.mjs:49 OWNER_SCOPE_PLACEHOLDER = { uid:null }`이고
`village-access-boot.js:102`가 `owner`를 넘기지 않아 `OWNER_SCOPE_UNCONFIGURED`로 막힙니다.

→ **규칙 변경 + 배포 번들에 OWNER_UID 주입**이 한 세트입니다. 주입은 `integration/live-readiness/scripts/prepare-pages-preview.sh`가
`OWNER_UID=` 환경변수로 preview 폴더의 `config.mjs`에만 넣습니다(저장소 소스에는 값 없음).

## 5. 적용 후 테스트 계획 (승인 → 실행, 데이터 무변경부터)

1. 콘솔 규칙 시뮬레이터: 비로그인 `GET /private/mandalart` 거부 · 소유자 UID 허용 · 반대쪽 계정 거부 (데이터 무변경)
2. 규칙 게시 후 `GET /.settings/rules.json`이 제출 JSON과 완전 일치
3. 비로그인 REST `GET /private`·`/private/mandalart`·`/private/dailyOps` → 401
4. 브라우저 소유자 세션 → 200, Life Planner 64목표·40버킷 표시 / 비소유자 세션 → `owner_required`(0·빈값 대체 없음)
5. 회귀: `#chat` 5분 감시 1회(`check.sh` exit 0), 대시보드 `01` 승인 버튼, P0 세션 캐시 테스트 8/8
6. `PUT /private/...` 시도 → 403 (`.write:false` 확인)

## 6. 롤백 (1분)

콘솔 규칙 편집창에 적용 전 JSON을 그대로 붙여 넣고 게시하면 즉시 원복됩니다.
적용 전 JSON은 저장소 밖(`downloads/rtdb-rules-backup-pre-r2-20261202T111809Z.clean.json`)과
2026-12-03 실측 사본(`work/rtdb-live-rules-20261203.json`)에 보관돼 있습니다.
기준선: 비로그인 `GET /private/mandalart` 401 · `/meta/lastMessageAt` 200.

## 7. 승인 필요 항목

- [ ] 소유자 계정 확정 (1개 UID)
- [ ] 위 diff 적용 승인 (게시는 1회, 위 테스트 순서대로)
- [ ] 배포 번들에 OWNER_UID 주입 승인(정식 배포와 함께)
