// 네이버 지표 원장(구글 드라이브) 읽기 전용 투영.
// 커넥트 성과·애드포스트 수익 탭은 읽지 않는다: 수익 금액은 SNS 화면에
// 표시하지 않기로 확정됐고, 읽지 않는 것이 가장 확실한 비표시다.
// 값이 없으면 null 로 남기고 화면이 "미연동"으로 표시한다. 0으로 채우지 않는다.
export const naverMetricsRanges = Object.freeze([
  "'인플 지표'!A1:K200",
  "'키챌 키워드'!A1:H500",
  "'클립 인사이트'!A1:H200",
]);

const text = v => typeof v === 'string' ? v.normalize('NFKC').trim() : v == null ? '' : String(v).trim();
const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z'));
function count(v) {
  if (typeof v === 'number') return Number.isSafeInteger(v) && v >= 0 ? v : null;
  const s = text(v).replace(/,/g, '');
  return /^\d+$/.test(s) ? Number(s) : null;
}
const safeLink = v => {
  try { const u = new URL(text(v)); return u.protocol === 'https:' && !u.username && !u.password ? u.href : null; }
  catch { return null; }
};

// 계정 표기는 원장마다 다르다(꼬미/mirca1004/리빙). 핵심 채널 두 종류로만 묶는다.
export function naverKindOf(account) {
  const a = text(account).toLowerCase();
  if (['꼬미', '솔직한꼬미', 'mirca1004', '리빙'].includes(a)) return '리빙';
  if (['곰뎅', '매력녀곰뎅', 'xsangraalx', '뷰티'].includes(a)) return '뷰티';
  return null;
}

function rowsOf(block, header) {
  const rows = block?.values;
  if (!Array.isArray(rows) || !rows.length) return [];
  if (!header.every((h, j) => text(rows[0]?.[j]) === h)) throw Error('naver_metrics_header_mismatch');
  return rows.slice(1).filter(r => Array.isArray(r) && r.some(v => text(v)));
}
const latestByKind = rows => {
  const by = {};
  for (const row of rows) {
    const kind = naverKindOf(row[1]), at = text(row[0]);
    if (!kind || !isDate(at)) continue;
    if (!by[kind] || at >= by[kind].at) by[kind] = { at, row };
  }
  return by;
};
// 비고에 "동일 주제 188위/1,804명" 형태로 적힌 인플 순위를 읽는다.
// 전용 열이 생기면 그 열을 우선하고, 형식이 다르면 만들지 않고 null.
export function topicRankOf(note) {
  const m = /(\d[\d,]*)\s*위\s*\/\s*([\d,]+)\s*명/.exec(text(note));
  if (!m) return null;
  const rank = count(m[1]), total = count(m[2]);
  return rank && total && rank <= total ? { rank, total } : null;
}

export function projectNaverMetrics(response) {
  const blocks = response?.valueRanges;
  if (!Array.isArray(blocks) || blocks.length !== 3) throw Error('naver_metrics_ranges_missing');
  const influ = rowsOf(blocks[0],
    ['기준일', '계정', '등급', '팬 수', '키챌 참여수', 'TOP3 유지', 'TOP3 이탈', '대표 키워드', '대표 키워드 순위', '출처', '비고']);
  const keyRows = rowsOf(blocks[1],
    ['기준일', '계정', '키워드', '현재 순위', '참여 콘텐츠 수', '노출 콘텐츠', '출처', '비고']);
  const clipRows = rowsOf(blocks[2],
    ['기준일', '계정', '조회수', '좋아요', '댓글', '팔로워', '출처', '비고']);

  const byKind = {};
  const ensure = kind => byKind[kind] ??= {
    kind, asOf: null, grade: null, fans: null, topicRank: null,
    keychallengeParticipating: null, top3Keep: null, top3Exit: null,
    representative: null, keySnapshot: null, clip: null,
  };
  for (const [kind, { at, row }] of Object.entries(latestByKind(influ))) {
    const out = ensure(kind);
    out.asOf = at;
    out.grade = text(row[2]) || null;
    out.fans = count(row[3]);
    out.keychallengeParticipating = count(row[4]);
    out.top3Keep = count(row[5]);
    out.top3Exit = count(row[6]);
    const keyword = text(row[7]);
    if (keyword) out.representative = { keyword, rank: count(row[8]) };
    out.topicRank = topicRankOf(row[10]);
  }
  // 키챌 키워드: 계정별 최신 기준일 묶음만 센다. 기록된 키워드 기준이며
  // 인플 지표 탭의 확정 수치가 있으면 화면에서 그쪽을 우선한다.
  const keyLatest = {};
  for (const row of keyRows) {
    const kind = naverKindOf(row[1]), at = text(row[0]), keyword = text(row[2]);
    if (!kind || !isDate(at) || !keyword) continue;
    if (!keyLatest[kind] || at > keyLatest[kind].at) keyLatest[kind] = { at, items: [] };
    if (at === keyLatest[kind].at) keyLatest[kind].items.push({ keyword, rank: count(row[3]) });
  }
  for (const [kind, snap] of Object.entries(keyLatest)) {
    const ranked = snap.items.filter(x => x.rank !== null);
    const best = ranked.slice().sort((a, b) => a.rank - b.rank)[0] ?? null;
    ensure(kind).keySnapshot = {
      asOf: snap.at,
      participating: snap.items.length,
      top3Keep: ranked.filter(x => x.rank <= 3).length,
      best,
    };
  }
  for (const [kind, { at, row }] of Object.entries(latestByKind(clipRows))) {
    ensure(kind).clip = {
      asOf: at, views: count(row[2]), likes: count(row[3]),
      comments: count(row[4]), followers: count(row[5]),
    };
  }
  return {
    byKind,
    // 크리에이터샵 진입 주소는 버드 확인 전이라 원장에 자리가 없다.
    // 확인되면 이 값을 채우는 경로를 추가하고, 그전까지 링크를 만들지 않는다.
    creatorshopEntryUrl: null,
    observedAt: response.observedAt ?? null,
    stale: response.stale === true,
  };
}

// 버드 매일 루틴 JSON 스키마 1.0 (dashboard-schema-2026-12-17.md 3절).
// 계정별 1건씩 받아 같은 모양으로 투영한다. connect 금액 필드는 스키마에
// 없고, 들어와도 버린다. null 은 미연동으로 남는다.
export function projectBirdJson(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw Error('bird_json_invalid');
  if (payload.schema_version !== '1.0') throw Error('bird_json_schema_version');
  const kind = naverKindOf(payload.account);
  if (!kind) throw Error('bird_json_account_unknown');
  if (!['gomdeng_bird', 'kkomi_bird'].includes(payload.source)) throw Error('bird_json_source_unknown');
  const collected = text(payload.collected_at);
  const asOf = isDate(collected.slice(0, 10)) ? collected.slice(0, 10) : null;
  const influ = payload.influencer ?? {};
  const clip = payload.clip ?? {};
  const numOrNull = v => v === null || v === undefined ? null : count(v);
  return {
    kind, asOf,
    grade: text(influ.grade) || null,
    fans: numOrNull(influ.fans),
    topicRank: null,
    keychallengeParticipating: numOrNull(influ.keychallenge_participating),
    top3Keep: null, top3Exit: null, representative: null, keySnapshot: null,
    clip: {
      asOf, views: numOrNull(clip.views), likes: numOrNull(clip.likes),
      comments: numOrNull(clip.comments), followers: numOrNull(clip.followers),
    },
    creatorshopEntryUrl: safeLink(payload.creatorshop_entry_url),
    notes: text(payload.notes),
  };
}
