# K4. 삼성 헬스 및 갤럭시 워치 연동 기술 검토

- 작성일: 2026-12-03 (KST)
- 대상: `Samsung Health` → `Android Health Connect` → `AI Village`

## 1. 웹 환경(GitHub Pages 정적 웹앱) 직접 접근 가능 여부
- **불가**: 브라우저 Web API(Chrome/Safari/WebView)는 `Android Health Connect`나 `Samsung Health` 로컬 DB에 직접 접근할 수 없습니다.
- **공식 웹 REST API 부재**: 삼성 헬스는 과거 웹/클라우드 REST API를 일반 개인 프로젝트에 개방하지 않으며, 공식 SDK(`Samsung Health Data SDK`) 및 `Google Health Connect`는 **Android 네이티브 앱 전용**입니다.
- **우회 수집 금지**: 비공식 스크래핑이나 우회 수집은 사용하지 않습니다.

## 2. 필요한 연동 구조
연동 시 아래 2가지 중 하나가 필요합니다.
1. **Android 온디바이스 브릿지(권장)**:
   - 사용자 Android 폰에서 `Samsung Health` ↔ `Health Connect` 동기화를 켠 뒤, 기존 Pickle Android 앱(또는 별도 경량 Android 브릿지)이 `Health Connect` 권한을 받아 요약 지표만 비공개 `/private/health` 경로로 전달.
   - 현재 사용자 앱의 기기 연결 소스에는 `location`, `android-calendar`, `contacts`만 등록되어 있으며 `health` 소스는 아직 미지원 상태입니다.
2. **수동/정기 내보내기 파일 업로드(무설치 대안)**:
   - 삼성 헬스 앱 내 `내 데이터 다운로드`(CSV/JSON) 후 사용자 승인 하에 요약 지표만 비공개 경로로 반영.

## 3. 비용 및 무료 사용 범위
- `Android Health Connect` API 및 `Samsung Health` 기본 연동은 **추가 비용 0원(무료)** 입니다.
- 별도 유료 웨어러블 중계 SaaS(Terra, Vital 등)는 도입하지 않습니다.

## 4. 실제 접근 가능한 항목 (Android Health Connect 기준)
사용자 명시적 권한 부여 시 아래 항목 조회 가능:
- 걸음 수 (`StepsRecord`)
- 수면 시간·단계 (`SleepSessionRecord`)
- 심박수 (`HeartRateRecord`)
- 운동 시간·종류 (`ExerciseSessionRecord`)
- 체중 (`WeightRecord`)

## 5. 개인정보·보안 준수 사항
- 사용자 명시적 권한 부여 전 **실제 건강 데이터 수집 0건** 유지.
- 공개 GitHub(`pickle-office`) 및 공용 업무 저장소(`pickle-ops`)에 건강 정보 저장 금지.
- 실제 연동 구현은 본 검토 보고 후 사용자 별도 승인 시 착수합니다.
