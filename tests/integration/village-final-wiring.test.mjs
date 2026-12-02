/**
 * VILLAGE-FINAL-INTEGRATION — 화면 연결 회귀 검사
 *
 * `village-s0.html` 이 접근제어 게이트 · 기능 업그레이드 패널 · 실시간 지시 · 주식연구소를
 * 실제로 연결한 상태를 유지하는지 정적으로 검사한다.
 *
 * 사용: node tests/integration/village-final-wiring.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const html = fs.readFileSync(path.join(repo, 'village-s0.html'), 'utf8');
const src = fs.readFileSync(path.join(repo, 'js/village-final.src.js'), 'utf8');
const bundle = fs.readFileSync(path.join(repo, 'js/village-final.js'), 'utf8');

let n = 0;
function check(name, ok, detail) {
  n += 1;
  if (!ok) { console.error(`FAIL ${name}${detail ? ' — ' + detail : ''}`); process.exit(1); }
  console.log(`ok ${String(n).padStart(2, '0')} ${name}`);
}

/* 1. 접근제어 게이트 (꼬미 패키지 b591326 패치) */
check('게이트 부트 스크립트가 먼저 로드된다', html.includes('<script type="module" src="js/village-access-boot.js"></script>'));
check('Firebase auth compat 선행 로드', html.indexOf('firebase-app-compat.js') < html.indexOf('village-access-boot.js'));
check('잠금 판정 모듈 존재', fs.existsSync(path.join(repo, 'integration/access-control/policy.mjs')));
check('규칙 제안 파일 존재', fs.existsSync(path.join(repo, 'integration/access-control/rules/village-rules.proposal.json')));

/* 2. 공통 업무 패널 (꼬미 55aae5c) */
check('기능 업그레이드 진입점 존재', fs.existsSync(path.join(repo, 'integration/functional-upgrade/index.mjs')));
check('패널 CSS 링크', html.includes('integration/functional-upgrade/panel/panel.css'));
check('주식연구소 인테리어 CSS 링크', html.includes('integration/investment-center/interior/interior.css'));
check('파사드가 createFunctionalUpgrade 를 쓴다', src.includes('createFunctionalUpgrade('));
check('건물 10 카탈로그 사용', src.includes("from '../integration/functional-upgrade/catalog/buildings.mjs'"));

/* 3. 실시간 지시 — 기존 /messages 재사용, 새 저장소 없음 */
check('기존 RTDB 경로만 사용', src.includes("CHAT_MESSAGES_PATH = '/messages'") && !/\/chatRooms|newChatStore/.test(src));
check('chat-bridge 발신자 규칙 사용', src.includes('resolveSender') && src.includes('buildMessage'));
check('말하는 사람 선택 UI 없음', !/name=["']speaker|data-vd=["']speaker["']|id=["']speaker/.test(html + src));
check('직접 sender 를 고르는 select 없음', !/<select[^>]*speaker/i.test(html));
check('실시간 지시 탭이 AI 직원 관리 안에 있다', /id="staffBoard"[\s\S]{0,1200}data-sbtab="chat"/.test(html));
// VILLAGE-V1.1-P — 직원 현황의 중복 입력창(id="sbInput")은 없앴다. 입력은 실시간 지시·직원 프로필 두 곳뿐.
check('직원 현황 중복 입력창 제거', (html.match(/id="sbInput"/g) || []).length === 0);
check('직원 프로필 안에 직접 지시 입력창', html.includes('data-pm="text"') && html.includes('window.PAV_FINAL'));
check('대화 전체 삭제 버튼은 화면·번들에서 제거됨(FINAL-K02)', !src.includes('data-vd="delete-all"') && !bundle.includes('delete-all') && src.includes("if (!settingsOpen)"));
check('clearAll 은 규칙과 같이 전체 삭제를 거부한다', /function clearAll\(\)\s*\{[\s\S]{0,400}ROOM_CLEAR_DISABLED/.test(src) && bundle.includes('ROOM_CLEAR_DISABLED'));
check('로그인 계정 정보는 설정 안쪽', src.includes('emailHashPrefix'));

/* 4. 자동 선택 — 캐릭터/건물 */
check('건물 선택 이벤트', html.includes("CustomEvent('pav:building-select'"));
check('직원 관리 열기 이벤트(대상 포함)', html.includes("CustomEvent('pav:staff-board'"));
check('직원 프로필 4메뉴 진입', src.includes("upgrade.openStaff(") && html.includes("CustomEvent('pav:staff-profile'"));
check('@전체·부서·직원 대상 유지', src.includes("mentionsForTarget") && src.includes("type: 'all'"));

/* 5. 주식연구소 */
check('주식연구소 4구역·9오브젝트', src.includes('getInterior()') && fs.existsSync(path.join(repo, 'integration/investment-center/interior/interior-model.mjs')));
check('매매 기능 없음 문구', src.includes('매매 기능 없음'));

/* 6. 기존 3메뉴·2보조 유지 */
const dockBlock = (html.match(/const DOCK = \[([\s\S]*?)\n\];/) || [, ''])[1];
check('독 4개 — SNS 현황 추가', [...dockBlock.matchAll(/\{ id: '([a-z]+)'/g)].map(m => m[1]).join(',') === 'brief,staff,sns,life');
check('상단 보조 2개 유지', (html.match(/class="subbtn[^"]*"/g) || []).length === 2);
check('Life Planner 4탭 유지', ['mandalart', 'life', 'bucket', 'growth'].every(id => html.includes(`id: '${id}'`)));

/* 7. 번들 최신성 — 소스가 바뀌면 번들을 다시 만든다 */
const bundleStamp = fs.statSync(path.join(repo, 'js/village-final.js')).mtimeMs;
const srcStamp = fs.statSync(path.join(repo, 'js/village-final.src.js')).mtimeMs;
check('번들이 소스보다 오래되지 않았다', bundleStamp + 1000 >= srcStamp, 'esbuild 로 js/village-final.js 를 다시 만드세요');
check('번들에 파사드 마운트가 있다', bundle.includes('mountVillageFinal'));

/* 8. RC1 — 실제 업무 지시·회신 운영(복수·상태·배지·첨부) */
check('복수 직원 선택 칩이 있다', src.includes('data-vd-staff') && src.includes("type: 'staff', ids"));
check('복수 선택은 모두 멘션한다', fs.readFileSync(path.join(repo, 'integration/functional-upgrade/directives/chat-bridge.mjs'), 'utf8').includes('return unique;'));
check('상태 4단계 모듈을 쓴다', src.includes("from './village-directive-status.mjs'") && fs.existsSync(path.join(repo, 'js/village-directive-status.mjs')));
check('상태 막대를 그린다', src.includes('DIRECTIVE_STAGES') && bundle.includes('vd-rail'));
check('회신 대기 집계를 보여 준다', src.includes('directiveCounts') && src.includes('회신 대기'));
check('알림 배지를 단다', src.includes('paintChatBadge') && src.includes('data-vd-badge') && bundle.includes('has-unread'));
check('첨부 전송 계약(1.5MB·3개)', src.includes('MAX_ATTACH_FILES') && src.includes('MAX_ATTACH_BYTES') && src.includes('data-vd="attach"'));
check('받은 첨부를 그림·파일로 그린다', src.includes('vd-att-img') && src.includes('download=') && src.includes('vd-lightbox'));
check('발신자는 소유자 스코프를 따른다', src.includes('ownerMode') && src.includes('owner_verified') && src.includes('ownerConfigured'));

/* 9. 공개 저장소 위생 — 이메일·시트 ID·서비스 계정 키 없음 */
const all = src + bundle;
check('이메일 원문 없음', !/[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(all));
check('서비스 계정 private_key 없음', !/private_key|BEGIN PRIVATE KEY/.test(all));

/* 10. VILLAGE-V1.2-P1 — 확장 모듈을 기존 패널·하단 4메뉴 안쪽에만 붙인다 */
check('P1 부팅을 번들 소스가 부른다', src.includes("from '../modules/p1/bootstrap.mjs'") && src.includes('bootstrapP1('));
check('새 건물·새 대시보드 없이 마운트 지도만 쓴다', src.includes('sectionsFor(') && !src.includes('createP1PanelAdapter(') && !src.includes('const DOCK'));
check('건물 패널 본문에 붙는다', src.includes('#village-functional-panel [data-vfu-scroll]'));
const dockMounts = ["'staff', staffBody", "'sns', snsBody", "'life', plannerBody", "'brief', brief"];
check('하단 4메뉴 본문에 붙는다', dockMounts.every(token => src.includes(token)));
check('어댑터 클릭을 연결한다', src.includes('handleClick(event)'));
check('패널 재렌더 뒤에도 다시 붙는다', src.includes('MutationObserver') && src.includes('scheduleP1Sync'));
check('업무지시는 초안 이벤트만(전송 없음)', src.includes("target.dispatch === 'draft'") && !/dispatch === 'draft'[\s\S]{0,400}room\.send\(/.test(src));
check('P1 스타일은 화면에서 1번만 링크', (html.match(/<link[^>]*modules\/p1[^>]*>/g) || []).length === 1);
check('번들에 P1 마운트가 있다', bundle.includes('p1-root') && bundle.includes('p1-tabs') && bundle.includes('NOT_CONNECTED'));
check('번들에 비공개 만다라트 원본이 없다', !/"goals"\s*:\s*\[\s*\{\s*"(goalId|title)"/.test(bundle) && !/bucket_ids"\s*:\s*\[\s*"/.test(bundle));
check('P1 은 화면 뷰와 연결 상태만 노출한다', src.includes('p1: Object.freeze({') && src.includes('mandalart: () => p1.mandalart'));

console.log(`\nVILLAGE-FINAL-WIRING: ALL ${n} CHECKS PASSED`);
