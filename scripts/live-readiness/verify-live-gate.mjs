#!/usr/bin/env node
/**
 * FINAL-K01 | 라이브 게이트 확인 (읽기 전용)
 *
 *   node scripts/live-readiness/verify-live-gate.mjs [DB_URL]
 *
 * 비로그인 요청만 보냅니다(토큰 없음). 기대값:
 *   GET /              401
 *   GET /messages.json 401
 *   GET /village.json  401   (조각 적용 전에는 루트 차단으로 401)
 *   GET /private/mandalart.json 401
 *   GET /meta/lastMessageAt.json 200(시각만)
 *
 * 규칙 적용 전·후 **같은 명령**으로 기준선을 비교합니다. 401 이어야 하는 경로가 200 이면 종료코드 1.
 */
const DB = (process.argv[2] || 'https://gomdeng-pickle-office-default-rtdb.asia-southeast1.firebasedatabase.app').replace(/\/$/, '');

const CASES = [
  { path: '/messages.json', expect: 401, label: '대화 (비공개)' },
  { path: '/village.json', expect: 401, label: 'AI Village (비공개)' },
  { path: '/private/mandalart.json', expect: 401, label: '개인 전용 (비공개)' },
  { path: '/.json', expect: 401, label: '루트 (전체 차단)' },
  { path: '/meta/lastMessageAt.json', expect: 200, label: '마지막 메시지 시각 (공개)' }
];

let failed = 0;
for (const item of CASES) {
  let status = 0;
  try {
    const response = await fetch(`${DB}${item.path}`, { cache: 'no-store' });
    status = response.status;
    if (item.path.includes('/meta/')) {
      const text = (await response.text()).slice(0, 40);
      console.log(`${status === item.expect ? 'OK  ' : 'FAIL'} ${item.path.padEnd(28)} ${status} ${item.label} — ${text}`);
    } else {
      console.log(`${status === item.expect ? 'OK  ' : 'FAIL'} ${item.path.padEnd(28)} ${status} ${item.label}`);
    }
  } catch (error) {
    console.log(`FAIL ${item.path.padEnd(28)} ERR ${item.label} — ${String(error?.message ?? error).slice(0, 80)}`);
  }
  if (status !== item.expect) failed += 1;
}

console.log(failed === 0 ? 'LIVE GATE: OK' : `LIVE GATE: ${failed} MISMATCH`);
process.exit(failed === 0 ? 0 : 1);
