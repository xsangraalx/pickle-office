# FINAL-K03 — AI Village 실사용 업무 데이터 연결 보고서

기준: `origin/feature/village-real-data-connection`(`94f4530`)에서 분기한 **`feature/village-daily-ops-data`**
· 2026-12-02 · 꼬미 피클 · 추가 비용 0원

> 이 문서에는 실제 시트 ID·이메일·전화번호·금액·문서 URL이 포함되지 않습니다.
> 실데이터 스냅샷은 `private-data/daily-ops/<시각>/daily-ops-snapshot.json`(저장소 밖, `.gitignore`)에만 저장됩니다.

---

## 1. 연결 범위 및 곰뎅(`FINAL-G02`)과의 역할 분담

- 곰뎅(`integration/real-data/` @ `94f4530`): 10개 대상 읽기 전용 수집·계약 브리지(`village-bridge.mjs`·`office-link.mjs`) 담당.
- 꼬미(`integration/daily-ops/` · `scripts/daily-ops/collect.py`): 사용자가 매일 확인하는 **5대 실사용 업무 데이터** 연결 및 중복 제거·CEO 브리핑 산출 담당.
- 원본 시트 수정 **0건**, 수익 관리 시트 수식 개편 **0건**, RTDB 쓰기/운영 배포 **0건**(FINAL-P07 3단계에서 `LIVE_DATA_APPROVED = true` — `/officeData` 읽기 전용만).

---

## 2. 5대 업무 데이터 실측 연결 결과 (2026-12-02 기준)

| 영역 | 세부 대상 | 연결 상태 | 실측 건수 | 비고 |
| --- | --- | --- | --- | --- |
| 1. 체험단 통합 마감 | 제품 / 방문 / 기자단 / 구매평 / 공동구매 / 브컨 / 기타 CRM (7종) | `connected` | 총 439건 (제품 138 · 방문 38 · 기자단 169 · 구매평 0 · 공구 75 · 브컨 17 · CRM 2) | 마감일·방문일·발행·제출 여부·원본 행 참조 연결 |
| 2. 콘텐츠 업무 현황 | 뷰티 / 리빙 / 교육 CRM(스픽·스터디파이) / 다원 / 브릿지웍스 (5채널) | `connected` (4) / `unconfirmed` (1) | 뷰티 204 · 리빙 105 · 교육 CRM 13 · 다원 48 · 브릿지웍스 0 | 브릿지웍스 대행 전용 시트 부재 → `unconfirmed`(미확인) 표시 |
| 3. 통합 일정 | Google Calendar 2계정 + 체험단·콘텐츠 마감 | `connected` | 원시 448건 → 중복 제거 후 439건 (**9건 중복 제거**) | 오늘 마감 3 · D-1 0 · D-3 2 · 기한 초과 6 · 이번 주 6 · 완료 417 |
| 4. 업무 결과 연결 | 원고 ID · 업무 ID · 원본 시트 · 보고 참조 | `connected` | `linkWorkResults()`로 업무 패널 항목 매핑 | `integration/daily-ops/adapters.mjs` |
| 5. CEO 브리핑 | 오늘 할 일 · 임박 마감 · 검수 필요 · 미완료 · 승인 대기 | `connected` | 오늘 할 일 3 · 임박 마감 11 · 검수 필요 84 | 추정치 없이 실제 정규화 데이터만 집계 |

---

## 3. 포로리(`[FINAL-P05]`) 공동 검증 연동 포인트

- `feature/village-final-integration`(`5c146d3`) 통합 시 `integration/daily-ops/{schema,adapters,briefing}.mjs`를 그대로 import해 업무 패널 및 브리핑 위젯에 연결할 수 있습니다.
- 공개 저장소에는 코드·문서·합성(`SYNTH`) 테스트만 두고, 실데이터 스냅샷은 `private-data/daily-ops/`로 분리되어 있습니다.
