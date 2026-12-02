/**
 * FINAL-G02-R1 | A3 — AI Learning Hub 연결·가드 점검
 *
 * 두 가지를 **따로** 봅니다.
 *  ① 원천이 실제로 있는가 — 학습 세션 기록 원천, 독서 기록 원천, 허브 문서.
 *  ② AI가 만든 요약·추천이 사용자 학습 실적으로 집계되지 않는가.
 *
 * 2026-12-02 실측: 허브 저장소는 읽히지만 **학습 세션·독서 기록 원천이 없습니다.**
 * 그래서 `learning` 소스는 `not_connected` 이고, 이 모듈은 그 사실과 가드 동작을 함께 증명합니다.
 * 없는 기록을 만들지 않고, AI 요약을 학습 시간으로 세지 않습니다.
 */

import {
  ACTOR,
  ACTIVITY,
  LEARNING_STATUS,
  LEARNING_TYPE,
  LEARNING_SOURCE,
  normalizeSessions,
  activityOfSession,
  userStudyMinutes
} from '../../../modules/data/learning.mjs';
import { VERIFICATION_STATUS } from '../../../modules/data/mandalart.mjs';

export const GUARD_VERSION = '1.0.0';

/** 가드 증명용 합성 기록 — 실제 사용자 기록이 아닙니다(테스트·자체 점검 전용). */
export const GUARD_PROBE_SESSIONS = Object.freeze([
  Object.freeze({
    id: 'probe-ai-summary',
    type: 'video',
    topic: '가드 점검용 합성 기록',
    started_at: '2027-01-05',
    minutes: 90,
    status: LEARNING_STATUS.COMPLETED,
    source: LEARNING_SOURCE.AI,
    actor: ACTOR.AI,
    verification_status: VERIFICATION_STATUS.VERIFIED,
    applied_to_work: false
  }),
  Object.freeze({
    id: 'probe-ai-recommendation',
    type: 'course',
    topic: '가드 점검용 합성 기록',
    started_at: '2027-01-06',
    minutes: 30,
    status: LEARNING_STATUS.COMPLETED,
    source: LEARNING_SOURCE.LEARNING_HUB,
    actor: ACTOR.AI,
    verification_status: VERIFICATION_STATUS.VERIFIED,
    applied_to_work: false
  }),
  Object.freeze({
    id: 'probe-unverified-user',
    type: 'reading',
    topic: '가드 점검용 합성 기록',
    started_at: '2027-01-07',
    minutes: 60,
    status: LEARNING_STATUS.COMPLETED,
    source: LEARNING_SOURCE.MANUAL,
    actor: ACTOR.USER,
    verification_status: VERIFICATION_STATUS.UNVERIFIED,
    applied_to_work: false
  })
]);

/**
 * AI 요약·추천이 학습 시간으로 새지 않는지 확인합니다.
 * 반환값은 **증명 결과**이며 실제 학습 실적이 아닙니다.
 */
export function verifyLearningGuard({ sessions = GUARD_PROBE_SESSIONS } = {}) {
  // 모듈의 정규화를 그대로 통과시켜 판정합니다(가드를 우리가 다시 구현하지 않음).
  const normalized = normalizeSessions(sessions);
  const items = normalized.items;
  const aiMinutes = items
    .filter(session => session.actor === ACTOR.AI)
    .reduce((sum, session) => sum + (Number(session.minutes) || 0), 0);
  const userVerified = userStudyMinutes(items);
  const byActivity = {
    aiRecommendations: items.filter(session => session.activity === ACTIVITY.AI_RECOMMENDATION).length,
    aiSummaries: items.filter(session => session.activity === ACTIVITY.AI_SUMMARY).length,
    userStudySessions: items.filter(session => session.activity === ACTIVITY.USER_STUDY).length,
    workApplications: items.filter(session => session.activity === ACTIVITY.WORK_APPLICATION).length
  };
  const aiCountedAsStudy = userVerified > 0;
  return Object.freeze({
    guardVersion: GUARD_VERSION,
    normalized: { ok: normalized.ok, errors: normalized.errors.length, warnings: normalized.warnings.length },
    checks: [
      { id: 'AI_SUMMARY_NOT_STUDY_TIME', ok: aiMinutes > 0 && byActivity.aiSummaries > 0 && userVerified === 0 },
      { id: 'UNVERIFIED_EXCLUDED_FROM_MINUTES', ok: byActivity.userStudySessions > 0 && userVerified === 0 },
      { id: 'ACTIVITY_SPLIT_PRESENT', ok: Object.keys(byActivity).length === 4 }
    ],
    ok: aiMinutes > 0 && userVerified === 0 && byActivity.aiSummaries > 0,
    aiMinutes,
    userVerifiedMinutes: userVerified,
    aiCountedAsStudy,
    byActivity
  });
}

/**
 * 원천 인벤토리 — 무엇이 있고 무엇이 없는지 사실만.
 * @param {object} input
 * @param {{hubPage?:string|null, bookSource?:string|null}} input.config
 * @param {{hub?:object|null, error?:string|null}} [input.hub]
 * @param {number|null} [input.sessionSourceCount]
 */
export function inventoryLearningSources({ config, hub = null, sessionSourceCount = null } = {}) {
  // readLearning 은 `{provider, visibility, pushedAt}` 를 돌려주고, 테스트는 `{hub}` 를 줄 수 있습니다.
  const hubReachable = Boolean(hub?.hub || hub?.provider);
  const sources = [
    {
      id: 'hub_document',
      present: Boolean(config?.hubPage),
      reachable: hubReachable,
      code: config?.hubPage ? (hubReachable ? 'OK' : 'HUB_UNREACHABLE') : 'HUB_NOT_CONFIGURED'
    },
    {
      id: 'learning_sessions',
      present: Number.isInteger(sessionSourceCount) && sessionSourceCount > 0,
      reachable: false,
      code: Number.isInteger(sessionSourceCount) && sessionSourceCount > 0 ? 'OK' : 'LEARNING_SESSIONS_SOURCE_MISSING'
    },
    {
      id: 'reading_records',
      present: Boolean(config?.bookSource),
      reachable: false,
      code: config?.bookSource ? 'OK' : 'BOOK_SOURCE_NOT_CONFIGURED'
    }
  ];
  const measurable = sources.filter(source => source.id !== 'hub_document' && source.present && source.reachable).length;
  return Object.freeze({
    sources,
    measurable,
    status: measurable > 0 ? 'partial' : 'not_connected',
    reason: measurable > 0 ? 'OK' : 'LEARNING_RECORD_SOURCE_MISSING'
  });
}
