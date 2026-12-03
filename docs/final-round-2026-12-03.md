# V1.2 최종 통합 — 2026-12-03 2차 (unknown 판정·카운터 대조·전략 어댑터)

기준: `feature/village-final-integration` `984169b` → 이 커밋
범위: Issue #2 지시(2026-12-03 13:13·13:14 KST) 중 승인 없이 가능한 코드·테스트·문서.
`main` 병합·정식 배포·RTDB 규칙 변경·새 결제·개인정보 공개·원본 삭제: **0건**.

## 1. 직원 소진 판정 — 메시지 기반 복귀 제거, 미확인은 `unknown`

`integration/daily-ops/staff-availability.mjs`

| 이전 | 이후 |
| --- | --- |
| 소진 시각 이후 그 직원의 `/messages` 회신이 있으면 `RESET_CONFIRMED`(복귀) | **메시지로는 복귀하지 않는다** — 메시지는 `lastMessageAt` 참고값만 |
| 복귀 근거가 없으면 `quota_exhausted`(화면 '토큰 소진 · 복귀 대기') | 복귀 근거가 없으면 **`unknown`**(화면 '확인 안 됨') |
| — | 지금 확인된 소진만 `confirmed: true` → `quota_exhausted`('토큰 소진 확인 · 복귀 미확인') |

- 복귀는 산출물 근거(`recoveredAt`/`recoveryBasis`)로만 인정합니다. 현재 꼬미 `d8de4dd`·곰뎅 `155f912` 푸시가 근거로 남아 있어 둘 다 `available`(정상)입니다.
- `@전체`·직접 지정에서 빠지는 직원은 **지금 소진이 확인된 직원뿐**입니다. 이력만 있는 직원은 칩에 `미확인`으로 표시하고 지시는 보낼 수 있습니다.
- 화면 칩 문구: `소진`(잠금) / `미확인`(전송 가능) / `미연결`.
- 테스트 `tests/integration/staff-availability.test.mjs` 8 → **10개** (메시지 복귀 금지·unknown·basis만으로 소진 금지 포함).

## 2. 카운터 대조 — 저장3·수신0·실행0·회신216

실측(2026-12-03 13:5x, 서비스 계정 읽기 전용, `/messages` 516건):

| 값 | 원인 | 조치 |
| --- | --- | --- |
| 저장 3 | `status: "sent"` 인 **직원 간 지시**(곰뎅→꼬미, 곰뎅→포로리, 뭉치→포로리)가 지시로 집계되어 '저장'으로 남음 | `isDirective` 가 `sent` 본문을 지시에서 제외 → **저장 0** |
| 수신 0 · 실행 0 | 직원 워커가 `received`·`working` 상태를 남긴 적이 없음(답장만 남김) | 값을 지어내지 않음. 답장이 달린 지시는 **회신으로 대조**하고, `received`/`working` 은 직원이 남긴 상태를 우선 |
| 회신 216 | 누적 답장이 모두 포함된 값 | 누적임을 화면에 `누적 N`으로 표시, 24시간 넘게 미종료인 지시는 `지연 N`으로 분리(회신 대기에서 제외) |

- 실시간 집계(수정 후): `total 230 · 저장 0 · 수신 0 · 실행 0 · 회신 230 · 지연 0 · 회신 대기 0`.
- 화면 요약에 각 숫자의 뜻을 `title` 툴팁으로 붙였습니다(수신·실행은 직원이 상태를 남길 때만 증가).
- 테스트: `village-rc1-chat.test.mjs` RC1-12(집계)에 `sent` 제외·답장 대조·stale 3개 케이스 추가(16 → 18).

## 3. 전략 모듈(NIGHT-G) → P1 계약 어댑터

`modules/strategy/p1-adapter.mjs` (+ `tests/strategy/p1-adapter.test.mjs` 10개)

- 화면 소유자는 **P1 단일** 유지. 전략 모듈은 데이터·계산 계층으로 두고, 이 어댑터가 계약만 변환합니다.
- 매핑: 기회 5분류 → P1 4분류(제휴·협업은 '신규 사업' + 원래 라벨 유지), 상태 8 → 5, 결정 결과 5 → 4(`unknown` → `pending`, 적중률 분모 제외).
- 순위·큐는 전략이 계산한 값을 그대로 옮깁니다(P1 `compareOpportunities` 로 재계산하지 않음 — 필터·가중치가 다름). 점수 기준 문구도 전략 기준입니다.
- 결정 화면에는 **실제 결정만** 넘기고 AI 제안은 `aiProposalCount` 로만 남깁니다(P1 화면은 출처 구분이 없음).
- 자문 9항목 → P1 `signals`(+summary·topActions), 자유 지표 7종은 그대로 옮기고 `freedomIndex` 는 P1 규칙으로 계산.
- **보류 유지**: 월별 사업 손익 원장·시뮬레이터 지표 7종은 값이 없으면 `null`. 시나리오 투영은 월 순이익 기준값이 있을 때만 `projection` 으로 옮기고, 없으면 `ok=false` + 사유(0 대체·합성값 0건).
- 화면 마운트는 하지 않았습니다 — `hq`·`revenue` 섹션 id 중복을 피하려고 별도 작업으로 분리(P1 화면 회귀 0).
- `modules/strategy/index.mjs` 는 어댑터를 export 하지 않습니다(순환 없음, 테스트로 고정).

## 4. 테스트 스캔 목록

`integration/scripts/run-tests.mjs` `functional` 목록에 `tests/p1` 추가 → `--all` 이 P1 12파일을 포함합니다.

## 5. P0 보안 — 동일 UID 재로그인

`tests/integration/private-cache-session.test.mjs` 그룹 7 추가(7 → 8):
로그아웃 정리(`clear`) 뒤 **같은 UID**로 다시 로그인해도 이전 캐시를 쓰지 않고 다시 읽으며,
재로그인 직전에 떠 있던 요청은 늦게 와도 `SESSION_CHANGED` 로 버립니다.

## 6. 실측 결과 (이 커밋)

| 검사 | 결과 |
| --- | --- |
| `node integration/scripts/run-tests.mjs --all` | **121파일 · FAIL 0 · exit 0** (Node v20.18.0) |
| staff-availability | 10/10 |
| private-cache-session | 8/8 |
| strategy p1-adapter | 10/10 |
| 실화면 E2E PC 1920 · 모바일 390 (`PRIVATE=401`) | **29/29**, 콘솔 오류 0 |
| 실화면 E2E PC · 모바일 (`PRIVATE=OK`, 합성 payload) | **31/31**, 콘솔 오류 0 |
| 번들 | `esbuild --bundle --format=esm --minify` 재생성(468KB) |

## 7. 승인 대기 (실행하지 않음)

- `main` 병합 · `preview-rc1/` 갱신 · 공식 `village.html` 승격
- RTDB `/private` 최소권한 적용 → `docs/private-minimum-rules-approval-2026-12-03.md`
- 정식 배포 시 `OWNER_UID` 주입 여부 · `index.html` 캐시 쿼리
- ~~소유자 계정 1개 확정~~ → **2026-12-03 확정 완료**(`xsangraalx` 단일 계정, UID 기준)
