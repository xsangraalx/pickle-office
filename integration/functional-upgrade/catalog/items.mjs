/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 표시 항목 정의
 *
 * 항목의 **이름과 개수는 요구사항이 정한 값**입니다(건물 10 · 직원 13 · 업무 상세 13).
 * 값은 `compose/` 가 실제 스토어에서만 채우고, 없으면 `state` 로 이유를 남깁니다.
 * 여기에는 어떤 값도 들어 있지 않습니다.
 */

export const ITEM_STATE = Object.freeze({
  OK: "ok",                       // 실제 값
  UNLINKED: "unlinked",           // 연결 자체가 없음 → 미연결
  UNKNOWN: "unknown",             // 연결은 있으나 확인 불가 → 미확인
  EMPTY: "empty",                 // 확인했고 없음 → —
  NOT_APPLICABLE: "not_applicable", // 이 건물·항목에는 해당 없음
  LOCKED: "locked"                // 권한 없음(승인 계정 전용)
});

/** 건물 패널 공통 10항목 — 카페·기숙사는 실적(9번)을 '해당 없음'으로 둡니다. */
export const BUILDING_ITEMS = Object.freeze([
  Object.freeze({ key: "staff", label: "담당 직원", menu: "work" }),
  Object.freeze({ key: "in_progress", label: "진행 중 업무", menu: "work" }),
  Object.freeze({ key: "approval_pending", label: "승인 대기 업무", menu: "work" }),
  Object.freeze({ key: "completed", label: "완료 업무", menu: "work" }),
  Object.freeze({ key: "progress", label: "진행률", menu: "work" }),
  Object.freeze({ key: "deadlines", label: "마감 일정", menu: "work" }),
  Object.freeze({ key: "recent_report", label: "최근 보고", menu: "reports" }),
  Object.freeze({ key: "results", label: "결과물", menu: "reports" }),
  Object.freeze({ key: "performance", label: "관련 KPI · 실적", menu: "performance" }),
  Object.freeze({ key: "directive", label: "해당 부서 업무 지시", menu: "directive" })
]);

/** 직원 프로필 4메뉴. */
export const STAFF_MENUS = Object.freeze([
  Object.freeze({ id: "profile", label: "프로필" }),
  Object.freeze({ id: "work", label: "업무" }),
  Object.freeze({ id: "reports", label: "보고" }),
  Object.freeze({ id: "history", label: "이력" })
]);

/** 직원 13표시항목 — 메뉴별로 빠짐없이 나뉩니다(프로필5 · 업무5 · 보고2 · 이력1). */
export const STAFF_ITEMS = Object.freeze([
  Object.freeze({ key: "identity", label: "이름 / 직급", menu: "profile" }),
  Object.freeze({ key: "department", label: "부서", menu: "profile" }),
  Object.freeze({ key: "location", label: "현재 위치", menu: "profile" }),
  Object.freeze({ key: "status", label: "실제 업무 상태", menu: "profile" }),
  Object.freeze({ key: "tokens", label: "토큰 사용량 / 잔여량", menu: "profile" }),
  Object.freeze({ key: "active_tasks", label: "진행 업무", menu: "work" }),
  Object.freeze({ key: "progress", label: "진행률", menu: "work" }),
  Object.freeze({ key: "next_task", label: "다음 예정 업무", menu: "work" }),
  Object.freeze({ key: "blockers", label: "승인 대기 / 병목", menu: "work" }),
  Object.freeze({ key: "directive", label: "해당 직원 지시", menu: "work" }),
  Object.freeze({ key: "recent_report", label: "최근 보고", menu: "reports" }),
  Object.freeze({ key: "results", label: "결과물", menu: "reports" }),
  Object.freeze({ key: "history", label: "이력", menu: "history" })
]);

/** 업무 상세 13항목 — 고유 ID(`task.id`)로만 열립니다. */
export const TASK_ITEMS = Object.freeze([
  Object.freeze({ key: "id", label: "업무 ID" }),
  Object.freeze({ key: "title", label: "제목" }),
  Object.freeze({ key: "description", label: "설명" }),
  Object.freeze({ key: "assignee", label: "담당 직원" }),
  Object.freeze({ key: "building", label: "소속 건물 / 부서" }),
  Object.freeze({ key: "status", label: "상태" }),
  Object.freeze({ key: "priority", label: "우선순위" }),
  Object.freeze({ key: "due", label: "마감" }),
  Object.freeze({ key: "progress", label: "진행률" }),
  Object.freeze({ key: "goals", label: "연결 목표" }),
  Object.freeze({ key: "approval", label: "승인 상태" }),
  Object.freeze({ key: "results", label: "결과물" }),
  Object.freeze({ key: "history", label: "이력" })
]);

/** 패널이 그리는 화면 종류. 같은 ID 는 한 번만 상세로 열립니다. */
export const VIEW_KIND = Object.freeze({
  BUILDING: "building",
  STAFF: "staff",
  TASK: "task",
  RESULTS: "results",
  INVESTMENT: "investment"
});

export function itemsForMenu(items, menu) {
  return items.filter(item => item.menu === menu);
}
