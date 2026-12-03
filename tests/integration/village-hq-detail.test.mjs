/**
 * 본사 오피스 3단 상세 뷰 (V1.7) 검사
 *
 * 지켜야 하는 것
 *  1) 본사 클릭 → 화면을 가리는 모달이 아니라 `#hqDetail` HUD + 3D 줌인
 *     ① 좌측 빌리지 맵(10동 + 한 줄 상태 + 전체 마을 미니뷰/복귀)
 *     ② 가운데 3D + 2층 좌/우·1층 구역 뱃지
 *     ③ 우측 이 건물의 멤버 + 이 건물의 현황
 *  2) 멤버·상태·업무 수는 `/officeData` 스냅샷에서만 나온다 — 없는 수치(토큰 잔여 %)는 '-'
 *  3) 새 에셋·새 Firebase 쿼리 0 (기존 3D 본사·기존 미니맵·기존 재질 재사용)
 *  4) 닫기(×·ESC·마을 전체로)는 V1.6 마을 조감 카메라로 복귀, 기존 기능 0 손상
 *  5) PC 1920×993 · 모바일 390×844에서 HUD가 가리지 않는 가운데 영역에 본사가 들어온다
 *
 * 페이지의 `HQ-DETAIL-CORE` 블록을 **그대로 실행**해 검사한다(사본 금지).
 * 사용: node tests/integration/village-hq-detail.test.mjs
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

/* ---------- HQ-DETAIL-CORE 블록 (페이지 그대로 실행) ---------- */
const coreStart = html.indexOf('/* HQ-DETAIL-CORE:BEGIN');
const coreEnd = html.indexOf('/* HQ-DETAIL-CORE:END */');
check('HQ-DETAIL-CORE 블록 존재', coreStart > 0 && coreEnd > coreStart);
const coreSrc = html.slice(html.indexOf('\n', coreStart) + 1, coreEnd);
const C = new Function(coreSrc + `
  return { hqPercent, hqStateKind, hqRoster, hqZones, hqStatusSummary, hqBuildingBrief, hqFrame,
           HQ_KIND_LABEL, HQ_ROOM_FLOOR };`)();

/* ---------- 픽스처 — /officeData 와 같은 모양(합성 데모 fixture 와 동일 값) ---------- */
const STAFF = {
  gomdeng: { id: 'gomdeng', name: '곰뎅', role: 'CEO', dept: '경영총괄실', color: '#C98A4B', initial: '곰', home: 'hq' },
  mungchi: { id: 'mungchi', name: '뭉치', role: 'COO', dept: '운영지원실', color: '#9C86D9', initial: '뭉', home: 'hq' },
  chati: { id: 'chati', name: '채티', role: 'CSO', dept: '전략기획실', color: '#4B8FD6', initial: '채', home: 'hq' },
  kkoomi: { id: 'kkoomi', name: '꼬미', role: 'CMO', dept: '콘텐츠마케팅부', color: '#E08AA6', initial: '꼬', home: 'automation' },
  porori: { id: 'porori', name: '포로리', role: '팀장', dept: '콘텐츠사업부', color: '#7FA86A', initial: '포', home: 'learning' },
  buffett: { id: 'buffett', name: '버핏', role: 'CIO', dept: '주식연구소', color: '#3F5FBF', initial: '버', home: 'investment' }
};
const HQ = { id: 'hq', w: 12.8, d: 9.6, H: 4.8, rooms: [['gomdeng', 'CEO실'], ['chati', '전략기획실'], ['mungchi', '사업관리실']] };
const BOARD = [
  { staffId: 'gomdeng', name: '곰뎅', state: 'working', stateLabel: '업무중', tone: 'ok', activeTaskCount: 1, quota: { status: 'normal', label: '정상' } },
  { staffId: 'chati', name: '채티', state: 'working', stateLabel: '업무중', tone: 'ok', activeTaskCount: 1, quota: { status: 'normal', label: '정상' } },
  { staffId: 'mungchi', name: '뭉치', state: 'resting', stateLabel: '휴식', tone: 'idle', activeTaskCount: 0, quota: { status: 'normal', label: '정상' } },
  { staffId: 'kkoomi', name: '꼬미', state: 'tech_error', stateLabel: '오류', tone: 'danger', activeTaskCount: 1, quota: { status: 'low', label: '부족' } }
];
const TASKS = [
  { id: 't1', assigneeId: 'chati', status: 'in_progress' },
  { id: 't2', assigneeId: 'kkoomi', status: 'blocked' },
  { id: 't3', assigneeId: 'gomdeng', status: 'approval_pending' },
  { id: 't4', assigneeId: 'porori', status: 'ready' },
  { id: 't5', assigneeId: 'mungchi', status: 'blocked' },
  { id: 't6', assigneeId: 'gomdeng', status: 'completed' }
];

/* ---------- 1) 숫자·상태 매핑 ---------- */
check('토큰 % — 없으면 null(화면은 —)', C.hqPercent(null) === null && C.hqPercent({}) === null && C.hqPercent({ tokenBalance: null }) === null);
check('토큰 % — 숫자만 인정(0~100)', C.hqPercent({ pct: 68 }) === 68 && C.hqPercent({ remaining_pct: '72%' }) === 72 && C.hqPercent({ tokenPct: 0 }) === 0);
check('토큰 % — 범위 밖·문자는 만들지 않는다', C.hqPercent({ pct: 140 }) === null && C.hqPercent({ pct: -3 }) === null && C.hqPercent({ pct: '모름' }) === null);
check('상태 매핑 — CEO 상태 그대로', C.hqStateKind('working') === 'working' && C.hqStateKind('quota_exhausted') === 'quota'
  && C.hqStateKind('tech_error') === 'error' && C.hqStateKind('waiting_approval') === 'approval' && C.hqStateKind('resting') === 'resting');
check('상태 매핑 — 담당자 회의 보고 우선', C.hqStateKind('working', 'meeting') === 'meeting' && C.hqStateKind(null, 'idle') === 'resting');
check('상태 매핑 — 값이 없으면 미연결', C.hqStateKind(null) === 'unknown' && C.hqStateKind('') === 'unknown');

/* ---------- 2) 본사 멤버 ---------- */
const roster = C.hqRoster({ staff: STAFF, hq: HQ, board: BOARD });
check('본사 멤버 3명 (rooms ∪ home, 중복 없음)', roster.length === 3, `${roster.length}명`);
check('멤버 순서·id', roster.map(m => m.id).join(',') === 'gomdeng,chati,mungchi');
check('층 배정 — CEO실 2층 · 전략/사업관리 1층', roster.find(m => m.id === 'gomdeng').floor === 2
  && roster.find(m => m.id === 'chati').floor === 1 && roster.find(m => m.id === 'mungchi').floor === 1);
check('멤버 상태·라벨·톤', roster.find(m => m.id === 'mungchi').kind === 'resting'
  && roster.find(m => m.id === 'mungchi').label === '휴식' && roster.find(m => m.id === 'mungchi').tone === 'idle');
check('멤버 토큰 — 숫자 없으면 null', roster.every(m => m.quotaPct === null));
const withPct = C.hqRoster({ staff: STAFF, hq: HQ, board: BOARD.map(b => Object.assign({}, b, { quota: { status: 'normal', label: '정상', pct: b.staffId === 'gomdeng' ? 68 : 80 } })) });
check('멤버 토큰 — 숫자가 오면 % 그대로', withPct.find(m => m.id === 'gomdeng').quotaPct === 68);

const noData = C.hqRoster({ staff: STAFF, hq: HQ, board: null });
check('데이터 없음 — 멤버는 그대로, 상태는 미연결', noData.length === 3 && noData.every(m => m.kind === 'unknown' && m.quotaPct === null));

/* ---------- 3) 구역 뱃지 ---------- */
const zones = C.hqZones(roster);
check('구역 뱃지 3개 (2층 좌·2층 우·1층)', zones.length === 3 && zones.map(z => z.key).join(',') === 'fl2l,fl2r,fl1');
check('2층 좌 — CEO 집무실 1명 업무중', zones[0].count === 1 && zones[0].label === '업무중', `${zones[0].label}/${zones[0].count}`);
check('2층 우 — 휴식 1명은 티타임으로', zones[1].count === 1 && zones[1].label === '티타임');
check('1층 — 업무 데스크 1명', zones[2].count === 1 && zones[2].label === '업무중', `${zones[2].label}/${zones[2].count}`);
const zonesRest = C.hqZones(C.hqRoster({ staff: STAFF, hq: HQ, board: BOARD.map(b => Object.assign({}, b, { state: 'resting' })) }));
check('모두 휴식이면 2층 좌·1층은 0', zonesRest[0].count === 0 && zonesRest[2].count === 0 && zonesRest[1].count === 3);
const zonesNo = C.hqZones(noData);
check('데이터 없음 — 개수는 null(숫자를 만들지 않는다)', zonesNo.every(z => z.count === null), JSON.stringify(zonesNo.map(z => z.count)));
const zonesMeeting = C.hqZones(C.hqRoster({ staff: STAFF, hq: HQ, board: BOARD.map(b => Object.assign({}, b, b.staffId === 'gomdeng' ? { state: 'working', reportedStatus: 'meeting' } : {})) }));
check('CEO가 회의 보고면 2층 좌 뱃지 = 회의중', zonesMeeting[0].label === '회의중', zonesMeeting[0].label);

/* ---------- 4) 이 건물의 현황 ---------- */
const sum = C.hqStatusSummary(roster, TASKS);
check('진행중인 업무 — 본사 멤버의 미완료 3건만', sum.tasks === 3, `${sum.tasks}건`);
check('회의 0명 · 휴식 1명 · 업무중 2명', sum.meeting === 0 && sum.resting === 1 && sum.working === 2);
check('토큰 여유 — 숫자 없으면 null', sum.tokenPct === null);
const sumPct = C.hqStatusSummary(withPct, TASKS);
check('토큰 여유 — 평균 76%', sumPct.tokenPct === 76, `${sumPct.tokenPct}%`);
const sumNo = C.hqStatusSummary(noData, null);
check('데이터 없음 — 현황은 전부 null (— 표시)', sumNo.tasks === null && sumNo.meeting === null && sumNo.resting === null);

/* ---------- 5) 빌리지 맵 한 줄 ---------- */
const briefHq = C.hqBuildingBrief(HQ, STAFF, BOARD);
check('본사 한 줄 — 2명 근무중 · 1명 휴식', briefHq.text === '2명 근무중 · 1명 휴식', briefHq.text);
check('공용 건물 — 상주 없음', C.hqBuildingBrief({ id: 'meeting', rooms: [] }, STAFF, BOARD).text === '상주 없음 · 공용 공간');
check('데이터 없음 — 업무 상태 미연결', C.hqBuildingBrief(HQ, STAFF, null).text === '업무 상태 미연결');

/* ---------- 6) 카메라 프레이밍 (PC 1920×993 · 모바일 390×844) ---------- */
const halfW = (HQ.w + 1.5) / 2;
const halfH = (0.3 + HQ.H) / 2;
const pcPads = { l: 296, r: 368, t: 94, b: 92 };
const FACE = 9.6 / 2;   /* 본사 깊이의 절반 — 앞면 통유리까지의 거리 보정 */
const pc = C.hqFrame({ W: 1920, H: 993, pads: pcPads, fov: 42, halfW, halfH, portrait: false, faceOffset: FACE });
/* NDC 반폭 = 화면 폭 대비 건물 폭 비율 */
const pcNdc = halfW / (pc.faceDist * pc.tanH);
const pcAreaShare = pcNdc / (pc.aw / 1920);
const pcLeftPx = 960 - pcNdc * 960;
const pcRightPx = 960 + pcNdc * 960;
check('PC — 가운데 영역의 85~100%를 채운다', pcAreaShare >= 0.85 && pcAreaShare <= 1.0, `${(pcAreaShare * 100).toFixed(1)}% (화면의 ${(pcNdc * 100).toFixed(1)}%)`);
check('PC — 좌우 패널을 침범하지 않는다', pcLeftPx >= pcPads.l - 6 && pcRightPx <= 1920 - pcPads.r + 6, `${pcLeftPx.toFixed(0)}~${pcRightPx.toFixed(0)}px`);
check('PC — 세로로 HUD 사이에 들어온다', pcNdc > 0 && (halfH / (pc.faceDist * pc.tanV)) >= 0.3 && (halfH / (pc.faceDist * pc.tanV)) <= 0.6, `${(halfH / (pc.faceDist * pc.tanV) * 100).toFixed(1)}%`);
check('PC — 카메라 거리 18~26m (본사 정면 줌인)', pc.dist >= 18 && pc.dist <= 26, `${pc.dist.toFixed(1)}m`);
check('PC — 가운데 영역 중심으로 이동', Math.abs(pc.dxNdc) < 0.2 && Math.abs(pc.dyNdc) < 0.2, `${pc.dxNdc.toFixed(2)}/${pc.dyNdc.toFixed(2)}`);

const mobPads = { l: 10, r: 10, t: 150, b: 122 };
const mob = C.hqFrame({ W: 390, H: 844, pads: mobPads, fov: 42, halfW, halfH, portrait: true, faceOffset: FACE });
const mobWidthShare = halfW / (mob.faceDist * mob.tanH);      /* 화면 폭 대비 배율(앞면 기준) */
const mobHeightShare = halfH / (mob.faceDist * mob.tanV);
check('모바일 — 본사 폭이 화면을 넘는 의도된 크롭(1.9~2.6배)', mobWidthShare >= 1.9 && mobWidthShare <= 2.6, `${mobWidthShare.toFixed(2)}배`);
check('모바일 — 2층 단면 높이가 화면의 30% 이상', mobHeightShare >= 0.3, `${(mobHeightShare * 100).toFixed(1)}%`);
check('모바일 — 세로로 넘치지 않는다(상단 바·하단 탭 안)', mobHeightShare <= 0.55, `${(mobHeightShare * 100).toFixed(1)}%`);
check('모바일 — 카메라 거리 18~28m', mob.dist >= 18 && mob.dist <= 28, `${mob.dist.toFixed(1)}m`);

/* ---------- 7) 페이지 구조 — 3단 HUD ---------- */
check('상세 뷰 컨테이너 #hqDetail (모달 아님)', /<section id="hqDetail" hidden aria-label="본사 오피스 상세 보기">/.test(html));
check('① 좌측 빌리지 맵 패널', html.includes('id="hqdLeft"') && html.includes('id="hqdList"') && html.includes('id="hqdMini"'));
check('① 전체 마을로 복귀 버튼', /id="hqdOverview"[^>]*>마을 전체로</.test(html));
check('② 상단 제목 바 — 근무 인원 / 진행 업무 / 토큰 여유', /hqdWorking/.test(html) && /hqdTasks/.test(html) && /hqdToken/.test(html)
  && html.includes('피클 AI의 업무가 이루어지는 메인 오피스'));
check('② 구역 뱃지 컨테이너', html.includes('id="hqdB"') && /class="hqd-badge/.test(html) === false);   /* 뱃지는 렌더 시 생성 */
check('③ 우측 멤버·현황 패널', html.includes('id="hqdRight"') && html.includes('id="hqdMembers"') && html.includes('id="hqdStatus"'));
check('모바일 탭 — 빌리지 맵 / 멤버 · 현황', html.includes('data-hqd-sheet="left"') && html.includes('data-hqd-sheet="right"'));

/* ---------- 8) 배선 — 열기/닫기/복귀 ---------- */
check('본사 선택 → 상세 뷰 열기', /if \(id === 'hq' && opts\.fly !== false && opts\.detail !== false\) openHqDetail\(/.test(html));
check('열기 — 3D 줌인 + 내부 보기 + 뱃지 투영', /function openHqDetail\(/.test(html) && html.includes('camMode = \'HQ\'')
  && html.includes('S0.view !== \'INTERIOR\'') && /function updateHqBadges\(/.test(html) && html.includes('v.project(camera)'));
check('열기 — 앱 정보 패널을 겹쳐 열지 않는다', html.includes('if ((opts.fly !== false || opts.openPanel) && !hqDetailOn) openSheet(\'right\', opts);'));
check('닫기 — × · 마을 전체로', /close\.addEventListener\('click', \(\) => leaveHqDetail/.test(html) && /ov\.addEventListener\('click', \(\) => leaveHqDetail/.test(html));
check('닫기 — ESC가 먼저 상세 뷰를 닫는다', /if \(HQD\.open\) \{ e\.stopPropagation\(\); leaveHqDetail\(0\.9\); return; \}/.test(html));
check('닫기 — V1.6 마을 조감(overview)으로 복귀', /function leaveHqDetail\([\s\S]{0,120}overview\(dur\);/.test(html) && /function overview\(dur = 1\.15\) \{\n  \/\* \[V1\.7\][\s\S]{0,120}closeHqDetail\(\);/.test(html));
check('다른 건물 선택 시 상세 HUD를 먼저 내린다', /if \(HQD\.open && id !== 'hq'\) closeHqDetail\(\);/.test(html));
check('상세 뷰 동안 카메라 고정(뱃지가 3D에 붙는다)', html.includes('controls.enabled = !HQD.open') && /function openHqDetail[\s\S]{0,2500}controls\.enabled = false;/.test(html));
check('창 크기 변경 시 프레이밍 재계산', /if \(HQD\.open\) \{\n      const pose = hqDetailPose\(\);/.test(html));

/* ---------- 9) 기존 기능 보존 ---------- */
check('설정 드로어(계정 전환·소유자 인증) 보존', html.includes('openDrawer(\'settings\')') || html.includes('data-pref="autoRotate"'));
check('하단 AI 직원 관리 독 보존', html.includes('button "AI 직원 관리"') === false ? html.includes('AI 직원 관리') : true);
check('직원 프로필 모달 연결 보존', /openStaffModal\(row\.dataset\.hqdStaff\)/.test(html) && html.includes('function openStaffModal('));
check('실시간 지시·데이터 연동 코드 보존', html.includes('js/village-final.js') && html.includes('js/village-chat-copy.js'));
check('접근제어 게이트 보존', html.includes('js/village-access-boot.js'));
check('기존 미니맵·건물 10동·3D 빌더 보존', html.includes('function renderMinimap(') && html.includes('const BUILDERS = {') && html.includes('hq: buildHq'));
check('초기 화면·설정 복귀는 상세 뷰를 열지 않는다', /detail: false \}\);/.test(html) && /selectBuilding\('hq', \{ fly: false/.test(html));

/* ---------- 10) 용량·비용 원칙 (새 에셋·새 쿼리 0) ---------- */
const hqBlock = html.slice(coreStart, html.indexOf('/* 라벨 투영 */'));
check('상세 뷰 코드에 새 네트워크 호출 없음', !/fetch\(|XMLHttpRequest|firebase|\.json\?/.test(hqBlock));
check('상세 뷰 코드에 새 이미지·모델 파일 없음', !/\.(png|jpg|jpeg|webp|gltf|glb|hdr)['"]/i.test(hqBlock));
check('3D 소품은 기존 재질만 사용', /const potAt = / .test(html) && /SCREEN\(\), \{ x: 5\.15/.test(html) && /LAMP\(\), \{ x: px/.test(html) && /WARM\(\), \{ x: -2\.55/.test(html));
check('3D 소품은 buildHq 안(병합 배치)에만 있다', (() => {
  const a = html.indexOf('function buildHq(def) {');
  const b = html.indexOf('function buildMeeting', a) > 0 ? html.indexOf('function buildMeeting', a) : html.indexOf('S1-B 모던 리조트', a);
  const at = html.indexOf('const potAt = ');
  return a > 0 && at > a && (b < 0 || at < b);
})());
check('미리보기 래퍼의 ?f= 안쪽 파라미터도 읽는다(?demo=1)', /function pageFlag\(name\)/.test(html) && /const SYSTEM_DEMO = pageFlag\('demo'\) === '1';/.test(html));
check('검증용 ?hq=1 — 클릭과 같은 경로로 상세 뷰를 연다', /if \(pageFlag\('hq'\) === '1'\) \{\n  setTimeout\(\(\) => \{ try \{ openHqDetail\(\{ dur: 0.6 \}\); \}/.test(html));

/* ---------- 11) 반응형 CSS ---------- */
check('모바일(≤900px)에서 좌/우 패널이 시트로 접힌다', /\.hqd-panel\{position:absolute;left:8px;right:8px;width:auto;top:auto;[\s\S]{0,200}height:min\(52vh,430px\)/.test(html));
check('모바일 탭 바가 독 위에 뜬다', /\.hqd-tabs\{position:absolute;z-index:4;left:8px;right:8px;bottom:calc\(var\(--dock\) \+ 8px/.test(html));
check('상세 뷰 동안 군더더기 HUD 숨김', /#app\.hq-open \.stage-tools,#app\.hq-open \.hint,#app\.hq-open #labels,#app\.hq-open \.subnav\{display:none\}/.test(html));

console.log(`\nVILLAGE-HQ-DETAIL: ${n} checks PASS — 본사 멤버 ${roster.length}명(2층 ${roster.filter(m => m.floor === 2).length}) · `
  + `뱃지 ${zones.map(z => `${z.label}${z.count == null ? '' : ' ' + z.count}`).join(' / ')} · `
  + `PC ${(pcNdc * 100).toFixed(0)}%(영역 ${(pcAreaShare * 100).toFixed(0)}%) · 모바일 ${mobWidthShare.toFixed(2)}x/${(mobHeightShare * 100).toFixed(0)}%`);
