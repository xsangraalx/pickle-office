/**
 * 3D 화면(`village.html`)의 실제 ID 를 **파일에서 직접 읽어** 확인합니다.
 *
 * 왜 필요한가: 공통 계약의 건물·직원 ID 가 화면과 맞는지 문서가 아니라 원본 파일로
 * 확인해야 합니다. `village.html` 은 포로리 담당이라 고치지 않고, 읽기만 합니다.
 *
 * 규칙
 *  - 네트워크·DOM 없음. 넘겨받은 HTML 문자열만 파싱합니다.
 *  - 화면 ID 는 **바꾸지 않습니다.** 경계에서 계약 ID 로 옮깁니다.
 *  - 찾지 못하면 빈 배열이 아니라 `null` 을 돌려주어 "없음"과 "못 읽음"을 구분합니다.
 */

const buildingBlock = /const BUILDINGS = \[([\s\S]*?)\n\];/;
const staffBlock = /const STAFF = \{([\s\S]*?)\n\};/;

/** @returns {string[]|null} 화면 건물 ID (등장 순서) */
export function scanSceneBuildingIds(html) {
  if (typeof html !== 'string') return null;
  const block = buildingBlock.exec(html);
  if (!block) return null;
  const ids = [...block[1].matchAll(/\bid: '([a-z][a-z0-9_]*)'/g)].map(match => match[1]);
  return ids.length ? ids : null;
}

/** @returns {{staffId:string, home:string|null}[]|null} 화면 직원과 소속 건물 */
export function scanSceneStaff(html) {
  if (typeof html !== 'string') return null;
  const block = staffBlock.exec(html);
  if (!block) return null;
  const staff = [...block[1].matchAll(/([A-Za-z_][A-Za-z0-9_]*):\s*\{\s*id: '([a-z][a-z0-9_]*)'[^}]*?home: '([a-z][a-z0-9_]*)'/g)]
    .map(match => ({ staffId: match[2], home: match[3] }));
  return staff.length ? staff : null;
}

/** 화면의 건물별 zone(구역) — 참고용. */
export function scanSceneZones(html) {
  if (typeof html !== 'string') return null;
  const block = buildingBlock.exec(html);
  if (!block) return null;
  const zones = [...block[1].matchAll(/\bid: '([a-z][a-z0-9_]*)'[\s\S]*?\bzone: '([a-z]+)'/g)]
    .map(match => ({ buildingId: match[1], zone: match[2] }));
  return zones.length ? zones : null;
}
