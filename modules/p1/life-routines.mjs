/**
 * Pickle AI Village — VILLAGE-V1.2-P1 | Life House · 건강 및 생활 루틴
 * Version: 0.1.0
 *
 * 삼성 헬스 연동은 **UI 와 데이터 인터페이스만 준비**합니다.
 * 실제 연결은 꼬미 기술 검토(`docs/samsung-health-feasibility.md`) 이후 별도 승인입니다.
 *
 * 검토 결론(그대로 반영)
 *  - 정적 웹앱(브라우저)은 Health Connect·삼성 헬스 로컬 DB 에 직접 접근할 수 없습니다.
 *  - 방법은 둘: (1) Android 온디바이스 브릿지(Health Connect → `/private/health`)
 *                (2) 삼성 헬스 '내 데이터 다운로드' 파일을 사용자가 업로드.
 *  - 사용자의 명시적 권한 전에는 수집 0건. 비공식 스크래핑·유료 중계 SaaS 없음.
 *
 * 그래서 기본 상태는 `미연동` 이고, 연결을 흉내 내는 더미 수치를 만들지 않습니다.
 */

import {
  LINK,
  METRIC_STATE,
  ROUTINE_KIND,
  ROUTINE_KIND_LABEL,
  isFiniteNumber,
  round,
  percent,
  parseDateKey,
  isoWeekKey,
  kstDateKey
} from "./constants.mjs";
import { guardPrivate, PRIVATE_DOMAIN } from "./privacy.mjs";

export const SCHEMA_VERSION = "0.1.0";
export const TASK_ID = "P1-08";

export const HEALTH_SOURCE = Object.freeze({
  MANUAL: "manual",
  HEALTH_CONNECT_BRIDGE: "health_connect_bridge",
  SAMSUNG_EXPORT: "samsung_export"
});

export const ROUTINE_ERROR = Object.freeze({
  ROUTINE_INVALID: "ROUTINE_INVALID",
  ROUTINE_DUPLICATE: "ROUTINE_DUPLICATE",
  LOG_INVALID: "LOG_INVALID",
  DATE_INVALID: "ROUTINE_DATE_INVALID",
  VALUE_INVALID: "ROUTINE_VALUE_INVALID",
  CONSENT_REQUIRED: "HEALTH_CONSENT_REQUIRED"
});

/** 꼬미 검토서의 결론을 코드로 고정 — 화면이 이 값을 그대로 안내합니다. */
export const SAMSUNG_HEALTH = Object.freeze({
  status: LINK.NOT_CONNECTED,
  label: "미연동",
  webDirectAccess: false,
  officialWebApi: false,
  paidRelay: false,
  options: Object.freeze([
    Object.freeze({
      id: "health_connect_bridge",
      label: "Android 온디바이스 브릿지 (권장)",
      ready: false,
      requires: Object.freeze(["Health Connect 권한", "Pickle Android 앱 또는 경량 브릿지"])
    }),
    Object.freeze({
      id: "samsung_export",
      label: "삼성 헬스 내 데이터 다운로드 파일 업로드",
      ready: true,
      requires: Object.freeze(["사용자가 내려받은 CSV/JSON 파일"])
    })
  ]),
  availableFields: Object.freeze(["steps", "sleep", "heart_rate", "exercise", "weight"]),
  collectBeforeConsent: 0,
  doc: "docs/samsung-health-feasibility.md"
});

/** 삼성 헬스 연동 시 표시할 5개 영역 — 지금은 값이 없으면 `미연동`입니다. */
export const HEALTH_FIELDS = Object.freeze([
  Object.freeze({ id: "steps", label: "걸음 수", unit: "보", kinds: Object.freeze([ROUTINE_KIND.STEPS]), mode: "sum" }),
  Object.freeze({ id: "sleep", label: "수면", unit: "시간", kinds: Object.freeze([ROUTINE_KIND.SLEEP]), mode: "sum" }),
  Object.freeze({ id: "exercise", label: "운동 시간", unit: "분", kinds: Object.freeze([ROUTINE_KIND.EXERCISE]), mode: "sum" }),
  Object.freeze({ id: "heart_rate", label: "심박수", unit: "bpm", kinds: Object.freeze(["heart_rate"]), mode: "latest" }),
  Object.freeze({ id: "weight", label: "체중", unit: "kg", kinds: Object.freeze(["weight"]), mode: "latest" })
]);

const KINDS = Object.freeze([...Object.values(ROUTINE_KIND), "heart_rate", "weight"]);
const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
const text = value => (typeof value === "string" && value.trim() !== "" ? String(value).trim() : null);

/**
 * 건강 데이터 원천 어댑터.
 * `consent === true` 이고 `connector` 가 있을 때만 수집합니다. 그 전에는 0건입니다.
 */
export function createHealthSource(options = {}) {
  const sourceId = Object.values(HEALTH_SOURCE).includes(options.source) ? options.source : null;
  const connector = typeof options.connector === "function" ? options.connector : null;
  const consent = options.consent === true;
  const status = connector && consent && sourceId ? LINK.READ_ONLY : LINK.NOT_CONNECTED;

  return Object.freeze({
    id: "samsung_health",
    source: sourceId,
    status,
    label: status === LINK.NOT_CONNECTED ? "미연동" : "읽기 전용",
    consent,
    capabilities: Object.freeze({
      webDirectAccess: false,
      healthConnectBridge: true,
      manualExport: true,
      paidApi: false,
      storesCredential: false
    }),
    async collect() {
      if (!connector || !consent || !sourceId) {
        return Object.freeze({
          status: LINK.NOT_CONNECTED,
          label: "미연동",
          records: [],
          reason: !consent ? "사용자 명시적 권한 전에는 수집하지 않습니다." : "연결된 브릿지가 없습니다."
        });
      }
      const records = await connector();
      return Object.freeze({
        status: LINK.READ_ONLY,
        label: "읽기 전용",
        records: Array.isArray(records) ? records : []
      });
    }
  });
}

/** 루틴 정의 정규화. */
export function normalizeRoutines(rows) {
  const errors = [];
  const items = [];
  const seen = new Set();
  if (rows === undefined || rows === null) return { ok: true, errors, items };
  if (!Array.isArray(rows)) {
    errors.push({ code: ROUTINE_ERROR.ROUTINE_INVALID, path: "$.routines" });
    return { ok: false, errors, items };
  }
  rows.forEach((row, index) => {
    const path = `$.routines[${index}]`;
    if (!isObject(row)) {
      errors.push({ code: ROUTINE_ERROR.ROUTINE_INVALID, path });
      return;
    }
    const id = text(row.id);
    if (!id) {
      errors.push({ code: ROUTINE_ERROR.ROUTINE_INVALID, path: `${path}.id` });
      return;
    }
    if (seen.has(id)) {
      errors.push({ code: ROUTINE_ERROR.ROUTINE_DUPLICATE, path: `${path}.id`, detail: id });
      return;
    }
    seen.add(id);
    if (!KINDS.includes(row.kind)) {
      errors.push({ code: ROUTINE_ERROR.ROUTINE_INVALID, path: `${path}.kind`, detail: row.kind ?? null });
      return;
    }
    items.push(Object.freeze({
      id,
      kind: row.kind,
      label: ROUTINE_KIND_LABEL[row.kind],
      title: text(row.title) ?? ROUTINE_KIND_LABEL[row.kind],
      target: isFiniteNumber(row.target) ? row.target : null,
      unit: text(row.unit),
      schedule: row.schedule === "weekly" ? "weekly" : "daily",
      enabled: row.enabled !== false,
      source: text(row.source) ?? HEALTH_SOURCE.MANUAL
    }));
  });
  return { ok: errors.length === 0, errors, items };
}

/** 루틴 기록 정규화 — 수동 기록과 건강 원천 기록을 같은 모양으로. */
export function normalizeLogs(rows, options = {}) {
  const errors = [];
  const items = [];
  if (rows === undefined || rows === null) return { ok: true, errors, items };
  if (!Array.isArray(rows)) {
    errors.push({ code: ROUTINE_ERROR.LOG_INVALID, path: "$.logs" });
    return { ok: false, errors, items };
  }
  const routines = options.routines instanceof Set
    ? options.routines
    : new Set(Array.isArray(options.routines) ? options.routines : []);
  rows.forEach((row, index) => {
    const path = `$.logs[${index}]`;
    if (!isObject(row)) {
      errors.push({ code: ROUTINE_ERROR.LOG_INVALID, path });
      return;
    }
    const routineId = text(row.routineId ?? row.routine_id) ?? text(row.kind);
    if (!routineId) {
      errors.push({ code: ROUTINE_ERROR.LOG_INVALID, path: `${path}.routineId` });
      return;
    }
    if (routines.size > 0 && !routines.has(routineId) && !KINDS.includes(routineId)) {
      errors.push({ code: ROUTINE_ERROR.LOG_INVALID, path: `${path}.routineId`, detail: routineId });
      return;
    }
    const date = text(row.date);
    if (!date || parseDateKey(date) === null) {
      errors.push({ code: ROUTINE_ERROR.DATE_INVALID, path: `${path}.date`, detail: date });
      return;
    }
    if (!isFiniteNumber(row.value)) {
      errors.push({ code: ROUTINE_ERROR.VALUE_INVALID, path: `${path}.value`, detail: row.value ?? null });
      return;
    }
    items.push(Object.freeze({
      id: text(row.id) ?? `${routineId}-${date}`,
      routineId,
      kind: text(row.kind) ?? null,
      date,
      value: row.value,
      systolic: isFiniteNumber(row.systolic) ? row.systolic : null,
      diastolic: isFiniteNumber(row.diastolic) ? row.diastolic : null,
      unit: text(row.unit),
      source: text(row.source) ?? HEALTH_SOURCE.MANUAL,
      verified: row.verified === true
    }));
  });
  return { ok: errors.length === 0, errors, items };
}

/** 동기부여용 연속 기록 — 그날 기록이 있으면 이어 셉니다. */
export function streakOf(logs, routineId, today) {
  const dates = new Set(logs.filter(log => log.routineId === routineId).map(log => log.date));
  let streak = 0;
  let cursor = today;
  while (dates.has(cursor)) {
    streak += 1;
    cursor = kstDateKey(parseDateKey(cursor) - 86400000);
  }
  return streak;
}

/**
 * 루틴 뷰.
 * context: { routines, logs, today, healthSource({consent, connector, source}) }
 */
export function buildRoutineView(dataset = {}, context = {}) {
  const routines = normalizeRoutines(context.routines ?? dataset.routines ?? []);
  const known = new Set(routines.items.map(routine => routine.id));
  const logs = normalizeLogs(context.logs ?? dataset.logs ?? [], { routines: known });
  const owner = context.scope === "owner" || guardPrivate(PRIVATE_DOMAIN.HEALTH, {
    viewer: context.viewer,
    channel: context.channel
  }).ok;
  const today = context.today ?? kstDateKey(context.now ?? Date.now());
  const week = isoWeekKey(today);
  const weekLogs = logs.items.filter(log => log.date.startsWith(today.slice(0, 4)) && isoWeekKey(log.date) === week);

  const items = routines.items.map(routine => {
    const todays = logs.items.filter(log => log.routineId === routine.id && log.date === today);
    const weekRows = weekLogs.filter(log => log.routineId === routine.id);
    const latest = [...logs.items].filter(log => log.routineId === routine.id).sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
    const value = todays.length > 0 ? todays.reduce((sum, log) => sum + log.value, 0) : null;
    return Object.freeze({
      ...routine,
      todayValue: value,
      done: isFiniteNumber(value) && (routine.target === null || value >= routine.target),
      weekRecords: weekRows.length,
      weekValue: weekRows.length > 0 ? round(weekRows.reduce((sum, log) => sum + log.value, 0), 1) : null,
      streak: streakOf(logs.items, routine.id, today),
      latest: latest ? Object.freeze({ date: latest.date, value: latest.value }) : null,
      state: isFiniteNumber(value) ? METRIC_STATE.OK : METRIC_STATE.EMPTY
    });
  });

  const health = createHealthSource(context.healthSource ?? {});
  const todayLogs = logs.items.filter(log => log.date === today);
  const kindByRoutine = new Map(routines.items.map(routine => [routine.id, routine.kind]));
  const healthMetrics = HEALTH_FIELDS.map(field => {
    const rows = todayLogs.filter(log => field.kinds.includes(log.kind ?? kindByRoutine.get(log.routineId)));
    if (rows.length === 0) {
      return Object.freeze({ id: field.id, label: field.label, unit: field.unit, value: null, state: METRIC_STATE.NOT_CONNECTED, source: null, date: today });
    }
    const value = field.mode === "sum"
      ? round(rows.reduce((sum, log) => sum + log.value, 0), 1)
      : rows[rows.length - 1].value;
    return Object.freeze({
      id: field.id,
      label: field.label,
      unit: field.unit,
      value,
      state: METRIC_STATE.OK,
      source: rows[rows.length - 1].source ?? "manual",
      date: today
    });
  });

  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    dataIntegration: logs.items.length > 0 ? (context.connection ?? LINK.MANUAL) : LINK.NOT_CONNECTED,
    today,
    weekKey: week,
    items: Object.freeze(items),
    totals: Object.freeze({
      routines: items.length,
      doneToday: items.filter(item => item.done).length,
      loggedToday: items.filter(item => item.todayValue !== null).length,
      weekAdherence: percent(items.filter(item => item.weekRecords > 0).length, items.length)
    }),
    bloodPressure: (() => {
      const kindOf = new Map(routines.items.map(routine => [routine.id, routine.kind]));
      const rows = logs.items
        .filter(log => (log.kind ?? kindOf.get(log.routineId)) === ROUTINE_KIND.BLOOD_PRESSURE)
        .sort((a, b) => b.date.localeCompare(a.date));
      const latest = rows[0] ?? null;
      if (!latest) return Object.freeze({ state: METRIC_STATE.NOT_CONNECTED, label: "미연동", value: null });
      // 수축기/이완기를 함께 적은 기록만 두 수치를 채웁니다. 하나만 있으면 나머지는 null.
      const systolic = isFiniteNumber(latest.systolic)
        ? latest.systolic
        : (latest.diastolic === null && isFiniteNumber(latest.value) ? latest.value : null);
      return Object.freeze({
        state: METRIC_STATE.OK,
        label: "기록됨",
        date: latest.date,
        systolic,
        diastolic: latest.diastolic
      });
    })(),
    healthSource: Object.freeze({
      ...SAMSUNG_HEALTH,
      status: health.status,
      label: health.label,
      consent: health.consent,
      source: health.source
    }),
    healthMetrics: Object.freeze(healthMetrics),
    privacy: Object.freeze({
      domain: PRIVATE_DOMAIN.HEALTH,
      valuesShown: owner && logs.items.length > 0,
      storage: "/private/health"
    }),
    errors: Object.freeze([...routines.errors, ...logs.errors])
  });
}

/** 공개 투영 — 수치·혈압 없이 개수와 상태만. */
export function buildRoutinePublicView(view) {
  const connected = view.dataIntegration !== LINK.NOT_CONNECTED;
  return Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    task: TASK_ID,
    dataIntegration: view.dataIntegration,
    state: connected ? METRIC_STATE.PARTIAL : METRIC_STATE.NOT_CONNECTED,
    counts: connected ? Object.freeze({ routines: view.totals.routines, doneToday: view.totals.doneToday }) : null,
    samsungHealth: view.healthSource.status,
    valuesExposed: false
  });
}
