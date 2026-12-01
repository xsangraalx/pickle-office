/**
 * OFFICE-INTEGRATION / 통합 회귀 테스트
 * 합성 데이터만 사용한다. 네트워크·저장 없음.
 *
 *  INT-01 업무 → 승인 → 알림 → 브리핑 → 3D 뷰가 한 흐름으로 이어진다.
 *  INT-02 승인 결정 후 해당 알림이 해소된다(중복 알림 없음).
 *  INT-03 Data 어댑터 연결이 브리핑·뷰·진단에 같은 상태로 반영된다.
 *  INT-04 건물 ID 는 추측하지 않는다(형식 오류 → null, 매핑 pending).
 *  INT-05 public 뷰는 직원 상태를 unknown 으로 고정하고 업무·알림을 내보내지 않는다.
 *  INT-06 뷰는 매번 새 복사본이며, 반환값을 변형해도 내부 상태가 바뀌지 않는다.
 *  INT-07 예약 이벤트(data_integration/source.checked)는 통합 후에도 비활성이다.
 */

import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

import { createIntegratedOffice } from "../../modules/office/integration.mjs";
import { createPublicVillageView } from "../../modules/office/office-system.mjs";
import { validateEvent } from "../../contracts/shared-contract.mjs";

const BASE = Date.parse("2026-12-01T09:00:00.000Z");
let offset = 0;
const clock = () => BASE + offset;

const ownerContext = Symbol("TEST-OWNER");

const makeSystem = () => createIntegratedOffice({
  clock,
  authorizeDecision: async ({ context }) => ({
    allowed: context === ownerContext,
    actorId: context === ownerContext ? "owner" : "unknown"
  }),
  authorizeAction: async ({ context }) => ({
    allowed: context === ownerContext,
    actorId: context === ownerContext ? "owner" : "unknown"
  })
});

const system = makeSystem();
assert.equal(system.start(), true, "브리지 시작");

// ---------- 합성 시나리오 ----------
const staffReport = (id, status, buildingId, taskId = null) => system.staffStore.reportStatus(id, {
  status,
  source: "user_confirmed",
  evidenceRef: `synthetic:staff:${id}:${status}`,
  buildingId,
  currentTaskId: taskId
});

staffReport("gomdeng", "working", "hq");
staffReport("porori", "reviewing", "automation");
staffReport("kkomi", "waiting_approval", "revenue");

const task = system.taskStore.create({
  title: "OFFICE-INTEGRATION synthetic task",
  assigneeId: "gomdeng",
  priority: "high",
  projectId: "ai-village",
  dueAt: new Date(clock() + 60 * 60 * 1000).toISOString()
});

for (const status of ["ready", "in_progress", "review"]) {
  system.taskStore.transition(task.id, status, "synthetic");
}

system.taskStore.addEvidence(task.id, "synthetic:commit:6a4a436");
system.taskStore.transition(task.id, "approval_pending", "synthetic");

const approval = system.approvalStore.request({
  taskId: task.id,
  requestedBy: "gomdeng",
  category: "task_completion"
});

await system.tick();

// ---------- INT-01 ----------
{
  const snapshot = system.getSnapshot();
  assert.equal(snapshot.summary.activeTasks, 1);
  assert.equal(snapshot.summary.pendingApprovals, 1);

  const view = system.getVillageView();

  assert.equal(view.mode, "local_prototype");
  assert.equal(view.synthetic, true);
  assert.equal(view.label.includes("합성"), true);
  assert.equal(view.flags.productionAuthorization, false);

  const gomdeng = view.characters.find(person => person.staffId === "gomdeng");
  assert.equal(gomdeng.effectiveStatus, "working");
  assert.equal(gomdeng.animationHint, "desk_work");
  assert.equal(gomdeng.buildingId, "hq");

  const kkomi = view.characters.find(person => person.staffId === "kkomi");
  assert.equal(kkomi.effectiveStatus, "waiting_approval");
  assert.equal(kkomi.animationHint, "waiting");

  const hq = view.offices.find(office => office.buildingId === "hq");
  assert.deepEqual(hq.staffIds, ["gomdeng"]);
  assert.equal(hq.activeTaskCount, 1);

  assert.equal(view.work.tasks.length, 1);
  assert.equal(view.work.tasks[0].status, "approval_pending");
  assert.equal(view.work.approvals.length, 1);
  assert.equal(view.work.approvals[0].status, "pending");

  assert.equal(view.briefing.available, true);
  assert.equal(view.briefing.private, true);
  assert.ok(view.briefing.topPriorities.some(item => item.type === "approval_pending"));

  assert.ok(view.alerts.unresolved >= 1, "승인 요청 알림이 뷰에 보인다");
  assert.ok(view.alerts.items.every(item => typeof item.id === "string"));

  console.log("  INT-01 업무→승인→브리핑→3D 뷰 PASS");
}

// ---------- INT-02 ----------
{
  const before = system.getVillageView();

  assert.equal(before.alerts.unresolved, 1, "승인 요청 알림 1건");

  await system.approvalStore.decide(approval.id, { status: "approved" }, ownerContext);
  await system.tick();

  const after = system.getVillageView();

  assert.equal(after.work.approvals[0].status, "approved");
  assert.equal(after.work.tasks[0].status, "completed");

  // 승인 요청 알림은 해소되고, 완료 알림 1건이 새로 남는다(중복 없음).
  const approvalAlerts = after.alerts.items.filter(item => item.type === "approval_request");
  assert.equal(approvalAlerts.length, 0);

  const completedAlerts = after.alerts.items.filter(item => item.type === "task_completed");
  assert.equal(completedAlerts.length, 1);
  assert.equal(after.alerts.unresolved, 1);

  const openAlertIds = new Set(after.alerts.items.map(item => item.id));
  assert.equal(openAlertIds.size, after.alerts.items.length, "중복 알림 없음");

  console.log("  INT-02 승인 결정 후 알림 해소 PASS");
}

// ---------- INT-03 ----------
{
  // 연결 전
  assert.equal(system.getVillageView().data.status, "not_connected");
  assert.equal(system.getBriefing().businessMetrics.status, "not_connected");

  const applied = system.dataBridge.applySnapshot({
    interfaceVersion: "1.0.0",
    connection: { status: "connected", checkedAt: "2026-12-01T08:55:00.000Z" },
    metrics: [
      { scope: "business", sourceId: "naver_blog", sourceRecordId: "r1", metric: "visitors",
        period: "2026-11-30", value: 120, sourceObservedAt: "2026-12-01T08:30:00.000Z" },
      { scope: "business", sourceId: "naver_blog", sourceRecordId: "r1", metric: "visitors",
        period: "2026-11-30", value: 140, sourceObservedAt: "2026-12-01T08:50:00.000Z" },
      { scope: "business", sourceId: "smartstore", sourceRecordId: "r2", metric: "orders",
        period: "2026-11-30", value: 0, sourceObservedAt: "2026-12-01T08:40:00.000Z" },
      { scope: "personal", sourceId: "mandalart", sourceRecordId: "g1", metric: "progress",
        period: "2026-12", value: 42, sourceObservedAt: "2026-12-01T08:40:00.000Z" }
    ]
  });
  assert.equal(applied.accepted, true);
  assert.equal(applied.duplicateCount, 1);

  const view = system.getVillageView();
  assert.equal(view.data.status, "connected");
  assert.equal(view.data.counts.business, 2);
  assert.equal(view.data.counts.personal, null, "개인 지표는 public 뷰에 없다");
  assert.equal(view.data.freshness, "fresh");

  const briefing = system.getBriefing();
  assert.equal(briefing.businessMetrics.status, "connected");
  assert.equal(briefing.businessMetrics.metricCount, 2);
  assert.equal(briefing.businessMetrics.monthlyRevenue, null, "금액은 추정하지 않는다");
  assert.equal(briefing.businessMetrics.monthlyNetProfit, null);
  assert.equal(briefing.dataCoverage.businessMetrics, "connected");

  assert.deepEqual(system.getDataStatus(), view.data);

  // 신선도가 떨어져도 연결 상태와 브리핑 상태는 유지된다.
  offset = 30 * 60 * 60 * 1000;
  assert.equal(system.getVillageView().data.freshness, "stale");
  assert.equal(system.getVillageView().data.status, "connected");
  offset = 0;

  // GAP1: 생산자가 보고한 error 상태는 뷰·브리핑에 그대로 드러나고, 정상 보고로만 회복된다.
  assert.equal(system.dataBridge.applySnapshot({
    interfaceVersion: "1.0.0",
    connection: { status: "error", checkedAt: "2026-12-01T08:58:00.000Z" },
    metrics: []
  }).accepted, true);
  assert.equal(system.getVillageView().data.status, "error");
  assert.equal(system.getBriefing().businessMetrics.status, "error");
  assert.equal(system.getVillageView().data.counts.business, 2, "장애 보고가 마지막 지표를 지우지 않는다");
  assert.notEqual(system.getVillageView().data.freshness, "fresh", "장애 중 유지된 지표를 최신 확정값으로 보이지 않는다");
  assert.equal(system.getVillageView().data.freshness, "unknown");
  assert.equal(
    system.dataBridge.listMetrics().find(item => item.sourceRecordId === "r2").sourceObservedAt,
    "2026-12-01T08:40:00.000Z",
    "장애 보고가 지표의 관측 시각을 덮지 않는다"
  );

  system.dataBridge.applySnapshot({
    interfaceVersion: "1.0.0",
    connection: { status: "connected", checkedAt: "2026-12-01T08:59:00.000Z" },
    metrics: [
      { scope: "business", sourceId: "naver_blog", sourceRecordId: "r1", metric: "visitors",
        period: "2026-11-30", value: 140, sourceObservedAt: "2026-12-01T08:50:00.000Z" },
      { scope: "business", sourceId: "smartstore", sourceRecordId: "r2", metric: "orders",
        period: "2026-11-30", value: 0, sourceObservedAt: "2026-12-01T08:40:00.000Z" }
    ]
  });
  assert.equal(system.getVillageView().data.status, "connected");
  assert.equal(system.getVillageView().data.freshness, "fresh", "정상 보고로 회복되면 최신성도 돌아온다");

  console.log("  INT-03 Data 어댑터 → 브리핑·뷰 반영 PASS");
}

// ---------- INT-04 ----------
{
  staffReport("chatty", "meeting", "unknown-building");

  const view = system.getVillageView();
  const chati = view.characters.find(person => person.staffId === "chatty");

  assert.equal(chati.buildingId, null, "형식이 어긋난 건물 ID 는 null");
  assert.equal(chati.effectiveStatus, "meeting");
  assert.equal(view.flags.buildingMappingStatus, "confirmed", "통합 브랜치는 계약(FINAL) 값을 읽는다 — 패치 0001 적용");
  assert.equal(view.offices.some(office => office.buildingId === "unknown-building"), false);

  console.log("  INT-04 건물 ID 추측 금지 PASS");
}

// ---------- INT-05 ----------
{
  const publicView = createPublicVillageView(system.bridge).getSnapshot();

  assert.equal(publicView.mode, "local_prototype");
  assert.equal(publicView.characters.length, 4);
  assert.ok(publicView.characters.every(person => person.effectiveStatus === "unknown"));
  assert.equal(Object.hasOwn(publicView, "tasks"), false);
  assert.equal(Object.hasOwn(publicView, "notifications"), false);
  assert.equal(publicView.dataIntegration?.status ?? "not_connected", "not_connected");

  console.log("  INT-05 public 뷰 경계 PASS");
}

// ---------- INT-06 ----------
{
  const first = system.getVillageView();
  const revision = first.revision;

  first.characters[0].effectiveStatus = "offline";
  first.work.tasks.length = 0;
  first.data.status = "error";

  const second = system.getVillageView();
  assert.notEqual(second.characters[0].effectiveStatus, "offline");
  assert.equal(second.work.tasks.length, 1);
  assert.equal(second.data.status, "connected");
  assert.equal(second.revision, revision, "변경 전에는 revision 이 같다");

  // 뷰모델에는 함수가 들어가지 않는다(직렬화 가능).
  assert.equal(Object.values(second).every(value => typeof value !== "function"), true);

  console.log("  INT-06 뷰 복사본·상태 불변 PASS");
}

// ---------- INT-07 ----------
{
  assert.equal(validateEvent("data_integration", "source.checked"), "EVENT_NOT_ACTIVE");
  assert.equal(system.integrationStatus.dataTransport, "pending");
  assert.equal(system.integrationStatus.productionAuthorization, false);

  system.stop();
  assert.equal(system.getDiagnostics().started, false);
  assert.equal(system.getDiagnostics().degraded, false);

  console.log("  INT-07 예약 이벤트·정지 상태 PASS");
}

console.log("OFFICE-INTEGRATION: ALL TESTS PASSED");
