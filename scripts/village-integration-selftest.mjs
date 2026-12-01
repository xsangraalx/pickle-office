/**
 * VILLAGE-INTEGRATION 자체 점검 (Node)
 * 사용: node scripts/village-integration-selftest.mjs
 * 합성 데모 fixture만 사용한다. 실제 업무·수익·개인정보는 포함하지 않는다.
 */
import { runSelfTest } from "../js/village-integration.src.js";

const result = runSelfTest();
console.log(JSON.stringify(result, null, 2));
process.exit(result.pass ? 0 : 1);
