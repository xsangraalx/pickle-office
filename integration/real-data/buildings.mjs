/**
 * FINAL-G02-R1 | A9 — 우선 5개 건물 실데이터 매핑 검증
 *
 * 대상: `automation`(자동화 스튜디오) · `revenue`(수익관리센터) · `learning`(러닝센터)
 *       · `investment`(주식연구소) · `lifehouse`(Life House)
 *
 * 계약(`contracts/shared-contract.mjs`)과 브리지(`modules/data/village-bridge.mjs`)를 **고치지 않고**
 * "이 건물에 어느 소스가 어떤 계약 자리로 붙는가"만 대조합니다.
 *  - 건물 ID가 계약 ID 10개 안에 있는가(별칭 `life` → `lifehouse` 포함)
 *  - 건물이 쓰는 모듈이 브리지 소스 ID 안에 있는가
 *  - 카탈로그 대상이 이 건물에 붙는가, 그 계약 소스가 있는가
 *  - 실제 브리지 연결 상태(connected/partial/not_connected)와 사유
 */

import { BUILDING_IDS, BUILDING_ALIASES, validateBuildingId, toContractBuildingId } from '../../contracts/shared-contract.mjs';
import { BUILDING_MODULES, SOURCE_IDS } from '../../modules/data/village-bridge.mjs';
import { targetsForBuilding, targetOf } from './catalog.mjs';

export const MAPPING_VERSION = '1.0.0';

export const FOCUS_BUILDINGS = Object.freeze([
  Object.freeze({ buildingId: 'automation', label: '자동화 스튜디오' }),
  Object.freeze({ buildingId: 'revenue', label: '수익관리센터' }),
  Object.freeze({ buildingId: 'learning', label: '러닝센터' }),
  Object.freeze({ buildingId: 'investment', label: '주식연구소' }),
  Object.freeze({ buildingId: 'lifehouse', label: 'Life House' })
]);

/**
 * @param {object} input
 * @param {object|null} input.bridgeSnapshot   bridge.snapshot({audience:'private'})
 * @param {object|null} [input.automationAreas] automation 영역 확장(교육 CRM)
 * @param {Array<{id:string,status:string,reason:string}>} [input.targets] 수집 결과 요약
 */
export function buildBuildingMapping({ bridgeSnapshot = null, automationAreas = null, targets = [] } = {}) {
  const statusByTarget = new Map((targets ?? []).map(target => [target.id, target]));
  const bridgeBuildings = new Map((bridgeSnapshot?.buildings ?? []).map(building => [building.buildingId, building]));
  const sourceIds = new Set(SOURCE_IDS);

  const rows = FOCUS_BUILDINGS.map(({ buildingId, label }) => {
    const issues = [];
    const push = (code, detail = {}) => issues.push({ code, ...detail });

    if (validateBuildingId(buildingId) !== null) push('UNKNOWN_BUILDING_ID', { buildingId });
    const alias = BUILDING_ALIASES[buildingId] ?? null;
    if (alias) push('BUILDING_ALIAS_USED', { buildingId, alias });

    const modules = BUILDING_MODULES[buildingId] ?? [];
    const unknownModules = modules.filter(moduleId => !sourceIds.has(moduleId));
    if (unknownModules.length > 0) push('MODULE_NOT_IN_BRIDGE', { modules: unknownModules });

    const mappedTargets = targetsForBuilding(buildingId).map(target => {
      const result = statusByTarget.get(target.id) ?? null;
      if (target.contractSource && !sourceIds.has(target.contractSource)) {
        push('CONTRACT_SOURCE_UNKNOWN', { target: target.id, source: target.contractSource });
      }
      return {
        id: target.id,
        contractSource: target.contractSource,
        status: result?.status ?? null,
        reason: result?.reason ?? null
      };
    });

    const bridgeBuilding = bridgeBuildings.get(buildingId) ?? null;
    const connection = bridgeBuilding?.connection ?? null;
    const bridgeSources = (connection?.sources ?? []).map(source => ({ id: source.id, status: source.status }));

    // 교육 CRM 은 계약에 자리가 없어 영역 확장으로만 붙습니다(새 지표·새 소스 만들지 않음).
    let areas = null;
    if (buildingId === 'automation' && automationAreas) {
      areas = (automationAreas.areas ?? []).map(area => ({
        areaId: area.areaId,
        status: area.status,
        contractSource: null,
        note: area.areaId === 'education_crm' ? 'AREA_EXTENSION' : null
      }));
      if (areas.some(area => area.contractSource === null && area.areaId !== 'education_crm')) {
        // 블로그 영역은 계약 소스(blog)가 있습니다.
        for (const area of areas) {
          if (area.areaId !== 'education_crm') area.contractSource = 'blog';
        }
      }
    }

    const connectedTargets = mappedTargets.filter(target => target.status === 'connected').length;
    const state = connection?.state ?? bridgeBuilding?.status ?? 'not_connected';
    if (state !== 'connected') push('SOURCE_NOT_CONNECTED', { state });

    // 계약이 고정한 소스(주식연구소)는 수집이 되어도 화면 연결은 승인 전입니다.
    if (buildingId === 'investment') {
      const investmentResult = statusByTarget.get('investment_holdings') ?? null;
      if (investmentResult?.status === 'connected' && state !== 'connected') {
        push('CONTRACT_EXTENSION_REQUIRED', {
          target: 'investment_holdings',
          note: 'village-bridge investment 소스가 not_connected 로 고정 — 계약 확장 승인 전에는 화면에 붙이지 않습니다.'
        });
      }
    }
    if (buildingId === 'learning' && (statusByTarget.get('learning_hub')?.status ?? null) !== 'connected') {
      push('LEARNING_SOURCE_MISSING', { target: 'learning_hub' });
    }

    return {
      buildingId,
      label,
      contract: {
        inContract: validateBuildingId(buildingId) === null,
        aliasOf: alias,
        canonical: toContractBuildingId(buildingId),
        modules,
        unknownModules
      },
      targets: mappedTargets,
      areas,
      bridge: {
        moduleIds: modules,
        sources: bridgeSources,
        state,
        freshness: connection?.freshness ?? null
      },
      counts: {
        targets: mappedTargets.length,
        connectedTargets,
        bridgeSources: bridgeSources.length
      },
      issues,
      ok: issues.every(issue => ['SOURCE_NOT_CONNECTED', 'CONTRACT_EXTENSION_REQUIRED', 'LEARNING_SOURCE_MISSING'].includes(issue.code))
    };
  });

  const byCode = {};
  for (const row of rows) for (const issue of row.issues) byCode[issue.code] = (byCode[issue.code] ?? 0) + 1;

  return Object.freeze({
    mappingVersion: MAPPING_VERSION,
    contractBuildingCount: BUILDING_IDS.length,
    focus: rows,
    byCode,
    ok: rows.every(row => row.ok)
  });
}

/** 결과 → 값 없는 요약. */
export function summarizeBuildingMapping(mapping) {
  return {
    ok: mapping.ok,
    buildings: mapping.focus.map(row => ({
      buildingId: row.buildingId,
      state: row.bridge.state,
      targets: row.counts.targets,
      connectedTargets: row.counts.connectedTargets,
      codes: row.issues.map(issue => issue.code)
    })),
    byCode: mapping.byCode
  };
}

/** 카탈로그 대상 → 건물 한 줄(검증용). */
export function targetBuildingRow(targetId) {
  const target = targetOf(targetId);
  if (!target) return null;
  return { id: target.id, contractSource: target.contractSource, buildingIds: [...target.buildingIds] };
}
