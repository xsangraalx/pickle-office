/**
 * VILLAGE-ACCESS-CONTROL-FINAL | 공개 설정 (비밀 없음)
 *
 * 원칙
 *  - 여기에는 **공개 식별자**만 둡니다. Firebase 웹 apiKey 는 비밀키가 아니라 프로젝트 식별자이며,
 *    이미 `index.html`(운영 대시보드)에 그대로 공개되어 있습니다. 같은 값을 재사용합니다(새 계정·새 서비스 0개).
 *  - **이메일 원문·UID·시트 ID·서비스 계정 키는 넣지 않습니다.** 허용 계정은 SHA-256 앞 32자(해시)로만 둡니다.
 *  - 소유자(개인 전용 영역) UID 는 저장소에 두지 않습니다. 배포 시 `<OWNER_UID>` 자리 교체(승인 후).
 *    소유자 판별은 **확정된 단일 계정의 UID 일치**만 사용합니다(이메일 원문·해시 대체 판정 없음, 2026-12-03 확정).
 *
 * 기준: `index.html`(main `6e9bf5e`) 5022~5345 · `docs/rtdb-rules.json` · `contracts/shared-contract.mjs`(V1.0.0 FINAL)
 */

import { FIREBASE_WEB_CONFIG } from '../../js/village-firebase-config.mjs';

export const ACCESS_CONTROL_VERSION = '1.0.0';

/**
 * `index.html` 의 FIREBASE_CONFIG 와 **같은 값**입니다(같은 Firebase 프로젝트 = 같은 로그인 세션).
 * 값 자체는 `js/village-firebase-config.mjs` 에 있고, 여기서는 그대로 가져와 노출합니다.
 */
export const FIREBASE_PUBLIC_CONFIG = FIREBASE_WEB_CONFIG;

export const FIREBASE_PROJECT_ID = FIREBASE_PUBLIC_CONFIG.projectId;

/**
 * 허용 계정 — **`index.html` 의 `ALLOWED_EMAIL_SHA256` 과 같은 값**입니다(승계).
 * 화면 코드와 이 모듈이 갈라지지 않도록 `tests/access-control/allowlist.test.mjs` 가 두 값을 대조합니다.
 * 값은 SHA-256 hex **앞 32자**이며, 이메일 원문은 저장소 어디에도 없습니다.
 */
export const ALLOWED_EMAIL_SHA256_PREFIX = Object.freeze([
  '04e7e8131c42126215258331e1b50860',
  '24c3e5d5358140cf0dd70a3944acf9a4',
  'cc85b758c27ef873093c0000f18af0ad'
]);

/** 허용 목록 원본(승계 대상) 표기 — 대조 테스트·문서가 이 경로를 읽습니다. */
export const ALLOWLIST_SOURCE = Object.freeze({
  file: 'index.html',
  symbol: 'ALLOWED_EMAIL_SHA256',
  hash: 'sha256',
  prefix: 32,
  ruleFile: 'docs/rtdb-rules.json'
});

/**
 * 소유자 스코프(**개인 전용** 영역) 기본값 — 설정되지 않은 상태.
 * 소유자 계정은 대표님 확정으로 **단일 계정 1개**이며, 값은 저장소에 없습니다.
 * 설정 전에는 **누구에게도** 개인 영역이 열리지 않습니다(fail-closed).
 */
export const OWNER_SCOPE_PLACEHOLDER = Object.freeze({
  uid: null
});

/**
 * 소유자 스코프 — **저장소 소스에는 값을 두지 않습니다**(자리표시자).
 * 배포 산출물(`preview-rc1/`)을 만들 때 `prepare-pages-preview.sh` 가 `OWNER_UID` 환경변수로
 * 이 파일의 `uid` 만 채웁니다. 판정은 **확정된 소유자 계정 1개의 UID 일치**뿐입니다
 * (이메일 원문·해시 단독/대체 허용 없음). RTDB `/private` 규칙(`auth.uid === …`)과 같은 값을 써야 열립니다.
 * 비어 있으면 지금처럼 fail-closed(누구에게도 개인 영역이 열리지 않음)입니다.
 */
export const OWNER_SCOPE = Object.freeze({
  uid: null
});

/** 개인 전용 영역 — 허용 계정 중에서도 소유자만. */
export const PRIVATE_AREA_IDS = Object.freeze(['mandalart', 'revenue', 'investment', 'lifehouse']);

/** 화면·계약 이름 차이 흡수. `investment`(계약 건물 ID) = 화면의 '주식', `lifehouse` = 'Life House'. */
export const AREA_ALIASES = Object.freeze({
  stocks: 'investment',
  stock: 'investment',
  invest: 'investment',
  life: 'lifehouse',
  life_house: 'lifehouse',
  lifehouse: 'lifehouse',
  mandalart: 'mandalart',
  revenue: 'revenue'
});

/** 개인 전용이 아닌(로그인 허용 계정이면 열리는) 공용 영역 — 계약 건물 ID 기준. */
export const SHARED_AREA_IDS = Object.freeze([
  'hq',
  'meeting',
  'poniq',
  'automation',
  'learning',
  'cafe',
  'residence'
]);

/** 세션 관련 상수 */
export const SESSION = Object.freeze({
  /** 만료 전 미리 갱신을 시도하는 여유(ms). */
  refreshSkewMs: 60_000,
  /** 토큰/클레임 조회가 이 시간을 넘으면 잠금 유지(열지 않음). */
  tokenTimeoutMs: 8_000,
  /** 탭이 보일 때 만료를 확인하는 주기(ms). */
  expiryCheckMs: 60_000,
  /** 기존 로그인과 같은 저장 방식 — 같은 출처(origin)에서 두 페이지가 세션을 공유합니다. */
  persistence: 'local'
});

/** 저장소 키 이름 공간 — 로그아웃·만료 시 이 접두사로 시작하는 키를 모두 지웁니다. */
export const STORAGE_NAMESPACE = 'pickle.village.';

/** 화면(포로리 village-s0)이 듣는 이벤트 이름 — 기존 이름 그대로. */
export const AUTH_CLEARED_EVENT = 'pickle:auth-cleared';

/** 잠금 화면 문구(공개) */
export const GATE_TEXT = Object.freeze({
  title: 'AI Village 는 승인된 Google 계정만 열 수 있습니다',
  description: '사무실 대시보드(index.html)와 같은 Firebase 로그인을 사용합니다. 이미 로그인했다면 다시 로그인하지 않아도 됩니다.',
  signIn: 'Google 계정으로 로그인',
  checking: '로그인 상태를 확인하는 중입니다…',
  signedOut: '로그인이 필요합니다.',
  denied: '이 계정은 AI Village 에 접근할 수 없습니다. 허용된 계정으로 다시 로그인해 주세요.',
  notVerified: '이메일 확인이 끝나지 않은 Google 계정입니다. 확인 후 다시 시도해 주세요.',
  expired: '로그인이 만료되었습니다. 비공개 화면과 메모리를 지웠습니다. 다시 로그인해 주세요.',
  error: '로그인 상태를 확인하지 못했습니다. 잠금을 유지합니다.',
  demoBlocked: '운영 화면에서는 공개 데모로 들어갈 수 없습니다.'
});
