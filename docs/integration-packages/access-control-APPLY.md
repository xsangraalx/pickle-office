# AI Village 접근제어 패키지 v1.0.0

적용: `integration/access-control/README.md` 를 그대로 따르세요.
1. `integration/access-control/`, `js/village-access-boot.js`, `js/village-firebase-config.mjs` 를 저장소에 둡니다.
2. `git apply integration/access-control/patches/0001-village-s0-access-gate.patch` (village-s0.html 에 6줄 추가)
3. 규칙 반영은 승인 후: `integration/access-control/rules/village-rules.proposal.json` + `integration/auth/rules.proposal.json`

검증: `node integration/scripts/run-tests.mjs --all` (접근제어 12파일 108그룹)
되돌리기: `git apply -R` + 새 파일 삭제.

이 패키지는 **규칙을 적용하지 않았고 배포하지 않았습니다.** 소유자 UID(확정 단일 계정)는 자리표시자입니다.
