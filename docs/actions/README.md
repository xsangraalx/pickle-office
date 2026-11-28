# GitHub Actions 활성화 안내 (한 번만)

공개 지표 자동 수집(`update-metrics.yml`)과 파트 JSON 자동 병합(`sync-data.yml`)은
워크플로우 파일이 `.github/workflows/` 에 있어야 동작합니다.

지금은 Pickle GitHub 연결(App)에 **`workflows` 권한이 없어** 이 폴더(`docs/actions/`)에
준비만 해 두었습니다. 아래 둘 중 하나를 하면 켜집니다.

## 1. 블로그 ID Secret 3개 등록 (필수)

저장소 → **Settings → Secrets and variables → Actions → New repository secret**

| 이름 | 값 |
| --- | --- |
| `BLOG_ID_BEAUTY` | 뷰티(메인) 블로그 ID |
| `BLOG_ID_LIVING` | 리빙 블로그 ID |
| `BLOG_ID_HEALTH` | 생활건강 블로그 ID |

> ID 값은 이 저장소 어디에도 적지 않습니다. Secrets 에만 둡니다.

## 2. 워크플로우 파일 옮기기 (둘 중 하나)

- **A. GitHub 화면에서 추가** — 저장소 → **Add file → Create new file** →
  파일 이름 `.github/workflows/update-metrics.yml` → 이 폴더의 같은 이름 파일 내용을 붙여넣고 커밋.
  `sync-data.yml` 도 같은 방법으로 한 번 더.
- **B. Pickle App 에 `workflows` 권한을 주고** 이 저장소에서 아래를 실행 (권한이 생기면 바로 push 됩니다).

  ```bash
  mkdir -p .github/workflows
  cp docs/actions/*.yml .github/workflows/
  git add .github/workflows && git commit -m "ci: 공개 지표 수집·파트 병합 워크플로우 활성화" && git push
  ```

## 3. 확인

- **Actions** 탭 → `공개 지표 자동 수집` → **Run workflow** 로 한 번 수동 실행해 봅니다.
- 성공하면 `data/metrics/public-feed.json` · `data/office-state.json` · `data/sns-metrics.json` ·
  `index.html` 이 자동으로 커밋됩니다.
- 이후 KST **06:00 · 12:00 · 18:00 · 23:50** 에 하루 네 번 자동 갱신됩니다.

## 참고

- Actions 로그는 공개됩니다. 스크립트는 블로그 ID 를 출력하지 않고 채널 이름(`beauty`/`living`/`health`)만 남깁니다.
- 수집이 실패한 채널은 직전 값을 유지하고 화면에 `(직전값)` 으로 표시됩니다.
- 저장소 → **Settings → Actions → General → Workflow permissions** 가
  **Read and write permissions** 여야 커밋·푸시 단계가 동작합니다.
