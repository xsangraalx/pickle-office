/**
 * Pickle AI Village — VILLAGE-NIGHT-M | Life House 화면 동작
 *
 * 어댑터가 보낸 클릭·입력 값을 세션 상태에 반영합니다. 값 검증은 interactive.mjs,
 * 계산은 기존 모듈(time-ledger·saju)이 맡고 여기서는 연결만 합니다.
 * 어떤 값도 파일·localStorage·RTDB 에 쓰지 않습니다.
 */

import {
  achievementFromValues,
  entryFromValues,
  normalizeProfile,
  otherLookupInput,
  timerStart,
  timerStop
} from "./interactive.mjs";

const ERROR_TEXT = Object.freeze({
  DATE_REQUIRED: "생년월일을 입력해 주세요.",
  DATE_INVALID: "날짜 형식이 올바르지 않습니다.",
  TIME_REQUIRED: "출생 시각을 입력하거나 '출생 시각 모름'을 선택해 주세요.",
  TIME_INVALID: "시각 형식이 올바르지 않습니다.",
  TIME_RANGE_INVALID: "종료 시각이 시작 시각보다 늦어야 합니다.",
  MINUTES_INVALID: "분을 입력하거나 시작·종료 시각을 적어 주세요.",
  CATEGORY_INVALID: "분류를 골라 주세요.",
  REVENUE_INVALID: "수익은 0 이상의 숫자로 적어 주세요.",
  LUNAR_INVALID: "음력 날짜 범위를 확인해 주세요.",
  LUNAR_NOT_FOUND: "그 음력 날짜(윤달 포함)가 없습니다.",
  LUNAR_UNSUPPORTED: "이 브라우저에서는 음력 변환을 지원하지 않습니다.",
  BUCKET_REQUIRED: "버킷을 골라 주세요.",
  BUCKET_UNKNOWN: "버킷 번호를 확인해 주세요.",
  EVIDENCE_URL_INVALID: "증빙 링크는 http(s) 주소로 적어 주세요.",
  TIMER_NOT_RUNNING: "진행 중인 타이머가 없습니다.",
  TIMER_TOO_LONG: "타이머가 24시간을 넘었습니다. 기록을 나눠 주세요."
});

const textOfErrors = errors => (Array.isArray(errors) && errors.length > 0
  ? (ERROR_TEXT[errors[0].code] ?? `입력값을 확인해 주세요 (${errors[0].code}).`)
  : null);

/**
 * 동작 하나를 세션에 적용합니다.
 * 반환: { changed, action } — changed 이면 화면을 다시 그립니다.
 */
export function applyP1Action(session, payload = {}, { now = Date.now(), buckets = [], owner = false } = {}) {
  if (!session) return Object.freeze({ changed: false, action: payload.action ?? null });
  const action = payload.action;
  const values = payload.values ?? {};
  const detail = payload.detail ?? {};
  const state = session.state();

  switch (action) {
    case "profile-edit":
      session.editProfile(true);
      return Object.freeze({ changed: true, action });
    case "profile-cancel":
      session.editProfile(false);
      return Object.freeze({ changed: true, action });
    case "profile-save": {
      if (!owner) {
        session.setError("profileError", "소유자만 출생 정보를 등록할 수 있습니다.");
        return Object.freeze({ changed: true, action });
      }
      const parsed = normalizeProfile(values);
      if (!parsed.ok) {
        session.setError("profileError", textOfErrors(parsed.errors));
        return Object.freeze({ changed: true, action });
      }
      session.setProfile(parsed.profile);
      session.setError("profileError", null);
      return Object.freeze({ changed: true, action, persisted: false });
    }
    case "other-lookup": {
      if (!owner) {
        session.setError("otherError", "소유자만 조회할 수 있습니다.");
        return Object.freeze({ changed: true, action });
      }
      const parsed = otherLookupInput(values);
      if (!parsed.ok) {
        session.setError("otherError", ERROR_TEXT[parsed.code] ?? "입력값을 확인해 주세요.");
        return Object.freeze({ changed: true, action });
      }
      session.setOtherLookup(parsed.input);
      session.setError("otherError", null);
      return Object.freeze({ changed: true, action });
    }
    case "other-reset":
      session.setOtherLookup(null);
      return Object.freeze({ changed: true, action });
    case "time-period":
      session.setPeriod(detail.period);
      return Object.freeze({ changed: true, action });
    case "time-add": {
      const parsed = entryFromValues(values, { now });
      if (!parsed.ok) {
        session.setError("timeError", textOfErrors(parsed.errors));
        return Object.freeze({ changed: true, action });
      }
      session.addEntry(parsed.entry);
      return Object.freeze({ changed: true, action });
    }
    case "time-remove":
      if (detail.id) session.removeEntry(detail.id);
      return Object.freeze({ changed: true, action });
    case "time-timer-start": {
      const started = timerStart(values, { now });
      if (!started.ok) {
        session.setError("timeError", ERROR_TEXT[started.code] ?? "분류를 골라 주세요.");
        return Object.freeze({ changed: true, action });
      }
      session.setTimer(started.timer);
      session.setError("timeError", null);
      return Object.freeze({ changed: true, action });
    }
    case "time-timer-stop": {
      const stopped = timerStop(state.timer, { now });
      if (!stopped.ok) {
        session.setError("timeError", ERROR_TEXT[stopped.code] ?? "타이머를 정지하지 못했습니다.");
        return Object.freeze({ changed: true, action });
      }
      session.addEntry(stopped.entry);
      session.setTimer(null);
      return Object.freeze({ changed: true, action });
    }
    case "achievement-add": {
      const parsed = achievementFromValues(values, { now, buckets });
      if (!parsed.ok) {
        session.setError("achievementError", textOfErrors(parsed.errors));
        return Object.freeze({ changed: true, action });
      }
      session.addAchievement(parsed.achievement);
      return Object.freeze({ changed: true, action });
    }
    case "bucket-image":
      if (detail.bucketId && detail.url) session.setImage(detail.bucketId, detail.url);
      return Object.freeze({ changed: Boolean(detail.bucketId && detail.url), action });
    default:
      return Object.freeze({ changed: false, action: action ?? null });
  }
}
