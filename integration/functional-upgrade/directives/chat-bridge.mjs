/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 실시간 지시 채팅 연결 (기존 `/messages` 계약 재사용)
 *
 * 새 채팅·새 지시 엔진을 만들지 않습니다. `docs/chat-room.md` 의 `/messages` 한 건 형식만 만들고,
 * 실제 전송(REST·인증 토큰)은 기존 `index.html` 의 실시간 지시 방이 합니다.
 *
 * 이 파일이 정하는 것(대표님 지시 2026-12-02 반영)
 *  1) **말하는 사람 선택 UI 없음** — 발신자는 로그인 세션에서만 정해집니다(`resolveSender`).
 *     세션이 없으면 메시지를 만들지 않습니다(손님/임의 발신자로 보내지 않음).
 *  2) **AI 직원 실제 ID 자동 식별** — 화면 별칭(`chati`·`kkoomi`)을 채팅 계약 ID 로 옮깁니다(`toSceneStaffId`).
 *  3) **캐릭터 클릭 → 직원 자동 선택** — `forCharacter(staffId)`.
 *  4) **건물 진입 → 부서 자동 선택** — `forBuilding(buildingId)`.
 *  5) 멘션·대상은 계약 어휘(`@곰뎅` … `@전체`) 그대로.
 */

import { toSceneStaffId, toContractStaffId } from '../../../contracts/shared-contract.mjs';
import { staffMapping, STAFF_MAP } from '../../contract/mapping.mjs';
import { isDirectiveConnected } from '../../contract/staff-links.mjs';
import { createDirectiveBridge, DIRECTIVE_SCOPE } from './directive-bridge.mjs';
import { directiveTargetOf } from '../catalog/buildings.mjs';

export const CHAT_ROOM = 'pickle-office';
export const CHAT_MESSAGE_VERSION = 1;

/** `docs/chat-room.md` 의 화자·멘션 표 그대로(채팅은 화면 ID 공간을 씁니다). */
export const CHAT_STAFF = Object.freeze({
  gomdeng: Object.freeze({ senderId: 'gomdeng', sender: '곰뎅', mention: '@곰뎅' }),
  kkoomi: Object.freeze({ senderId: 'kkoomi', sender: '꼬미', mention: '@꼬미' }),
  porori: Object.freeze({ senderId: 'porori', sender: '포로리', mention: '@포로리' }),
  mungchi: Object.freeze({ senderId: 'mungchi', sender: '뭉치', mention: '@뭉치' }),
  chati: Object.freeze({ senderId: 'chati', sender: '채티', mention: '@채티' })
});
export const MENTION_ALL = '@전체';
export const BOSS = Object.freeze({ senderId: 'boss', sender: '대표님' });

/** 계약 직원 ID → 채팅 화자/멘션. 화면 전용(mungchi)·예약(buffett)은 멘션 대상이 아닙니다. */
export function chatStaffOf(staffId) {
  const contractId = toContractStaffId(staffId);
  if (!contractId) return null;
  const sceneId = toSceneStaffId(contractId);
  return CHAT_STAFF[sceneId] ?? null;
}

/**
 * 발신자 결정 — **로그인 세션에서만**.
 * @param {{authenticated?: boolean, isOwner?: boolean, staffId?: string|null}} principal
 */
export function resolveSender(principal = {}) {
  if (!principal || principal.authenticated !== true) {
    return { ok: false, reason: 'AUTHENTICATED_SESSION_REQUIRED', senderId: null, sender: null };
  }
  const staffId = principal.staffId ? toContractStaffId(principal.staffId) : null;
  if (staffId && staffMapping(staffId)?.kind === 'staff') {
    const chat = chatStaffOf(staffId);
    return { ok: true, senderId: chat.senderId, sender: chat.sender, role: 'staff', source: 'authenticated_session' };
  }
  if (principal.isOwner === true) {
    return { ok: true, senderId: BOSS.senderId, sender: BOSS.sender, role: 'owner', source: 'authenticated_session' };
  }
  // 허용 계정이지만 소유자도 직원도 아니면 대표님 이름을 쓰지 않습니다.
  return { ok: false, reason: 'SENDER_NOT_IDENTIFIED', senderId: null, sender: null };
}

/** 지시 대상 → 멘션 목록. 부서·전체는 여러 멘션, 대상이 없으면 빈 배열. */
export function mentionsForTarget(target) {
  if (!target || target.kind === 'none') return [];
  if (target.kind === 'all') return [MENTION_ALL];
  const staffIds = (target.staffIds && target.staffIds.length > 0)
    ? target.staffIds
    : STAFF_MAP
      .filter(entry => isDirectiveConnected(entry.contractId) && (target.departments ?? []).includes(entry.department))
      .map(entry => entry.contractId);
  const names = staffIds
    .map(staffId => chatStaffOf(staffId)?.mention ?? null)
    .filter(Boolean);
  const unique = [...new Set(names)];
  if (unique.length === 0) return [];
  // RC1(2026-12-02): 복수 직원 지시를 위해 고른 직원의 멘션을 모두 남깁니다(예전에는 첫 한 명만).
  // 부서·전체는 원래 여러 멘션이고, 직원 한 명이면 결과는 같습니다.
  return unique;
}

/** 건물 진입 → 부서 자동 선택 → 멘션. */
export function forBuilding(buildingId, { departmentRouting = null } = {}) {
  const target = directiveTargetOf(buildingId, departmentRouting);
  return { scope: DIRECTIVE_SCOPE.BUILDING, buildingId, target, mentions: mentionsForTarget(target) };
}

/** 캐릭터(직원) 클릭 → 직원 자동 선택 → 멘션. */
export function forCharacter(staffId) {
  const staff = staffMapping(staffId);
  if (!staff) return { scope: DIRECTIVE_SCOPE.STAFF, staffId: null, target: { kind: 'none', reason: 'UNKNOWN_STAFF' }, mentions: [] };
  /* VILLAGE-V1.1-P — 뭉치(운영지원실)를 정식 지시 대상으로 연결한다.
     계약의 staffKind(scene_only)는 Office 업무 스토어 기준이라 그대로 두고,
     채팅 지시 연결은 `staff-links.mjs` 한 표로 판단한다(채티·버핏은 연결 안 됨). */
  if (!isDirectiveConnected(staff.contractId)) {
    return {
      scope: DIRECTIVE_SCOPE.STAFF,
      staffId: staff.contractId,
      target: { kind: 'none', reason: 'NO_EXECUTION_PERMISSION', staffIds: [] },
      mentions: []
    };
  }
  return {
    scope: DIRECTIVE_SCOPE.STAFF,
    staffId: staff.contractId,
    target: { kind: 'staff', staffIds: [staff.contractId], departments: [staff.department] },
    mentions: mentionsForTarget({ kind: 'staff', staffIds: [staff.contractId] })
  };
}

/**
 * `/messages` 한 건 — 기존 방의 필드 그대로.
 * 발신자가 확정되지 않았거나 멘션이 없으면 만들지 않습니다.
 */
export function buildMessage({ sender, target, text, clock = () => Date.now(), replyTo = null, attachments = [] } = {}) {
  const resolved = sender?.ok === true ? sender : resolveSender(sender);
  if (!resolved.ok) return { ok: false, reason: resolved.reason ?? 'SENDER_REQUIRED' };
  const mentions = mentionsForTarget(target);
  if (mentions.length === 0) return { ok: false, reason: 'NO_MENTION_TARGET' };
  // 첨부는 기존 대시보드와 같은 형식(`attachments` 배열, dataUrl)만 받습니다(최대 3개는 호출자가 지킵니다).
  const files = (Array.isArray(attachments) ? attachments : [])
    .filter(file => file && typeof file === 'object' && typeof file.dataUrl === 'string' && file.dataUrl.startsWith('data:'))
    .slice(0, 3);
  const body = String(text ?? '').trim();
  if (body === '' && files.length === 0) return { ok: false, reason: 'TEXT_REQUIRED' };
  const createdAt = clock();
  const prefixed = body === '' ? '' : `${mentions.join(' ')} ${body}`;
  return {
    ok: true,
    message: {
      sender: resolved.sender,
      senderId: resolved.senderId,
      target: mentions[0],
      mentions,
      text: prefixed,
      createdAt,
      createdAtISO: new Date(createdAt).toISOString(),
      status: 'pending',
      replyTo: replyTo ?? '',
      room: CHAT_ROOM,
      v: CHAT_MESSAGE_VERSION,
      ...(files.length ? { attachments: files, attachmentsV: 1 } : {})
    }
  };
}

/**
 * 지시 실행까지 한 번에 — 채팅 메시지를 만들고, 같은 대상으로 기존 Office 업무 스토어에 넘깁니다.
 * 채팅 전송 자체는 호출자(기존 실시간 지시 방)가 합니다. `sent:false` 는 실패가 아니라 '아직 안 보냄'입니다.
 */
export function createChatDirectiveBridge({ office = null, departmentRouting = null, clock = () => Date.now() } = {}) {
  const directives = createDirectiveBridge({ office, departmentRouting, clock });

  function prepare({ scope, id, sender, text, title = null, createTask = false } = {}) {
    const resolution = scope === DIRECTIVE_SCOPE.STAFF && id
      ? forCharacter(id)
      : forBuilding(id, { departmentRouting });
    const built = buildMessage({ sender, target: resolution.target, text: text ?? title, clock });
    if (!built.ok) return { ...built, resolution };
    const task = createTask
      ? directives.submit({ scope, id, title: title ?? text, description: `채팅 지시 (${built.message.target})` })
      : null;
    return { ok: true, resolution, message: built.message, task, sent: false };
  }

  return Object.freeze({
    prepare,
    directives,
    resolveSender,
    forBuilding,
    forCharacter,
    mentionsForTarget,
    capabilities: Object.freeze({
      transport: 'existing_rtdb_messages',
      newChatEngine: false,
      speakerPicker: false,
      senderFromSessionOnly: true
    })
  });
}
