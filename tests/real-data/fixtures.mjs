/**
 * FINAL-G02 테스트 픽스처 — 전부 합성 값입니다.
 * 실제 시트의 값·ID·금액이 아닙니다. 이름도 `SYNTH` 로 시작합니다.
 */

export const SETTINGS = Object.freeze({
  sheets: Object.freeze({
    beauty_blog: 'SYNTH_BEAUTY_SHEET_ID_000000000000',
    living_blog: 'SYNTH_LIVING_SHEET_ID_000000000000',
    crm_dashboard: 'SYNTH_CRM_SHEET_ID_000000000000',
    mandalart: 'SYNTH_MANDALART_SHEET_ID_00000000000',
    roadmap_90d: 'SYNTH_ROADMAP_SHEET_ID_000000000000'
  }),
  calendar: Object.freeze({ calendarId: 'primary', days: 7, enabled: true }),
  learning: Object.freeze({ hubPage: 'SYNTH-owner/SYNTH-repo', bookSource: null }),
  resources: Object.freeze([
    Object.freeze({ label: 'SYNTH docs', provider: 'drive', ref: 'SYNTH_DRIVE_FILE_ID_000000000000000', scope: 'hq' }),
    Object.freeze({ label: 'SYNTH notion', provider: 'notion', ref: '00000000000000000000000000000000', scope: 'hq' })
  ]),
  configuredSheetCount: 5,
  problems: Object.freeze([])
});

const CONTENT_HEADERS = [
  'ID', '상태', '블로그', '카테고리', '발행일', '발행시간', '메인키워드', '서브키워드',
  '제품/주제', '필수내용/자료', '제목후보', '최종제목', '본문', '썸네일문구', '해시태그',
  '이미지수', '이미지상태', '예약일', '시간', '이미지기획/파일명', '발행URL(선택)', '비고',
  'AI원고지시문', 'AI이미지지시문', '자동체크', 'AI선정키워드', 'CRM추천제품',
  '이미지 드라이브 URL', 'CRM추천URL', '복붙원고'
];

function contentRow(id, status, blog, publishedDate, imageCount, imageStatus, folder) {
  const row = new Array(CONTENT_HEADERS.length).fill('');
  row[0] = id;
  row[1] = status;
  row[2] = blog;
  row[4] = publishedDate;
  row[6] = `SYNTH_KEYWORD_${id}`;
  row[11] = `SYNTH_TITLE_${id}`;
  row[15] = imageCount;
  row[16] = imageStatus;
  row[24] = '자동항목확인완료';
  row[27] = folder ? 'https://drive.google.com/drive/folders/SYNTH_FOLDER' : '';
  return row;
}

export const BLOG_CONTENT = Object.freeze({
  beauty: [
    [...CONTENT_HEADERS],
    contentRow('SYNTH-001', '발행완료', '뷰티', '2026-11-30', 6, '준비완료', true),
    contentRow('SYNTH-002', '원고완료', '뷰티', '', 6, '준비완료', true),
    contentRow('SYNTH-003', '발행대기', '뷰티', '', 3, '미생성', false)
  ],
  living: [
    [...CONTENT_HEADERS],
    contentRow('SYNTH-101', '발행완료', '리빙', '2026-11-29', 6, '준비완료', true),
    contentRow('SYNTH-102', '검수필요', '리빙', '', 6, '준비완료', true),
    contentRow('SYNTH-201', '발행완료', '생활건강', '2026-11-20', 6, '준비완료', true)
  ]
});

export const REVIEW_TAB = Object.freeze([
  ['검수일시', '원고ID', '판정'],
  ['2026-12-01 08:00', 'SYNTH-002', '수정필요']
]);

export const CANDIDATES_TAB = Object.freeze([
  ['추천일', '원고ID', '우선순위'],
  ['2026-11-30', 'SYNTH-002', '1']
]);

export const RANKING_TAB = Object.freeze([
  ['키워드', '현재 순위', '키워드 ID'],
  ['SYNTH_KEYWORD', 4, 'SYNTH-K-1']
]);

export const RECOMMENDATION_TAB = Object.freeze([
  ['키워드', '현재순위', '이전순위', '추천점수'],
  ['SYNTH_KEYWORD', 9, 3, 42]
]);

/** CRM링크 — 실제 시트처럼 헤더에 줄바꿈이 들어간 형태(B1 검증용). */
export const CRM_LINK_TAB = Object.freeze([
  ['사용여부', '카테고리', '제품명', 'URL', '연관키워드', '수동확정\n키워드', '우선순위', '판매가', '추정\n리워드율', '1건당\n리워드', '과거\n직접수익', '직접\n판매수량', '성과등급', 'CRM\n성과점수'],
  ['사용', '뷰티', 'SYNTH PRODUCT', 'https://example.com/synth', 'SYNTH', '', '1', '10,000', '30%', '3,000', '0', '0', '', '0'],
  ['사용', '뷰티', 'SYNTH PRODUCT 2', 'https://example.com/synth2', 'SYNTH', '', '2', '20,000', '48%', '9,600', '0', '0', '', '0']
]);

const SALES_HEADER = ['', '주문일시', '취소일시', '주문상태', '스토어명', '상품명', '상품 유형', '옵션정보', '판매수량', '판매금액', '예상 수익', '실적 유형'];

export const SALES_BEAUTY = Object.freeze([
  [],
  [...SALES_HEADER],
  ['', '2026-11-24', '-', '결제완료', 'SYNTH STORE', 'SYNTH PRODUCT', '단일상품', '', '1', '10,000', '3,000', '직접 실적'],
  ['', '2026-11-20', '-', '취소완료', 'SYNTH STORE', 'SYNTH PRODUCT', '단일상품', '', '-1', '-10,000', '-3,000', '직접 실적']
]);

export const SALES_LIVING = Object.freeze([
  [],
  [],
  [...SALES_HEADER],
  ['', '2026-11-25', '-', '결제완료', 'SYNTH STORE', 'SYNTH PRODUCT 2', '단일상품', '', '2', '40,000', '19,200', '직접 실적']
]);

/** 2027 원장 — DATA-05 계약대로 130행에 헤더. 125~129행은 안내 문구. */
export const LEDGER_VALUES = Object.freeze([
  ...Array.from({ length: 124 }, () => []),
  ['6. 2027 거래 원장'],
  [],
  [],
  [],
  [],
  ['발생일', '수익원', '구분', '금액', '확정상태', '출처', '비고'],
  ['2027-01-05', '콘텐츠', '매출', 500000, '예상', 'SYNTH', '1월분'],
  ['2027-01-06', '콘텐츠', '직접비', 100000, '예상', 'SYNTH', '']
]);

/** 2026 기록 — DATA-05 legacy 행 위치(10~14, 18~22, 26~28, 33~37). */
export const LEGACY_VALUES = (() => {
  const rows = Array.from({ length: 38 }, () => []);
  rows[2] = ['', '목표 금액', '1,000'];
  for (const rowNumber of [10, 11, 12, 13, 14, 18, 19, 20, 21, 22, 26, 27, 28, 33, 34, 35, 36, 37]) {
    rows[rowNumber - 1] = ['', `SYNTH-LABEL-${rowNumber}`, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  }
  return rows;
})();

/** 2027 만다라트 9×9 격자 — 합성 목표 64개. */
export const MANDALART_GRID = (() => {
  const rows = [['SYNTH 만다라트 제목']];
  for (let row = 0; row < 9; row += 1) {
    const line = new Array(11).fill('');
    rows.push(line);
  }
  const centers = [[0, 0], [0, 1], [0, 2], [1, 0], [1, 2], [2, 0], [2, 1], [2, 2]];
  for (const [blockRow, blockCol] of centers) {
    const areaRow = blockRow * 3 + 1;
    const areaCol = blockCol * 3 + 1;
    rows[areaRow + 1][areaCol + 1] = `SYNTH 영역 ${blockRow}-${blockCol}`;
    let slot = 0;
    for (let dr = 0; dr < 3; dr += 1) {
      for (let dc = 0; dc < 3; dc += 1) {
        if (dr === 1 && dc === 1) continue;
        slot += 1;
        rows[areaRow + dr][areaCol + dc + 1] = `${slot <= 4 ? '●' : '○'} SYNTH 목표 ${blockRow}${blockCol}-${slot}`;
      }
    }
  }
  rows[5][5] = 'SYNTH 중심 비전';
  return rows;
})();

export const ROADMAP_VALUES = Object.freeze([
  ['SYNTH 로드맵'],
  [],
  ['연간 목표', '분기', '월', '핵심 과제', '담당', '진행 상태', '완료 기준', '측정 지표', '기한', '비고'],
  ['SYNTH 연간', '연간', '', 'SYNTH 과제 1', '본인', '미착수', 'SYNTH 기준', '#1', '2027-12-31', ''],
  ['SYNTH 연간', 'Q1', '1월', 'SYNTH 과제 2', '외주', '완료', 'SYNTH 기준', '#2', '2027-03-31', '']
]);

export const KPI_VALUES = Object.freeze([
  ['SYNTH KPI 관리'],
  [],
  ['#', '지표명', '유형', '정의', '2027 목표', '측정 방법'],
  ['1', 'SYNTH 지표 1', '선행', 'SYNTH 정의', 'SYNTH', 'SYNTH'],
  ['2', 'SYNTH 지표 2', '결과', 'SYNTH 정의', 'SYNTH', 'SYNTH']
]);

export const STOCK_VALUES = Object.freeze([
  [],
  ['', 'SYNTH 실시간 현재가 반영'],
  ['', '종목명', '티거', '매입가', '수량', '현재가(자동)', '매입금액', '평가금액', '평가손익', '수익률'],
  ['', 'SYNTH 종목', 'KRX:000000', '10,000', '10', '12,000', '100,000', '120,000', '20,000', '20.00%'],
  ['', '', '', '', '', '', '100,000', '120,000', '20,000']
]);

export const CALENDAR_EVENTS = Object.freeze([
  { id: 'SYNTH-E1', summary: 'SYNTH 일정', start: { dateTime: '2026-12-02T10:00:00+09:00' }, end: { dateTime: '2026-12-02T11:00:00+09:00' } },
  { id: 'SYNTH-E2', summary: 'SYNTH 종일', start: { date: '2026-12-03' }, end: { date: '2026-12-04' } }
]);

/**
 * 가짜 provider — 실제 네트워크를 쓰지 않습니다.
 * @param {object} [options]
 * @param {string[]} [options.failRanges]  이 범위를 요청하면 고정 코드로 실패합니다.
 * @param {string} [options.failCode]
 */
export function createFakeProvider({ failRanges = [], failCode = 'ACCESS_DENIED', modifiedTime = '2026-12-01T23:00:00.000Z' } = {}) {
  const calls = [];
  const ranges = {
    "'콘텐츠관리'!A1:L400": null,
    "'콘텐츠관리'!N1:AD400": null,
    "'CRM링크'!A1:N600": CRM_LINK_TAB,
    "'운영 검수'!A1:J400": REVIEW_TAB,
    "'오늘 발행 후보'!A1:M200": CANDIDATES_TAB,
    "'키워드챌린지 순위'!A1:H2000": RANKING_TAB,
    "'발행 추천'!A1:M2000": RECOMMENDATION_TAB,
    "'리빙키챌 순위'!A1:H2000": RANKING_TAB,
    "'리빙키챌 발행추천'!A1:N2000": RECOMMENDATION_TAB,
    "'CRM링크'!A1:N2000": CRM_LINK_TAB,
    "'CRM 판매 실적_뷰티'!A1:M1200": SALES_BEAUTY,
    "'CRM 판매 실적_리빙'!A1:M900": SALES_LIVING,
    "'2027 전체 수익현황'!A1:G700": LEDGER_VALUES,
    "'전체 수익현황'!A1:O38": LEGACY_VALUES,
    "'2027 만다라트'!A1:L14": MANDALART_GRID,
    "'2027 실행 로드맵'!A1:J120": ROADMAP_VALUES,
    "'2027 KPI 관리'!A1:L40": KPI_VALUES,
    "'주식수익률'!A1:AC200": STOCK_VALUES
  };

  const provider = {
    calls,
    async sheetsGet(spreadsheetId, range) {
      calls.push({ op: 'sheetsGet', spreadsheetId, range });
      if (failRanges.includes(range)) {
        const error = new Error(failCode);
        error.code = failCode;
        throw error;
      }
      const base = ranges[range];
      if (base === null) {
        const content = spreadsheetId === SETTINGS.sheets.beauty_blog ? BLOG_CONTENT.beauty : BLOG_CONTENT.living;
        // 실제 시트처럼 본문(M열, index 12)을 빼고 두 구간으로 나눠 줍니다.
        const values = range.includes('A1:L400')
          ? content.map(row => row.slice(0, 12))
          : content.map(row => row.slice(13));
        return { range, values };
      }
      if (base === undefined) {
        const error = new Error('INVALID_RESPONSE');
        error.code = 'INVALID_RESPONSE';
        throw error;
      }
      return { range, values: base };
    },
    async sheetsMetadata() {
      return { title: 'SYNTH', timeZone: 'Asia/Seoul', tabs: [] };
    },
    async fileMeta(fileId) {
      calls.push({ op: 'fileMeta', fileId });
      return { id: fileId, name: 'SYNTH', mimeType: 'application/vnd.google-apps.spreadsheet', modifiedTime };
    },
    async calendarEvents(calendarId, { from, to }) {
      calls.push({ op: 'calendarEvents', calendarId, from, to });
      return { events: CALENDAR_EVENTS };
    },
    async notionSearch() {
      return { results: [] };
    },
    async notionPage(pageId) {
      calls.push({ op: 'notionPage', pageId });
      return { page: { id: pageId } };
    },
    async githubRepo(fullName) {
      calls.push({ op: 'githubRepo', fullName });
      return { repo: { name: 'SYNTH', visibility: 'private', pushedAt: '2026-12-01T00:00:00.000Z' } };
    }
  };
  return provider;
}
