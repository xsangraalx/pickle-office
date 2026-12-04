/**
 * PICKLE AI VILLAGE — VILLAGE-FINAL-INTEGRATION 파사드 (RC1)
 *
 * `village-s0.html`(3D 마을, 포로리) 위에 **한 겹**만 얹는 연결 계층입니다.
 *  - 접근제어: `js/village-access-boot.js`(꼬미 패키지 b591326)가 이미 화면을 잠급니다. 이 파사드는 그 세션만 읽습니다.
 *  - 기능 업그레이드: 꼬미 `integration/functional-upgrade`(55aae5c)의 공통 업무 패널을 그대로 씁니다.
 *  - 주식연구소: 꼬미 `integration/investment-center`(55aae5c)의 4구역 인테리어·7개 화면을 그대로 씁니다.
 *  - 실시간 지시: **기존 Pickle Office RTDB `/messages` 한 곳만** 씁니다(새 저장소·새 방 없음).
 *    발신자는 로그인 세션에서만 정해지고(`chat-bridge.resolveSender`), '말하는 사람' 선택 UI 는 없습니다.
 *
 * RC1(2026-12-02) 보완 — 새 기능·새 저장소 없이 기존 방 위에서:
 *  1) 개별 · 복수 · 부서 · 전체(@전체) 지시: 직원 칩을 여러 명 고를 수 있습니다(복수 선택).
 *  2) 메시지 상태 4단계 표시: 저장 → 직원 수신 → 실행 → 회신 (`js/village-directive-status.mjs`).
 *  3) 알림 배지: 하단 'AI 직원 관리' 버튼에 새 회신 수(대시보드 `#chat-badge` 와 같은 기준).
 *  4) 첨부: 기존 대시보드와 같은 계약(1건 1.5MB·최대 3개·사진 1280px/0.82)으로 보내고,
 *     받은 첨부는 사진 썸네일(원본 보기)·파일 내려받기로 그립니다.
 *  5) 발신자 고정: **확정된 소유자 계정 1명(UID 일치)만** `boss` 로 보냅니다. 허용 계정이라도 소유자가 아니면 발신 거부.
 *     소유자 스코프가 설정되지 않았거나 UID 가 다르면 대표님으로 보내지 않습니다(`owner_unconfigured` / `not_owner`, fail-closed).
 *
 * 이 파일은 화면 코드가 아니라 **번들 소스**입니다. esbuild 로 `js/village-final.js` 를 만듭니다.
 */

import { createIntegratedOffice } from '../modules/office/integration.mjs';
import { createFunctionalUpgrade } from '../integration/functional-upgrade/index.mjs';
import {
  buildMessage,
  forBuilding,
  forCharacter,
  mentionsForTarget,
  resolveSender
} from '../integration/functional-upgrade/directives/chat-bridge.mjs';
import { directiveTargetOf } from '../integration/functional-upgrade/catalog/buildings.mjs';
import { STAFF_MAP } from '../integration/contract/mapping.mjs';
import { directiveStaff, isDirectiveConnected, linkStaffId } from '../integration/contract/staff-links.mjs';
import { evaluateAgentWatch } from '../integration/daily-ops/watch-backup.mjs';
import { buildSnsDashboardView } from '../integration/daily-ops/sns.mjs';
import { normalizeRevenueCenterByPeriod } from '../integration/daily-ops/revenue.mjs';
import { normalizePrivateMandalart } from '../integration/daily-ops/mandalart-support.mjs';
import { AVAILABILITY, availabilityOf, exhaustedHistory, exhaustedRecords, setExhausted, staffAvailability, availabilityLabel } from '../integration/daily-ops/staff-availability.mjs';
import { SCHEDULE_CATEGORY_META } from '../integration/daily-ops/schema.mjs';
import { normalizeRevenueCenter } from '../integration/daily-ops/revenue.mjs';
import { normalizeSnsAccountStatuses } from '../integration/daily-ops/sns.mjs';
import { createInvestmentCenter } from '../integration/investment-center/index.mjs';
import { createInvestmentPanelView } from '../integration/investment-center/panel-view.mjs';
import {
  DEMO_DATA_SNAPSHOT,
  DEMO_INVESTMENT_INPUT,
  DEMO_OFFICE,
  DEMO_REPORTS_PROVIDER
} from '../integration/functional-upgrade/preview/preview-data.mjs';
import { FIREBASE_WEB_CONFIG } from './village-firebase-config.mjs';
import {
  DIRECTIVE_STAGES,
  directiveCounts,
  isDirective,
  statusOf,
  unreadCount
} from './village-directive-status.mjs';
import {
  CHAT_ROOM as LIVE_CHAT_ROOM,
  MESSAGE_VERSION as LIVE_MESSAGE_VERSION,
  canTransition,
  validateMessage
} from '../integration/live-readiness/contract.mjs';
/* VILLAGE-V1.2-P1 — 확장 모듈. 기존 건물 패널·하단 4메뉴 안쪽에만 붙는다(새 건물 없음). */
import { bootstrapP1 } from '../modules/p1/bootstrap.mjs';
import { createP1Session } from '../modules/p1/interactive.mjs';
import { sectionsFor } from '../modules/p1/index.mjs';

/**
 * FINAL-K02 — 라이브 계약(FINAL-K01)을 화면 실행 경로에 붙인 판.
 *  - 발신 메시지는 `integration/live-readiness/contract.mjs` 의 계약 검사를 통과해야 저장합니다(실패 시 전송 중단).
 *  - 브라우저 직접 작성은 `senderId: 'boss'` + 로그인 계정 UID(`authorUid`)만 허용합니다.
 *    AI 직원 발신·회신·상태 전이는 서비스 계정 워커 경로(규칙 우회)가 맡습니다.
 */
export const LIVE_CONTRACT_LAYER = 'FINAL-K02';
export const VILLAGE_FINAL_VERSION = '1.2.0';
export const CHAT_DB_URL = FIREBASE_WEB_CONFIG.databaseURL;
export const CHAT_MESSAGES_PATH = '/messages';
export const CHAT_META_PATH = '/meta';
export const CHAT_POLL_MS = 5000;
/* 최근 대화만 읽는다 — `/messages` 는 첨부(base64)가 인라인으로 쌓여 2026-12-03 기준 4.6MB 였고,
   전체 노드를 5초마다 GET 하면 모바일에서 요청이 끝나지 않아 대화가 0건으로 보인다.
   `createdAt` 인덱스(.indexOn)가 이미 있어 정렬 쿼리를 쓸 수 있다. */
export const CHAT_MESSAGES_LIMIT = 200;
/* 2026-12-03 P0 Firebase 다운로드 한도 초과 대응 — 폴링·배지 갱신은 이 작은 창만 읽는다.
   `/meta/lastMessageAt.json`(13B)을 먼저 보고 값이 바뀐 때만 최근 CHAT_FALLBACK_LIMIT 건(약 68KB)을 받는다.
   전체 4.6MB·200건(594KB)은 첫 화면과 실시간 구독에만 쓰고, 20초·5초 주기로 반복하지 않는다. */
export const CHAT_FALLBACK_LIMIT = 60;
export const CHAT_SEEN_KEY = 'pickle.village.chat.seenAt';

/** 기존 대시보드 `index.html` 첨부 계약과 같은 값 (새 제한을 만들지 않습니다). */
export const MAX_ATTACH_FILES = 3;
export const MAX_ATTACH_BYTES = Math.floor(1.5 * 1024 * 1024);
const IMG_MAX_SIDE = 1280;
const IMG_QUALITY = 0.82;
const IMG_TARGET_BYTES = 640 * 1024;

/* ---------------------------------------------------------------- *
 * 공통 도우미
 * ---------------------------------------------------------------- */
const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export function kstTime(ms) {
  if (!Number.isFinite(ms)) return '—';
  try {
    return new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
    }).format(new Date(ms));
  } catch (error) {
    return new Date(ms).toISOString().slice(5, 16).replace('T', ' ');
  }
}

/** 전송 대상 — 화면 칩('all' · 직원ID, 복수는 staff.ids)과 건물 ID 를 계약 어휘로 옮깁니다.
 *  VILLAGE-V1.1-P — 부서 칩은 없앴고(전체 · 직원 이름만), 대상 미지정(null)은 `none` 입니다. */
export function resolveTarget(spec = null) {
  if (spec == null) {
    return {
      kind: 'none',
      target: { kind: 'none', reason: 'NO_TARGET_SELECTED', staffIds: [] },
      mentions: [],
      label: '대상 미지정',
      reason: 'NO_TARGET_SELECTED',
      note: '지시 대상을 정해 주세요 — @이름으로 입력하거나 입력창 위에서 고릅니다.'
    };
  }
  if (spec.type === 'building') {
    const resolution = forBuilding(spec.id);
    const target = resolution.target;
    if (target.kind === 'none') {
      return {
        kind: 'none',
        target,
        mentions: [],
        label: '실행 직원 없음',
        reason: target.reason ?? 'NO_EXECUTABLE_STAFF',
        note: '이 건물에는 업무를 배정할 수 있는 상주 직원이 없습니다. 전체(@전체)로만 지시할 수 있습니다.'
      };
    }
    return {
      kind: 'building', target, mentions: mentionsForTarget(target),
      label: target.kind === 'department' ? (target.departments ?? []).join(' · ') : '전체', reason: null, note: null
    };
  }
  if (spec.type === 'staff') {
    const requested = (Array.isArray(spec.ids) ? spec.ids : [spec.id]).map(value => String(value ?? '')).filter(Boolean);
    const picked = [];
    const excluded = [];
    const exhaustedIds = exhaustedRecords().map(record => linkStaffId(record.staffId) || record.staffId);
    requested.forEach(id => {
      const resolution = forCharacter(id);
      const entry = STAFF_MAP.find(staff => staff.sceneId === id || staff.contractId === id) ?? null;
      if (resolution.target.kind === 'none') {
        excluded.push({ id, name: entry ? entry.name : id, reason: resolution.target.reason ?? 'NO_EXECUTION_PERMISSION' });
        return;
      }
      const canonical = linkStaffId(resolution.staffId ?? id) || (resolution.staffId ?? id);
      if (exhaustedIds.includes(canonical)) {
        excluded.push({ id, name: entry ? entry.name : id, reason: 'QUOTA_EXHAUSTED' });
        return;
      }
      picked.push({ id: resolution.staffId ?? id, entry, target: resolution.target });
    });
    if (picked.length === 0) {
      const single = requested.length === 1 ? STAFF_MAP.find(staff => staff.sceneId === requested[0] || staff.contractId === requested[0]) ?? null : null;
      const onlyExhausted = excluded.length > 0 && excluded.every(item => item.reason === 'QUOTA_EXHAUSTED');
      return {
        kind: 'none',
        target: { kind: 'none', reason: onlyExhausted ? 'QUOTA_EXHAUSTED' : 'NO_EXECUTION_PERMISSION', staffIds: [] },
        mentions: [],
        label: single ? `${single.name} · 대상 아님` : '대상 아님',
        reason: onlyExhausted ? 'QUOTA_EXHAUSTED' : 'NO_EXECUTION_PERMISSION',
        note: onlyExhausted
          ? `${excluded.map(item => item.name).join(' · ')} 은(는) 토큰 소진이 확인된 상태입니다 — 복귀 근거가 확인되면 자동으로 복귀합니다.`
          : (requested.length === 1
            ? `${excluded[0]?.name || '선택한 직원'} 은(는) 업무 실행 권한이 없어 지시 대상이 아닙니다(조회·자문 전용).`
            : '선택한 직원 중 업무를 받을 수 있는 직원이 없습니다.')
      };
    }
    const staffIds = [...new Set(picked.map(item => item.target.staffIds?.[0] ?? item.id))];
    const target = {
      kind: 'staff',
      staffIds,
      departments: [...new Set(picked.map(item => item.entry?.department).filter(Boolean))]
    };
    return {
      kind: 'staff',
      target,
      mentions: mentionsForTarget(target),
      label: picked.map(item => item.entry?.name || item.id).join(' · '),
      reason: null,
      note: excluded.length ? `${excluded.map(item => item.name).join(' · ')} 은(는) 실행 권한이 없어 제외했습니다.` : null
    };
  }
  if (spec.type === 'dept') {
    const target = { kind: 'department', departments: [spec.dept] };
    return { kind: 'dept', target, mentions: mentionsForTarget(target), label: spec.dept, reason: null, note: null };
  }
  /* VILLAGE-V1.2-P 6 — 토큰 소진이 확인된 직원은 `@전체`에서 자동으로 뺀다.
     (초기화가 확인되면 staff-availability 가 복귀시킨다) */
  const exhausted = exhaustedRecords().map(record => record.staffId);
  const available = DIRECTIVE_STAFF.filter(entry => entry.connected && !exhausted.includes(linkStaffId(entry.staffId) || entry.staffId));
  if (exhausted.length && available.length) {
    const staffIds = available.map(entry => linkStaffId(entry.staffId) || entry.staffId);
    const target = { kind: 'staff', staffIds, departments: [...new Set(available.map(entry => entry.department).filter(Boolean))] };
    const excludedNames = DIRECTIVE_STAFF.filter(entry => exhausted.includes(linkStaffId(entry.staffId) || entry.staffId)).map(entry => entry.name);
    return {
      kind: 'staff',
      target,
      mentions: mentionsForTarget(target),
      label: `전체 직원 (${excludedNames.join(' · ')} 제외)`,
      reason: null,
      note: `${excludedNames.join(' · ')} 은(는) 토큰 소진으로 이번 지시에서 제외했습니다.`
    };
  }
  if (exhausted.length && !available.length) {
    return { kind: 'none', target: { kind: 'none', reason: 'ALL_STAFF_EXHAUSTED', staffIds: [] }, mentions: [], label: '대상 없음', reason: 'ALL_STAFF_EXHAUSTED', note: '토큰 소진으로 지시할 수 있는 직원이 없습니다.' };
  }
  return { kind: 'all', target: { kind: 'all' }, mentions: mentionsForTarget({ kind: 'all' }), label: '전체 직원', reason: null, note: null };
}

/**
 * @멘션 자동 인식 (VILLAGE-V1.1-P)
 *  - 직원은 표시 이름(`@꼬미`)으로만 인식합니다. 별칭·영문 ID 를 쓰지 않습니다.
 *  - `@전체` 는 명시적으로 썼을 때만 전체 대상입니다.
 *  - 개별 멘션이 하나라도 있으면 전체보다 우선합니다(충돌 시 개별 우선).
 *  - 실행 채널이 없는 직원(채티·버핏)의 멘션은 대상에서 빼고 이유를 남깁니다.
 */
export const MENTION_ALL = '@전체';
export const DIRECTIVE_STAFF = directiveStaff();

const STAFF_NAME_BY_ID = new Map(STAFF_MAP.map(entry => [entry.contractId, entry.name]));
export function mentionOf(staffId) {
  const name = STAFF_NAME_BY_ID.get(linkStaffId(staffId) || staffId);
  return name ? '@' + name : null;
}

/**
 * 대상 선택(칩·버튼) → 입력창 앞에 붙일 `@이름 ` 접두사.
 * 직원 선택 버튼과 `@직원명` 직접 입력이 **같은 대상**을 가리키게 하는 한 곳입니다.
 */
export function mentionPrefixFor(spec = null) {
  if (!spec) return '';
  if (spec.type === 'all') return MENTION_ALL + ' ';
  if (spec.type === 'staff') {
    const names = (spec.ids || []).map(id => mentionOf(id)).filter(Boolean);
    return names.length ? names.join(' ') + ' ' : '';
  }
  return '';
}

/** 본문에서 `@이름` 토큰을 뽑습니다. (긴 이름부터 매칭해 부분 일치를 막는다) */
export function parseDirectiveText(text) {
  const source = String(text ?? '');
  const names = DIRECTIVE_STAFF.map(entry => entry.name).sort((a, b) => b.length - a.length);
  const found = [];
  const unknown = [];
  const pattern = /@([가-힣A-Za-z]+)/g;
  let match;
  const known = new Set();
  while ((match = pattern.exec(source)) !== null) {
    const token = match[1];
    if (token === '전체') { known.add(MENTION_ALL); continue; }
    const hit = names.find(name => token === name);
    if (hit) known.add('@' + hit); else unknown.push('@' + token);
  }
  const all = known.has(MENTION_ALL);
  known.forEach(value => { if (value !== MENTION_ALL) found.push(value); });
  return { all, mentions: found, unknown, tokens: [...known] };
}

/**
 * 본문 → 지시 대상. 멘션이 아예 없으면 null(버튼 선택을 덮지 않는다).
 * 반환: { spec, mentions, blocked, all, hadMention }
 */
export function targetSpecFromText(text) {
  const parsed = parseDirectiveText(text);
  if (!parsed.all && parsed.mentions.length === 0) {
    return { spec: null, mentions: [], blocked: parsed.unknown, all: false, hadMention: parsed.unknown.length > 0 };
  }
  const ids = [];
  const blocked = [];
  parsed.mentions.forEach(mention => {
    const entry = DIRECTIVE_STAFF.find(staff => '@' + staff.name === mention);
    if (!entry) return;
    if (!entry.connected) { blocked.push(mention); return; }
    ids.push(entry.staffId);
  });
  if (ids.length) {
    return { spec: { type: 'staff', ids }, mentions: ids.map(mentionOf), blocked, all: false, hadMention: true };
  }
  if (parsed.all) return { spec: { type: 'all' }, mentions: [MENTION_ALL], blocked, all: true, hadMention: true };
  return { spec: null, mentions: [], blocked, all: false, hadMention: true };
}

/** 본문 앞의 멘션만 걷어냅니다(서버가 대상 멘션을 다시 붙이므로 중복을 막는다). */
export function stripLeadingMentions(text) {
  const names = ['전체', ...DIRECTIVE_STAFF.map(entry => entry.name)].sort((a, b) => b.length - a.length);
  let out = String(text ?? '');
  let changed = true;
  while (changed) {
    changed = false;
    const trimmed = out.replace(/^\s+/, '');
    for (const name of names) {
      if (trimmed.startsWith('@' + name)) {
        const rest = trimmed.slice(1 + name.length);
        if (rest === '' || /^\s/.test(rest)) { out = rest; changed = true; break; }
      }
    }
  }
  return out.trim();
}

/** 로그인 계정의 이메일 — 설정 패널에서 **본인에게만** 보여 줍니다(저장소에 값 없음, 세션에서 읽음). */
export function readSessionEmail(win) {
  try {
    const firebase = win && win.firebase;
    const auth = firebase && typeof firebase.auth === 'function' ? firebase.auth() : null;
    const user = auth && auth.currentUser;
    const email = user && typeof user.email === 'string' ? user.email.trim() : '';
    return email || null;
  } catch (error) {
    return null;
  }
}

/** 부트가 남긴 서버 판정 근거(`/ownerVerify` 읽기 결과) — 없으면 null(미확인). */
export function readOwnerVerdict(win) {
  try {
    const verdict = win && win.PAV_OWNER_VERIFY;
    if (!verdict || typeof verdict !== 'object' || typeof verdict.result !== 'string') return null;
    return {
      result: verdict.result,
      detail: verdict.detail || null,
      uid: typeof verdict.uid === 'string' ? verdict.uid : null,
      checkedAt: Number(verdict.checkedAt) || null
    };
  } catch (error) {
    return null;
  }
}

/**
 * 로그인 세션에서만 발신자를 정합니다. 세션이 없으면 `ok:false` 입니다.
 * `ownerMode` — `owner_verified`(소유자 확인) · `not_owner`(허용 계정이지만 소유자 아님) ·
 * `owner_unconfigured`(소유자 스코프 설정 전 — 대표님 발신 불가) · `unauthenticated`.
 * 허용 계정이라는 이유만으로 소유자로 인정하는 폴백은 두지 않습니다(2026-12-03 확정: 소유자 단일 계정).
 */
export function readPrincipal(win) {
  const access = win && win.VillageAccess;
  const state = access && typeof access.authState === 'function' ? access.authState() : null;
  const signedIn = Boolean(state && state.signedIn);
  let allowed = false;
  if (signedIn) {
    try { allowed = typeof access.authorize === 'function' ? access.authorize() !== false : true; } catch (error) { allowed = false; }
  }
  let ownerConfigured = false;
  let ownerVerified = false;
  if (signedIn && allowed) {
    try {
      const status = typeof access.status === 'function' ? access.status() : null;
      ownerConfigured = Boolean(status && status.owner && status.owner.configured);
      if (ownerConfigured && typeof access.canAccess === 'function') {
        const decision = access.canAccess('mandalart');
        ownerVerified = Boolean(decision && decision.allowed === true);
      }
    } catch (error) {
      ownerConfigured = false;
      ownerVerified = false;
    }
  }
  const isOwnerCandidate = signedIn && allowed;
  const uid = isOwnerCandidate && typeof state?.uid === 'string' && state.uid.trim() !== '' ? state.uid.trim() : null;
  /* 배포본에 소유자 UID 주입값이 없을 때는 서버 규칙(/ownerVerify)이 판정한 결과를 쓴다.
     부트가 200 을 받은 경우에만 true 로 올리며, 실패·미확인은 그대로 not_owner/unconfigured 다.
     계정을 바꾼 직후에는 **이전 계정의 판정이 남을 수 있으므로** 판정의 uid 가 지금 세션 uid 와
     같을 때만 믿는다(다른 계정으로 잠깐 대표님 이름으로 보내지는 것을 막는다). */
  if (isOwnerCandidate && !ownerConfigured && win && win.PAV_OWNER_VERIFIED === true) {
    const verdict = win.PAV_OWNER_VERIFY;
    const verdictUid = verdict && typeof verdict.uid === 'string' ? verdict.uid : null;
    if (verdictUid === null || (uid !== null && verdictUid === uid)) {
      ownerConfigured = true;
      ownerVerified = true;
    }
  }
  const isOwner = signedIn && allowed && ownerConfigured && ownerVerified;
  const verdict = allowed ? readOwnerVerdict(win) : null;
  /* 규칙 반영 여부(공개 자식 `/ownerVerify/schema` 탐지)가 확인됐고 서버가 거부했다면
     이 계정은 소유자가 아니라고 말할 수 있다 — 미반영이면 401 이어도 '미확인'으로 남긴다. */
  let ownerMode = !allowed ? 'unauthenticated'
    : (ownerConfigured ? (ownerVerified ? 'owner_verified' : 'not_owner') : 'owner_unconfigured');
  if (ownerMode === 'owner_unconfigured' && verdict && verdict.result === 'not_owner'
    && win && win.PAV_OWNER_RULES_DEPLOYED === true) {
    ownerMode = 'not_owner';
  }
  return {
    authenticated: allowed,
    isOwner,
    ownerMode,
    state: state?.state ?? 'signed_out',
    uid,
    account: state?.account ?? null,
    email: allowed ? readSessionEmail(win) : null,
    ownerVerify: verdict
  };
}

/**
 * 설정 패널이 쓰는 소유자 인증 상태 — 세 가지로만 말합니다.
 *  - `verified`   「소유자 인증됨」      : 대표님 이름으로 보낼 수 있음
 *  - `not_owner`  「소유자 아님(읽기 전용)」: 허용 계정이지만 대표님 이름으로는 못 보냄
 *  - `unknown`    「미확인」             : 로그인 전·판정 전·규칙 미반영·네트워크 실패
 */
export const OWNER_STATUS = Object.freeze({
  VERIFIED: 'verified',
  NOT_OWNER: 'not_owner',
  UNKNOWN: 'unknown'
});

export function ownerStatusView(principal = null, verify = null) {
  const authenticated = Boolean(principal && principal.authenticated === true);
  const mode = principal ? principal.ownerMode : 'unauthenticated';
  const verdict = verify || (principal ? principal.ownerVerify : null) || null;
  if (authenticated && mode === 'owner_verified') {
    return Object.freeze({
      key: OWNER_STATUS.VERIFIED,
      label: '소유자 인증됨',
      tone: 'ok',
      canSendAsOwner: true,
      detail: verdict && verdict.detail === 'rule_allowed'
        ? '서버 확인(/ownerVerify) 허용 — 대표님 이름으로 전송합니다.'
        : '소유자 계정으로 확인되었습니다.'
    });
  }
  if (authenticated && mode === 'not_owner') {
    return Object.freeze({
      key: OWNER_STATUS.NOT_OWNER,
      label: '소유자 아님(읽기 전용)',
      tone: 'warn',
      canSendAsOwner: false,
      detail: '허용 계정이지만 소유자 계정이 아닙니다 — 대화는 읽을 수 있고 대표님 이름으로 보낼 수는 없습니다.'
    });
  }
  if (!authenticated) {
    return Object.freeze({
      key: OWNER_STATUS.UNKNOWN,
      label: '미확인',
      tone: 'unknown',
      canSendAsOwner: false,
      detail: '로그인 세션이 없습니다 — 승인된 Google 계정으로 로그인하면 확인됩니다.'
    });
  }
  return Object.freeze({
    key: OWNER_STATUS.UNKNOWN,
    label: '미확인',
    tone: 'unknown',
    canSendAsOwner: false,
    detail: verdict && verdict.result === 'not_owner'
      ? '서버가 이 계정을 소유자로 확인하지 않았습니다 — 소유자 계정이 아니거나 /ownerVerify 규칙이 아직 반영되지 않았습니다.'
      : (verdict && verdict.result === 'unknown'
        ? '서버 판정을 받지 못했습니다(네트워크·규칙 확인 필요).'
        : '아직 소유자 확인 전입니다 — 아래 「소유자 인증 다시 확인」을 눌러 주세요(규칙을 반영했다면 필요합니다).')
  });
}

/**
 * 설정 패널 HTML — 계정 기능 4종(2026-12-04 대표님 지시).
 *  ① 현재 로그인 계정(이메일)  ② 소유자 인증 상태(소유자 인증됨 / 소유자 아님(읽기 전용) / 미확인)
 *  ③ 로그아웃  ④ 계정 전환 및 재로그인
 * 이메일은 **세션에서 읽은 본인 계정**을 그대로 보여 줍니다(저장소·코드에 값 없음).
 */
export function settingsPanelHtml(snap = {}, { notice = '' } = {}) {
  const principal = (snap && snap.principal) || {};
  const status = ownerStatusView(principal);
  const signedIn = principal.authenticated === true;
  const accountLabel = principal.email || (signedIn ? '이메일을 읽지 못했습니다(세션은 확인됨)' : '로그인 안 됨');
  const hashPrefix = principal.account && principal.account.emailHashPrefix
    ? ' · 해시 ' + esc(String(principal.account.emailHashPrefix).slice(0, 8)) + '…'
    : '';
  const verdictLine = principal.ownerVerify
    ? '서버 판정: ' + esc(principal.ownerVerify.result) + (principal.ownerVerify.detail ? ' (' + esc(principal.ownerVerify.detail) + ')' : '')
    : '서버 판정 기록 없음';
  const counts = (snap && snap.counts) || {};
  const messages = Array.isArray(snap && snap.messages) ? snap.messages.length : 0;
  return `
      <div class="vd-set-row"><span>로그인 계정</span><b data-vd="account-email" title="Firebase 로그인 세션의 계정입니다">${esc(accountLabel)}</b></div>
      <div class="vd-set-row"><span>허용 계정</span><b>${signedIn ? '확인됨' : '—'}${hashPrefix}</b></div>
      <div class="vd-set-row"><span>소유자 인증</span><b class="vd-set-owner is-${esc(status.tone)}" data-vd="owner-status">${esc(status.label)}</b></div>
      <p class="vd-set-detail" data-vd="owner-detail">${esc(status.detail)}<br>${verdictLine}</p>
      <div class="vd-set-row"><span>방</span><b>pickle-office · /messages</b></div>
      <div class="vd-set-row"><span>대화</span><b>${messages}건 · 회신 대기 ${Number(counts.open) || 0}건</b></div>
      <p class="vd-set-note">계정 정보는 Firebase 로그인 세션에서만 읽습니다(화면에 저장하지 않음). 발신자는 세션에서만 정해지며 '말하는 사람' 선택은 없습니다. 대화 전체 삭제는 보안 규칙(작성자 단위 권한)으로 막혀 있어 이 화면에서 지울 수 없고, 메시지는 그대로 보존됩니다.</p>
      <div class="vd-set-actions">
        ${signedIn ? '<button class="vd-set-btn" type="button" data-vd-switch>계정 전환</button>' : ''}
        ${signedIn && status.key !== OWNER_STATUS.VERIFIED ? '<button class="vd-set-btn" type="button" data-vd-reverify>소유자 인증 다시 확인</button>' : ''}
        ${signedIn ? '<button class="vd-set-btn is-quiet" type="button" data-vd-signout>로그아웃</button>' : ''}
        <a class="vd-set-link" href="index.html">기존 대시보드에서 열기</a>
      </div>
      ${notice ? `<p class="vd-set-notice">${esc(notice)}</p>` : ''}`;
}

/**
 * 브라우저가 쓰는 지시 한 건을 만든다 (FINAL-K02).
 *  1) 기존 기능 통합의 `buildMessage` 로 형식을 맞추고
 *  2) 로그인 계정 UID 를 `authorUid` 로 붙이고 (규칙이 작성자 단위 변조·삭제를 가릴 수 있게)
 *  3) 라이브 계약(`validateMessage`)을 통과할 때만 돌려준다.
 * 실패하면 `send()` 는 POST 하지 않습니다 — 규칙에서 거부될 값을 미리 막습니다.
 */
export function buildLiveDirective({ sender, target, text, authorUid = null, attachments = [], replyTo = '', clock = () => Date.now() } = {}) {
  const built = buildMessage({ sender, target, text, attachments, replyTo, clock });
  if (!built.ok) return built;
  if (built.message.senderId !== 'boss') {
    return { ok: false, reason: 'BROWSER_SENDER_MUST_BE_BOSS', detail: { senderId: built.message.senderId, layer: LIVE_CONTRACT_LAYER } };
  }
  const uid = typeof authorUid === 'string' ? authorUid.trim() : '';
  if (uid === '') {
    return { ok: false, reason: 'AUTHOR_UID_REQUIRED', detail: { layer: LIVE_CONTRACT_LAYER } };
  }
  const message = { ...built.message, authorUid: uid };
  const report = validateMessage(message, { now: clock() });
  if (!report.ok) return { ok: false, reason: 'CONTRACT_VIOLATION', errors: report.errors };
  return { ok: true, message, validation: { ok: true, errors: [], warnings: report.warnings } };
}

/** 이 메시지가 지금 상태에서 `pending`(재시도) 으로 갈 수 있는지 — 규칙·워커와 같은 전이표. */
export function canRetry(message) {
  return canTransition(message ? message.status : '', 'pending');
}

const REASON_TEXT = Object.freeze({
  AUTHENTICATED_SESSION_REQUIRED: '로그인이 필요합니다. 승인된 Google 계정으로 로그인한 뒤 보낼 수 있습니다.',
  SENDER_NOT_IDENTIFIED: '이 계정은 대표님(소유자) 계정으로 확인되지 않아 대표님 이름으로 보내지 않습니다.',
  NO_MENTION_TARGET: '지시 대상이 없습니다. @전체 또는 실행 직원을 대상으로 골라 주세요.',
  NO_TARGET_SELECTED: '지시 대상을 정해 주세요 — @이름으로 입력하거나 입력창 위에서 고릅니다.',
  STAFF_NOT_CONNECTED: '이 직원은 실행 채널이 연결되지 않아 지시를 받을 수 없습니다.',
  DUPLICATE_IGNORED: '같은 지시가 방금 저장되어 중복 전송하지 않았습니다.',
  TEXT_REQUIRED: '지시 내용을 입력해 주세요.',
  ATTACHMENT_TOO_LARGE: '첨부는 한 건당 합계 1.5MB까지 붙일 수 있습니다.',
  ATTACHMENT_LIMIT: '첨부는 한 번에 3개까지 붙일 수 있습니다.',
  AUTHOR_UID_REQUIRED: '로그인 계정 확인 전에는 보낼 수 없습니다. 새로고침 후 승인된 Google 계정으로 다시 로그인해 주세요.',
  BROWSER_SENDER_MUST_BE_BOSS: '화면에서는 대표님 이름으로만 보낼 수 있습니다.',
  CONTRACT_VIOLATION: '메시지 형식이 계약과 맞지 않아 보내지 않았습니다.',
  TRANSITION_NOT_ALLOWED: '지금 상태에서는 재시도할 수 없습니다.'
});

/* ---------------------------------------------------------------- *
 * 실시간 지시 — 기존 `/messages` 방 재사용 (REST, 같은 메시지 한 건 형식)
 * ---------------------------------------------------------------- */
export function createRealtimeDirectiveRoom({
  win = window, doc = document, demo = false, office = null, pollMs = CHAT_POLL_MS, clock = () => Date.now()
} = {}) {
  function readSeen() {
    try {
      const store = win.localStorage;
      const value = store && typeof store.getItem === 'function' ? store.getItem(CHAT_SEEN_KEY) : null;
      return Number(value) || 0;
    } catch (error) {
      return 0;
    }
  }

  const state = {
    targetSpec: null,          // VILLAGE-V1.1-P — 기본 대상 없음. @멘션 또는 버튼으로만 정한다.
    targetSource: null,        // 'text' | 'button' | 'profile' — 입력창 동기화 판단용
    messages: [],
    status: 'idle',      // idle | loading | live | offline | auth
    transport: 'polling', // polling | realtime | idle — 화면 진단용
    unsubscribe: null,
    error: null,
    sending: false,
    lastReadAt: null,
    seenAt: readSeen(),
    open: false,
    lastSent: null,            // { signature, at } — 중복 저장 방지
    readUid: null,
    readRetryAt: 0,
    fallbackAt: 0,
    metaAt: null,              // /meta/lastMessageAt 마지막 확인값 — 바뀔 때만 대화를 다시 읽는다
    watchAlerted: []           // 이미 알린 지연 메시지 키(세션)
  };
  let timer = null;

  function base(path) { return CHAT_DB_URL + path; }

  async function token() {
    const firebase = win.firebase;
    if (firebase && typeof firebase.initializeApp === 'function' && Array.isArray(firebase.apps) && firebase.apps.length === 0) {
      // 접근제어 부트가 먼저 초기화하지만, 같은 출처에서 다시 열린 경우를 대비해 같은 설정으로 한 번만 초기화합니다.
      try { firebase.initializeApp(FIREBASE_WEB_CONFIG); } catch (error) { /* 이미 초기화됨 */ }
    }
    const auth = firebase && typeof firebase.auth === 'function' ? firebase.auth() : null;
    const user = auth && auth.currentUser;
    if (!user || typeof user.getIdToken !== 'function') throw new Error('AUTH_REQUIRED');
    return user.getIdToken();
  }

  async function request(method, path, body = null, { auth = true } = {}) {
    const url = base(path);
    const headers = {};
    let full = url;
    if (auth) {
      const t = await token();
      /* 경로에 쿼리(orderBy/limitToLast)가 이미 있으면 & 로 잇는다. */
      full = url + (url.indexOf('?') === -1 ? '?' : '&') + 'auth=' + encodeURIComponent(t);
      if (body != null) headers['Content-Type'] = 'application/json';
    }
    const res = await win.fetch(full, {
      method,
      headers,
      body: body == null ? undefined : JSON.stringify(body)
    });
    if (!res.ok) throw new Error('HTTP_' + res.status);
    if (method === 'DELETE') return null;
    return res.json();
  }

  function sorted(list) {
    return (list || [])
      .filter(item => item && typeof item === 'object')
      .map(item => ({ key: item.key, ...item.message }))
      .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0));
  }

  /* 읽은 값을 화면 상태로 반영하고 변경 이벤트를 한 번만 쏜다(REST 폴링·실시간 구독 공통 경로).
     merge=true 는 증분 조회(최근 몇십 건)일 때 — 이미 들고 있던 이전 대화를 지우지 않고 덮어쓴다. */
  function applyEntries(entries, { merge = false } = {}) {
    if (merge && state.messages.length) {
      const by = new Map();
      state.messages.forEach((message) => { if (message && message.key) by.set(message.key, message); });
      (entries || []).forEach((entry) => { if (entry && entry.key) by.set(entry.key, { key: entry.key, ...entry.message }); });
      state.messages = [...by.values()]
        .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0))
        .slice(-(CHAT_MESSAGES_LIMIT * 2));
    } else {
      state.messages = sorted(entries);
    }
    state.status = 'live';
    state.error = null;
    state.lastReadAt = clock();
    if (doc && typeof doc.dispatchEvent === 'function' && typeof win.CustomEvent === 'function') {
      doc.dispatchEvent(new win.CustomEvent('pav:chat-updated', { detail: snapshot() }));
    }
    return state;
  }

  /*
   * 실시간 구독(Firebase RTDB SDK) — 2026-12-03 대표님 지시 2항.
   *  - 폴링과 **같은 쿼리**(`createdAt` 정렬 · 최근 CHAT_MESSAGES_LIMIT 건)만 구독한다(과거 기록 삭제 없음).
   *  - SDK 가 없거나 구독이 거부되면(권한·네트워크) 조용히 REST 폴링으로 되돌아간다.
   */
  function subscribe() {
    if (state.unsubscribe) return true;
    const firebase = win.firebase;
    if (!firebase || typeof firebase.database !== 'function') return false;
    let ref = null;
    try {
      if (typeof firebase.initializeApp === 'function' && Array.isArray(firebase.apps) && firebase.apps.length === 0) {
        firebase.initializeApp(FIREBASE_WEB_CONFIG);
      }
      ref = firebase.database().ref(CHAT_MESSAGES_PATH)
        .orderByChild('createdAt')
        .limitToLast(CHAT_MESSAGES_LIMIT);
    } catch (error) {
      return false;
    }
    const onValue = (snapshot) => {
      const raw = snapshot && typeof snapshot.val === 'function' ? snapshot.val() : null;
      const entries = raw && typeof raw === 'object' ? Object.entries(raw).map(([key, message]) => ({ key, message })) : [];
      state.transport = 'realtime';
      applyEntries(entries);
    };
    try {
      ref.on('value', onValue, (error) => {
        /* 구독 실패 → 폴링으로 복구(화면이 빈 채로 남지 않는다) */
        state.transport = 'polling';
        state.error = 'REALTIME_' + String((error && error.code) || 'ERROR');
        startPolling();
        refresh();
      });
    } catch (error) {
      return false;
    }
    state.transport = 'realtime';
    state.unsubscribe = () => { try { ref.off('value', onValue); } catch (error) { /* 무시 */ } };
    return true;
  }

  function startPolling() {
    if (timer) return;
    timer = win.setInterval(() => {
      if (doc && doc.visibilityState === 'hidden') return;
      refresh({ delta: true });
    }, pollMs);
  }

  /* `/meta/lastMessageAt.json`(13B) — 이 값이 그대로면 대화를 다시 받지 않는다. */
  async function metaStamp() {
    try {
      const value = Number(await request('GET', CHAT_META_PATH + '/lastMessageAt.json'));
      return Number.isFinite(value) && value > 0 ? value : null;
    } catch (error) {
      if (isReadBlocked(error)) throw error;
      return null;
    }
  }

  function isReadBlocked(error) {
    return /^(AUTH_REQUIRED|HTTP_(401|402|403|429))$/.test(String(error?.message || error));
  }

  async function refresh(options = {}) {
    const delta = options.delta === true;
    const uidNow = () => win.firebase?.auth?.()?.currentUser?.uid ?? null;
    const uid = uidNow();
    if (state.status === 'loading' || doc?.visibilityState === 'hidden') return state;
    if (state.readUid !== uid) {
      state.readUid = uid;
      state.readRetryAt = 0;
      state.fallbackAt = 0;
      state.metaAt = null;
    }
    if (clock() < state.readRetryAt) return state;
    const previousStatus = state.status;
    state.status = 'loading';
    try {
      /* 전체·증분 모두 meta(13B)를 먼저 본다 — 전체 조회 뒤에도 값을 기억해 두면 다음 폴링은 13B 만 쓴다. */
      const stamp = await metaStamp();
      if (delta) {
        /* 2026-12-03 P0 — 새 글이 없으면 13B 만 쓰고 돌아간다(예전에는 5초·20초마다 594KB). */
        if (stamp !== null && stamp === state.metaAt && state.lastReadAt != null) {
          state.status = 'live';
          return state;
        }
      }
      if (uidNow() !== uid || doc?.visibilityState === 'hidden' || (stamp === null && clock() < state.fallbackAt)) {
        state.status = previousStatus;
        return state;
      }
      if (stamp === null) state.fallbackAt = clock() + 300000;
      const raw = delta
        ? await request('GET', CHAT_MESSAGES_PATH + '.json?orderBy=' + encodeURIComponent('"createdAt"') + '&limitToLast=' + CHAT_FALLBACK_LIMIT)
        : await request('GET', CHAT_MESSAGES_PATH + '.json?orderBy=' + encodeURIComponent('"createdAt"') + '&limitToLast=' + CHAT_MESSAGES_LIMIT);
      if (uidNow() !== uid) { state.status = previousStatus; return state; }
      const entries = raw && typeof raw === 'object'
        ? Object.entries(raw).map(([key, message]) => ({ key, message }))
        : [];
      if (stamp !== null) state.metaAt = stamp;
      state.transport = state.transport === 'realtime' ? 'realtime' : 'polling';
      return applyEntries(entries, { merge: delta });
    } catch (error) {
      const code = String(error && error.message || error);
      if (uidNow() !== uid) { state.status = previousStatus; return state; }
      state.readRetryAt = clock() + (isReadBlocked(error) ? 900000 : 300000);
      state.status = code === 'AUTH_REQUIRED' || code === 'HTTP_401' || code === 'HTTP_403' ? 'auth' : 'offline';
      state.error = code;
      if (doc && typeof doc.dispatchEvent === 'function' && typeof win.CustomEvent === 'function') {
        doc.dispatchEvent(new win.CustomEvent('pav:chat-updated', { detail: snapshot() }));
      }
      return state;
    }
  }

  /* 첨부 한 건 — dataUrl(base64 업로드)과 url/src(공개 주소)를 같은 계약으로 받습니다.
     2026-12-04 대표님 지시: 피클이 보낸 사진 답변도 말풍선에 그려야 합니다. */
  function normalizeAttachments(list) {
    const out = [];
    const pick = (value) => {
      const text = typeof value === 'string' ? value.trim() : '';
      return text && (/^data:image\/(png|jpe?g|webp|gif|avif|bmp);base64,/i.test(text) || /^https?:\/\/[^\s"'<>]+$/i.test(text)) ? text : '';
    };
    (Array.isArray(list) ? list : []).slice(0, MAX_ATTACH_FILES).forEach(file => {
      if (!file || typeof file !== 'object') return;
      const dataUrl = pick(file.dataUrl) || pick(file.url) || pick(file.src) || pick(file.href)
        || pick(file.link) || pick(file.image) || pick(file.imageUrl);
      if (!dataUrl) return;
      const isImage = file.kind === 'image' || /^image\//i.test(String(file.type || ''))
        || dataUrl.indexOf('data:image/') === 0
        || (/^https?:\/\//i.test(dataUrl) && /\.(png|jpe?g|webp|gif|avif|bmp)(\?[^\s"'<>]*)?(#.*)?$/i.test(dataUrl));
      const size = Number(file.size);
      out.push({
        name: typeof file.name === 'string' && file.name ? file.name : (isImage ? '사진' : '파일'),
        type: typeof file.type === 'string' ? file.type : '',
        size: Number.isFinite(size) && size >= 0 ? Math.floor(size) : (dataUrl.indexOf('data:') === 0 ? Math.floor(dataUrl.length * 3 / 4) : 0),
        kind: isImage ? 'image' : 'file',
        dataUrl
      });
    });
    return out;
  }

  /**
   * 지시 저장 — 기존 방에 `status: pending` 한 건을 씁니다.
   * @param {string} text 본문(없어도 첨부가 있으면 저장)
   * @param {{attachments?: Array, replyTo?: string, targetSpec?: object|null, source?: string, resetTarget?: boolean}} options
   *   `targetSpec` 을 주면 그 대상으로만 보냅니다(직원 프로필 직접 지시). 없으면 화면에서 고른 대상.
   *   기본은 보낸 뒤 대상을 비웁니다(`resetTarget !== false`).
   */
  async function send(text, options = {}) {
    const body = stripLeadingMentions(text);
    const attachments = normalizeAttachments(options.attachments);
    if (body === '' && attachments.length === 0) return { ok: false, reason: 'TEXT_REQUIRED' };
    const total = attachments.reduce((sum, file) => sum + (Number(file.size) || 0), 0);
    if (total > MAX_ATTACH_BYTES) return { ok: false, reason: 'ATTACHMENT_TOO_LARGE' };
    const spec = Object.prototype.hasOwnProperty.call(options, 'targetSpec') ? options.targetSpec : state.targetSpec;
    const resolution = resolveTarget(spec);
    const target = resolution.target;
    if (resolution.kind === 'none') {
      return { ok: false, reason: resolution.reason === 'NO_EXECUTION_PERMISSION' ? 'NO_MENTION_TARGET' : (resolution.reason || 'NO_TARGET_SELECTED'), note: resolution.note };
    }
    const principal = readPrincipal(win);
    const sender = resolveSender(principal);
    if (!sender.ok) return { ok: false, reason: sender.reason ?? 'AUTHENTICATED_SESSION_REQUIRED' };
    /* 같은 대상·같은 본문을 4초 안에 두 번 보내면 중복 저장이다(화면 두 곳에서 누른 경우) */
    const signature = JSON.stringify({ target: resolution.mentions, body, files: attachments.map(file => file.name + ':' + file.size) });
    const now = clock();
    if (state.lastSent && state.lastSent.signature === signature && now - state.lastSent.at < 4000) {
      return { ok: false, reason: 'DUPLICATE_IGNORED' };
    }
    const built = buildLiveDirective({ sender, target, text: body, authorUid: principal.uid, attachments, replyTo: typeof options.replyTo === 'string' ? options.replyTo : '', clock });
    if (!built.ok) return { ok: false, reason: built.reason ?? 'NO_MENTION_TARGET', errors: built.errors ?? null };
    state.sending = true;
    try {
      await request('POST', CHAT_MESSAGES_PATH + '.json', built.message);
      state.lastSent = { signature, at: now };
      await request('PATCH', CHAT_META_PATH + '.json', { lastMessageAt: built.message.createdAt, lastSenderId: built.message.senderId })
        .catch(() => null);
      state.metaAt = built.message.createdAt;
      state.sending = false;
      /* 보낸 뒤 대상 초기화 — 다음 지시는 다시 대상을 정해야 한다(VILLAGE-V1.1-P) */
      if (options.resetTarget !== false) {
        state.targetSpec = null;
        state.targetSource = null;
      }
      await refresh({ delta: true });
      return { ok: true, message: built.message, target: resolution.mentions };
    } catch (error) {
      state.sending = false;
      const code = String(error && error.message || error);
      state.status = code === 'AUTH_REQUIRED' || code === 'HTTP_401' ? 'auth' : 'offline';
      state.error = code;
      return { ok: false, reason: code };
    }
  }

  async function retry(key) {
    if (!key) return { ok: false, reason: 'KEY_REQUIRED' };
    const found = state.messages.find(message => message.key === key);
    const transition = canRetry(found);
    if (!transition.ok) return { ok: false, reason: transition.reason };
    const nextCount = (Number(found && found.retryCount) || 0) + 1;
    try {
      await request('PATCH', `${CHAT_MESSAGES_PATH}/${encodeURIComponent(key)}.json`, {
        status: 'pending', retryCount: nextCount, retriedAt: clock(), errorReason: ''
      });
      /* 2026-12-03 P0 — 재시도 사실을 /meta 에도 남겨, 5분 감시(꼬미)가 13B 선확인만으로 이 재시도를 알아채게 한다.
         (상태만 바꾸면 createdAt 이 그대로라 '변경분 조회'에 잡히지 않는다.) */
      await request('PATCH', CHAT_META_PATH + '.json', { lastMessageAt: clock(), lastSenderId: 'boss' })
        .catch(() => null);
      state.metaAt = null;
      await refresh({ delta: true });
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: String(error && error.message || error) };
    }
  }

  /**
   * 대화 전체 삭제 — FINAL-K02 보안 규칙에서 부모 `/messages` 의 쓰기를 닫아
   * `DELETE /messages.json` 은 403 입니다. 화면에서도 버튼을 없앴고, 남은 호출이 있어도
   * 네트워크로 나가지 않게 여기서 막습니다(전체 삭제 비활성 · 개별 글은 보존).
   */
  async function clearAll() {
    return { ok: false, reason: 'ROOM_CLEAR_DISABLED' };
  }

  /** 채팅을 열어 본 시각 — 배지 계산 기준. 로그아웃 시 접근제어가 `pickle.village.*` 저장소를 지웁니다. */
  function markSeen() {
    state.seenAt = clock();
    try {
      const store = win.localStorage;
      if (store && typeof store.setItem === 'function') store.setItem(CHAT_SEEN_KEY, String(state.seenAt));
    } catch (error) {
      /* 저장할 수 없어도 이번 화면에서는 동작한다 */
    }
    return state.seenAt;
  }

  function start() {
    state.open = true;
    if (timer || state.unsubscribe) return;
    /* 실시간 구독이 되면 폴링을 돌리지 않는다(5초 전체 조회 → 변경 시에만 수신).
       구독의 첫 스냅샷이 곧 데이터이므로 REST 로 같은 200건을 한 번 더 받지 않는다(2026-12-03 P0 — 페이지당 1.2MB → 594KB).
       권한·네트워크로 스냅샷이 늦으면 4초 뒤 한 번 REST 로 채운다. */
    if (subscribe()) {
      if (typeof win.setTimeout === 'function') {
        win.setTimeout(() => { if (state.status === 'idle') refresh(); }, 4000);
      }
      return;
    }
    refresh();
    startPolling();
  }
  function stop() {
    state.open = false;
    if (timer) { win.clearInterval(timer); timer = null; }
    if (state.unsubscribe) { state.unsubscribe(); state.unsubscribe = null; state.transport = 'idle'; }
  }
  function setTarget(spec, source = 'button') {
    state.targetSpec = spec || null;
    state.targetSource = spec ? source : null;
    return resolveTarget(state.targetSpec);
  }
  /** 직원 프로필에서 바로 보내기 — 화면의 대상 선택을 건드리지 않고 그 직원에게만 보낸다. */
  async function sendTo(staffId, text, options = {}) {
    if (!isDirectiveConnected(staffId)) return { ok: false, reason: 'STAFF_NOT_CONNECTED' };
    return send(text, { ...options, targetSpec: { type: 'staff', ids: [staffId] }, source: 'profile', resetTarget: false });
  }
  /** 응답 감시 — 뭉치 주담당 → 꼬미 1차 → 포로리 2차. 5분+ 미응답은 '지연'으로만 표시한다.
   *  감시기 생존 근거(heartbeat)는 실제 값만 씁니다 — 없으면 '미확인'으로 두고 정상 단정을 하지 않습니다(뭉치 #5 D3). */
  function watch(now = clock()) {
    const ledger = {};
    (win.PAV_TOKEN_LEDGER && typeof win.PAV_TOKEN_LEDGER === 'object') ? Object.assign(ledger, win.PAV_TOKEN_LEDGER) : null;
    const watcherStatus = win.PAV_WATCH_STATUS && typeof win.PAV_WATCH_STATUS === 'object' ? win.PAV_WATCH_STATUS : {};
    const result = evaluateAgentWatch({
      messages: state.messages,
      nowMs: now,
      primaryWatcherStatus: watcherStatus,
      backupWatcherAvailable: typeof win.PAV_BACKUP_WATCHER_AVAILABLE === 'boolean' ? win.PAV_BACKUP_WATCHER_AVAILABLE : true,
      tokenLedger: ledger,
      alreadyAlertedIds: state.watchAlerted
    });
    result.delayedMessages.forEach(item => {
      if (item.shouldAlert && !state.watchAlerted.includes(item.id)) state.watchAlerted.push(item.id);
    });
    return result;
  }
  function snapshot() {
    const resolution = resolveTarget(state.targetSpec);
    return {
      status: state.status,
      error: state.error,
      sending: state.sending,
      target: state.targetSpec,
      targetSource: state.targetSource,
      targetLabel: resolution.label,
      mentions: resolution.mentions,
      note: resolution.note,
      blocked: resolution.kind === 'none',
      counts: directiveCounts(state.messages),
      unread: unreadCount(state.messages, state.seenAt),
      seenAt: state.seenAt,
      messages: state.messages.map(message => ({
        key: message.key, sender: message.sender, senderId: message.senderId, text: message.text,
        createdAt: message.createdAt, status: message.status, mentions: message.mentions ?? [],
        replyTo: message.replyTo ?? '', replyToSender: message.replyToSender ?? '',
        replyToExcerpt: message.replyToExcerpt ?? '', replyToHasImage: message.replyToHasImage === true,
        retryCount: message.retryCount ?? 0, errorReason: message.errorReason ?? '',
        attachments: normalizeAttachments(message.attachments)
      })),
      principal: readPrincipal(win),
      lastReadAt: state.lastReadAt,
      watch: watch(),
      contract: { layer: LIVE_CONTRACT_LAYER, room: LIVE_CHAT_ROOM, version: LIVE_MESSAGE_VERSION, requires: 'authorUid' }
    };
  }

  return Object.freeze({
    state, refresh, send, sendTo, retry, clearAll, start, stop, setTarget, markSeen, snapshot, watch,
    resolveTarget: () => resolveTarget(state.targetSpec),
    says: () => ({ targetSpec: state.targetSpec, targetSource: state.targetSource })
  });
}

/* ---------------------------------------------------------------- *
 * 실시간 지시 UI — `AI 직원 관리` 패널 안쪽
 * ---------------------------------------------------------------- */

/**
 * 스크롤이 바닥(가장 최근 메시지)에 가까운지 — 카톡식 자동 스크롤 판정.
 * 과거 대화를 읽는 중(바닥에서 떨어져 있음)에는 강제로 끌어내리지 않습니다.
 */
export function isNearBottom({ scrollTop = 0, clientHeight = 0, scrollHeight = 0, threshold = 48 } = {}) {
  const top = Number(scrollTop) || 0;
  const height = Number(clientHeight) || 0;
  const total = Number(scrollHeight) || 0;
  const gap = Number(threshold) || 0;
  const distance = Math.max(0, total - top - height);
  return distance <= Math.max(0, gap);
}

function fmtBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return value + 'B';
  if (value < 1024 * 1024) return (value / 1024).toFixed(value < 10240 ? 1 : 0) + 'KB';
  return (value / (1024 * 1024)).toFixed(2) + 'MB';
}

function dataUrlBytes(dataUrl) {
  const text = String(dataUrl || '');
  const index = text.indexOf(',');
  if (index < 0) return 0;
  const body = text.slice(index + 1);
  const pad = body.slice(-2) === '==' ? 2 : body.slice(-1) === '=' ? 1 : 0;
  return Math.max(0, Math.floor(body.length * 3 / 4) - pad);
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('read-failed'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image-failed'));
    img.src = src;
  });
}

function encodeCanvas(canvas, type, quality) {
  try {
    const dataUrl = canvas.toDataURL(type, quality);
    return dataUrl.indexOf('data:' + type) === 0 ? dataUrl : '';
  } catch (error) {
    return '';
  }
}

/** 사진 축소·압축 — 대시보드와 같은 값(긴 변 1280px·품질 0.82 → 목표 640KB). */
function compressImage(file) {
  return readAsDataUrl(file).then(loadImage).then(img => {
    const ow = img.naturalWidth || img.width || 1;
    const oh = img.naturalHeight || img.height || 1;
    const steps = [];
    [IMG_MAX_SIDE, 1024, 800].forEach((side) => {
      [IMG_QUALITY, 0.7, 0.6].forEach((quality) => steps.push({ side, quality }));
    });
    let last = null;
    for (const step of steps) {
      const long = Math.max(ow, oh) || 1;
      const scale = long > step.side ? step.side / long : 1;
      const width = Math.max(1, Math.round(ow * scale));
      const height = Math.max(1, Math.round(oh * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = encodeCanvas(canvas, 'image/webp', step.quality) || encodeCanvas(canvas, 'image/jpeg', step.quality);
      if (!dataUrl) return null;
      last = { dataUrl, size: dataUrlBytes(dataUrl), width, height };
      if (last.size <= IMG_TARGET_BYTES) return last;
    }
    return last;
  }).catch(() => null);
}

/** 파일 목록 → 전송 계약 형식(첨부 3건 · 합계 1.5MB). 직원 프로필 입력창과 공용으로 쓴다. */
export async function prepareAttachments(fileList) {
  const items = [];
  const errors = [];
  for (const file of Array.from(fileList || [])) {
    if (items.length >= MAX_ATTACH_FILES) { errors.push('ATTACHMENT_LIMIT'); break; }
    let item = null;
    if (String(file && file.type || '').startsWith('image/')) {
      const out = await compressImage(file);
      if (out) item = { name: file.name || '사진', type: 'image/webp', size: out.size, kind: 'image', dataUrl: out.dataUrl };
    } else {
      const dataUrl = file ? await readAsDataUrl(file).catch(() => null) : null;
      if (dataUrl) item = { name: file.name || '파일', type: file.type || '', size: file.size || dataUrlBytes(dataUrl), kind: 'file', dataUrl };
    }
    if (!item) { errors.push('FILE_READ_FAILED'); continue; }
    const total = items.reduce((sum, entry) => sum + (Number(entry.size) || 0), 0);
    if (total + item.size > MAX_ATTACH_BYTES) { errors.push('ATTACHMENT_TOO_LARGE'); continue; }
    items.push(item);
  }
  return { items, errors };
}

export function createChatPanel({ doc, room, staff, onOpenProfile = null } = {}) {
  const root = doc.getElementById('sbChat');
  if (!root) return null;
  const board = doc.getElementById('staffBoard');
  const view = doc.defaultView || null;
  let settingsOpen = false;
  let filterOpen = false;
  let notice = '';
  let bound = false;
  let pendingNew = 0;
  let stick = true;
  const atts = [];

  function logEl() {
    return root ? root.querySelector('[data-vd="log"]') : null;
  }

  /** 로그를 최신(맨 아래)으로 내립니다. 처음 채울 때는 애니메이션 없이 바로. */
  function scrollLatest(behavior = 'auto') {
    const log = logEl();
    if (!log) return;
    const startTop = log.scrollTop;
    const toBottom = () => { log.scrollTop = log.scrollHeight; };
    if (behavior === 'smooth' && typeof log.scrollTo === 'function') {
      try { log.scrollTo({ top: log.scrollHeight, behavior: 'smooth' }); } catch (error) { toBottom(); }
    } else {
      toBottom();
    }
    // 글꼴·첨부 그림이 늦게 자리를 잡으면 높이가 바뀝니다 — 한 번 더 바닥을 맞춥니다.
    const settle = () => { if (isNearBottom({ scrollTop: log.scrollTop, clientHeight: log.clientHeight, scrollHeight: log.scrollHeight, threshold: 4 })) log.scrollTop = log.scrollHeight; };
    // 부드러운 스크롤이 막힌 환경(웹뷰·헤드리스)에서도 바닥에 닿게 — 사용자가 그 사이 위로 올렸으면 그대로 둡니다.
    const finish = () => {
      if (log.scrollTop < startTop) return; // 읽으려고 올린 경우는 건드리지 않는다
      settle();
      if (!isNearBottom({ scrollTop: log.scrollTop, clientHeight: log.clientHeight, scrollHeight: log.scrollHeight, threshold: 4 })) toBottom();
    };
    const raf = view && typeof view.requestAnimationFrame === 'function' ? view.requestAnimationFrame.bind(view) : null;
    if (raf) raf(settle);
    const timer = view && typeof view.setTimeout === 'function' ? view.setTimeout.bind(view) : null;
    if (timer) {
      timer(settle, 120);
      if (behavior === 'smooth') timer(finish, 320);
    }
  }

  function paintNewBadge() {
    const badge = root && root.querySelector('[data-vd="newmsg"]');
    if (!badge) return;
    if (pendingNew > 0) {
      badge.hidden = false;
      const count = badge.querySelector('[data-vd="newcount"]');
      if (count) count.textContent = String(pendingNew);
      else badge.textContent = '새 메시지 ' + pendingNew;
    } else {
      badge.hidden = true;
    }
  }

  function clearNewBadge() {
    pendingNew = 0;
    paintNewBadge();
  }

  function setNotice(text) { notice = String(text || ''); }

  function activeDepartments() {
    const spec = room.state.targetSpec || { type: 'all' };
    if (spec.type === 'dept') return [spec.dept];
    const resolution = room.resolveTarget();
    return (resolution.target && resolution.target.departments) || [];
  }

  function chipsHtml() {
    const spec = room.state.targetSpec;
    const isAll = Boolean(spec && spec.type === 'all');
    const selected = new Set(spec && spec.type === 'staff' ? (spec.ids || []) : []);
    /* 대상은 `전체` 와 직원 이름만 — 부서 버튼은 없앴다(VILLAGE-V1.1-P).
       실행 채널이 없는 직원은 이름은 보이되 누를 수 없게 구분한다. */
    const chip = (value, label, on, attr = 'data-vd-target', extra = '') => `<button class="vd-chip${on ? ' is-on' : ''}" type="button" ${attr}="${esc(value)}" aria-pressed="${on ? 'true' : 'false'}" ${extra}>${esc(label)}</button>`;
    /* VILLAGE-V1.2-P 6 — 지금 확인된 소진만 잠그고('소진'), 이력만 있는 직원은 '미확인'으로 표시한다. */
    const records = exhaustedHistory();
    const exhaustedIds = records.filter(record => availabilityOf(record) === AVAILABILITY.QUOTA_EXHAUSTED).map(record => linkStaffId(record.staffId) || record.staffId);
    const unknownIds = records.filter(record => availabilityOf(record) === AVAILABILITY.UNKNOWN).map(record => linkStaffId(record.staffId) || record.staffId);
    const staffChips = DIRECTIVE_STAFF.map(entry => {
      const id = linkStaffId(entry.staffId) || entry.staffId;
      const on = selected.has(id) || selected.has(entry.staffId);
      if (!entry.connected) {
        return `<button class="vd-chip is-off" type="button" data-vd-off="${esc(entry.staffId)}" aria-disabled="true" title="${esc(entry.note || '실행 채널 미연결')}">${esc(entry.name)}<small>미연결</small></button>`;
      }
      if (exhaustedIds.includes(id)) {
        return `<button class="vd-chip is-off" type="button" data-vd-off="${esc(entry.staffId)}" aria-disabled="true" title="토큰 소진이 확인된 상태입니다 — 복귀 근거가 확인되면 자동 복귀합니다">${esc(entry.name)}<small>소진</small></button>`;
      }
      if (unknownIds.includes(id)) {
        return `<button class="vd-chip${on ? ' is-on' : ''}" type="button" data-vd-staff="${esc(entry.staffId)}" aria-pressed="${on ? 'true' : 'false'}" title="최근 토큰 상태가 확인되지 않았습니다 — 지시는 보낼 수 있습니다">${esc(entry.name)}<small>미확인</small></button>`;
      }
      return chip(entry.staffId, entry.name, on, 'data-vd-staff') ;
    }).join('');
    return `<div class="vd-target-row">${chip('all', '전체', isAll)}</div>
      <div class="vd-target-row vd-target-staff">${staffChips}</div>`;
  }

  function attachmentHtml(file) {
    const dataUrl = String(file.dataUrl || '');
    const local = dataUrl.startsWith('data:');
    const remote = /^https?:\/\//i.test(dataUrl);
    if (!local && !remote) return '';
    const name = file.name || '첨부';
    const isImage = file.kind === 'image' || dataUrl.startsWith('data:image/')
      || (remote && /\.(png|jpe?g|webp|gif|avif|bmp)(\?[^\s"'<>]*)?(#.*)?$/i.test(dataUrl));
    if (isImage) {
      return `<button class="vd-att-img-btn" type="button" data-vd-lightbox="${esc(dataUrl)}" data-vd-name="${esc(name)}" aria-label="${esc(name)} 크게 보기"><img class="vd-att-img" src="${esc(dataUrl)}" alt="${esc(name)}" loading="lazy" referrerpolicy="no-referrer" /></button>`;
    }
    return `<a class="vd-att-file" href="${esc(dataUrl)}" ${local ? `download="${esc(name)}"` : 'target="_blank" rel="noopener noreferrer"'}><b>${esc(name)}</b><span>${Number(file.size) ? esc(fmtBytes(file.size)) + ' · ' : ''}${local ? '내려받기' : '새 창에서 열기'}</span></a>`;
  }

  function statusHtml(message) {
    const status = statusOf(message);
    const label = status.stage === 'error'
      ? '<span class="vd-st st-error">오류</span>'
      : `<span class="vd-st st-${status.tone}">${esc(status.label)}</span>`;
    const rail = status.stage === 'error' ? '' : `<span class="vd-rail" aria-hidden="true">${DIRECTIVE_STAGES.map((step, index) => `<i class="${index <= status.index ? 'on' : ''}${index === status.index ? ' cur' : ''}"></i>`).join('')}</span>`;
    /* 5분 넘게 응답이 없으면 '응답 지연 · 상태 미확인'만 붙인다 — 토큰 만료로 단정하지 않는다. */
    const age = Date.now() - Number(message.createdAt || 0);
    const open = ['pending', 'received', 'working'].includes(String(message.status || 'pending'));
    const delayed = open && age >= 5 * 60 * 1000 ? '<span class="vd-st st-delayed" title="5분 넘게 응답이 없습니다. 상태는 확인되지 않았습니다.">응답 지연 · 상태 미확인</span>' : '';
    return label + rail + delayed;
  }

  function renderWatch(snap) {
    const box = root.querySelector('[data-vd="watch"]');
    if (!box) return;
    const watch = snap.watch || {};
    const delayed = Number(watch.delayedCount || 0);
    const stateKey = watch.watcherState
      || (watch.watcherHealthy === true ? 'healthy' : (watch.watcherHealthy === false ? 'down' : 'unknown'));
    const mode = stateKey === 'healthy' ? '주담당 뭉치'
      : stateKey === 'down' ? (watch.activeWatcher === 'kkoomi' ? '1차 백업 꼬미'
        : (watch.activeWatcher === 'porori' ? '2차 백업 포로리' : '—'))
        : '상태 미확인';
    /* 근거가 없으면 '주담당 뭉치'라고 적지 않습니다 — 확인된 시각도 함께 보여 줍니다. */
    const head = stateKey === 'unknown' ? '응답 감시 상태 미확인' : `응답 감시 ${mode}`;
    const parts = [head, '뭉치 → 꼬미 → 포로리'];
    if (delayed > 0) parts.push(`지연 ${delayed}건`);
    /* heartbeat 가 null 인데 Number(null)===0 이라 1970-01-01 09:00 이 찍히던 버그 — 실제 값이 있을 때만 그린다. */
    const heartbeatAt = Number(watch.heartbeatAt);
    const hasHeartbeat = watch.heartbeatAt != null && Number.isFinite(heartbeatAt) && heartbeatAt > 0;
    /* [2026-12-03 대표님 지시] heartbeat 가 null 이면 1970년 날짜(01.01 09:00) 대신 '미접속'/'상태 미확인'으로 적는다. */
    if (stateKey === 'unknown') parts.push(hasHeartbeat ? '마지막 확인 ' + kstTime(heartbeatAt) : '감시 미접속 · 상태 미확인');
    const dotClass = stateKey === 'unknown' ? ' is-unknown' : (delayed ? ' is-alert' : '');
    const title = stateKey === 'unknown'
      ? '감시기 생존 신호(heartbeat)가 없어 담당을 확인하지 못했습니다.'
      : (stateKey === 'healthy' ? '감시기 heartbeat 가 살아 있습니다.' : '주담당 감시기가 멈춰 백업이 맡습니다.');
    box.hidden = false;
    box.innerHTML = `<span class="vd-watch-dot${dotClass}" title="${esc(title)}" aria-hidden="true"></span>${parts.map(esc).join(' · ')}`;
  }

  function messageHtml(message) {
    const mine = message.senderId === 'boss';
    const statusKey = message.status || 'pending';
    const showStatus = isDirective(message) && statusKey !== 'sent';
    const retry = statusKey === 'error' || statusKey === 'failed'
      ? `<button class="vd-retry" type="button" data-vd-retry="${esc(message.key)}">재시도${message.retryCount ? ' ' + esc(message.retryCount) : ''}</button>` : '';
    const err = message.errorReason ? `<span class="vd-err">오류 원인 · ${esc(message.errorReason)}</span>` : '';
    const files = (message.attachments || []).map(attachmentHtml).join('');
    const filesHtml = files ? `<div class="vd-atts-in">${files}</div>` : '';
    const textHtml = String(message.text || '').trim()
      ? `<div class="vd-text">${esc(message.text).replace(/\n/g, '<br>')}</div>` : '';
    return `<div class="vd-msg${mine ? ' is-mine' : ''}" data-key="${esc(message.key || '')}">
      <div class="vd-bubble">
        <div class="vd-meta"><b>${esc(message.sender || '손님')}</b><span>${esc(kstTime(Number(message.createdAt)))}</span>${showStatus ? statusHtml(message) : ''}</div>
        ${textHtml}${filesHtml}${err}${retry}
      </div></div>`;
  }

  function renderSummary(snap) {
    const box = root.querySelector('[data-vd="summary"]');
    if (!box) return;
    const counts = snap.counts || {};
    if (!counts.total) { box.hidden = true; box.innerHTML = ''; return; }
    box.hidden = false;
    box.innerHTML = `
      <span class="vd-sum-main"><b>${counts.open}</b> 회신 대기</span>
      <span title="방에 저장되어 아직 직원이 집어 가지 않은 지시 수">저장 ${counts.saved}</span><span title="직원이 수신 단계를 남긴 수 — 답장이 확인된 지시는 회신으로 셉니다">수신 ${counts.received}</span><span title="직원이 실행 단계를 남긴 수">실행 ${counts.working}</span><span title="답장이 확인된 지시 수">회신 ${counts.answered}</span>
      ${counts.stale ? `<span class="vd-sum-stale" title="24시간 넘게 상태가 바뀌지 않은 지시입니다 — 회신 대기에서 빼고 지연으로 따로 셉니다">지연 ${counts.stale}</span>` : ''}
      <span class="vd-sum-scope" title="이 방에 쌓인 전체 지시 누적입니다">누적 ${Number(counts.total) || 0}</span>
      ${counts.error ? `<span class="vd-sum-err">오류 ${counts.error}</span>` : ''}
      <button class="vd-filter${filterOpen ? ' is-on' : ''}" type="button" data-vd="filter" aria-pressed="${filterOpen ? 'true' : 'false'}">${filterOpen ? '전체 보기' : '회신 대기만'}</button>`;
  }

  function renderAttachmentTray() {
    const tray = root.querySelector('[data-vd="atts"]');
    if (!tray) return;
    if (!atts.length) { tray.hidden = true; tray.innerHTML = ''; return; }
    tray.hidden = false;
    const total = atts.reduce((sum, file) => sum + (Number(file.size) || 0), 0);
    tray.innerHTML = `${atts.map((file, index) => `
      <span class="vd-att-chip">${file.kind === 'image' ? `<img src="${esc(file.dataUrl)}" alt="" />` : '<b>FILE</b>'}
        <span>${esc(file.name)} · ${esc(fmtBytes(file.size))}</span>
        <button type="button" data-vd-att-remove="${index}" aria-label="${esc(file.name)} 빼기">×</button></span>`).join('')}
      <span class="vd-att-total">${atts.length}/${MAX_ATTACH_FILES} · ${fmtBytes(total)} / 1.5MB</span>`;
  }

  function render() {
    if (!root) return;
    const snap = room.snapshot();
    const log = logEl();
    if (log) {
      let items = snap.messages;
      if (filterOpen) items = items.filter(message => isDirective(message) && !statusOf(message).terminal);
      const inner = items.length
        ? items.map(messageHtml).join('')
        : `<p class="vd-empty">${filterOpen ? '회신을 기다리는 지시가 없습니다.' : '아직 표시할 대화가 없습니다. 아래에 대상을 고르고 지시를 적어 주세요.'}</p>`;
      // 카툭식 — 새 메시지는 아래로 쌓이고, 바닥을 보고 있으면 따라 내려갑니다.
      const atBottom = isNearBottom({ scrollTop: log.scrollTop, clientHeight: log.clientHeight, scrollHeight: log.scrollHeight });
      const firstPaint = !log.dataset.filled;
      const visible = log.clientHeight > 0;
      const previousCount = Number(log.dataset.count || 0) || 0;
      log.innerHTML = inner;
      log.dataset.count = String(items.length);
      if (visible) log.dataset.filled = '1';
      const arrived = Math.max(0, items.length - previousCount);
      if (!visible) {
        // 패널이 닫혀 있을 때는 쌓아 두고, 열 때 최신으로 내립니다.
        if (arrived > 0) pendingNew += arrived;
      } else if (firstPaint || atBottom) {
        stick = true;
        scrollLatest(firstPaint ? 'auto' : 'smooth');
        clearNewBadge();
      } else if (arrived > 0) {
        stick = false;
        pendingNew += arrived;
        paintNewBadge();
      } else {
        paintNewBadge();
      }
    }
    const chips = root.querySelector('[data-vd="targets"]');
    if (chips) chips.innerHTML = chipsHtml();
    renderSummary(snap);
    renderWatch(snap);
    renderAttachmentTray();
    const note = root.querySelector('[data-vd="note"]');
    if (note) {
      const parts = [];
      if (notice) parts.push(notice);
      if (snap.note) parts.push(snap.note);
      if (snap.status === 'auth') parts.push('로그인 세션이 없습니다 — 지시는 저장되지 않습니다.');
      else if (snap.status === 'offline') parts.push('연결 실패 — 기존 대시보드와 같은 방에 연결하지 못했습니다. (' + esc(snap.error || '') + ')');
      if (!snap.principal.authenticated) parts.push('발신자는 로그인 계정에서만 정해집니다. 손님 이름으로는 보내지 않습니다.');
      // 대표님 이름으로 보낼 수 있는 것은 확정 소유자 하나뿐입니다(허용 계정 폴백 없음).
      else if (snap.principal.ownerMode !== 'owner_verified') parts.push('이 계정은 대표님 이름으로 보낼 수 없습니다(소유자 전용). 설정에서 계정·인증 상태를 확인하세요.');
      if (snap.mentions && snap.mentions.length) parts.push('대상 ' + snap.mentions.join(' '));
      else if (snap.blocked) parts.push('대상 미지정 — @이름을 쓰거나 입력창 위에서 고르면 전송됩니다.');
      const who = root.querySelector('[data-vd="who"]');
      if (who) {
        who.textContent = snap.principal.authenticated
          ? (snap.principal.ownerMode === 'owner_verified' ? '실시간 업무 지시 · 대표님(로그인 계정)으로 전송' : '실시간 업무 지시 · 발신 권한 없음')
          : '실시간 업무 지시 · 로그인 필요';
      }
      const send = root.querySelector('[data-vd="send"]');
      if (send) {
        send.disabled = snap.sending || snap.blocked || !snap.principal.authenticated || snap.principal.ownerMode !== 'owner_verified';
        send.textContent = snap.sending ? '보내는 중' : (snap.blocked ? '대상 없음' : '지시');
      }
      note.innerHTML = parts.join(' · ');
    }
    renderSettings(snap);
  }

  function renderSettings(snap) {
    const panel = root.querySelector('[data-vd="settings"]');
    if (!panel) return;
    if (!settingsOpen) { panel.hidden = true; panel.innerHTML = ''; return; }
    panel.hidden = false;
    panel.innerHTML = settingsPanelHtml(snap, { notice });
  }

  /* ---------- 계정 기능 (2026-12-04 대표님 지시) ---------- *
   * 기존 Firebase 인증을 그대로 씁니다 — 새 인증 시스템을 만들지 않습니다.
   *  ① 계정 전환: 부트의 같은 로그인 함수(prompt:'select_account') → 팝업, 모바일은 리다이렉트 폴백
   *  ② 로그아웃: 접근제어 세션 종료(내부에서 firebase.auth().signOut())
   *  ③ 소유자 인증 다시 확인: 부트의 /ownerVerify 판정을 한 번 더 요청
   */
  function accessApi() {
    return view && view.VillageAccess ? view.VillageAccess : null;
  }

  async function signOutAccount() {
    try {
      const access = accessApi();
      if (access && typeof access.signOut === 'function') {
        await access.signOut();
      } else {
        const firebase = view && view.firebase;
        const auth = firebase && typeof firebase.auth === 'function' ? firebase.auth() : null;
        if (!auth || typeof auth.signOut !== 'function') throw new Error('AUTH_REQUIRED');
        await auth.signOut();
      }
      setNotice('로그아웃했습니다 — 같은 화면에서 승인된 계정으로 다시 로그인할 수 있습니다.');
    } catch (error) {
      setNotice('로그아웃하지 못했습니다 — 잠시 뒤 다시 시도해 주세요.');
    }
    render();
  }

  async function switchAccount() {
    try {
      if (view && typeof view.PAV_SIGN_IN === 'function') {
        await view.PAV_SIGN_IN();
      } else {
        const firebase = view && view.firebase;
        const auth = firebase && typeof firebase.auth === 'function' ? firebase.auth() : null;
        const Provider = firebase && firebase.auth ? firebase.auth.GoogleAuthProvider : null;
        if (!auth || !Provider) throw new Error('FIREBASE_SDK_REQUIRED');
        const provider = new Provider();
        if (typeof provider.setCustomParameters === 'function') provider.setCustomParameters({ prompt: 'select_account' });
        try {
          await auth.signInWithPopup(provider);
        } catch (error) {
          const code = (error && error.code) || '';
          if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment' || code === 'auth/unauthorized-domain') {
            await auth.signInWithRedirect(provider);
            return;
          }
          throw error;
        }
      }
      setNotice('계정을 선택했습니다 — 위 로그인 계정·소유자 인증 상태를 확인하세요.');
    } catch (error) {
      const code = (error && error.code) || '';
      setNotice(code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request'
        ? '계정 선택을 취소했습니다 — 지금 계정 그대로입니다.'
        : '계정 전환을 시작하지 못했습니다 — 잠시 뒤 다시 시도해 주세요.');
    }
    render();
  }

  async function recheckOwner() {
    try {
      if (!view || typeof view.PAV_OWNER_RECHECK !== 'function') throw new Error('RECHECK_UNAVAILABLE');
      const verdict = await view.PAV_OWNER_RECHECK();
      setNotice(verdict && verdict.result === 'verified'
        ? '소유자 인증을 확인했습니다 — 대표님 이름으로 보낼 수 있습니다.'
        : '아직 소유자로 확인되지 않았습니다 — 규칙 반영과 로그인 계정을 확인해 주세요.');
    } catch (error) {
      setNotice('인증 상태를 다시 확인하지 못했습니다 — 새로 고침 후 시도해 주세요.');
    }
    render();
  }

  async function addFiles(fileList) {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return;
    for (const file of incoming) {
      if (atts.length >= MAX_ATTACH_FILES) { setNotice('첨부는 한 번에 3개까지 붙일 수 있습니다.'); break; }
      let item = null;
      if (String(file.type || '').startsWith('image/')) {
        const out = await compressImage(file);
        if (out) item = { name: file.name || '사진', type: 'image/webp', size: out.size, kind: 'image', dataUrl: out.dataUrl };
      } else {
        const dataUrl = await readAsDataUrl(file).catch(() => null);
        if (dataUrl) item = { name: file.name || '파일', type: file.type || '', size: file.size || dataUrlBytes(dataUrl), kind: 'file', dataUrl };
      }
      if (!item) { setNotice('파일을 읽지 못했습니다.'); continue; }
      const total = atts.reduce((sum, entry) => sum + (Number(entry.size) || 0), 0);
      if (total + item.size > MAX_ATTACH_BYTES) { setNotice('첨부는 한 건당 합계 1.5MB까지 붙일 수 있습니다.'); continue; }
      atts.push(item);
    }
    render();
  }

  function openLightbox(dataUrl, name) {
    /* data: 업로드 사진과 공개 주소(http/https) 사진 모두 크게 봅니다(2026-12-04). */
    const src = String(dataUrl || '');
    if (!(src.indexOf('data:') === 0 || /^https?:\/\//i.test(src))) return;
    const box = doc.createElement('div');
    box.className = 'vd-lightbox';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', name || '첨부 사진');
    const img = doc.createElement('img');
    img.src = dataUrl;
    img.alt = name || '첨부 사진';
    const close = doc.createElement('button');
    close.type = 'button';
    close.className = 'vd-lightbox-x';
    close.textContent = '닫기';
    box.appendChild(img);
    box.appendChild(close);
    doc.body.appendChild(box);
    const shut = () => { if (box.parentNode) box.parentNode.removeChild(box); };
    box.addEventListener('click', event => { if (event.target === box || event.target === close) shut(); });
  }

  /** 버튼 선택 → 입력창 앞 멘션을 같은 대상으로 맞춘다(버튼↔입력창 양방향 동기화). */
  function syncInputMentions(spec) {
    const input = root.querySelector('[data-vd="input"]');
    if (!input) return;
    const value = stripLeadingMentions(input.value);
    const prefix = mentionPrefixFor(spec);
    const next = (prefix + value).replace(/^\s+/, '');
    if (input.value !== next) {
      input.value = next;
      try { input.setSelectionRange(next.length, next.length); } catch (error) { /* 자리만 맞춘다 */ }
    }
  }

  /** 본문에 쓴 @멘션 → 대상. (입력 중에는 버튼을 누르지 않아도 대상이 따라간다) */
  function syncTargetFromInput() {
    const input = root.querySelector('[data-vd="input"]');
    if (!input) return;
    const out = targetSpecFromText(input.value);
    if (out.spec) {
      room.setTarget(out.spec, 'text');
      if (out.blocked.length) setNotice(out.blocked.join(' ') + ' 은(는) 실행 채널이 연결되지 않아 대상에서 빠졌습니다.');
      else notice = '';
      render();
      return;
    }
    if (room.state.targetSource === 'text') {
      if (room.state.targetSpec) { room.setTarget(null, 'text'); render(); }
    }
  }

  function bind() {
    if (bound) return;
    bound = true;
    root.addEventListener('click', async (event) => {
      const offChip = event.target.closest('[data-vd-off]');
      if (offChip) {
        const entry = DIRECTIVE_STAFF.find(staffEntry => staffEntry.staffId === offChip.getAttribute('data-vd-off'));
        setNotice((entry ? entry.name : '이 직원') + '은(는) ' + ((entry && entry.note) || '실행 채널이 연결되지 않아 지시를 받을 수 없습니다.'));
        render();
        return;
      }
      const staffChip = event.target.closest('[data-vd-staff]');
      if (staffChip) {
        const id = linkStaffId(staffChip.getAttribute('data-vd-staff')) || staffChip.getAttribute('data-vd-staff');
        const selected = new Set(room.state.targetSpec && room.state.targetSpec.type === 'staff' ? room.state.targetSpec.ids || [] : []);
        if (selected.has(id)) selected.delete(id); else selected.add(id);
        const spec = selected.size ? { type: 'staff', ids: [...selected] } : null;
        room.setTarget(spec, 'button');
        syncInputMentions(spec);
        notice = '';
        render();
        return;
      }
      const targetChip = event.target.closest('[data-vd-target]');
      if (targetChip) {
        const value = targetChip.getAttribute('data-vd-target');
        const spec = value === 'all' ? { type: 'all' } : null;
        room.setTarget(spec, 'button');
        syncInputMentions(spec);
        notice = '';
        render();
        return;
      }
      if (event.target.closest('[data-vd="newmsg"]')) {
        stick = true;
        scrollLatest('auto');
        clearNewBadge();
        return;
      }
      if (event.target.closest('[data-vd="filter"]')) {
        filterOpen = !filterOpen;
        clearNewBadge();
        render();
        return;
      }
      if (event.target.closest('[data-vd="attach"]')) {
        const input = root.querySelector('[data-vd="file"]');
        if (input) input.click();
        return;
      }
      const removeAtt = event.target.closest('[data-vd-att-remove]');
      if (removeAtt) {
        const index = Number(removeAtt.getAttribute('data-vd-att-remove'));
        if (Number.isInteger(index)) atts.splice(index, 1);
        render();
        return;
      }
      const lightbox = event.target.closest('[data-vd-lightbox]');
      if (lightbox) {
        openLightbox(lightbox.getAttribute('data-vd-lightbox'), lightbox.getAttribute('data-vd-name'));
        return;
      }
      if (event.target.closest('[data-vd="send"]')) {
        const input = root.querySelector('[data-vd="input"]');
        const out = await room.send(input ? input.value : '', { attachments: atts.slice() });
        if (out.ok) {
          if (input) { input.value = ''; input.focus(); }
          atts.length = 0;
          if (out.message && out.message.mentions && out.message.mentions.length) {
            setNotice('보냈습니다 · ' + out.message.mentions.join(' '));
          }
          render();
          scrollLatest('smooth');
          clearNewBadge();
        } else {
          setNotice(REASON_TEXT[out.reason] || ('전송하지 못했습니다 (' + out.reason + ')'));
          render();
        }
        return;
      }
      const retryBtn = event.target.closest('[data-vd-retry]');
      if (retryBtn) {
        await room.retry(retryBtn.getAttribute('data-vd-retry'));
        render();
        return;
      }
      if (event.target.closest('[data-vd-signout]')) {
        await signOutAccount();
        return;
      }
      if (event.target.closest('[data-vd-switch]')) {
        await switchAccount();
        return;
      }
      if (event.target.closest('[data-vd-reverify]')) {
        await recheckOwner();
        return;
      }
      if (event.target.closest('[data-vd-gear]')) {
        settingsOpen = !settingsOpen;
        notice = '';
        render();
        return;
      }
    });
    root.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        const send = root.querySelector('[data-vd="send"]');
        if (send) send.click();
      }
    });
    const fileInput = root.querySelector('[data-vd="file"]');
    if (fileInput) {
      fileInput.addEventListener('change', () => { addFiles(fileInput.files); fileInput.value = ''; });
    }
    const textarea = root.querySelector('[data-vd="input"]');
    const log = logEl();
    if (log) {
      // 과거 대화를 읽다가 다시 바닥으로 내리면 '새 메시지' 알림을 지웁니다.
      log.addEventListener('scroll', () => {
        stick = isNearBottom({ scrollTop: log.scrollTop, clientHeight: log.clientHeight, scrollHeight: log.scrollHeight });
        if (stick && pendingNew) clearNewBadge();
      });
      // 패널을 열 때(높이 0 → 유효)나 첨부 그림이 늦게 자리를 잡을 때도 바닥을 유지합니다.
      if (view && typeof view.ResizeObserver === 'function') {
        const observer = new view.ResizeObserver(() => {
          if (stick && log.clientHeight > 0) scrollLatest('auto');
        });
        observer.observe(log);
      }
    }
    if (textarea) {
      textarea.addEventListener('input', () => syncTargetFromInput());
      textarea.addEventListener('paste', (event) => {
        const files = Array.from((event.clipboardData && event.clipboardData.files) || []);
        if (!files.length) return;
        event.preventDefault();
        addFiles(files);
      });
    }
    root.addEventListener('dragover', (event) => {
      if (!event.dataTransfer || !Array.from(event.dataTransfer.types || []).includes('Files')) return;
      event.preventDefault();
    });
    root.addEventListener('drop', (event) => {
      const files = Array.from((event.dataTransfer && event.dataTransfer.files) || []);
      if (!files.length) return;
      event.preventDefault();
      addFiles(files);
    });
    if (board) {
      board.addEventListener('click', (event) => {
        const tab = event.target.closest('[data-sbtab]');
        if (!tab) return;
        setTab(tab.getAttribute('data-sbtab'));
      });
    }
  }

  function setTab(name) {
    const chat = name !== 'staff';
    if (board) {
      board.querySelectorAll('[data-sbtab]').forEach(tab => {
        const on = tab.getAttribute('data-sbtab') === (chat ? 'chat' : 'staff');
        tab.classList.toggle('is-on', on);
        tab.setAttribute('aria-selected', String(on));
      });
    }
    root.hidden = !chat;
    const body = doc.getElementById('staffBody');
    if (body) body.hidden = chat;
    if (chat) {
      room.start();
      room.markSeen();
      // 탭을 열면 항상 최신 대질부터 보입니다(카툭식).
      render();
      scrollLatest('auto');
      clearNewBadge();
    }
  }

  root.innerHTML = `
    <div class="vd-chat-head">
      <div class="vd-who" data-vd="who">실시간 업무 지시</div>
      <button class="vd-gear" type="button" data-vd-gear="settings" aria-label="설정">설정</button>
    </div>
    <div class="vd-summary" data-vd="summary" hidden></div>
    <div class="vd-log-wrap">
      <div class="vd-log" data-vd="log" aria-live="polite"></div>
      <button class="vd-newmsg" type="button" data-vd="newmsg" hidden aria-label="새 메시지로 이동">새 메시지 <b data-vd="newcount">1</b></button>
    </div>
    <div class="vd-settings" data-vd="settings" hidden></div>
    <div class="vd-atts" data-vd="atts" hidden></div>
    <div class="vd-watch" data-vd="watch" hidden></div>
    <div class="vd-targets" data-vd="targets"></div>
    <div class="vd-compose">
      <button class="vd-attach" type="button" data-vd="attach" aria-label="파일·사진 첨부" title="파일·사진 첨부 — 끌어다 놓기 · 붙여넣기(캡처)도 됩니다">📎</button>
      <input type="file" data-vd="file" multiple hidden />
      <textarea data-vd="input" rows="2" maxlength="5000" placeholder="@이름 또는 전체 · 업무 지시 내용 (Ctrl+Enter 전송)"></textarea>
      <button class="vd-send" type="button" data-vd="send">지시</button>
    </div>
    <p class="vd-note" data-vd="note"></p>`;

  bind();
  doc.addEventListener('pav:chat-updated', () => render());
  /* 계정 전환·로그아웃·소유자 판정이 끝났을 때 설정 패널의 계정·상태를 다시 그립니다. */
  doc.addEventListener('pav:owner-checked', () => { if (settingsOpen) render(); });
  if (view && view.VillageAccess && typeof view.VillageAccess.onAuthChange === 'function') {
    try {
      view.VillageAccess.onAuthChange(() => { if (settingsOpen) render(); });
    } catch (error) { /* 구독 실패가 패널을 멈추지 않는다 */ }
  }
  // 직원 관리 패널이 열릴 때 최신 대화부터 보입니다(카툭식). 채팅 탭이면 방을 시작합니다.
  doc.addEventListener('pav:staff-board', event => {
    if (!event || !event.detail || event.detail.open !== true) return;
    if (root.hidden) return; // '직원 현황' 탭이면 대화를 시작하지 않습니다
    room.start();
    room.markSeen();
    render();
    scrollLatest('auto');
    clearNewBadge();
  });
  render();
  return Object.freeze({ render, setTab, scrollLatest, openSettings: () => { settingsOpen = true; render(); } });
}

/* ---------------------------------------------------------------- *
 * 전체 마운트
 * ---------------------------------------------------------------- */
/* ---------------------------------------------------------------- *
 * VILLAGE-V1.1-P — 비공개 데이터(/private) 읽기 · 운영 현황
 *  - 비공개 노드는 소유자만 읽습니다(규칙). 화면은 읽기만 하고 쓰지 않습니다.
 *  - 읽지 못하면 '미연동'입니다. 0원·0건으로 채우지 않습니다.
 * ---------------------------------------------------------------- */
export const PRIVATE_PATHS = Object.freeze({
  mandalart: '/private/mandalart',
  dailyOps: '/private/dailyOps'
});

export function createPrivateDataReader({ win = window, clock = () => Date.now(), principalOf = null } = {}) {
  /*
   * P0 보안(2026-12-03 Codex 후속) — 비공개 캐시는 세션에 묶습니다.
   *  ① 인증 확인이 캐시 조회보다 먼저입니다. 로그인 전에는 어떤 경로로도 캐시를 읽지 않습니다.
   *  ② 캐시 키는 `UID|경로` 입니다. 계정이 바뀌면 다른 사람의 값이 재사용되지 않습니다.
   *  ③ 로그아웃·계정 전환 시 `clear()` 가 캐시를 비우고 generation 을 올립니다.
   *  ④ 이미 떠난 요청(in-flight)은 generation·UID 가 달라지면 결과를 버립니다(늦게 온 응답이 화면을 덮지 않게).
   */
  const cache = new Map();
  let generation = 0;

  function currentPrincipal() {
    try {
      if (typeof principalOf === 'function') {
        const value = principalOf();
        return value && typeof value.uid === 'string' && value.uid.trim() !== '' ? { uid: value.uid.trim() } : null;
      }
      const principal = readPrincipal(win);
      return principal && principal.authenticated && typeof principal.uid === 'string' && principal.uid.trim() !== ''
        ? { uid: principal.uid.trim() }
        : null;
    } catch (error) {
      return null;
    }
  }

  async function token() {
    const firebase = win.firebase;
    const auth = firebase && typeof firebase.auth === 'function' ? firebase.auth() : null;
    const user = auth && auth.currentUser;
    if (!user || typeof user.getIdToken !== 'function') throw new Error('AUTH_REQUIRED');
    return user.getIdToken();
  }

  function clear() {
    generation += 1;
    cache.clear();
    return generation;
  }

  async function read(path) {
    const startedGeneration = generation;
    const session = currentPrincipal();
    /* ① 인증 전에는 캐시를 보지 않고 요청도 보내지 않습니다. */
    if (!session) return { status: 'owner_required', code: 'AUTH_REQUIRED', path, checkedAt: clock(), cached: false };

    const key = `${session.uid}|${path}`;
    if (cache.has(key)) return { ...cache.get(key), cached: true };

    let out;
    try {
      const t = await token();
      const res = await win.fetch(`${CHAT_DB_URL}${path}.json?auth=${encodeURIComponent(t)}`, { method: 'GET' });
      if (res.status === 401 || res.status === 403) out = { status: 'owner_required', code: 'OWNER_ONLY', path, checkedAt: clock() };
      else if (!res.ok) out = { status: 'error', code: 'HTTP_' + res.status, path, checkedAt: clock() };
      else {
        const data = await res.json();
        out = data == null ? { status: 'not_connected', code: 'EMPTY', path, checkedAt: clock() } : { status: 'ok', data, path, checkedAt: clock() };
      }
    } catch (error) {
      out = { status: String(error && error.message) === 'AUTH_REQUIRED' ? 'owner_required' : 'error', code: String(error && error.message || error), path, checkedAt: clock() };
    }

    /* ④ 세션이 바뀐 뒤 도착한 응답은 저장하지도, 돌려주지도 않습니다. */
    const after = currentPrincipal();
    if (generation !== startedGeneration || !after || after.uid !== session.uid) {
      return { status: 'discarded', code: 'SESSION_CHANGED', path, checkedAt: clock(), cached: false };
    }

    cache.set(key, out);
    return { ...out, cached: false };
  }

  return Object.freeze({
    read,
    mandalart: () => read(PRIVATE_PATHS.mandalart),
    dailyOps: () => read(PRIVATE_PATHS.dailyOps),
    clear,
    generation: () => generation,
    cacheKeys: () => [...cache.keys()]
  });
}

/**
 * 세션 정리 가드 — 로그아웃·만료·계정 전환을 **한 곳**에서 감지해 비공개 화면을 비웁니다.
 *
 *  · `pickle:auth-cleared` : 접근제어(`clear-private.mjs`)가 저장소·DOM 을 지운 뒤 쏘는 이벤트
 *  · `VillageAccess.onAuthChange` : 로그아웃·만료·계정 전환. `pending`(재확인·토큰 갱신)은 유지.
 *
 * 반환값의 `stop()` 은 리스너를 떼고, `isBound()` 는 부트가 늦게 떠도 붙었는지 알려 줍니다.
 */
export function createPrivateSessionGuard({ doc = null, win = (typeof window !== 'undefined' ? window : null), onReset = null, retryMs = 250, maxAttempts = 40 } = {}) {
  let stopped = false;
  let bound = false;
  let attempts = 0;
  let timer = null;
  let unsubscribe = null;
  let lastUid = null;
  let lastState = null;

  function fire(reason) {
    if (stopped || typeof onReset !== 'function') return;
    try { onReset(reason); } catch (error) { /* 화면 정리 실패가 세션을 열지 않는다 */ }
  }

  if (doc && typeof doc.addEventListener === 'function') {
    doc.addEventListener('pickle:auth-cleared', event => {
      fire((event && event.detail && event.detail.reason) || 'auth_cleared');
    });
  }

  function attach() {
    timer = null;
    if (stopped || bound) return true;
    const access = win && win.VillageAccess;
    if (!access || typeof access.onAuthChange !== 'function') {
      attempts += 1;
      if (attempts <= maxAttempts && win && typeof win.setTimeout === 'function') timer = win.setTimeout(attach, retryMs);
      return false;
    }
    try {
      const state = access.authState();
      lastState = state && state.state ? state.state : null;
      lastUid = state && state.signedIn && state.uid ? state.uid : null;
    } catch (error) { /* 첫 변화에서 판단한다 */ }
    unsubscribe = access.onAuthChange(state => {
      if (!state) return;
      if (state.state === 'pending') { lastState = state.state; return; }
      if (!state.signedIn) {
        if (lastUid !== null || lastState === 'signed_in') fire(state.state === 'expired' ? 'expired' : 'signed_out');
        lastUid = null;
        lastState = state.state;
        return;
      }
      const uid = state.uid || null;
      if (lastUid && uid && lastUid !== uid) fire('account_switch');
      lastUid = uid;
      lastState = state.state;
    });
    bound = true;
    return true;
  }
  attach();

  return Object.freeze({
    stop() {
      stopped = true;
      if (timer && win && typeof win.clearTimeout === 'function') win.clearTimeout(timer);
      timer = null;
      if (typeof unsubscribe === 'function') { try { unsubscribe(); } catch (error) { /* 무시 */ } }
      unsubscribe = null;
      bound = false;
    },
    isBound: () => bound,
    state: () => Object.freeze({ lastUid, lastState })
  });
}

/** 비공개 만다라트 payload → Life Planner 데이터셋(공개 저장소에 값을 두지 않는다). */
export const PLANNER_BUCKET_IDS = Object.freeze(Array.from({ length: 40 }, (_, i) => 'B' + String(i + 1).padStart(2, '0')));

/**
 * `/private/mandalart` 저장본 → Life Planner 데이터셋.
 *  - 1세대: `schema: 'village.v1.mandalart'` (areas[].cells 8×8)
 *  - 확정본: `version: '3.0'` (areas 8 · goals 64 · buckets 40) — 꼬미 `normalizePrivateMandalart()` 로 정규화
 * 두 형태 모두 받는다(예전에는 1세대만 통과해 확정본이 null 로 떨어졌다).
 * 버킷은 확정 데이터가 있으면 그대로 쓰고, 없으면 B01~B40 40칸 구조만 유지한다(제목을 지어내지 않는다).
 */
export function mandalartDatasetFromPrivate(payload, { year = 2027 } = {}) {
  if (!payload || typeof payload !== 'object') return null;
  const yy = String(year).slice(2);
  const legacy = payload.schema === 'village.v1.mandalart' && Array.isArray(payload.areas);
  const normalized = normalizePrivateMandalart(payload);
  if (!legacy && !normalized.valid && !(Array.isArray(payload.goals) && payload.goals.length)) return null;

  const areas = [];
  const goals = [];
  if (legacy) {
    payload.areas.slice(0, 8).forEach((area, i) => {
      areas.push({ id: 'A' + String(i + 1).padStart(2, '0'), title: area.name || null });
      const cells = Array.isArray(area.cells) ? area.cells : [];
      for (let s = 1; s <= 8; s++) {
        const cell = cells[s - 1] || null;
        goals.push({
          id: `M${yy}-0${i + 1}-0${s}`, year, area: i + 1, slot: s,
          title: cell && cell.text ? cell.text : null,
          target: null, unit: null, method: null, owner: null, executor: null,
          due: null, privacy: 'private', weight: 1, bucket_ids: [], mark: cell && cell.mark ? cell.mark : null
        });
      }
    });
  } else {
    const rawAreas = Array.isArray(payload.areas) ? payload.areas : (Array.isArray(payload.pillars) ? payload.pillars : []);
    rawAreas.slice(0, 8).forEach((area, i) => {
      areas.push({ id: 'A' + String(i + 1).padStart(2, '0'), title: area.name || area.title || null });
    });
    const byArea = new Map();
    for (const goal of (Array.isArray(payload.goals) ? payload.goals : [])) {
      const areaRaw = goal.area ?? goal.pillarId ?? goal.areaId ?? null;
      let idx = Number(areaRaw);
      if (!Number.isFinite(idx)) {
        const match = String(areaRaw || '').match(/(\d+)/);
        idx = match ? Number(match[1]) : NaN;
      }
      if (!Number.isFinite(idx) || idx < 1 || idx > 8) continue;
      if (!byArea.has(idx)) byArea.set(idx, []);
      byArea.get(idx).push(goal);
    }
    /* slot 이 있으면 그 자리에, 없으면 들어온 순서대로 놓는다(임의 재배치 금지). */
    for (const list of byArea.values()) list.sort((a, b) => (Number(a.slot) || 99) - (Number(b.slot) || 99));
    for (let i = 1; i <= 8; i++) {
      const list = byArea.get(i) || [];
      for (let s = 1; s <= 8; s++) {
        const goal = list.find(item => Number(item.slot) === s) || list[s - 1] || null;
        goals.push({
          id: (goal && (goal.goalId || goal.id)) || `M${yy}-0${i}-0${s}`,
          year, area: i, slot: s,
          title: goal && goal.title ? goal.title : null,
          target: goal && goal.target != null ? goal.target : null,
          unit: goal && goal.unit ? goal.unit : null,
          method: null, owner: goal && goal.owner ? goal.owner : null, executor: null,
          due: goal && goal.due ? goal.due : null, privacy: 'private', weight: 1,
          bucket_ids: goal && Array.isArray(goal.bucket_ids) ? goal.bucket_ids : (goal && Array.isArray(goal.bucketIds) ? goal.bucketIds : []),
          mark: goal && goal.mark ? goal.mark : null
        });
      }
    }
  }

  /* 버킷 — 확정본의 buckets(40) 우선, 없으면 40칸 골격만 */
  const rawBuckets = Array.isArray(payload.buckets) ? payload.buckets
    : (Array.isArray(payload.bucketList) ? payload.bucketList : []);
  const bucketById = new Map();
  for (const bucket of rawBuckets) {
    const id = bucket.bucketId || bucket.id || null;
    if (!id) continue;
    bucketById.set(id, {
      id,
      title: bucket.title || bucket.name || null,
      goal_ids: Array.isArray(bucket.goal_ids) ? bucket.goal_ids : (Array.isArray(bucket.linkedGoalIds) ? bucket.linkedGoalIds : []),
      confirmed: Boolean(bucket.title || bucket.name)
    });
  }
  const buckets = PLANNER_BUCKET_IDS.map(id => bucketById.get(id) || { id, title: null, goal_ids: [], confirmed: false });

  return {
    version: '3.0', year, vision: payload.center || payload.vision || null, timezone: 'Asia/Seoul', approval: null,
    areas, goals, buckets, roadmap: {},
    sources: [], rules: { roles: {} }, years: [],
    kpi: Array.isArray(payload.kpi) ? payload.kpi : [],
    updatedAt: payload.updatedAt || payload.syncedAt || null,
    source: payload.source || null,
    privateMandalart: { valid: normalized.valid, version: normalized.version || null, bucketCount: buckets.length }
  };
}

/** 일정 10종 · SNS 3계정 · 수익센터 · 키즈노트 요약 — 값이 없으면 null(화면은 '미연동'). */
export function buildOpsView({ dailyOps = null, now = Date.now() } = {}) {
  const summary = dailyOps && dailyOps.summary ? dailyOps.summary : null;
  const byCategory = summary && summary.scheduleByCategory ? summary.scheduleByCategory : null;
  const categories = Object.values(SCHEDULE_CATEGORY_META)
    .filter(meta => meta.key !== 'unconfirmed')   // 10종 분류 — unconfirmed 는 분류 실패 표시용
    .map(meta => ({
    ...meta,
    count: byCategory && Number.isFinite(Number(byCategory[meta.key])) ? Number(byCategory[meta.key]) : null
  }));
  const revenue = dailyOps && dailyOps.revenue ? normalizeRevenueCenter(dailyOps.revenue) : normalizeRevenueCenter({ status: 'unconfirmed' });
  const sns = normalizeSnsAccountStatuses({
    metricsByAccount: (dailyOps && dailyOps.snsMetrics) || {},
    campaigns: (dailyOps && Array.isArray(dailyOps.campaigns)) ? dailyOps.campaigns : [],
    contents: (dailyOps && Array.isArray(dailyOps.contents)) ? dailyOps.contents : []
  });
  /* VILLAGE-V1.2-P 2 — 연/월 선택형 수익 데이터. 월별 기록이 있으면 그 목록으로 고른다.
     기록이 없으면 미연동(0원 아님)으로 남긴다. */
  const revenueRecords = dailyOps
    ? (Array.isArray(dailyOps.revenueRecords) ? dailyOps.revenueRecords
      : (dailyOps.revenue ? [dailyOps.revenue] : []))
    : [];
  const revenuePeriods = normalizeRevenueCenterByPeriod(revenueRecords, {
    year: (dailyOps && dailyOps.revenueYear) || null,
    month: (dailyOps && dailyOps.revenueMonth) || null,
    fetchFailed: Boolean(dailyOps && dailyOps.revenueFetchFailed)
  });
  /* VILLAGE-V1.2-P 1 — SNS 현황 대시보드(키워드챌린지 순위 · 주요 3 · 그 외 블로그) */
  const snsDashboard = buildSnsDashboardView({
    metricsByAccount: (dailyOps && dailyOps.snsMetrics) || {},
    campaigns: (dailyOps && Array.isArray(dailyOps.campaigns)) ? dailyOps.campaigns : [],
    contents: (dailyOps && Array.isArray(dailyOps.contents)) ? dailyOps.contents : [],
    crmItems: (dailyOps && Array.isArray(dailyOps.crmItems)) ? dailyOps.crmItems : [],
    secondaryBlogs: (dailyOps && Array.isArray(dailyOps.secondaryBlogs)) ? dailyOps.secondaryBlogs : [],
    influencerKeywordChallenge: (dailyOps && dailyOps.influencerKeywordChallenge) || null
  });
  return {
    observedAt: dailyOps ? dailyOps.observedAt || null : null,
    status: dailyOps ? 'connected' : 'not_connected',
    categories,
    kidsnote: {
      count: summary && summary.ceoBriefing && Number.isFinite(Number(summary.ceoBriefing.kindergartenNotices)) ? Number(summary.ceoBriefing.kindergartenNotices) : null
    },
    schedule: summary ? {
      raw: Number(summary.scheduleRawCount) || null,
      dedup: Number(summary.scheduleDedupCount) || null,
      today: summary.scheduleBuckets ? summary.scheduleBuckets.due_today ?? null : null,
      imminent: summary.ceoBriefing ? summary.ceoBriefing.imminentDeadlines ?? null : null
    } : null,
    revenue,
    revenuePeriods,
    revenueRecords,
    sns,
    snsDashboard,
    secondaryBlogs: (dailyOps && Array.isArray(dailyOps.secondaryBlogs)) ? dailyOps.secondaryBlogs : []
  };
}

export function mountVillageFinal({ win = window, doc = document, demo = false } = {}) {
  const office = demo
    ? DEMO_OFFICE
    : createIntegratedOffice({
      authorizeDecision: () => ({ allowed: false, actorId: 'unauthenticated', reason: 'OWNER_APPROVAL_REQUIRED' }),
      authorizeAction: () => ({ allowed: false, actorId: 'unauthenticated', reason: 'OWNER_APPROVAL_REQUIRED' })
    });

  const center = createInvestmentCenter(demo ? DEMO_INVESTMENT_INPUT : { dataMode: 'live', approved: false });
  const investment = createInvestmentPanelView(center);

  const upgrade = createFunctionalUpgrade({
    office,
    dataSnapshot: demo ? DEMO_DATA_SNAPSHOT : null,
    investment,
    reports: demo ? DEMO_REPORTS_PROVIDER : null,
    dockHeight: 64,
    onOpen: () => { doc.dispatchEvent(new win.CustomEvent('pav:close-staff')); },
    onClose: () => { }
  });
  upgrade.attach(doc, win);

  const staff = STAFF_MAP.map(entry => ({
    sceneId: entry.sceneId, contractId: entry.contractId, name: entry.name,
    department: entry.department, kind: entry.kind, role: entry.role
  }));

  const room = createRealtimeDirectiveRoom({ win, doc, demo, office });
  const chat = createChatPanel({ doc, room, staff });

  /* --- VILLAGE-V1.1-P — 직원 프로필 직접 지시 · 비공개 데이터 · 운영 현황 --- */
  const privateReader = createPrivateDataReader({ win });
  const ops = { view: buildOpsView({ dailyOps: null }), dailyOps: null, mandalart: null, status: 'idle' };

  function dispatchOps() {
    try { doc.dispatchEvent(new win.CustomEvent('pav:ops-updated', { detail: { ops: ops.view, status: ops.status } })); } catch (error) { /* 화면 갱신 실패는 무시 */ }
  }

  /*
   * P0 보안 — 로그아웃·만료·계정 전환 때 이 화면이 들고 있는 비공개 값을 **즉시** 버립니다.
   * 접근제어(`clear-private.mjs`)가 저장소·DOM 은 지우지만, 이 파사드가 메모리에 들고 있는
   * 비공개 캐시·운영 현황·P1 세션은 여기서 함께 지워야 다음 계정 화면에 남지 않습니다.
   */
  function resetPrivateView(reason = 'auth_cleared') {
    const cleared = privateReader.clear();
    ops.dailyOps = null;
    ops.mandalart = null;
    ops.view = buildOpsView({ dailyOps: null });
    ops.status = 'idle';
    p1.status = 'idle';
    p1.view = null;
    p1.boot = null;
    p1.adapter = null;
    p1.mandalart = null;
    p1.connection = null;
    p1.session = null;
    p1.privateReason = null;
    p1.error = null;
    p1.surface = null;
    try { delete win.PAV_PRIVATE_MANDALART; } catch (error) { win.PAV_PRIVATE_MANDALART = null; }
    try { doc.dispatchEvent(new win.CustomEvent('pav:mandalart-updated', { detail: { dataset: null, reason } })); } catch (error) { /* 무시 */ }
    try { doc.dispatchEvent(new win.CustomEvent('pav:p1-reset', { detail: { reason } })); } catch (error) { /* 무시 */ }
    dispatchOps();
    return { reason, generation: cleared };
  }

  /**
   * 세션 정리 연결 — 두 경로를 함께 봅니다.
   *   · `pickle:auth-cleared` 이벤트(접근제어가 저장소·DOM 을 지운 뒤 쏘는 이벤트)
   *   · `VillageAccess.onAuthChange` (로그아웃·만료·계정 전환. `pending` 토큰 갱신은 지우지 않음)
   */

  async function loadPrivateData() {
    const principal = readPrincipal(win);
    /* 소유자로 확인된 세션에서만 /private 를 읽는다(규칙: 소유자 1명).
       확인 전에는 요청 자체를 보내지 않는다 — 401 콘솔 소음도, 추측도 만들지 않는다. */
    if (!principal.authenticated || principal.ownerMode !== 'owner_verified') {
      ops.status = 'owner_required'; dispatchOps(); return ops;
    }
    const [daily, mandalart] = await Promise.all([privateReader.dailyOps(), privateReader.mandalart()]);
    if (daily.status === 'ok') {
      ops.dailyOps = daily.data;
      ops.view = buildOpsView({ dailyOps: daily.data });
    }
    if (mandalart.status === 'ok') {
      ops.mandalart = mandalart.data;
      const dataset = mandalartDatasetFromPrivate(mandalart.data, { year: mandalart.data.year || 2027 });
      if (dataset) { win.PAV_PRIVATE_MANDALART = dataset; try { doc.dispatchEvent(new win.CustomEvent('pav:mandalart-updated', { detail: { dataset } })); } catch (error) { /* 무시 */ } }
    }
    ops.status = daily.status === 'ok' || mandalart.status === 'ok' ? 'connected' : (daily.status === 'owner_required' && mandalart.status === 'owner_required' ? 'owner_required' : 'not_connected');
    dispatchOps();
    return ops;
  }

  /** 직원 프로필의 최근 지시/회신 — 같은 `/messages` 방에서 그 직원이 대상이거나 발신자인 글. */
  function recentFor(staffId, limit = 4) {
    const entry = STAFF_MAP.find(staffEntry => staffEntry.contractId === linkStaffId(staffId) || staffEntry.sceneId === staffId);
    if (!entry) return [];
    const mention = mentionOf(entry.contractId);
    return room.state.messages
      .filter(message => (Array.isArray(message.mentions) && message.mentions.includes(mention)) || message.senderId === entry.chatSenderId)
      .slice(-limit)
      .reverse()
      .map(message => ({
        key: message.key, sender: message.sender, senderId: message.senderId, text: message.text,
        createdAt: message.createdAt, status: message.status, mine: message.senderId === 'boss'
      }));
  }

  async function sendToStaff(staffId, text, options = {}) {
    /* VILLAGE-V1.2-P 6 — 토큰 소진 직원에게는 새 업무를 배정하지 않는다. */
    const targetId = linkStaffId(staffId) || staffId;
    if (exhaustedRecords().some(record => (linkStaffId(record.staffId) || record.staffId) === targetId)) {
      return { ok: false, reason: 'STAFF_QUOTA_EXHAUSTED' };
    }
    const prepared = await prepareAttachments(options.files || []);
    if (prepared.errors.includes('ATTACHMENT_TOO_LARGE')) return { ok: false, reason: 'ATTACHMENT_TOO_LARGE' };
    if (prepared.errors.includes('ATTACHMENT_LIMIT')) return { ok: false, reason: 'ATTACHMENT_LIMIT' };
    return room.sendTo(staffId, text, { attachments: prepared.items });
  }

  /* --- VILLAGE-V1.2-P1 — 기존 건물 패널·하단 4메뉴 안쪽에 확장 모듈을 붙인다. ---------------
     새 건물·새 대시보드를 만들지 않는다. `bootstrapP1()` 이 돌려주는 어댑터 하나를, 지금 열려 있는
     화면(건물 패널 → 직원 현황 → SNS → Life Planner → CEO 브리핑) 안쪽으로 옮겨 붙인다.
     - `/private` 는 소유자로 확인된 세션에서만 읽는다. 401·미로그인은 그대로 `미연동`(0·빈값 대체 없음).
     - 원본 만다라트 JSON 은 화면에만 그리고 저장·전송하지 않는다.
     - 업무지시는 초안까지만(기존 지시 창의 입력창에 채움) — 전송은 사용자가 누를 때만. */
  const p1 = { status: 'idle', view: null, boot: null, session: null, adapter: null, mandalart: null, connection: null, surface: null, error: null, privateReason: null };

  function p1Owner() {
    const principal = readPrincipal(win);
    return Boolean(principal.authenticated && principal.ownerMode === 'owner_verified');
  }

  async function initP1() {
    if (!doc || typeof doc.createElement !== 'function') return p1;
    if (p1.status === 'loading') return p1;
    p1.status = 'loading';
    try {
      const owner = p1Owner();
      /* 원본을 먼저 한 번 읽어 본다(privateReader 가 캐시한다).
         소유자가 아니거나 401·미연동이면 리더를 넘기지 않는다 — 그때는 '미연동'이 사실이고
         '구조 확인 필요' 같은 엉뚱한 문구를 만들지 않는다. */
      let readMandalart = null;
      p1.privateReason = owner ? null : 'owner_required';
      if (owner) {
        const probe = await privateReader.read(PRIVATE_PATHS.mandalart);
        if (probe && probe.status === 'ok') {
          readMandalart = async (path) => {
            const out = await privateReader.read(path || PRIVATE_PATHS.mandalart);
            return out && out.status === 'ok' ? out.data : null;
          };
        } else {
          p1.privateReason = String((probe && probe.status) || 'not_connected');
        }
      }
      if (!p1.session) p1.session = createP1Session();
      /* 재초기화(로그인 지연 재시도)에서 이전 루트를 남기면 같은 화면에 P1 패널이 겹쳐 쌓인다 —
         새 어댑터를 만들기 전에 이전 루트를 걷어내고, 표면도 다시 정하도록 초기화한다. */
      if (p1.adapter && p1.adapter.root && p1.adapter.root.parentNode) p1.adapter.root.parentNode.removeChild(p1.adapter.root);
      p1.surface = null;
      const boot = await bootstrapP1({
        document: doc,
        window: win,
        owner,
        readMandalart,
        session: p1.session,
        context: {
          now: Date.now(),
          owner,
          viewer: owner ? 'owner' : null,
          scope: owner ? 'owner' : null
        },
        dataset: {},
        surfaceKind: 'building',
        surfaceId: 'hq'
      });
      p1.boot = boot;
      p1.view = boot.view;
      p1.adapter = boot.adapter;
      p1.mandalart = boot.mandalart;
      p1.connection = boot.connection;
      p1.error = null;
      p1.status = boot.mandalart && boot.mandalart.status === 'read_only' ? 'ready' : 'not_connected';
      if (p1.adapter && p1.adapter.root && typeof p1.adapter.root.addEventListener === 'function') {
        /* 탭·검색·지시 초안 클릭은 어댑터가 처리한다(전송 없음). */
        p1.adapter.root.addEventListener('click', (event) => { p1.adapter.handleClick(event); });
      }
      scheduleP1Sync();
    } catch (error) {
      p1.error = String((error && error.message) || error);
      p1.status = 'error';
    }
    return p1;
  }

  function p1Visible(element) {
    if (!element) return false;
    if (typeof element.checkVisibility === 'function') {
      try { return element.checkVisibility({ checkOpacity: false, checkVisibilityCSS: true }); } catch (error) { /* 아래로 */ }
    }
    return typeof element.getClientRects === 'function' ? element.getClientRects().length > 0 : true;
  }

  /** 지금 열린 화면 중 P1 섹션이 있는 곳 — 위에 뜬 것부터(겹치면 패널이 이긴다). */
  function p1Candidates() {
    const list = [];
    const push = (kind, id, container) => {
      if (!container || !p1Visible(container)) return;
      if (sectionsFor(kind, id).length === 0) return;
      list.push({ kind, id, container });
    };
    /* 바닥 메뉴가 열려 있으면 그 화면이 위에 있다 — 건물 패널보다 먼저 고른다.
       (CEO 브리핑의 오늘의 운세처럼 바닥 메뉴에만 붙는 섹션이 가려지지 않게) */
    const brief = doc.getElementById('tab-brief');
    if (brief && brief.hidden !== true) push('dock', 'brief', brief);
    /* [2026-12-04 정리] 직원 현황(#staffBody)에는 P1 섹션을 붙이지 않는다 — '학습 → 업무지시'는
       데이터가 없어 늘 '미연동 · 적용 완료 영상이 없습니다'만 띄우며 큰 주황 탭으로 화면만 차지했다.
       섹션 정의(dock.staff)도 함께 비웠다(번들 반영). */
    const snsBoard = doc.getElementById('snsBoard');
    const snsBody = doc.getElementById('snsBody');
    if (snsBody && (!snsBoard || snsBoard.hidden !== true)) push('dock', 'sns', snsBody);
    const plannerBody = doc.querySelector('#planner .pl-body');
    const plannerTab = doc.querySelector('#planner [data-pltab].is-on');
    if (plannerBody && plannerTab && plannerTab.getAttribute('data-pltab') === 'life') push('dock', 'life', plannerBody);
    let buildingId = null;
    try {
      const state = upgrade.state();
      const top = state && state.open ? state.top : null;
      if (top && top.kind === 'building') buildingId = top.id;
    } catch (error) { buildingId = null; }
    if (buildingId) push('building', buildingId, doc.querySelector('#village-functional-panel [data-vfu-scroll]'));
    return list;
  }

  /** 어댑터 하나를 지금 열린 화면 안쪽으로 옮겨 붙인다(패널이 다시 그려지면 다시 붙는다). */
  function syncP1() {
    if (!p1.adapter || !p1.adapter.root) return null;
    const target = p1Candidates()[0] ?? null;
    if (!target) return null;
    if (!p1.surface || p1.surface.kind !== target.kind || p1.surface.id !== target.id) {
      p1.adapter.setSurface(target.kind, target.id);
      p1.surface = { kind: target.kind, id: target.id };
    }
    if (p1.adapter.root.parentNode !== target.container) {
      if (typeof target.container.appendChild === 'function') target.container.appendChild(p1.adapter.root);
      /* 화면이 곧 한 번 더 그려지는 경우가 있어(비동기 모듈 로드), 한 박자 뒤 다시 맞춘다. */
      if (typeof win.setTimeout === 'function') win.setTimeout(() => { p1SyncQueued = false; syncP1(); }, 150);
    }
    return { kind: target.kind, id: target.id, mounted: p1.adapter.root.parentNode === target.container };
  }

  let p1SyncQueued = false;
  function scheduleP1Sync() {
    if (p1SyncQueued) return;
    p1SyncQueued = true;
    /* 마이크로태스크로 미룬다 — rAF 는 백그라운드·헤드리스에서 멈출 수 있다. */
    const run = () => { p1SyncQueued = false; syncP1(); };
    if (typeof win.queueMicrotask === 'function') win.queueMicrotask(run);
    else if (win.Promise && typeof win.Promise.resolve === 'function') win.Promise.resolve().then(run);
    else if (typeof win.setTimeout === 'function') win.setTimeout(run, 0);
    else run();
  }

  /* 패널·보드가 innerHTML 로 다시 그려져도 P1 루트가 사라진 채 남지 않게 한다.
     속성(hidden·class)만 바뀌는 탭 전환은 childList 로 안 잡히므로 attributes 도 본다. */
  if (typeof win.MutationObserver === 'function' && doc.body) {
    try {
      new win.MutationObserver(() => scheduleP1Sync()).observe(doc.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['hidden', 'class', 'style', 'aria-selected']
      });
    } catch (error) { /* 관측 실패해도 아래 클릭으로 다시 붙인다 */ }
  }
  /* 바닥 메뉴·탭 클릭은 같은 순간에 화면이 바뀌므로, 다음 프레임에 한 번 더 맞춘다. */
  doc.addEventListener('click', () => scheduleP1Sync(), true);
  doc.addEventListener('pav:building-select', () => scheduleP1Sync());
  doc.addEventListener('pav:staff-board', () => scheduleP1Sync());
  doc.addEventListener('pav:ops-updated', () => scheduleP1Sync());

  /* 로그인 세션이 생기면 비공개 데이터를 한 번 읽어 본다(소유자 아니면 그대로 미연동).
     이어서 P1 을 붙인다 — 로그인이 늦게 끝나는 경우에만 몇 번 다시 확인한다(요청은 소유자일 때만). */
  let p1AuthRetries = 0;
  function p1AfterInit() {
    if (p1Owner() || p1.status === 'ready' || p1.status === 'loading' || p1.status === 'error' || p1AuthRetries >= 4) return;
    p1AuthRetries += 1;
    if (typeof win.setTimeout === 'function') win.setTimeout(() => { initP1().catch(() => {}).then(p1AfterInit); }, 6000);
  }
  if (typeof win.setTimeout === 'function') {
    win.setTimeout(() => {
      loadPrivateData().catch(() => {}).then(() => initP1().catch(() => {})).then(p1AfterInit);
    }, 1200);
  }

  /* 건물·직원 패널의 '지시' 버튼(꼬미 기능 업그레이드 패널) → 기존 실시간 지시 대상을 채우고 창을 연다.
     대상은 패널이 보낸 계약 ID 를 그대로 쓴다(resolveTarget 이 sceneId·contractId 둘 다 받는다). */
  doc.addEventListener('pav:directive', (event) => {
    const target = event && event.detail ? event.detail : null;
    if (!target) return;
    /* VILLAGE-V1.2-P1 — 학습센터의 '업무지시 초안'은 **초안만** 넘긴다(전송 없음).
       기존 지시 창을 열고 입력창에 문장을 채워, 사용자가 확인해 누를 때만 나간다. */
    if (target.dispatch === 'draft') {
      const staffDock = doc.querySelector('[data-dock="staff"]');
      if (staffDock && typeof staffDock.click === 'function') staffDock.click();
      if (chat && typeof chat.setTab === 'function') { chat.setTab('chat'); chat.render(); }
      win.setTimeout(() => {
        const input = doc.querySelector('#sbChat [data-vd="input"]');
        if (!input) return;
        input.value = String(target.text || '');
        try { input.dispatchEvent(new win.Event('input', { bubbles: true })); } catch (error) { /* 이벤트 실패해도 값은 들어감 */ }
        if (typeof input.focus === 'function') input.focus();
      }, 60);
      return;
    }
    /* 지시 창을 먼저 열고(열린 때 대상이 초기화된다) 기존 `pav:staff-board` 경로로 대상을 지정한다. */
    const spec = target.kind === 'department' && Array.isArray(target.departments) && target.departments.length
      ? 'dept:' + target.departments[0]
      : (Array.isArray(target.staffIds) && target.staffIds.length ? target.staffIds.map(String) : 'all');
    const applyTarget = () => {
      try {
        doc.dispatchEvent(new win.CustomEvent('pav:staff-board', { detail: { open: true, target: spec } }));
      } catch (error) { /* 이벤트 실패 시 기본 대상 유지 */ }
      if (chat && typeof chat.render === 'function') chat.render();
    };
    setTimeout(applyTarget, 0);
    const dock = doc.querySelector('[data-dock="staff"]');
    if (dock && typeof dock.click === 'function') dock.click();
    const chatTab = doc.querySelector('[data-sbtab="chat"]');
    if (chatTab && typeof chatTab.click === 'function') chatTab.click();
    applyTarget();
  });

  /* --- 알림 배지 — 하단 'AI 직원 관리' 버튼 모서리에 새 회신 수를 띄웁니다. --- */
  function boardOpen() {
    const el = doc.getElementById('staffBoard');
    return Boolean(el && !el.hidden);
  }
  function chatVisible() {
    const el = doc.getElementById('sbChat');
    return boardOpen() && Boolean(el && !el.hidden);
  }
  function paintChatBadge() {
    const button = doc.querySelector('[data-dock="staff"]');
    if (!button) return;
    let badge = button.querySelector('[data-vd-badge]');
    if (!badge) {
      badge = doc.createElement('span');
      badge.className = 'vd-badge';
      badge.setAttribute('data-vd-badge', '1');
      badge.setAttribute('aria-hidden', 'true');
      button.appendChild(badge);
    }
    const snap = room.snapshot();
    const unread = snap.principal.authenticated ? unreadCount(snap.messages, room.state.seenAt) : 0;
    badge.textContent = unread > 9 ? '9+' : String(unread);
    badge.hidden = unread <= 0;
    button.classList.toggle('has-unread', unread > 0);
    button.setAttribute('data-unread', String(unread));
    if (unread > 0) button.setAttribute('title', `AI 직원 관리 · 새 회신 ${unread}건`);
    else button.removeAttribute('title');
  }

  doc.addEventListener('pav:chat-updated', () => {
    paintChatBadge();
    if (chatVisible()) { room.markSeen(); paintChatBadge(); }
  });

  /* 채팅을 닫아 둔 동안에도 배지만 갱신(대시보드 20초 폴링과 같은 역할). */
  if (typeof win.setInterval === 'function') {
    win.setInterval(() => {
      if (doc.visibilityState === 'hidden') return;
      if (chatVisible()) return;
      const principal = readPrincipal(win);
      if (!principal.authenticated) return;
      if (room.state.status === 'loading') return;
      room.refresh({ delta: true }).then(paintChatBadge).catch(() => {});
    }, 20000);
  }

  /* --- 건물 선택 → 부서 자동 선택 + 건물 정보 패널에 진입 버튼 --- */
  let lastBuilding = 'hq';
  function decorateBuildingPanel(buildingId) {
    const pane = doc.getElementById('tab-info');
    if (!pane || pane.hidden) return;
    if (pane.querySelector('[data-vd-actions]')) return;
    const actions = doc.createElement('div');
    actions.className = 'vd-actions';
    actions.setAttribute('data-vd-actions', '1');
    actions.innerHTML = `
      <button class="btn" type="button" data-vd="open-building">건물 업무 패널</button>
      ${buildingId === 'investment' ? '<button class="btn" type="button" data-vd="open-interior">주식연구소 내부</button>' : ''}
      <button class="btn" type="button" data-vd="open-directive">부서에 지시</button>`;
    pane.appendChild(actions);
    actions.addEventListener('click', (event) => {
      if (event.target.closest('[data-vd="open-building"]')) return upgrade.openBuilding(buildingId);
      if (event.target.closest('[data-vd="open-directive"]')) {
        room.setTarget({ type: 'building', id: buildingId });
        if (chat) chat.render();
        doc.querySelector('[data-dock="staff"]')?.click?.();
        return undefined;
      }
      if (event.target.closest('[data-vd="open-interior"]')) return openInterior();
      return undefined;
    });
  }

  /* --- 주식연구소 내부 (꼬미 인테리어 그대로) --- */
  let interiorEl = null;
  function openInterior() {
    if (!interiorEl) {
      interiorEl = doc.createElement('div');
      interiorEl.id = 'vd-interior';
      interiorEl.className = 'vd-interior';
      interiorEl.innerHTML = `
        <div class="vd-interior-head">
          <div><b>주식연구소 · 내부</b><small>4구역 · 9오브젝트 · 매매 기능 없음</small></div>
          <button class="vd-gear" type="button" data-vd="close-interior" aria-label="닫기">닫기</button>
        </div>
        <div class="vd-interior-body"></div>`;
      doc.body.appendChild(interiorEl);
      interiorEl.addEventListener('click', (event) => {
        if (event.target.closest('[data-vd="close-interior"]') || event.target === interiorEl) {
          interiorEl.hidden = true;
          return;
        }
        const objectEl = event.target.closest('[data-object-id], [data-vd-object]');
        if (!objectEl) return;
        const objectId = objectEl.getAttribute('data-object-id') || objectEl.getAttribute('data-vd-object');
        const click = center.click(objectId);
        if (!click || click.ok !== true) {
          const note = interiorEl.querySelector('[data-vd-interior-note]');
          if (note) note.textContent = click && click.reason === 'APPROVAL_REQUIRED'
            ? '승인 계정에서만 열 수 있습니다.' : '이 오브젝트는 아직 연결되지 않았습니다.';
          return;
        }
        const section = click.view && click.view.section ? click.view.section : 'summary';
        interiorEl.hidden = true;
        upgrade.openInvestment(section);
      });
    }
    const rendered = center.getInterior();
    interiorEl.querySelector('.vd-interior-body').innerHTML =
      rendered.html + `<div class="vd-interior-legend">${rendered.legend}</div><p class="vd-interior-note" data-vd-interior-note>오브젝트를 누르면 해당 화면이 열립니다.${demo ? ' 합성 데모 값입니다.' : ''}</p>`;
    interiorEl.hidden = false;
  }

  doc.addEventListener('pav:building-select', (event) => {
    const buildingId = event.detail && event.detail.id;
    if (!buildingId) return;
    lastBuilding = buildingId;
    /* VILLAGE-V1.1-P — 사용자가 고른 경우에만 부서를 자동 선택한다.
       첫 진입(자동 선택)에는 대상을 비워 둔다(기본 대상 없음). */
    if (event.detail.user === true) {
      const resolution = forBuilding(buildingId);
      room.setTarget({ type: 'building', id: buildingId });
      if (resolution.target.kind === 'none') room.setTarget(null);
    }
    if (chat) chat.render();
    win.setTimeout(() => decorateBuildingPanel(buildingId), 60);
  });

  const infoPane = doc.getElementById('tab-info');
  if (infoPane && typeof win.MutationObserver === 'function') {
    new win.MutationObserver(() => { if (!infoPane.hidden) decorateBuildingPanel(lastBuilding); }).observe(infoPane, { childList: true });
  }

  doc.addEventListener('pav:staff-board', (event) => {
    const target = event.detail && event.detail.target;
    if (event.detail && event.detail.open === false) { room.stop(); return; }
    /* 대상이 오지 않으면 화면에 있던 대상을 건드리지 않는다(열기만 한 경우). */
    if (target === undefined) { /* 유지 */ }
    else if (target === 'all') room.setTarget({ type: 'all' });
    else if (String(target).startsWith('dept:')) room.setTarget({ type: 'dept', dept: String(target).slice(5) });
    else if (Array.isArray(target)) room.setTarget({ type: 'staff', ids: target.map(String) });
    else room.setTarget({ type: 'staff', ids: [String(target)] });
    if (chat) { chat.setTab('chat'); chat.render(); }
    room.start();
    room.markSeen();
    paintChatBadge();
  });

  doc.addEventListener('pav:staff-profile', (event) => {
    const staffId = event.detail && event.detail.staffId;
    if (staffId) upgrade.openStaff(staffId);
  });

  /* 패널 안 '지시' 탭 → 같은 대상으로 실시간 지시 탭을 연다(새 지시 엔진 없음). */
  const panelRoot = doc.getElementById('village-functional-panel');
  if (panelRoot) {
    panelRoot.addEventListener('click', (event) => {
      const button = event.target.closest('[data-vfu-action="directive"]');
      if (!button) return;
      const kind = button.getAttribute('data-target-kind') || 'staff';
      if (kind === 'all') room.setTarget({ type: 'all' });
      else if (kind === 'department') {
        const departments = (button.getAttribute('data-departments') || '').split(',').filter(Boolean);
        room.setTarget(departments.length ? { type: 'dept', dept: departments[0] } : { type: 'all' });
      } else {
        const staffIds = (button.getAttribute('data-staff-ids') || '').split(',').filter(Boolean);
        room.setTarget(staffIds.length ? { type: 'staff', ids: staffIds } : { type: 'all' });
      }
      upgrade.close();
      doc.querySelector('[data-dock="staff"]')?.click?.();
    });
  }

  doc.addEventListener('pav:close-staff', () => {
    const close = doc.getElementById('staffClose');
    if (close) close.click();
  });

  paintChatBadge();
  /* 모든 상태(p1 포함)가 준비된 뒤 세션 정리 가드를 붙인다. */
  const sessionGuard = createPrivateSessionGuard({ doc, win, onReset: resetPrivateView });

  const api = {
    version: VILLAGE_FINAL_VERSION,
    demo,
    office,
    upgrade,
    center,
    investment,
    room,
    chat,
    openBuilding: id => upgrade.openBuilding(id),
    openStaff: id => upgrade.openStaff(id),
    openInvestment: section => upgrade.openInvestment(section),
    openInterior,
    setTarget: (spec) => { const out = room.setTarget(spec); if (chat) chat.render(); return out; },
    send: (text, options) => room.send(text, options),
    sendTo: sendToStaff,
    recentFor,
    watch: () => room.watch(),
    ops: () => ({ ...ops.view, status: ops.status }),
    /* VILLAGE-V1.2-P 6 — 토큰 소진/무응답 구분. 화면 칩·직원 현황이 같은 계산을 쓴다. */
    /* VILLAGE-V1.2-P 2 — 연/월 선택. 기록이 없으면 미연동(0원 아님). */
    revenueFor: ({ year = null, month = null } = {}) => normalizeRevenueCenterByPeriod(ops.view.revenueRecords || [], { year, month }),
    availability: () => {
      const snapshot = staffAvailability({ messages: room.snapshot().messages || [] });
      return { ...snapshot, label: Object.fromEntries(Object.entries(snapshot.byStaff).map(([id, entry]) => [id, availabilityLabel(entry)])) };
    },
    privateData: { load: loadPrivateData, reset: resetPrivateView, reader: privateReader, state: () => ops },
    /* VILLAGE-V1.2-P1 — 확장 모듈 상태. 원본 JSON 은 돌려주지 않고 화면 뷰·연결 상태만 노출한다. */
    p1: Object.freeze({
      status: () => p1.status,
      view: () => (p1.boot && typeof p1.boot.getView === 'function' ? p1.boot.getView() : p1.view),
      session: () => (p1.session ? p1.session.summary() : null),
      mandalart: () => p1.mandalart,
      connection: () => p1.connection,
      surface: () => p1.surface,
      error: () => p1.error,
      privateReason: () => p1.privateReason,
      sync: () => syncP1(),
      refresh: () => initP1()
    }),
    mandalart: () => (ops.mandalart ? mandalartDatasetFromPrivate(ops.mandalart, { year: ops.mandalart.year || 2027 }) : null),
    sns: () => ops.view.sns,
    badge: () => {
      const button = doc.querySelector('[data-dock="staff"]');
      return button ? Number(button.getAttribute('data-unread') || 0) : 0;
    },
    state: () => ({ demo, chat: room.snapshot(), target: room.snapshot().targetLabel, building: lastBuilding })
  };
  win.PAV_FINAL = api;
  return api;
}
