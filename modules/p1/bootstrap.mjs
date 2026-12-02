/**
 * Pickle AI Village — VILLAGE-V1.2-P1 | 부팅 진입점
 * Version: 0.1.0
 *
 * 화면(village-s0)이 P1 을 붙일 때 부르는 한 곳입니다. 순서는 셋입니다.
 *   1. `/private/mandalart` 를 **그때 한 번** 읽습니다(리더가 없으면 미연동).
 *   2. P1 전체 뷰를 만듭니다.
 *   3. 기존 패널 안쪽에 붙일 어댑터를 만듭니다.
 *
 * 원본 JSON 은 어디에도 저장하지 않습니다. 이 함수가 돌려주는 것은 화면용 뷰와
 * 어댑터뿐이고, 값을 파일·번들·로그에 쓰지 않습니다.
 */

import { buildP1View } from "./index.mjs";
import { createP1PanelAdapter } from "./mount.mjs";
import { createPrivateMandalartSource, toVisionInput, buildMandalartStatus } from "./mandalart-private.mjs";
import { LINK } from "./constants.mjs";

/**
 * input
 *   document, window      — DOM
 *   owner                 — 로그인 주체가 소유자인가(서버/RTDB 규칙이 최종 차단)
 *   readMandalart         — `async (path) => payload` (인증된 /private 읽기)
 *   context               — 각 모듈 입력(수익 월, 시간 기록, 프로필 등)
 *   dataset               — 공개 가능한 데이터(없으면 {})
 *   surfaceKind/surfaceId — 처음 열 화면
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

  const view = buildP1View(dataset, {
    ...context,
    ...(payload ? {
      mandalartPayload: payload,
      visionInput: toVisionInput(payload),
      sources: context.sources ?? payload.sources
    } : {})
  });

  const adapter = doc
    ? createP1PanelAdapter({
      document: doc,
      window: win,
      p1View: view,
      owner,
      surfaceKind,
      surfaceId,
      onDirective: input.onDirective ?? null,
      onAction: input.onAction ?? null
    })
    : null;

  return Object.freeze({
    view,
    adapter,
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
      p1Modules: Object.keys(view.views).length
    })
  });
}
