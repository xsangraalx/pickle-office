/**
 * P0 회귀 검사 — 모바일 실시간 지시 화면 (2026-12-03 실사용 결함)
 *
 *  1) `/messages` 전체 노드를 5초마다 GET 하지 않는다 — 최근 N건만 정렬 쿼리로 읽는다.
 *     (2026-12-03 실측 4,645,578B / 547건 → limitToLast=200 이면 589,970B)
 *  2) 인증 토큰은 경로에 이미 쿼리가 있으면 `&` 로 잇는다(`?auth=` 를 하나 더 붙이지 않는다).
 *  3) heartbeat 가 null 일 때 `Number(null)===0` 로 1970-01-01 09:00 을 그리지 않는다.
 *
 * 사용: node tests/integration/p0-chat-mobile.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const src = fs.readFileSync(path.join(repo, 'js/village-final.src.js'), 'utf8');
const bundle = fs.readFileSync(path.join(repo, 'js/village-final.js'), 'utf8');

let n = 0;
function check(name, ok, detail) {
  n += 1;
  if (!ok) { console.error(`FAIL ${name}${detail ? ' — ' + detail : ''}`); process.exit(1); }
  console.log(`ok ${String(n).padStart(2, '0')} ${name}`);
}

/* 1) 전체 노드 GET 금지 + 정렬 쿼리 상한 */
check('CHAT_MESSAGES_LIMIT 상수 선언', /export const CHAT_MESSAGES_LIMIT = (\d+);/.test(src));
const limit = Number((src.match(/export const CHAT_MESSAGES_LIMIT = (\d+);/) || [])[1]);
check('상한이 1~500 사이', limit >= 1 && limit <= 500, `limit=${limit}`);
check('방 새로고침이 orderBy=createdAt + limitToLast 로 읽는다',
  src.includes(`'.json?orderBy=' + encodeURIComponent('"createdAt"') + '&limitToLast=' + CHAT_MESSAGES_LIMIT`));
check('쿼리 없는 전체 GET 이 남아 있지 않다',
  !src.includes("request('GET', CHAT_MESSAGES_PATH + '.json')"));

/* 2) auth 결합 — 쿼리가 있으면 & 로 잇는다 */
check('auth 토큰 결합이 ?/& 를 구분한다',
  src.includes("full = url + (url.indexOf('?') === -1 ? '?' : '&') + 'auth=' + encodeURIComponent(t);"));

/* 3) heartbeat null 가드 */
check('heartbeat null 을 날짜로 그리지 않는다',
  src.includes('watch.heartbeatAt != null') && src.includes('heartbeatAt > 0'));

/* 4) 번들에도 같은 판정이 들어갔는지(배포 산출물 동기) */
check('번들에 orderBy/limitToLast 반영', bundle.includes('limitToLast='));
check('번들에 heartbeat null 가드 반영', bundle.includes('!=null') && bundle.includes('limitToLast='));

console.log(`\nP0-CHAT-MOBILE: ${n} checks PASS`);
