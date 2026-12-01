/**
 * VILLAGE-FUNCTIONAL-UPGRADE | 결과물 링크 어댑터
 *
 * 업무·직원·건물의 결과물을 Google Drive/Docs/Sheets · Notion · GitHub · Office 기록에 잇습니다.
 *
 * 규칙(요구사항 5):
 *  - **내부 열람 우선**: 같은 화면에서 열 수 있는 기록(Office 활동·업무 근거)은 내부 링크.
 *  - 열 수 없으면 **원본 링크**만 줍니다.
 *  - **비공개 문서의 공유 설정을 바꾸지 않습니다.** `visibility: 'private'` 는 링크만 만들고
 *    `shareable:false` 로 표시합니다. 권한이 없으면 `state:'unavailable'` 로 남깁니다.
 *  - 시트 ID·문서 ID 같은 실제 값은 **저장소에 두지 않습니다.** 런타임 `resolver` 가 만듭니다.
 */

export const LINK_PROVIDER = Object.freeze({
  OFFICE: 'office',
  DRIVE: 'drive',
  DOCS: 'docs',
  SHEETS: 'sheets',
  NOTION: 'notion',
  GITHUB: 'github'
});

export const LINK_STATE = Object.freeze({
  INTERNAL: 'internal',
  EXTERNAL: 'external',
  UNAVAILABLE: 'unavailable'
});

/** 링크 종류별 URL 규칙. 실제 ID 는 `ref` 로 런타임에 들어옵니다. */
const URL_BUILDERS = Object.freeze({
  drive: ref => `https://drive.google.com/file/d/${encodeURIComponent(ref)}/view`,
  docs: ref => `https://docs.google.com/document/d/${encodeURIComponent(ref)}/edit`,
  sheets: ref => `https://docs.google.com/spreadsheets/d/${encodeURIComponent(ref)}/edit`,
  notion: ref => `https://www.notion.so/${String(ref).replace(/[^A-Za-z0-9]/g, '')}`,
  github: ref => (/^https:\/\/github\.com\//.test(ref) ? ref : `https://github.com/${String(ref).replace(/^\/+/, '')}`)
});

const PROVIDER_LABEL = Object.freeze({
  office: 'Office 기록',
  drive: 'Google Drive',
  docs: 'Google Docs',
  sheets: 'Google Sheets',
  notion: 'Notion',
  github: 'GitHub'
});

/**
 * @param {object} options
 * @param {(ref:string, provider:string) => ({allowed:boolean, visibility?:string, reason?:string})|null} [options.permission]
 * @param {(ref:string) => string|null} [options.internalOpener]  내부 열람 경로(있으면 내부 우선)
 */
export function createResultLinkRegistry({ permission = null, internalOpener = null } = {}) {
  const artifacts = new Map();

  function keyOf(scope) {
    return `${scope?.kind ?? 'unknown'}:${scope?.id ?? ''}`;
  }

  /** 결과물 등록 — 값이 아니라 '어디에 있는지'만 등록합니다. */
  function register(scope, artifact) {
    if (!artifact || !artifact.provider) throw new Error('ARTIFACT_PROVIDER_REQUIRED');
    const list = artifacts.get(keyOf(scope)) ?? [];
    list.push({ ...artifact });
    artifacts.set(keyOf(scope), list);
    return list.length;
  }

  function link(artifact) {
    const provider = artifact.provider;
    const label = artifact.label ?? artifact.ref ?? '결과물';
    if (provider === LINK_PROVIDER.OFFICE) {
      return { id: artifact.id ?? artifact.ref ?? label, label, provider, providerLabel: PROVIDER_LABEL.office, state: LINK_STATE.INTERNAL, internal: true, visibility: artifact.visibility ?? 'internal' };
    }
    const verdict = typeof permission === 'function' ? permission(artifact.ref, provider) : null;
    const visibility = verdict?.visibility ?? artifact.visibility ?? 'unknown';
    if (verdict && verdict.allowed === false) {
      return { id: artifact.id ?? artifact.ref ?? label, label, provider, providerLabel: PROVIDER_LABEL[provider] ?? provider, state: LINK_STATE.UNAVAILABLE, reason: verdict.reason ?? 'NO_PERMISSION', visibility };
    }
    if (typeof internalOpener === 'function' && visibility !== 'public') {
      const internal = internalOpener(artifact.ref);
      if (internal) {
        return { id: artifact.id ?? artifact.ref ?? label, label, provider, providerLabel: PROVIDER_LABEL[provider] ?? provider, state: LINK_STATE.INTERNAL, internal: true, href: internal, visibility };
      }
    }
    const builder = URL_BUILDERS[provider];
    if (!builder || !artifact.ref) {
      return { id: artifact.id ?? label, label, provider, providerLabel: PROVIDER_LABEL[provider] ?? provider, state: LINK_STATE.UNAVAILABLE, reason: 'NO_RESOLVER', visibility };
    }
    return {
      id: artifact.id ?? artifact.ref ?? label,
      label,
      provider,
      providerLabel: PROVIDER_LABEL[provider] ?? provider,
      state: LINK_STATE.EXTERNAL,
      external: true,
      href: builder(artifact.ref),
      visibility,
      // 비공개 문서는 공유 변경 없이 원본 링크만. 호출자는 이 값을 보고 공유를 바꾸면 안 됩니다.
      shareable: visibility === 'public'
    };
  }

  function artifacts_(scope) {
    const list = artifacts.get(keyOf(scope));
    if (!list) return null;
    return list.map(link);
  }

  function has(scope) {
    return artifacts.has(keyOf(scope));
  }

  return Object.freeze({
    register,
    artifacts: artifacts_,
    has,
    link,
    providers: Object.keys(PROVIDER_LABEL)
  });
}

/** 업무 근거(evidenceRefs)처럼 문자열만 있는 기록 — 내부 기록으로만 표시합니다. */
export function evidenceArtifacts(refs) {
  return (Array.isArray(refs) ? refs : [])
    .filter(ref => typeof ref === 'string' && ref.trim() !== '')
    .map(ref => ({ id: ref, label: ref, provider: LINK_PROVIDER.OFFICE, visibility: 'internal' }));
}
