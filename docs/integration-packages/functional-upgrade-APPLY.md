# AI Village 기능 업그레이드 + 주식연구소 v1.0.0 — 포로리 적용 안내

1) 저장소 루트에 그대로 풀면 이 브랜치와 같은 트리가 됩니다(계약·Office·Data 모듈 포함).
2) 테스트: `node integration/scripts/run-tests.mjs --all` → 70파일 exit 0 (Node v20.18.1).
3) 프라이버시: `node integration/access-control/scripts/check-privacy.mjs` → 0건.
4) 미리보기(브라우저 없이 열림):
   - `integration/preview/village-functional-preview.html` (건물·직원·업무 상세)
   - `integration/preview/investment-center-preview.html` (주식연구소 인테리어·기능)
5) 화면 연결은 `INTERFACE.md` 를 따릅니다. **`village-s0.html`·`village.html` 은 수정하지 않습니다.**

적용 금지: `main` 병합·운영 배포·Data 동결본(`modules/data/**` @12608d3) 수정·비공개 데이터 커밋.
