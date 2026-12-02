/**
 * Pickle AI Village — VILLAGE-V1.2-P1 | 기존 패널 마운트 어댑터
 * Version: 0.1.0
 *
 * 기존 건물 패널(`integration/functional-upgrade/panel`)을 고치지 않고, 그 안쪽에
 * P1 섹션을 얹는 얇은 어댑터입니다.
 *
 * - `createP1PanelAdapter({...})` → DOM 하나를 만듭니다. 호출자가 패널 본문 안에 붙입니다.
 * - 탭은 마운트 지도(`index.mjs`)의 섹션만 노출합니다. 새 메뉴·새 건물을 만들지 않습니다.
 * - `ownerOnly` 섹션은 `owner` 가 true 일 때만 탭에 나옵니다.
 * - 업무지시·발행은 **초안까지만** 만들고, 실제 전송은 화면의 기존 지시 창이 합니다
 *   (`pav:directive` 이벤트로 텍스트만 넘김).
 */

import { escapeHtml as esc } from "../../integration/functional-upgrade/panel/panel-render.mjs";
import { sectionsFor, buildP1View, moduleById } from "./index.mjs";
import { renderSection } from "./render.mjs";

const ROOT_ID = "p1-panel";

function dispatch(doc, win, name, detail) {
  try {
    const view = win ?? doc?.defaultView ?? null;
    const Ctor = view?.CustomEvent ?? (typeof CustomEvent !== "undefined" ? CustomEvent : null);
    if (doc && typeof doc.dispatchEvent === "function" && Ctor) {
      doc.dispatchEvent(new Ctor(name, { detail }));
      return true;
    }
  } catch (error) {
    /* 이벤트를 못 보내도 화면은 그대로 */
  }
  return false;
}

/**
 * 섹션 목록 → 탭 HTML.
 * 소유자 전용 섹션은 owner 가 아니면 아예 넣지 않습니다(숨김이 아니라 미생성).
 */
export function visibleSections(surfaceKind, surfaceId, { owner = false } = {}) {
  return sectionsFor(surfaceKind, surfaceId)
    .filter(section => (section.ownerOnly ? owner : true))
    .map(section => Object.freeze({ ...section }));
}

function tabsHtml(sections, activeId) {
  return `<nav class="p1-tabs" role="tablist">${sections.map(section => `
    <button type="button" role="tab" class="p1-tab${section.id === activeId ? " is-active" : ""}"
      aria-selected="${section.id === activeId ? "true" : "false"}"
      data-p1-action="tab" data-p1-section="${esc(section.id)}">${esc(section.title)}</button>`).join("")}</nav>`;
}

function bodyHtml(p1View, section, owner) {
  if (!section) return '<p class="p1-empty">이 화면에 붙는 P1 섹션이 없습니다.</p>';
  const module = moduleById(section.module);
  if (!module) return '<p class="p1-empty">모듈을 찾을 수 없습니다.</p>';
  if (section.ownerOnly && !owner) {
    return '<p class="p1-empty">소유자 전용 섹션입니다.</p>';
  }
  return `<div class="p1-body" data-p1-render="${esc(section.render)}">${renderSection(section.render, p1View)}</div>`;
}

/**
 * 패널 어댑터.
 * p1View 는 `buildP1View(dataset, context)` 결과입니다(없으면 빈 뷰).
 */
export function createP1PanelAdapter({
  document: doc,
  window: win = null,
  p1View = null,
  owner = false,
  surfaceKind = "building",
  surfaceId = "hq",
  onDirective = null,
  onAction = null
} = {}) {
  if (!doc || typeof doc.createElement !== "function") {
    throw new Error("P1_DOCUMENT_REQUIRED");
  }
  const root = doc.createElement("div");
  root.id = ROOT_ID;
  root.className = "p1-root";
  root.setAttribute("data-p1-root", "1");

  let view = p1View ?? buildP1View({}, {});
  let kind = surfaceKind;
  let id = surfaceId;
  let active = null;

  function sections() {
    return visibleSections(kind, id, { owner });
  }

  function currentSection() {
    const list = sections();
    return list.find(section => section.id === active) ?? list[0] ?? null;
  }

  let clockTimer = null;

  function stopClock() {
    if (clockTimer && typeof clearInterval === 'function') clearInterval(clockTimer);
    clockTimer = null;
  }

  /** 타이머가 도는 동안 분 표시만 갱신합니다(다시 그리지 않음). */
  function startClock() {
    stopClock();
    const clock = typeof root.querySelector === 'function' ? root.querySelector('[data-p1-timer-clock]') : null;
    if (!clock || typeof setInterval !== 'function') return;
    const startedAt = Number(clock.getAttribute?.('data-start'));
    if (!Number.isFinite(startedAt)) return;
    clockTimer = setInterval(() => {
      const target = typeof root.querySelector === 'function' ? root.querySelector('[data-p1-timer-clock]') : null;
      if (!target) { stopClock(); return; }
      target.textContent = `${Math.max(0, Math.floor((Date.now() - startedAt) / 60000))}분`;
    }, 1000);
    if (clockTimer && typeof clockTimer.unref === 'function') clockTimer.unref();
  }

  function render() {
    stopClock();
    const list = sections();
    const section = currentSection();
    active = section?.id ?? null;
    root.innerHTML = list.length === 0
      ? '<p class="p1-empty">이 화면에 붙는 P1 섹션이 없습니다.</p>'
      : `${tabsHtml(list, active)}${bodyHtml(view, section, owner)}`;
    startClock();
    return root.innerHTML;
  }

  function setSurface(nextKind, nextId) {
    kind = nextKind;
    id = nextId;
    active = null;
    return render();
  }

  function refresh(nextView) {
    if (nextView) view = nextView;
    return render();
  }

  function readField(field) {
    const element = typeof root.querySelector === "function"
      ? root.querySelector(`[data-p1-field="${field}"]`)
      : null;
    if (!element) return "";
    if (element.tagName === "SELECT" && element.selectedOptions?.[0]) {
      return String(element.selectedOptions[0].value ?? "");
    }
    return String(element.value ?? "");
  }

  function readValues() {
    const out = {};
    if (typeof root.querySelectorAll !== 'function') return out;
    for (const element of root.querySelectorAll('[data-p1-field]')) {
      const name = element.getAttribute?.('data-p1-field');
      if (!name) continue;
      if (element.type === 'checkbox') out[name] = Boolean(element.checked);
      else out[name] = String(element.value ?? '');
    }
    return out;
  }

  function act(action, detail = {}) {
    const payload = { action, detail, values: readValues() };
    const next = typeof onAction === 'function' ? onAction(payload) : null;
    if (next) refresh(next);
    else if (action === 'time-period') {
      view = { ...view, ui: { ...(view.ui ?? {}), period: detail.period } };
      render();
    } else render();
    return payload;
  }

  function handleChange(event) {
    const input = event?.target;
    const kind = input?.getAttribute?.('data-p1-file');
    if (!kind) return undefined;
    const file = input.files?.[0];
    if (!file) return undefined;
    const bucketId = input.getAttribute('data-p1-id');
    let url = null;
    try {
      url = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null;
    } catch (error) { url = null; }
    if (!url) return { action: 'bucket-image', bucketId, ok: false };
    return act('bucket-image', { bucketId, url, name: file.name });
  }

  function handleClick(event) {
    const target = event?.target;
    const element = typeof target?.closest === "function" ? target.closest("[data-p1-action]") : null;
    if (!element) return undefined;
    const action = element.getAttribute?.("data-p1-action");
    if (action === "tab") {
      event.preventDefault?.();
      active = element.getAttribute("data-p1-section");
      render();
      return { action, section: active };
    }
    if (action === "search") {
      event.preventDefault?.();
      const detail = {
        topic: readField("topic"),
        videoCount: Number(readField("videoCount")) || null,
        periodDays: Number(readField("periodDays")) || null
      };
      dispatch(doc, win, "p1:search", detail);
      if (typeof onAction === "function") onAction({ action, detail });
      return { action, detail };
    }
    if (action === "directive") {
      event.preventDefault?.();
      const text = element.getAttribute("data-p1-payload") ?? "";
      const detail = { text, source: "learning", dispatch: "draft" };
      dispatch(doc, win, "pav:directive", detail);
      if (typeof onDirective === "function") onDirective(detail);
      return { action, detail };
    }
    if (action === "bucket") {
      event.preventDefault?.();
      const detail = { bucketId: element.getAttribute("data-p1-id") };
      dispatch(doc, win, "p1:bucket", detail);
      return act(action, detail);
    }
    if (action === "profile-edit" || action === "profile-cancel" || action === "profile-save"
      || action === "other-lookup" || action === "other-reset"
      || action === "time-add" || action === "time-remove"
      || action === "time-timer-start" || action === "time-timer-stop"
      || action === "achievement-add") {
      event.preventDefault?.();
      const detail = action === "time-remove" ? { id: element.getAttribute("data-p1-id") } : {};
      return act(action, detail);
    }
    if (action === "time-period") {
      event.preventDefault?.();
      return act(action, { period: element.getAttribute("data-p1-period") });
    }
    return undefined;
  }

  render();

  return Object.freeze({
    root,
    render,
    refresh,
    setSurface,
    sections,
    current: currentSection,
    handleClick,
    handleChange,
    get html() {
      return root.innerHTML;
    },
    get surface() {
      return { kind, id, section: active };
    },
    destroy() {
      stopClock();
      if (typeof root.remove === "function") root.remove();
      else root.innerHTML = "";
    }
  });
}

/**
 * 패널 본문에 실제로 붙이기.
 * 기존 패널이 다시 그려지면 이 컨테이너도 지워질 수 있으므로, 패널 렌더 뒤에
 * 다시 `mountInto` 를 부르도록 호출자에게 알립니다(반환값 `remount`).
 */
export function mountInto(container, adapter) {
  if (!container || !adapter?.root) return { ok: false, reason: "CONTAINER_REQUIRED" };
  if (typeof container.appendChild === "function") container.appendChild(adapter.root);
  else if (Array.isArray(container.children)) container.children.push(adapter.root);
  return Object.freeze({
    ok: true,
    remount: () => mountInto(container, adapter),
    detach: () => adapter.destroy()
  });
}
