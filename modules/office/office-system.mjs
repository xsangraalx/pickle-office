import { createTaskStore } from "./tasks.mjs";
import { createApprovalStore } from "./approvals.mjs";
import { createHandoffStore } from "./handoff.mjs";
export function createOfficeSystem({ authorizeDecision, authorizeAction, clock = () => Date.now(), goalRegistry = null } = {}) {
  let internal;
  const taskStore = createTaskStore({ bindInternalMutations: value => { internal = value; }, goalRegistry, clock });
  const approvalStore = createApprovalStore({ taskStore, authorizeDecision, applyApprovalDecision: internal.applyApprovalDecision, clock });
  const handoffStore = createHandoffStore({ taskStore, authorizeAction, clock, applyHandoff: internal.applyHandoff });
  return Object.freeze({ taskStore, approvalStore, handoffStore });
}
// Only synthetic/local prototype data; never publish real activity without authorization.
export function createPublicVillageView(bridge) {
  return Object.freeze({ getSnapshot() {
    const snapshot = bridge.getSnapshot();
    return { schemaVersion: snapshot.schemaVersion, mode: "local_prototype",
      characters: snapshot.characters.filter(c => ["chatty", "porori", "kkomi", "gomdeng"].includes(c.staffId)).map(c => ({ staffId: c.staffId, effectiveStatus: "unknown", animationHint: "neutral" })) };
  } });
}
