/**
 * Pickle AI Village — VILLAGE-V1.2-P1 | 부팅 진입점
 * Version: 0.2.0
 *
 * 화면(village-s0)이 P1 을 붙일 때 부르는 한 곳입니다. 순서는 셋입니다.
 *   1. `/private/mandalart` 를 **그때 한 번** 읽습니다(리더가 없으면 미연동).
 *   2. P1 전체 뷰를 만듭니다.
 *   3. 기존 패널 안쪽에 붙일 어댑터를 만듭니다.
 *
 * VILLAGE-NIGHT-M 보완
 *   - Life House 입력(출생 정보·타인 조회·시간 기록·타이머·성취 기록·이미지)을
 *     `createP1Session` 에 담아 화면끼리 이어 줍니다. **저장소는 만들지 않습니다.**
 *   - 프로필·기록을 `/private` 에 쓰는 것은 소유자 규칙이 열린 뒤의 일입니다.
 *   - 원본 JSON 은 어디에도 저장하지 않습니다.
 */

import { buildP1View } from "./index.mjs";
import { createP1PanelAdapter } from "./mount.mjs";
import { createPrivateMandalartSource, toVisionInput, buildMandalartStatus } from "./mandalart-private.mjs";
import { createP1Session } from "./interactive.mjs";
import { applyP1Action } from "./actions.mjs";
import { LINK } from "./constants.mjs";

/**
 * input
 *   document, window      — DOM
 *   owner                 — 로그인 주체가 소유자인가(서버/RTDB 규칙이 최종 차단)
 *   readMandalart         — `async (path) => payload` (인증된 /private 읽기)
 *   context               — 각 모듈 입력(수익 월, 시간 기록, 프로필 등)
 *   dataset               — 공개 가능한 데이터(없으면 {})
 *   surfaceKind/surfaceId — 처음 열 화면
 *   session               — 이전 세션(있으면 이어 씀)
 *   onAction              — 화면 동작을 밖에서도 보고 싶을 때
 */
export async function bootstrapP1(input = {}) {
  const {
    document: doc,
    window: win = null,
    owner = false,
    readMandalart = null,
    context = {},
    dataset = {},
    surfaceKind = "building",
    surfaceId = "hq"
  } = input;

  const source = createPrivateMandalartSource(readMandalart ? { read: readMandalart } : {});
  const loaded = await source.load();
  const mandalartStatus = buildMandalartStatus(loaded.validation, loaded.status);
  const payload = loaded.payload;
  const session = input.session ?? createP1Session();
  const isOwner = owner === true || context.scope === "owner" || context.viewer === "owner";

  const build = () => {
    const state = session.state();
    return buildP1View(dataset, {
      ...context,
      owner: isOwner,
      profile: context.profile ?? state.profile,
      entries: context.entries ?? state.entries,
      achievements: context.achievements ?? state.achievements,
      otherLookup: state.otherLookupInput,
      images: state.images,
      timer: state.timer,
      period: state.ui.period,
      ui: state.ui,
      ...(payload ? {
        mandalartPayload: payload,
        visionInput: toVisionInput(payload),
        sources: context.sources ?? payload.sources
      } : {})
    });
  };

  let view = build();

  const adapter = doc
    ? createP1PanelAdapter({
      document: doc,
      window: win,
      p1View: view,
      owner: isOwner,
      surfaceKind,
      surfaceId,
      onDirective: input.onDirective ?? null,
      onAction: (action) => {
        const buckets = (view.views.vision?.items ?? []).map(item => item.id);
        const result = applyP1Action(session, action, { now: Date.now(), buckets, owner: isOwner });
        if (typeof input.onAction === "function") input.onAction({ ...action, result });
        if (!result.changed) return null;
        view = build();
        return view;
      }
    })
    : null;

  return Object.freeze({
    view,
    adapter,
    session,
    getView: () => view,
    recompute: () => { view = build(); return view; },
    mandalart: Object.freeze({
      status: loaded.status,
      label: mandalartStatus.label,
      message: mandalartStatus.message,
      approvalPending: mandalartStatus.approvalPending ?? false,
      counts: mandalartStatus.counts ?? null,
      issues: mandalartStatus.issues ?? []
    }),
    connection: Object.freeze({
      privateMandalart: payload ? LINK.READ_ONLY : LINK.NOT_CONNECTED,
      p1Modules: Object.keys(view.views).length,
      interactive: true
    })
  });
}
