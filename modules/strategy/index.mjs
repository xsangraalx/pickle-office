/**
 * Pickle AI Village — VILLAGE-NIGHT-G | 경영·전략 시스템 진입점
 *
 * 화면·포로리 통합본은 이 파일 하나만 import 하면 됩니다.
 *
 *   import { buildStrategyView } from "../strategy/index.mjs";
 *   const view = buildStrategyView(dataset, { scope: "owner", briefing: existingBriefing });
 *
 * `dataset` 은 이미 읽어 온 값입니다. 이 모듈은 시트·메일·네트워크를 직접 읽지 않습니다.
 */

export * from "./constants.mjs";
export * from "./opportunities.mjs";
export * from "./decisions.mjs";
export * from "./advisory.mjs";
export * from "./freedom.mjs";
export * from "./source-map.mjs";
export * from "./view.mjs";
