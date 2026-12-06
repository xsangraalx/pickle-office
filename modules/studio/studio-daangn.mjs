// The host supplies an owner-scoped session capability. Revoke it on every
// auth change. Provider operations must independently authorize this session.
export const stages = Object.freeze(['제작 대기', '원고·이미지 준비', '검수 대기', '발행 준비 완료', '발행 완료']);
const validId = value => typeof value === 'string' && value.trim() === value && value.length > 0;

function checkedUrl(value, hosts, accept) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !hosts.includes(url.host) || url.username || url.password) return null;
    return accept(url) ? url.href : null;
  } catch { return null; }
}

// Accept only the share flags Google adds; keep navigation within the file.
function stripShareFlag(params) {
  if (!params.has('usp')) return true;
  if (params.getAll('usp').length !== 1 || !['sharing','drive_link','drivesdk'].includes(params.get('usp'))) return false;
  params.delete('usp');
  return true;
}

export function draftLink(value) {
  return checkedUrl(value,['docs.google.com'],url =>
    /^\/document\/d\/[\w-]+\/edit$/.test(url.pathname) &&
    stripShareFlag(url.searchParams) && !url.search &&
    (!url.hash || /^#heading=h\.[\w-]+$/.test(url.hash)));
}

export function sheetLink(value) {
  return checkedUrl(value,['docs.google.com'],url=>{
    if (!/^\/spreadsheets\/d\/[\w-]+\/edit$/.test(url.pathname) || !stripShareFlag(url.searchParams)) return false;
    const hash=new URLSearchParams(url.hash.slice(1));
    const fields=new Map();
    for (const params of [url.searchParams,hash]) {
      for (const [key,val] of params) {
        if (!['gid','range'].includes(key) || params.getAll(key).length!==1 ||
            (fields.has(key) && fields.get(key)!==val)) return false;
        fields.set(key,val);
      }
    }
    const range=fields.get('range') || '';
    return /^\d+$/.test(fields.get('gid')??'') &&
      (/^[A-Z]{1,3}([1-9]\d*)(?::[A-Z]{1,3}\1)?$/.test(range) || /^([1-9]\d*):\1$/.test(range));
  });
}

/* 원고 폴더 — Drive 폴더 자체(파일 아님). 공유 플래그만 허용하고 폴더 ID로 고정한다. */
export function folderLink(value) {
  return checkedUrl(value,['drive.google.com'],url => {
    if (url.hash || !stripShareFlag(url.searchParams) || url.search) return false;
    return /^\/drive\/(?:u\/\d+\/)?folders\/[\w-]+$/.test(url.pathname);
  });
}

/* 폴더 표시 이름 — 화면에 그대로 넣을 수 있는 짧은 한 줄만 통과시킨다. */
export function folderName(value) {
  if (typeof value !== 'string') return null;
  const name = value.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return name && name.length <= 120 ? name : null;
}

export function imageLink(value,imageId) {
  if (typeof imageId!=='string' || !/^[\w-]+$/.test(imageId)) return null;
  return checkedUrl(value,['drive.google.com'],url=>{
    if (url.hash || !stripShareFlag(url.searchParams)) return false;
    if (url.pathname==='/open') return url.searchParams.size===1 && url.searchParams.get('id')===imageId;
    return url.pathname==='/file/d/'+imageId+'/view' && !url.search;
  });
}

function adminLink(value) {
  return checkedUrl(value, ['bizprofile.daangn.com'], url =>
    /^\/(?:[\w-]+\/)+manager\/home\/?$/.test(url.pathname) && !url.search && !url.hash);
}

function postLink(value) {
  return checkedUrl(value, ['daangn.com','www.daangn.com'], url =>
    /^\/kr\/business-posts\/[a-f0-9]{24}\/?$/i.test(url.pathname) && !url.search && !url.hash);
}

function published(row) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(row.publishedOn) || !postLink(row.publishedUrl)) return false;
  const day = new Date(row.publishedOn + 'T00:00:00Z');
  return Number.isFinite(day.valueOf()) && row.publishedOn <= new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10) && day.toISOString().slice(0, 10) === row.publishedOn;
}

export function snapshot(rows) {
  if (!Array.isArray(rows)) throw new Error('시트 연결 대기');
  const ids = new Set();
  return rows.map(row => {
    if (!validId(row?.id) || ids.has(row.id)) throw new Error('행 ID 확인 필요');
    ids.add(row.id);
    if (!stages.includes(row.stage)) throw new Error('시트 단계 확인 필요');
    const stage = row.stage === '발행 완료' && !published(row) ? '발행 준비 완료' : row.stage;
    return { id: row.id, stage, title: String(row.title || row.id),
      sheetRowUrl: sheetLink(row.sheetRowUrl), imageUrl: imageLink(row.imageUrl,row.imageId),
      publishedUrl: stage === '발행 완료' ? postLink(row.publishedUrl) : null,
      imageId: validId(row.imageId) ? row.imageId : null, revision: row.revision };
  });
}
