/**
 * VILLAGE-FINAL-UX-SIMPLIFICATION — 정보 구조(IA) 회귀 검사
 *
 * village-s0.html 의 상단 보조 2개 · 하단 3개 · 알림 5탭 · X 닫기 · 카메라 설정이
 * 다시 흐트러지지 않도록 마크업/스크립트 문자열을 정적으로 검사한다.
 *
 * 사용: node tests/integration/ui-ia.test.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const html = fs.readFileSync(path.join(repo, 'village-s0.html'), 'utf8');

let n = 0;
function check(name, ok, detail) {
  n += 1;
  if (!ok) { console.error(`FAIL ${name}${detail ? ' — ' + detail : ''}`); process.exit(1); }
  console.log(`ok ${String(n).padStart(2, '0')} ${name}`);
}

/* 1. 하단 독 = 핵심 3개 */
const dock = html.match(/const DOCK = \[([\s\S]*?)\n\];/);
check('DOCK 배열이 있다', Boolean(dock));
const dockIds = [...dock[1].matchAll(/\{ id: '([a-z]+)'/g)].map(m => m[1]);
// VILLAGE-V1.1-P — 하단 고정 메뉴는 4개(CEO 브리핑 / AI 직원 관리 / SNS 현황 / Life Planner).
check('독은 4개', dockIds.length === 4, dockIds.join(','));
check('독 = CEO 브리핑 · AI 직원 관리 · SNS 현황 · Life Planner',
  JSON.stringify(dockIds) === JSON.stringify(['brief', 'staff', 'sns', 'life']), dockIds.join(','));
check('독에 알림·일정·기존 대시보드가 남아 있지 않다',
  !dockIds.some(id => ['bell', 'cal', 'dashboard', 'log', 'achieve', 'cmd'].includes(id)));
check('모바일 독 4열 그리드 — 한 줄', html.includes('grid-template-columns:repeat(4,minmax(0,1fr))'));

/* 2. 상단 보조 메뉴 = 2개 */
check('상단 보조 메뉴 2개', (html.match(/class="subbtn[^"]*"/g) || []).length === 2);
check('마을 탐색 버튼', html.includes('id="btnExplore"'));
check('통합 일정 버튼(이름 변경)', html.includes('id="socChipText"') && html.includes('통합 일정 · '));
check('상단 직원·브리핑 버튼 제거', !html.includes('직원 · 브리핑'));
check('기존 mobilebar·레일 제거', !html.includes('id="mobilebar"') && !html.includes('data-s1='));
check('헤더 업무지시 입력창 제거', !html.includes('id="cmdForm"') && !html.includes('id="cmdInput"'));
check('연동 상태 칩 제거(설정으로 이동)', !html.includes('id="sysChip"'));

/* 3. 알림 = 벨 하나 + 5탭 유지 */
check('벨 버튼은 하나', (html.match(/id="btnBell"/g) || []).length === 1);
const tabs = [...new Set([...html.matchAll(/data-dt="([a-z]+)"/g)].map(m => m[1]))];
check('알림 탭 5개 유지', JSON.stringify(tabs) === JSON.stringify(['all', 'notifications', 'approve', 'deadlines', 'inbox']), tabs.join(','));

/* 4. 명칭 통일 */
check('"모닝" 잔존 0건', !html.includes('모닝'));
check('CEO 브리핑 명칭 사용', html.includes('CEO 브리핑'));

/* 5. 닫기 버튼 = 우측 상단 X */
check('공통 X 버튼(.xbtn) 정의', html.includes('.xbtn{'));
for (const [label, needle] of [
  ['마을 탐색', 'data-close-sheet="left"'],
  ['브리핑/건물', 'data-close-sheet="right"'],
  ['AI 직원 관리', 'id="staffClose"'],
  ['모달', 'id="modalClose"'],
  ['Life Planner', 'id="plClose"']
]) {
  check(`${label} 닫기 = X`, html.includes(needle) && /xbtn/.test(html.slice(Math.max(0, html.indexOf(needle) - 600), html.indexOf(needle) + 200)));
}
check('탭 사이 닫기 버튼 없음', !/data-tab="info"[^]*?panel-close/.test(html.slice(html.indexOf('id="panel-right"'), html.indexOf('id="panel-right"') + 1500)));

/* 6. CEO 브리핑 구성 */
for (const sec of ['핵심 업무 TOP 3', '업무 보고', '오늘 일정 · 마감', '승인 · 병목 현황', '사업 · 수익']) {
  check(`브리핑 섹션 "${sec}"`, html.includes(sec));
}
check('브리핑 본문에 제목 반복 없음', !html.includes('<h2>CEO 브리핑</h2>'));

/* 7. AI 직원 관리 */
for (const sec of ['직원 선택', '직원별 업무 현황', '직원별 업무 보고 · 결과', '토큰 사용량 · 병목', '업무 인계 · 승인 현황', '활동 기록']) {
  check(`직원 관리 섹션 "${sec}"`, html.includes(sec));
}
// VILLAGE-V1.1-P — 직원 현황은 '전체 직원 / 직원 이름'만 고른다(부서 버튼 제거). 입력창은 이 탭에 없다.
check('대상 선택(전체/직원)', html.includes("chip('all', '전체 직원')") && html.includes("'person'") && !html.includes("dept:' + d"));
check('업무 지시 입력창 없음(중복 제거)', (html.match(/id="sbInput"/g) || []).length === 0);
check('직원 현황 → 명시적 업무지시 버튼만 실시간 지시로 이동', html.includes('data-sb-direct') && html.includes("CustomEvent('pav:staff-board', { detail: { open: true, target: SB.target } })"));
check('직원 프로필에서 바로 지시(탭 이동 없음)', html.includes('mountStaffDirective') && html.includes('api.sendTo(staffId'));

/* 8. Life Planner 통합 (기존 탭 유지) */
const plTabs = [...(html.match(/const PL_TABS = \[([\s\S]*?)\n\];/) || [, ''])[1].matchAll(/id: '([a-z]+)'/g)].map(m => m[1]);
check('Life Planner 탭 4개 유지', JSON.stringify(plTabs) === JSON.stringify(['mandalart', 'life', 'bucket', 'growth']), plTabs.join(','));

/* 9. 기존 대시보드 = 설정 안 */
check('설정에 기존 대시보드 링크', /기존 대시보드[\s\S]{0,200}href="index.html"/.test(html));

/* 10. 카메라·터치 설정 */
check('한 손가락 회전 · 두 손가락 DOLLY_PAN', html.includes('ONE: THREE.TOUCH.ROTATE') && html.includes('TWO: THREE.TOUCH.DOLLY_PAN'));
check('enablePan 활성', html.includes('controls.enablePan = true'));
check('핀치 중심 확대(zoomToCursor)', html.includes('controls.zoomToCursor = true'));
check('마우스: 좌 회전 · 우 팬', html.includes('RIGHT: THREE.MOUSE.PAN') && html.includes('LEFT: THREE.MOUSE.ROTATE'));
check('멀티터치 ghost tap 차단', html.includes('lastMultiEndAt') && html.includes('multiGesture'));
check('회전 중심 제한(clamp)', html.includes('function constrainCamera'));
check('선택 건물 중심 이동·확대', /function focusBuilding\(id[\s\S]{0,500}focusPoint\(b[\s\S]{0,200}flyTo\(pose\.pos, pose\.tgt/.test(html) && /function focusBuilding\(id[\s\S]{0,500}camMode = 'BUILDING'/.test(html));
check('건물 히트박스 여유 1m 이내', !html.includes('def.H + 3.4') && /BoxGeometry\(def\.w \+ 1\.7, def\.H \+ 1\.0, def\.d \+ 1\.7\)/.test(html));

console.log(`\nUI-IA: ALL ${n} CHECKS PASSED`);
