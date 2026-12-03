# V1.2 최종 통합 — NIGHT-K · NIGHT-G · NIGHT-M + P0 보안 (2026-12-03)

> 브랜치: `feature/village-final-integration` — 기준 `ceabad5`(P0+P1) → 아래 병합 순서로 통합(푸시 시점 HEAD는 `git log` 기준)
> 범위: 기존 건물 10개·하단 메뉴 4개·캐릭터 그대로. 새 건물·새 대시보드·유료 API 없음.

## 1. 통합한 직원 결과

| 직원 | 브랜치 / 커밋 | 병합 | 내용 |
| --- | --- | --- | --- |
| 꼬미 | `feature/village-night-k` `d8de4dd` | `2bb4da3` | 교육센터 실행 파이프라인·세컨드 브레인·트렌드 레이더 동기화·안전 자동갱신(실패 시 기존 정상 데이터 보존) |
| 곰뎅 | `feature/village-strategy-management` `155f912` | `cd8e667` | NIGHT-G 경영·전략 4모듈(사업 기회·의사결정 기록·경제적 자유·AI CEO 자문) |
| 뭉치 | `feature/village-night-m-supplement` `b460344` | `9e3f0ff` | Life House 입력·사주 상세(타인 조회)·시간 가계부·건강 5영역, 탭 명칭 정리 |
| (참고) 뭉치 P08 크리스마스 | `aa67032` | 이미 포함 | 추가 커밋 0 |

### 병합 중 고친 것

1. **NIGHT-K `auto-refresh.mjs` export 오류** — `normalizeKidsnotePayload` 라는 이름이 `integration/daily-ops/kidsnote.mjs`에 없습니다(실제 export: `normalizeKidsNoteNotices`). import/재export 명칭을 실제 함수로 정정. 단순 SyntaxError가 아니라 **모듈 로드 자체가 실패**하던 원인입니다.
2. **NIGHT-K 세컨드 브레인 만다라트 연결** — `normalizePrivateMandalart` 결과의 목표 ID는 `goalId`인데 `g.id`로 읽어 `linkedGoalIds:[null]`이 되던 버그. `g.id || g.goalId`로 수정(테스트 3번 통과).
3. **P1 mount 검증** — NIGHT-M이 Life House 탭 이름을 줄여(인생 비전보드→비전) 기존 검증 문구가 낡았습니다. 검증을 "탭 이름"이 아니라 **비전보드 렌더 결과** 기준으로 바꿔 의미를 유지했습니다.

## 2. P0 보안 — 비공개 캐시와 세션 (Codex 후속)

| 요구 | 구현 |
| --- | --- |
| 인증 확인 전 캐시 조회 금지 | `createPrivateDataReader.read()`가 **먼저** `readPrincipal()`로 세션을 확인하고, 세션이 없으면 캐시를 보지도 네트워크를 보내지도 않음(`owner_required`) |
| UID·세션별 캐시 분리 | 캐시 키 = `UID\|경로`. 계정이 바뀌면 다른 사람 값이 재사용되지 않음 |
| 로그아웃·계정 전환 시 초기화 | `createPrivateSessionGuard`가 `pickle:auth-cleared`·`VillageAccess.onAuthChange`를 구독. `resetPrivateView()`가 캐시·ops·P1 세션·`PAV_PRIVATE_MANDALART`를 비우고 `pav:ops-updated`·`pav:p1-reset`을 쏨. `pending`(토큰 갱신)은 유지 |
| 지연 응답 폐기 | 요청 시작 시 generation을 잡고, 응답 도착 시 generation·UID가 달라졌으면 `{status:'discarded', code:'SESSION_CHANGED'}` — 캐시에도 화면에도 남기지 않음 |
| 회귀 테스트 | `tests/integration/private-cache-session.test.mjs` 7그룹(인증 전 차단·UID 분리·clear 재조회·세션 변경 폐기·generation 폐기·가드 이벤트·늦은 부트 재시도) |

## 3. 직원 상태 표시

- RTDB `/officeData/office/agents` 실측(12-03 09:50 생성본): 꼬미·곰뎅 모두 `status=가동 중`, `quota_status=normal`, `quota_label=여유`. **데이터는 정상**이었고, 화면의 '소진'은 코드의 하드코딩 목록 때문이었습니다.
- `staff-availability.mjs`: 소진 **이력**은 `exhaustedHistory()`로 남기고, `recoveredAt`/`recoveryBasis`(꼬미 `760485c` 00:32·`d8de4dd` 04:07, 곰뎅 `155f912` 04:30)가 있으면 현재 소진 목록(`exhaustedRecords()`)에서 제외. 복귀 근거가 없는 기록만 '토큰 소진 · 복귀 대기', 판단 불가는 '확인 안 됨'. `@전체`·직접 지정도 정상 4명으로 복귀.
- 채티·버핏은 `staff-links.mjs`에서 `connected:false` 유지(자동 실행 검증 전).

## 4. 검증 (이 브랜치)

| 검사 | 결과 |
| --- | --- |
| `node integration/scripts/run-tests.mjs --all` | **108파일, exit 0** |
| `tests/night-k/night-k.test.mjs` | 5/5 |
| `tests/strategy/*.test.mjs` (7파일) | 83그룹 PASS |
| `tests/p1/*.test.mjs` (12파일) | 전부 PASS |
| `tests/integration/private-cache-session.test.mjs` | 7/7 |
| `tests/integration/staff-availability.test.mjs` | 8/8 |
| 프라이버시 스캔 2종 | 106·112파일, 0 violations |
| 실화면 E2E (스텁 인증, PC 1920·모바일 390) | `/private` 401·OK 두 모드 각 **31/31**, 콘솔 오류 0 |
| E2E 로그아웃 정리 | 두 기기 모두 캐시 2→0, ops `connected`→`idle`, 만다라트 dataset null |

## 5. 남은 것 (승인·외부 조건)

1. RTDB `/private` 최소권한 규칙 적용 — 제출안 `work/issue2/private-rules-proposal.md` (실행은 대표님)
2. `preview-rc1/` 갱신 = `main` 푸시 필요 → **[별도 승인 필요]** 로 보류
3. 공식 `village.html` 승격 — 보류
4. GitHub 자동 수신 — `#chat` 미러(A, 권장) + 5분 감시 정의 준비(B). 현재 `gh` 인증 502로 무동작
5. 모바일 실기기 터치·핀치 — 이 환경은 데스크톱 크로미움 에뮬레이션(`NOT_TESTED`)
6. 삼성 헬스/갤럭시 워치 — 범위 제외
