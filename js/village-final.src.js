/**
 * PICKLE AI VILLAGE — VILLAGE-FINAL-INTEGRATION 파사드
 *
 * `village-s0.html`(3D 마을, 포로리) 위에 **한 겹**만 얹는 연결 계층입니다.
 *  - 접근제어: `js/village-access-boot.js`(꼬미 패키지 b591326)가 이미 화면을 잠급니다. 이 파사드는 그 세션만 읽습니다.
 *  - 기능 업그레이드: 꼬미 `integration/functional-upgrade`(55aae5c)의 공통 업무 패널을 그대로 씁니다.
 *  - 주식연구소: 꼬미 `integration/investment-center`(55aae5c)의 4구역 인테리어·7개 화면을 그대로 씁니다.
 *  - 실시간 지시: **기존 Pickle Office RTDB `/messages` 한 곳만** 씁니다(새 저장소·새 방 없음).
 *    발신자는 로그인 세션에서만 정해지고(`chat-bridge.resolveSender`), '말하는 사람' 선택 UI 는 없습니다.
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
import { createInvestmentCenter } from '../integration/investment-center/index.mjs';
import { createInvestmentPanelView } from '../integration/investment-center/panel-view.mjs';
import {
  DEMO_DATA_SNAPSHOT,
  DEMO_INVESTMENT_INPUT,
  DEMO_OFFICE,
  DEMO_REPORTS_PROVIDER
} from '../integration/functional-upgrade/preview/preview-data.mjs';
import { FIREBASE_WEB_CONFIG } from './village-firebase-config.mjs';

export const VILLAGE_FINAL_VERSION = '1.0.0';
export const CHAT_DB_URL = FIREBASE_WEB_CONFIG.databaseURL;
export const CHAT_MESSAGES_PATH = '/messages';
export const CHAT_META_PATH = '/meta';
export const CHAT_POLL_MS = 5000;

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

/** 전송 대상 — 화면 칩('all' · 'dept:부서' · 직원ID)과 건물 ID 를 계약 어휘로 옮깁니다. */
export function resolveTarget(spec = { type: 'all' }) {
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
    const resolution = forCharacter(spec.id);
    const entry = STAFF_MAP.find(staff => staff.sceneId === spec.id || staff.contractId === spec.id) ?? null;
    if (resolution.target.kind === 'none') {
      return {
        kind: 'none', target: resolution.target, mentions: [],
        label: entry ? `${entry.name} · 대상 아님` : '대상 아님',
        reason: resolution.target.reason ?? 'NO_EXECUTION_PERMISSION',
        note: `${entry ? entry.name : spec.id} 은(는) 업무 실행 권한이 없어 지시 대상이 아닙니다(조회·자문 전용).`
      };
    }
    return {
      kind: 'staff', target: resolution.target, mentions: resolution.mentions,
      label: entry ? entry.name : spec.id, reason: null, note: null
    };
  }
  if (spec.type === 'dept') {
    const target = { kind: 'department', departments: [spec.dept] };
    return { kind: 'dept', target, mentions: mentionsForTarget(target), label: spec.dept, reason: null, note: null };
  }
  return { kind: 'all', target: { kind: 'all' }, mentions: mentionsForTarget({ kind: 'all' }), label: '전체 직원', reason: null, note: null };
}

/** 로그인 세션에서만 발신자를 정합니다. 세션이 없으면 `ok:false` 입니다. */
export function readPrincipal(win) {
  const access = win && win.VillageAccess;
  const state = access && typeof access.authState === 'function' ? access.authState() : null;
  const signedIn = Boolean(state && state.signedIn);
  let allowed = false;
  if (signedIn) {
    try { allowed = typeof access.authorize === 'function' ? access.authorize() !== false : true; } catch (error) { allowed = false; }
  }
  return {
    authenticated: allowed,
    isOwner: allowed,
    state: state?.state ?? 'signed_out',
    account: state?.account ?? null
  };
}

const REASON_TEXT = Object.freeze({
  AUTHENTICATED_SESSION_REQUIRED: '로그인이 필요합니다. 승인된 Google 계정으로 로그인한 뒤 보낼 수 있습니다.',
  SENDER_NOT_IDENTIFIED: '로그인 계정을 발신자로 확인하지 못했습니다.',
  NO_MENTION_TARGET: '지시 대상이 없습니다. @전체 또는 실행 직원을 대상으로 골라 주세요.',
  TEXT_REQUIRED: '지시 내용을 입력해 주세요.'
});

/* ---------------------------------------------------------------- *
 * 실시간 지시 — 기존 `/messages` 방 재사용 (REST, 같은 메시지 한 건 형식)
 * ---------------------------------------------------------------- */
export function createRealtimeDirectiveRoom({
  win = window, doc = document, demo = false, office = null, pollMs = CHAT_POLL_MS, clock = () => Date.now()
} = {}) {
  const state = {
    targetSpec: { type: 'all' },
    messages: [],
    status: 'idle',      // idle | loading | live | offline | auth
    error: null,
    sending: false,
    lastReadAt: null,
    open: false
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
      full = url + '?auth=' + encodeURIComponent(t);
      headers['Content-Type'] = 'application/json';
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

  async function refresh() {
    if (state.status === 'loading') return state;
    state.status = 'loading';
    try {
      const raw = await request('GET', CHAT_MESSAGES_PATH + '.json');
      const entries = raw && typeof raw === 'object'
        ? Object.entries(raw).map(([key, message]) => ({ key, message }))
        : [];
      state.messages = sorted(entries);
      state.status = 'live';
      state.error = null;
      state.lastReadAt = clock();
    } catch (error) {
      const code = String(error && error.message || error);
      state.status = code === 'AUTH_REQUIRED' || code === 'HTTP_401' ? 'auth' : 'offline';
      state.error = code;
    }
    if (doc && typeof doc.dispatchEvent === 'function' && typeof win.CustomEvent === 'function') {
      doc.dispatchEvent(new win.CustomEvent('pav:chat-updated', { detail: snapshot() }));
    }
    return state;
  }

  async function send(text) {
    const body = String(text ?? '').trim();
    if (body === '') return { ok: false, reason: 'TEXT_REQUIRED' };
    const resolution = resolveTarget(state.targetSpec);
    const target = resolution.target;
    const sender = resolveSender(readPrincipal(win));
    if (!sender.ok) return { ok: false, reason: sender.reason ?? 'AUTHENTICATED_SESSION_REQUIRED' };
    const built = buildMessage({ sender, target, text: body, clock });
    if (!built.ok) return { ok: false, reason: built.reason ?? 'NO_MENTION_TARGET' };
    state.sending = true;
    try {
      await request('POST', CHAT_MESSAGES_PATH + '.json', built.message);
      await request('PATCH', CHAT_META_PATH + '.json', { lastMessageAt: built.message.createdAt, lastSenderId: built.message.senderId })
        .catch(() => null);
      state.sending = false;
      await refresh();
      return { ok: true, message: built.message };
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
    const nextCount = (Number(found && found.retryCount) || 0) + 1;
    try {
      await request('PATCH', `${CHAT_MESSAGES_PATH}/${encodeURIComponent(key)}.json`, {
        status: 'pending', retryCount: nextCount, retriedAt: clock(), errorReason: ''
      });
      await refresh();
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: String(error && error.message || error) };
    }
  }

  /** 대화 전체 삭제 — 사용자가 설정에서 2단계로 확인했을 때만 호출됩니다. */
  async function clearAll() {
    try {
      await request('DELETE', CHAT_MESSAGES_PATH + '.json');
      await request('PATCH', CHAT_META_PATH + '.json', { lastMessageAt: 0, lastSenderId: '' }).catch(() => null);
      state.messages = [];
      await refresh();
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: String(error && error.message || error) };
    }
  }

  function start() {
    state.open = true;
    if (timer) return;
    refresh();
    timer = win.setInterval(() => {
      if (doc && doc.visibilityState === 'hidden') return;
      refresh();
    }, pollMs);
  }
  function stop() {
    state.open = false;
    if (timer) { win.clearInterval(timer); timer = null; }
  }
  function setTarget(spec) {
    state.targetSpec = spec || { type: 'all' };
    return resolveTarget(state.targetSpec);
  }
  function snapshot() {
    const resolution = resolveTarget(state.targetSpec);
    return {
      status: state.status,
      error: state.error,
      sending: state.sending,
      target: state.targetSpec,
      targetLabel: resolution.label,
      mentions: resolution.mentions,
      note: resolution.note,
      blocked: resolution.kind === 'none',
      messages: state.messages.map(message => ({
        key: message.key, sender: message.sender, senderId: message.senderId, text: message.text,
        createdAt: message.createdAt, status: message.status, mentions: message.mentions ?? [],
        replyTo: message.replyTo ?? '', retryCount: message.retryCount ?? 0, errorReason: message.errorReason ?? ''
      })),
      principal: readPrincipal(win),
      lastReadAt: state.lastReadAt
    };
  }

  return Object.freeze({
    state, refresh, send, retry, clearAll, start, stop, setTarget, resolveTarget: () => resolveTarget(state.targetSpec), snapshot
  });
}

/* ---------------------------------------------------------------- *
 * 실시간 지시 UI — `AI 직원 관리` 패널 안쪽
 * ---------------------------------------------------------------- */
const STATUS_LABEL = Object.freeze({
  pending: '전달 대기', received: '수신 완료', seen: '수신 완료', reading: '수신 완료',
  working: '작업 중', running: '작업 중', answered: '완료', done: '완료',
  error: '오류', failed: '오류', sent: ''
});

export function createChatPanel({ doc, room, staff, onOpenProfile = null } = {}) {
  const root = doc.getElementById('sbChat');
  if (!root) return null;
  const board = doc.getElementById('staffBoard');
  let settingsOpen = false;
  let confirmDelete = false;
  let bound = false;

  function chipsHtml() {
    const all = (room.state && room.state.targetSpec) || { type: 'all' };
    const isAll = all.type === 'all';
    const chip = (spec, label, on) => `<button class="vd-chip${on ? ' is-on' : ''}" type="button" data-vd-target="${esc(spec)}">${esc(label)}</button>`;
    const depts = [...new Set(staff.map(entry => entry.department))];
    return `
      <div class="vd-target-row">${chip('all', '전체', isAll)}${depts.map(dept => chip('dept:' + dept, dept, all.type === 'dept' && all.dept === dept)).join('')}</div>
      <div class="vd-target-row">${staff.map(entry => chip('staff:' + entry.sceneId, entry.name, all.type === 'staff' && all.id === entry.sceneId)).join('')}</div>`;
  }

  function messageHtml(message) {
    const mine = message.senderId === 'boss';
    const statusKey = message.status || 'pending';
    const showStatus = !message.replyTo && statusKey !== 'sent' && (message.mentions || []).length > 0;
    const status = showStatus && STATUS_LABEL[statusKey] ? `<span class="vd-st st-${esc(statusKey)}">${esc(STATUS_LABEL[statusKey])}</span>` : '';
    const retry = statusKey === 'error' || statusKey === 'failed'
      ? `<button class="vd-retry" type="button" data-vd-retry="${esc(message.key)}">재시도${message.retryCount ? ' ' + esc(message.retryCount) : ''}</button>` : '';
    const err = message.errorReason ? `<span class="vd-err">오류 원인 · ${esc(message.errorReason)}</span>` : '';
    const files = Array.isArray(message.attachments) && message.attachments.length
      ? `<span class="vd-files">${message.attachments.map(file => esc(file.name || '첨부')).join(' · ')}</span>` : '';
    return `<div class="vd-msg${mine ? ' is-mine' : ''}">
      <div class="vd-bubble">
        <div class="vd-meta"><b>${esc(message.sender || '손님')}</b><span>${esc(kstTime(Number(message.createdAt)))}</span>${status}</div>
        <div class="vd-text">${esc(message.text || '').replace(/\n/g, '<br>')}</div>
        ${files}${err}${retry}
      </div></div>`;
  }

  function render() {
    if (!root) return;
    const snap = room.snapshot();
    const log = root.querySelector('[data-vd="log"]');
    if (log) {
      const items = snap.messages;
      const inner = items.length
        ? items.map(messageHtml).join('')
        : '<p class="vd-empty">아직 표시할 대화가 없습니다. 아래에 대상을 고르고 지시를 적어 주세요.</p>';
      const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
      const wasEmpty = !log.dataset.filled;
      log.innerHTML = inner;
      log.dataset.filled = '1';
      if (stick || wasEmpty) log.scrollTop = log.scrollHeight;
    }
    const chips = root.querySelector('[data-vd="targets"]');
    if (chips) chips.innerHTML = chipsHtml();
    const note = root.querySelector('[data-vd="note"]');
    if (note) {
      const parts = [];
      if (snap.note) parts.push(snap.note);
      if (snap.status === 'auth') parts.push('로그인 세션이 없습니다 — 지시는 저장되지 않습니다.');
      else if (snap.status === 'offline') parts.push('연결 실패 — 기존 대시보드와 같은 방에 연결하지 못했습니다. (' + esc(snap.error || '') + ')');
      if (!snap.principal.authenticated) parts.push('발신자는 로그인 계정에서만 정해집니다. 손님 이름으로는 보내지 않습니다.');
      if (snap.mentions && snap.mentions.length) parts.push('대상 ' + snap.mentions.join(' '));
      const who = root.querySelector('[data-vd="who"]');
      if (who) {
        who.textContent = snap.principal.authenticated
          ? '실시간 업무 지시 · 대표님(로그인 계정)으로 전송'
          : '실시간 업무 지시 · 로그인 필요';
      }
      const send = root.querySelector('[data-vd="send"]');
      if (send) {
        send.disabled = snap.sending || snap.blocked || !snap.principal.authenticated;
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
    const account = snap.principal.account && snap.principal.account.emailHashPrefix
      ? '허용 계정 · 확인됨 (해시 ' + esc(String(snap.principal.account.emailHashPrefix).slice(0, 8)) + '…)'
      : (snap.principal.authenticated ? '허용 계정 · 확인됨' : '로그인 안 됨');
    panel.innerHTML = `
      <div class="vd-set-row"><span>로그인</span><b>${esc(account)}</b></div>
      <div class="vd-set-row"><span>방</span><b>pickle-office · /messages</b></div>
      <div class="vd-set-row"><span>대화</span><b>${snap.messages.length}건</b></div>
      <p class="vd-set-note">계정 정보는 Firebase 로그인 세션에서만 읽고, 이메일 원문은 화면에 쓰지 않습니다. 전체 대화 삭제·계정 확인은 이 설정 안에서만 합니다.</p>
      <div class="vd-set-actions">
        <a class="vd-set-link" href="index.html">기존 대시보드에서 열기</a>
        <button class="vd-danger" type="button" data-vd="delete-all" ${confirmDelete ? 'data-armed="1"' : ''}>${confirmDelete ? '정말 모두 삭제할까요? 한 번 더 누르세요' : '대화 전체 삭제'}</button>
      </div>`;
  }

  function bind() {
    if (bound) return;
    bound = true;
    root.addEventListener('click', async (event) => {
      const targetChip = event.target.closest('[data-vd-target]');
      if (targetChip) {
        const value = targetChip.getAttribute('data-vd-target');
        if (value === 'all') room.setTarget({ type: 'all' });
        else if (value.startsWith('dept:')) room.setTarget({ type: 'dept', dept: value.slice(5) });
        else if (value.startsWith('staff:')) room.setTarget({ type: 'staff', id: value.slice(6) });
        render();
        return;
      }
      if (event.target.closest('[data-vd="send"]')) {
        const input = root.querySelector('[data-vd="input"]');
        const out = await room.send(input ? input.value : '');
        if (out.ok) {
          if (input) { input.value = ''; input.focus(); }
          if (out.message && out.message.mentions && out.message.mentions.length) {
            const note = root.querySelector('[data-vd="note"]');
            if (note) note.textContent = '보냈습니다 · ' + out.message.mentions.join(' ');
          }
          render();
        } else {
          const note = root.querySelector('[data-vd="note"]');
          if (note) note.textContent = REASON_TEXT[out.reason] || ('전송하지 못했습니다 (' + out.reason + ')');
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
      if (event.target.closest('[data-vd-gear]')) {
        settingsOpen = !settingsOpen;
        confirmDelete = false;
        render();
        return;
      }
      if (event.target.closest('[data-vd="delete-all"]')) {
        if (!confirmDelete) { confirmDelete = true; render(); return; }
        const out = await room.clearAll();
        confirmDelete = false;
        const note = root.querySelector('[data-vd="note"]');
        if (note) note.textContent = out.ok ? '대화를 모두 지웠습니다.' : ('삭제하지 못했습니다 (' + out.reason + ')');
        render();
      }
    });
    root.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        const send = root.querySelector('[data-vd="send"]');
        if (send) send.click();
      }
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
    if (chat) room.start();
  }

  root.innerHTML = `
    <div class="vd-chat-head">
      <div class="vd-who" data-vd="who">실시간 업무 지시</div>
      <button class="vd-gear" type="button" data-vd-gear="settings" aria-label="설정">설정</button>
    </div>
    <div class="vd-targets" data-vd="targets"></div>
    <div class="vd-log" data-vd="log" aria-live="polite"></div>
    <div class="vd-settings" data-vd="settings" hidden></div>
    <div class="vd-compose">
      <textarea data-vd="input" rows="2" maxlength="5000" placeholder="@대상 · 업무 지시 내용 (Ctrl+Enter 전송)"></textarea>
      <button class="vd-send" type="button" data-vd="send">지시</button>
    </div>
    <p class="vd-note" data-vd="note"></p>`;

  bind();
  doc.addEventListener('pav:chat-updated', () => render());
  render();
  return Object.freeze({ render, setTab, openSettings: () => { settingsOpen = true; render(); } });
}

/* ---------------------------------------------------------------- *
 * 전체 마운트
 * ---------------------------------------------------------------- */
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
    const resolution = forBuilding(buildingId);
    if (resolution.target.kind === 'none') room.setTarget({ type: 'all' });
    else room.setTarget({ type: 'building', id: buildingId });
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
    if (target === 'all' || !target) room.setTarget({ type: 'all' });
    else if (String(target).startsWith('dept:')) room.setTarget({ type: 'dept', dept: String(target).slice(5) });
    else room.setTarget({ type: 'staff', id: String(target) });
    if (chat) { chat.setTab('chat'); chat.render(); }
    room.start();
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
        room.setTarget(staffIds.length ? { type: 'staff', id: staffIds[0] } : { type: 'all' });
      }
      upgrade.close();
      doc.querySelector('[data-dock="staff"]')?.click?.();
    });
  }

  doc.addEventListener('pav:close-staff', () => {
    const close = doc.getElementById('staffClose');
    if (close) close.click();
  });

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
    send: text => room.send(text),
    state: () => ({ demo, chat: room.snapshot(), target: room.snapshot().targetLabel, building: lastBuilding })
  };
  win.PAV_FINAL = api;
  return api;
}
