/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 독립 미리보기 빌더
 *
 * 모듈(ESM)을 의존성 없는 **단일 HTML** 로 묶습니다. 외부 CDN·빌드 도구·네트워크가 필요 없습니다.
 * 파일을 그대로 열면(file://) 패널과 인테리어가 동작합니다.
 *
 *   node integration/functional-upgrade/scripts/build-preview.mjs
 *
 * 산출물
 *   integration/preview/village-functional-preview.html
 *   integration/preview/investment-center-preview.html
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');

/* 주석 안의 예시 import(` * import …`) 를 의존성으로 오인하지 않도록, **줄 첫 글자**가 import/export 인 경우만 처리합니다. */
const IMPORT_RE = /^import\s*\{([\s\S]*?)\}\s*from\s*['"]([^'"]+)['"];?/gm;
const EXPORT_LIST_RE = /^export\s*\{([\s\S]*?)\};?/gm;
const EXPORT_DECL_RE = /^export\s+(const|let|var|function|async\s+function|class)\s+([A-Za-z_$][\w$]*)/gm;

const toRepoPath = absolute => path.relative(repo, absolute).split(path.sep).join('/');

function resolvePath(fromFile, spec) {
  if (!spec.startsWith('.')) throw new Error(`Non-relative import is not supported: ${spec} (${fromFile})`);
  const resolved = toRepoPath(path.resolve(path.dirname(path.join(repo, fromFile)), spec));
  if (!fs.existsSync(path.join(repo, resolved))) throw new Error(`Import target not found: ${spec} (${fromFile})`);
  return resolved;
}

/** import 이름 목록 → 구조분해 패턴(`a as b` → `a: b`). */
function destructure(names) {
  return names
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
    .map(item => item.replace(/\s+as\s+/, ': '))
    .join(', ');
}

function readModule(file, graph) {
  if (graph.has(file)) return graph.get(file);
  const entry = { file, body: '', imports: [], exports: [] };
  graph.set(file, entry);

  let source = fs.readFileSync(path.join(repo, file), 'utf8');

  source = source.replace(IMPORT_RE, (match, names, spec) => {
    entry.imports.push({ spec, path: resolvePath(file, spec), names: names.replace(/\s+/g, ' ').trim() });
    return '';
  });
  source = source.replace(EXPORT_LIST_RE, (match, names) => {
    for (const name of names.split(',').map(item => item.trim()).filter(Boolean)) entry.exports.push(name);
    return '';
  });
  source = source.replace(EXPORT_DECL_RE, (match, kind, name) => {
    entry.exports.push(name);
    return `${kind} ${name}`;
  });
  if (/\bexport\s+default\b/.test(source)) throw new Error(`export default is not supported: ${file}`);

  entry.body = source;
  for (const dep of entry.imports) readModule(dep.path, graph);
  return entry;
}

export function bundle(entryFile) {
  const graph = new Map();
  readModule(entryFile, graph);

  const modules = [...graph.values()].map(entry => `
__def(${JSON.stringify(entry.file)}, function () {
${entry.imports.map(dep => `  const { ${destructure(dep.names)} } = __req(${JSON.stringify(dep.path)});`).join('\n')}
${entry.body}
  return { ${[...new Set(entry.exports)].join(', ')} };
});`);

  const code = `
(function () {
  'use strict';
  const __mods = Object.create(null);
  const __cache = Object.create(null);
  function __def(name, factory) { __mods[name] = factory; }
  function __req(name) {
    if (__cache[name]) return __cache[name];
    if (!__mods[name]) throw new Error('MODULE_NOT_FOUND ' + name);
    const placeholder = {};                  // 순환 참조는 빈 객체로 먼저 등록
    __cache[name] = placeholder;
    const value = __mods[name]();
    __cache[name] = value;
    return value;
  }
${modules.join('\n')}
  window.__previewBundle = { entry: ${JSON.stringify(entryFile)}, modules: Object.keys(__mods) };
  __req(${JSON.stringify(entryFile)}).start();
})();`;

  return { code, modules: [...graph.keys()].sort() };
}

/* ------------------------------------------------------------------ *
 * HTML 템플릿
 * ------------------------------------------------------------------ */
const FONT = '-apple-system, BlinkMacSystemFont, "Pretendard", "Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif';

function page({ title, description, body, css, js, stamp }) {
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${title}</title>
<meta name="description" content="${description}" />
<style>
html, body { margin: 0; padding: 0; font-family: ${FONT}; }
${css}
</style>
</head>
<body>
${body}
<script>
${js}
</script>
<!-- build ${stamp} · self-contained · no external requests -->
</body>
</html>
`;
}

const functionalBody = `
<div class="pv-shell">
  <header class="pv-top">
    <div class="pv-brand"><span class="pv-logo">🏢</span> AI Village 기능 업그레이드 <span class="pv-ver">v1.0.0 · 미리보기</span></div>
    <div class="pv-actions">
      <button type="button" data-preview-action="list">업무 관리</button>
      <button type="button" data-preview-action="task">업무 상세(예시)</button>
      <button type="button" data-preview-action="back">뒤로</button>
      <button type="button" data-preview-action="close">닫기</button>
    </div>
  </header>

  <div class="pv-body">
    <aside class="pv-rail" data-preview-rail aria-label="건물·직원 목록"></aside>
    <main class="pv-scene">
      <div class="pv-village" aria-label="3D 마을 모식도">
        <span class="pv-hill h1"></span><span class="pv-hill h2"></span>
        <div class="pv-plot zone-mgmt"><i class="b hq"></i><i class="b meeting"></i></div>
        <div class="pv-plot zone-biz"><i class="b poniq"></i><i class="b automation"></i><i class="b revenue"></i></div>
        <div class="pv-plot zone-growth"><i class="b learning"></i><i class="b investment"></i></div>
        <div class="pv-plot zone-life"><i class="b cafe"></i><i class="b residence"></i><i class="b lifehouse"></i></div>
        <div class="pv-plaza"></div>
      </div>
      <p class="pv-scene-note">3D 화면 <b>자리(모식도)</b>입니다. 실제 3D는 포로리 <code>village-s0.html</code> 이 그대로 담당하고, 이 미리보기는 패널 동작만 확인합니다.
      창 폭을 1024px 아래로 줄이면 패널이 <b>하단 슬라이드</b>로 바뀝니다.</p>
    </main>
  </div>

  <div class="pv-dock" data-preview-dock>
    <button type="button" data-preview-action="list">건물·직원</button>
    <button type="button" data-preview-action="task">업무 상세</button>
    <button type="button" data-preview-action="back">뒤로</button>
    <button type="button" data-preview-action="close">닫기</button>
    <span class="pv-status" data-preview-status>건물·직원을 눌러 패널을 엽니다</span>
  </div>
</div>
`;

const investmentBody = `
<div class="pv-shell pv-invest">
  <header class="pv-top">
    <div class="pv-brand"><span class="pv-logo">📈</span> 주식연구소 <span class="pv-ver">INVESTMENT-CENTER v1.0.0 · 합성 예시</span></div>
    <div class="pv-actions">
      <button type="button" data-action="open-summary">투자 현황</button>
      <button type="button" data-action="toggle-approval">승인 계정</button>
      <button type="button" data-action="demo-quotes">시세 갱신</button>
      <button type="button" data-action="close-panel">패널 닫기</button>
    </div>
  </header>

  <nav class="pv-subnav" data-nav>
    <button type="button" data-nav-section="summary">투자 현황</button>
    <button type="button" data-nav-section="holdings">보유 종목</button>
    <button type="button" data-nav-section="performance">수익률·목표</button>
    <button type="button" data-nav-section="market">시장분석</button>
    <button type="button" data-nav-section="reports">버핏 보고</button>
    <button type="button" data-nav-section="research">리서치</button>
    <button type="button" data-nav-section="extra">관심·배당</button>
  </nav>

  <main class="pv-invest-body">
    <section class="pv-interior" data-interior aria-label="주식연구소 내부"></section>
    <aside class="pv-side">
      <div class="pv-status-row" data-status></div>
      <h3>오브젝트 9</h3>
      <div data-legend></div>
      <p class="pv-side-note">오브젝트를 누르면 공통 패널이 열립니다. 보유 종목 모니터는 승인 계정에서만 열립니다.
      모든 값은 합성 예시이며 매매 기능은 없습니다.</p>
    </aside>
  </main>

  <div class="pv-dock">
    <button type="button" data-section="summary">투자 현황</button>
    <button type="button" data-section="holdings">보유 종목</button>
    <button type="button" data-section="market">시장분석</button>
    <button type="button" data-action="close-panel">닫기</button>
  </div>
  <div class="pv-toast" data-toast hidden></div>
</div>
`;

function write(outFile, html) {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, html, 'utf8');
  const buffer = fs.readFileSync(outFile);
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  console.log(`PREVIEW ${toRepoPath(outFile)}  ${buffer.length} bytes  sha256 ${sha256.slice(0, 16)}…`);
  return { file: toRepoPath(outFile), bytes: buffer.length, sha256 };
}

const previewCss = fs.readFileSync(path.join(repo, 'integration/preview/preview.css'), 'utf8');
const panelCss = fs.readFileSync(path.join(repo, 'integration/functional-upgrade/panel/panel.css'), 'utf8');
const interiorCss = fs.readFileSync(path.join(repo, 'integration/investment-center/interior/interior.css'), 'utf8');

const stamp = new Date().toISOString();

const functionalBundle = bundle('integration/functional-upgrade/preview/entry.mjs');
write(path.join(repo, 'integration/preview/village-functional-preview.html'), page({
  title: 'AI Village · 건물별·직원별 업무 관리 미리보기',
  description: 'AI Village 기능 업그레이드 — 건물·직원·업무 상세 공통 패널 로컬 미리보기(합성 데이터)',
  body: functionalBody,
  css: `${previewCss}\n${panelCss}`,
  js: functionalBundle.code,
  stamp
}));

const investmentBundle = bundle('integration/investment-center/preview/entry.mjs');
write(path.join(repo, 'integration/preview/investment-center-preview.html'), page({
  title: 'AI Village · 주식연구소 인테리어·기능 미리보기',
  description: 'AI Village 주식연구소 — 증권사 스타일 내부(4구역·9오브젝트)와 7-1~7-6 기능 로컬 미리보기(합성 데이터)',
  body: investmentBody,
  css: `${previewCss}\n${panelCss}\n${interiorCss}`,
  js: investmentBundle.code,
  stamp
}));

console.log(`MODULES functional ${functionalBundle.modules.length} · investment ${investmentBundle.modules.length}`);
