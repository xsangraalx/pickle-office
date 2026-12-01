# MASTER-INTEGRATION 통합 산출물

`TASK: SHARED-CONTRACT-FINAL / PRIVATE-AUTH-INTEGRATION` (채티 위임 · 사용자 지시 #22349) 산출물입니다.
기준: Office `8dc3ce1` · Data `12608d3`(동결 유지) · 브랜치 `feature/master-integration` · 2026-12-01 · Node v20.18.1

## 한눈에

| 과업 | 산출물 | 상태 |
| --- | --- | --- |
| 1. SHARED-CONTRACT 최종 확정 | [`docs/SHARED-CONTRACT-FINAL.md`](docs/SHARED-CONTRACT-FINAL.md) · `contracts/shared-contract.mjs` | 확정(V1.0.0 FINAL). 잔여 2건은 소유자 대기(KNOWN) |
| 2. 건물·직원·목표 ID 매핑 | [`contract/mapping.mjs`](contract/mapping.mjs) · `contract/scene-scan.mjs` | 10 건물 · 6 직원(4+1+1) · 64 목표 · 40 버킷, 화면 원문과 1:1 |
| 3. Office·Data 통합 인터페이스 | [`conformance.mjs`](conformance.mjs) · [`link/office-push-guard.mjs`](link/office-push-guard.mjs) | 실제 두 모듈로 PASS 19 / KNOWN 2 / FAIL 0 |
| 4. 비공개 인증·전송 설계 | [`docs/PRIVATE-AUTH-SPEC.md`](docs/PRIVATE-AUTH-SPEC.md) · [`auth/`](auth/) · [`docs/DEPLOYMENT-CHECKS.md`](docs/DEPLOYMENT-CHECKS.md) | 설계·검증 코드 완료(채티 AUTH-01~05 반영), 배포는 승인 대기 |
| 5. 기존 로그인·RTDB 인증 재사용 검증 | `docs/PRIVATE-AUTH-SPEC.md` §1 | 재사용 가능(실측 401/200). 클라이언트 검사는 보안 통제 아님을 명시 |
| 6. 구글시트·만다라트 v3.0 비공개 연결 | [`docs/DATA-CONNECTION.md`](docs/DATA-CONNECTION.md) · [`auth/appsscript/Code.gs`](auth/appsscript/Code.gs) | 읽기 전용 경로·규칙 제안 완료, 실제 연결은 승인 대기 |
| 7. AI 직원 지시·실행·결과 수신 | [`docs/EXECUTION-LINK.md`](docs/EXECUTION-LINK.md) · [`execution/task-flow.mjs`](execution/task-flow.mjs) | 운영 중인 흐름 확인(처리 30건·실행 24회) + 계약 고정 |
| 8. 포로리 적용 패키지 | [`docs/INTEGRATION-GUIDE.md`](docs/INTEGRATION-GUIDE.md) · `pickle-integration-public-v1.0.0.zip`(공개·합성) · `pickle-integration-package-v1.0.0.zip`(전체) | 공개 4파일 · 전체 41파일 exit 0 (압축본만으로 재현) |
| 9. AI Village 접근제어(VILLAGE-ACCESS-CONTROL-FINAL) | [`docs/VILLAGE-ACCESS-CONTROL.md`](docs/VILLAGE-ACCESS-CONTROL.md) · [`access-control/`](access-control/) · `access-control/patches/0001-village-s0-access-gate.patch` | 허용 계정 전용 게이트 + 소유자 2단계 + 데모 차단. 접근제어 12파일 110그룹 통과, 규칙·배포는 승인 대기 |

## 실행

```bash
node integration/scripts/run-tests.mjs          # 통합 7파일
node integration/scripts/run-tests.mjs --all    # 전체 41파일(Data 16 · 계약 1 · Office 17 회귀 포함)
node integration/scripts/sync-schema.mjs --check
node integration/scripts/verify-patch.mjs
node integration/scripts/check-gs.mjs
node integration/scripts/build-package.mjs            # 전체(full)
node integration/scripts/build-package.mjs --profile public  # 공개·합성 데모용(인증 제외)
```

## 원칙 준수

| 원칙 | 이행 |
| --- | --- |
| Data 모듈 동결(12608d3) | `modules/data/**` **무수정**(git diff 0) |
| main 수정·운영 배포 금지 | `main` 무변경, 새 브랜치에만 커밋 |
| 추가 비용 0원 · 유료 API 금지 | 의존성 0, Firebase Spark·Apps Script·Actions 무료 경로만 |
| 공개 저장소 비공개 데이터 금지 | 스캔 0건(이메일·시트 ID·키·실적) |
| 화면 숨김을 인증으로 쓰지 않음 | 인증 전 `snapshot: null`, 규칙이 최종 차단 |
| 실제 연결과 합성 데모 구분 | `synthetic: true`·`label`·`mode: local_prototype` 유지, 비공개는 `pending` |
| 기존 목표·KPI 변경 금지 | 만다라트 규격 참조만, 값 없음 |
| 권한 변경·비공개 전송은 승인 후 | 규칙·배포·시트 접근 모두 **미실행** |

## 문서

- [`docs/SHARED-CONTRACT-FINAL.md`](docs/SHARED-CONTRACT-FINAL.md) — 계약 확정 내용·근거·잔여 항목
- [`docs/PRIVATE-AUTH-SPEC.md`](docs/PRIVATE-AUTH-SPEC.md) — 인증·전송 설계, 재사용 조사, 승인 항목, 병목
- [`docs/DATA-CONNECTION.md`](docs/DATA-CONNECTION.md) — 시트 읽기 전용·비공개 JSON 분리, 무료 인프라 비교
- [`docs/EXECUTION-LINK.md`](docs/EXECUTION-LINK.md) — 지시→실행→결과, 상태 기계·감사
- [`docs/INTEGRATION-GUIDE.md`](docs/INTEGRATION-GUIDE.md) — 포로리 적용 5단계·되돌리기
- [`docs/SECURITY-VERIFICATION.md`](docs/SECURITY-VERIFICATION.md) — 검증 29항목·채티 교차검증·실측·미검증 목록
- [`docs/DEPLOYMENT-CHECKS.md`](docs/DEPLOYMENT-CHECKS.md) — CORS·무료 한도·로그인 재사용·로그아웃 정리
