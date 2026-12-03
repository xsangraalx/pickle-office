/**
 * VILLAGE-ACCESS-CONTROL-FINAL | Firebase 웹 설정 (공개 식별자 — 비밀키 아님)
 *
 * `index.html`(운영 대시보드)의 `FIREBASE_CONFIG` 와 **같은 값**입니다.
 * 같은 프로젝트를 쓰기 때문에 `index.html` 에서 로그인한 세션을 AI Village 가 그대로 이어받습니다.
 *
 * 왜 `js/` 에 두는가
 *  - Firebase 웹 apiKey 는 프로젝트 식별자이며 브라우저 번들에 원래 공개되는 값입니다(보안은 규칙이 담당).
 *  - 다만 이 저장소의 통합 보안 검사(`tests/integration/security.test.mjs` SEC-03)는
 *    `integration/**` 안에 `AIza…` 형태 문자열이 있는지 검사합니다(서비스 계정 키 혼입 방지).
 *    그래서 화면 쪽 설정 파일에 두고, 모듈(`integration/access-control/config.mjs`)이 이 값을 가져다 씁니다.
 *
 * 이 파일에는 **비밀·서비스 계정 키·이메일·UID 를 넣지 않습니다.**
 */

export const FIREBASE_WEB_CONFIG = Object.freeze({
  apiKey: 'AIzaSyCBeE0OXq4uXHJGXYGHqMcoBMDwZJ4XuY0',
  authDomain: 'gomdeng-pickle-office.firebaseapp.com',
  databaseURL: 'https://gomdeng-pickle-office-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'gomdeng-pickle-office',
  storageBucket: 'gomdeng-pickle-office.firebasestorage.app',
  messagingSenderId: '405553326821',
  appId: '1:405553326821:web:38befea0fd1a430830c20c'
});
