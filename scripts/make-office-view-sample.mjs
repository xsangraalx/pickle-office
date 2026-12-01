#!/usr/bin/env node
/**
 * OFFICE-INTEGRATION | 3D 화면용 합성 뷰 샘플 생성기
 *
 * 사용법:
 *   node scripts/make-office-view-sample.mjs > docs/office-view.sample.json
 *
 * 합성 데이터만 사용한다. 비공개 저장소 데이터·개인정보·인증정보를 넣지 않는다.
 * 시각 고정(2026-12-01T09:00:00Z)으로 같은 결과가 나온다.
 */

import { webcrypto } from "node:crypto";
import { createIntegratedOffice } from "../modules/office/integration.mjs";

if (!globalThis.crypto) {
  globalThis.crypto = webcrypto;
}

const BASE = Date.parse("2026-12-01T09:00:00.000Z");
const clock = () => BASE;
const ownerContext = Symbol("SAMPLE-OWNER");

const system = createIntegratedOffice({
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

system.start();

const report = (id, status, buildingId) => system.staffStore.reportStatus(id, {
  status,
  source: "user_confirmed",
  evidenceRef: `synthetic:sample:${id}`,
  buildingId
});

report("gomdeng", "working", "hq");
report("porori", "working", "automation");
report("kkomi", "reviewing", "revenue");
report("chatty", "idle", "meeting");

const task = system.taskStore.create({
  title: "샘플 업무 (합성 데이터)",
  assigneeId: "gomdeng",
  priority: "high",
  projectId: "ai-village",
  dueAt: new Date(BASE + 3 * 60 * 60 * 1000).toISOString()
});

for (const status of ["ready", "in_progress", "review"]) {
  system.taskStore.transition(task.id, status, "synthetic");
}
system.taskStore.addEvidence(task.id, "synthetic:sample:evidence");
system.taskStore.transition(task.id, "approval_pending", "synthetic");
system.approvalStore.request({ taskId: task.id, requestedBy: "gomdeng", category: "task_completion" });

await system.tick();

system.dataBridge.applySnapshot({
  interfaceVersion: "1.0.0",
  connection: { status: "connected", checkedAt: "2026-12-01T08:55:00.000Z" },
  metrics: [
    { scope: "business", sourceId: "naver_blog", sourceRecordId: "sample-1", metric: "visitors",
      period: "2026-11-30", value: 128, sourceObservedAt: "2026-12-01T08:30:00.000Z" },
    { scope: "business", sourceId: "naver_blog", sourceRecordId: "sample-2", metric: "keyword_rank",
      period: "2026-11-30", value: 3, sourceObservedAt: "2026-12-01T08:30:00.000Z" }
  ]
});

process.stdout.write(`${JSON.stringify(system.getVillageView(), null, 2)}\n`);
