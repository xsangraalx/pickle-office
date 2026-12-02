/**
 * FINAL-G02 | 시트 구조 판독 (값을 만들지 않음)
 *
 * 만다라트 9×9 격자·로드맵 표·KPI 정의 표를 **구조만** 읽습니다.
 * 여기서 목표값·단위·판정기준을 추정하지 않습니다. 그 필드가 시트에 없으면
 * "없다"고 보고하는 것이 이 파일의 일입니다.
 */

const text = value => String(value ?? '').replace(/\s+/g, ' ').trim();

const MARKERS = Object.freeze({ '●': 'core', '○': 'secondary' });

/** 셀 하나 → { title, marker }. 마커(●·○)를 떼고 종류만 남깁니다. */
export function parseGoalCell(cell) {
  const raw = String(cell ?? '').trim();
  if (!raw) return null;
  const first = [...raw][0];
  const marker = MARKERS[first] ?? null;
  const title = marker ? text([...raw].slice(1).join('')) : text(raw);
  if (!title) return null;
  return { marker, title };
}

const BLOCK_CENTERS = Object.freeze([
  [0, 0], [0, 1], [0, 2],
  [1, 0], [1, 2],
  [2, 0], [2, 1], [2, 2]
]);

/**
 * 2027 만다라트 격자(9행 × 9열, B~J열)를 8영역 × 8목표로 읽습니다.
 * 격자 밖(제목·각주 줄)은 무시합니다.
 */
export function analyzeMandalartGrid(values) {
  const rows = Array.isArray(values) ? values : [];
  // 첫 줄은 제목이므로 격자는 2번째 줄부터 9줄.
  const grid = rows.slice(1, 10).map(row => (Array.isArray(row) ? row : []));
  const cellAt = (rowIndex, colIndex) => text(grid[rowIndex]?.[colIndex + 1] ?? ''); // B열 = index 1
  const center = cellAt(5 - 1, 5 - 1);
  const areas = [];
  let goalItems = 0;
  let emptySlots = 0;
  let coreMarked = 0;

  for (const [blockRow, blockCol] of BLOCK_CENTERS) {
    const areaRow = blockRow * 3 + 1;
    const areaCol = blockCol * 3 + 1;
    const title = cellAt(areaRow, areaCol);
    const items = [];
    for (let dr = 0; dr < 3; dr += 1) {
      for (let dc = 0; dc < 3; dc += 1) {
        if (dr === 1 && dc === 1) continue; // 영역 이름 자리
        const parsed = parseGoalCell(grid[areaRow - 1 + dr]?.[areaCol + dc + 1]);
        if (!parsed) {
          // 빈 칸은 "아직 결정하지 않은 것"입니다. 0 이나 임시 목표로 채우지 않습니다.
          emptySlots += 1;
          continue;
        }
        items.push(parsed);
        goalItems += 1;
        if (parsed.marker === 'core') coreMarked += 1;
      }
    }
    areas.push({ block: [blockRow, blockCol], title, items });
  }

  return Object.freeze({
    center,
    areas,
    areasComplete: areas.length === 8 && areas.every(area => area.title),
    goalItems,
    emptySlots,
    coreMarked
  });
}

/** 실행 로드맵 표 — 행 수와 상태 분포만 셉니다. */
export function analyzeRoadmap(values) {
  const rows = Array.isArray(values) ? values : [];
  const headerIndex = rows.findIndex(row => Array.isArray(row) && row.some(cell => text(cell) === '핵심 과제'));
  if (headerIndex < 0) return { rows: 0, statuses: null, hasHeader: false };
  const header = rows[headerIndex].map(text);
  const statusColumn = header.findIndex(cell => cell === '진행 상태');
  const dataRows = rows.slice(headerIndex + 1).filter(row => Array.isArray(row) && row.some(cell => text(cell) !== ''));
  const statuses = {};
  if (statusColumn >= 0) {
    for (const row of dataRows) {
      const value = text(row[statusColumn]);
      if (!value) continue;
      statuses[value] = (statuses[value] ?? 0) + 1;
    }
  }
  return { rows: dataRows.length, statuses, hasHeader: true };
}

/** KPI 정의 표 — 정의 개수만 셉니다(값 없음). */
export function analyzeKpiDefinitions(values) {
  const rows = Array.isArray(values) ? values : [];
  const headerIndex = rows.findIndex(row => Array.isArray(row) && row.some(cell => text(cell) === '지표명'));
  if (headerIndex < 0) return { definitions: 0, types: null, hasHeader: false };
  const header = rows[headerIndex].map(text);
  const typeColumn = header.findIndex(cell => cell === '유형');
  const dataRows = rows.slice(headerIndex + 1).filter(row => Array.isArray(row) && row.some(cell => text(cell) !== ''));
  const types = {};
  if (typeColumn >= 0) {
    for (const row of dataRows) {
      const value = text(row[typeColumn]);
      if (!value) continue;
      types[value] = (types[value] ?? 0) + 1;
    }
  }
  return { definitions: dataRows.length, types, hasHeader: true };
}
