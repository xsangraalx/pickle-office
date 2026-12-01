/**
 * VILLAGE-FUNCTIONAL-UPGRADE / INVESTMENT-CENTER | 미리보기용 합성 데이터
 *
 * **모든 값은 합성 예시입니다.** 실제 보유종목·금액·이메일·시트 ID 가 아닙니다.
 * 구조만 실제 `주식수익률` 탭과 같게 만들어, 파서·화면·테스트가 같은 경로를 지나가게 합니다.
 */

const AT = '2026-12-01T09:05:00.000Z';
const DAY = '2026-12-01';

/** `주식수익률` 탭 모양(합성) — 실보유 · 시뮬레이션 · 실현수익 · 관심종목 블록. */
export const DEMO_SHEET_VALUES = [
  [],
  ['', '실시간 현재가 반영', '', '', '', '', '', '', '', '', '', '', '', '실시간 현재가 반영'],
  ['', '종목명', '티거', '매입가', '수량', '현재가(자동)', '매입금액', '평가금액', '평가손익', '수익률', '', '', '', '종목명', '티거', '매입가', '수량', '현재가(자동)'],
  ['', '예시전자', 'KRX:000001', '70,000', '30', '75,000', '2,100,000', '2,250,000', '150,000', '7.14%', '', '', '', '예시소재', 'KRX:000009', '', '', '4,200'],
  ['', '예시화학', 'KRX:000002', '120,000', '10', '108,000', '1,200,000', '1,080,000', '-120,000', '-10.00%'],
  ['', '', '', '', '', '', '3,300,000', '3,330,000', '30,000'],
  [],
  ['', ' 시뮬레이션'],
  ['', '종목명', '티거', '매입가', '수량', '현재가(수동)', '매입금액', '평가금액', '평가손익', '수익률'],
  ['', '예시바이오', 'KRX:000003', '50,000', '20', '62,000', '1,000,000', '1,240,000', '240,000', '24.00%'],
  [],
  ['', '실현수익', '', '', '', '', '', '', '', '1,450,000'],
  ['', '종목명', '티거', '매입가', '수량', '매도 가격', '매입금액', '평가금액', '수수료', '평가손익', '수익률'],
  ['03/12', '예시전자', 'KRX:000001', '62,000', '20', '70,000', '1,240,000', '1,400,000', '1,400', '158,600', '12.79%'],
  ['04/02', '예시화학', 'KRX:000002', '110,000', '12', '125,000', '1,320,000', '1,500,000', '1,500', '178,500', '13.52%'],
  ['05/21', '예시소재', 'KRX:000009', '4,000', '300', '4,600', '1,200,000', '1,380,000', '1,380', '178,620', '14.89%']
];

/** 합성 시세 — `source: demo_fixture`, `delay: close`. 실데이터로 오인될 수 없습니다. */
export const DEMO_INDEX_QUOTES = {
  KOSPI: { symbol: 'KOSPI', price: 2548.31, change: 12.4, changeRate: 0.49, delay: 'close', asOf: AT, source: 'demo_fixture', synthetic: true, status: 'ok' },
  KOSDAQ: { symbol: 'KOSDAQ', price: 742.18, change: -3.1, changeRate: -0.42, delay: 'close', asOf: AT, source: 'demo_fixture', synthetic: true, status: 'ok' },
  NASDAQ: { symbol: 'NASDAQ', price: 18240.5, change: 88.2, changeRate: 0.49, delay: 'delayed', asOf: AT, source: 'demo_fixture', synthetic: true, status: 'ok' },
  USDKRW: { symbol: 'USDKRW', price: 1382.5, change: 4.2, changeRate: 0.3, delay: 'delayed', asOf: AT, source: 'demo_fixture', synthetic: true, status: 'ok' }
};

export const DEMO_INDEX_SERIES = {
  KOSPI: [{ at: '10:00', value: 2530 }, { at: '11:00', value: 2538 }, { at: '12:00', value: 2533 }, { at: '13:00', value: 2545 }, { at: '15:30', value: 2548.31 }],
  KOSDAQ: [{ at: '10:00', value: 748 }, { at: '11:00', value: 745 }, { at: '12:00', value: 750 }, { at: '13:00', value: 744 }, { at: '15:30', value: 742.18 }],
  NASDAQ: [{ at: '10:00', value: 18100 }, { at: '11:00', value: 18150 }, { at: '12:00', value: 18300 }, { at: '13:00', value: 18220 }, { at: '15:30', value: 18240.5 }],
  USDKRW: [{ at: '10:00', value: 1378 }, { at: '11:00', value: 1380 }, { at: '12:00', value: 1381 }, { at: '13:00', value: 1383 }, { at: '15:30', value: 1382.5 }]
};

export const DEMO_MARKET_EXTRAS = {
  asOf: AT,
  marketState: { status: 'OK', label: '장 마감', kospi: 'close', nasdaq: 'close', asOf: AT, source: 'demo_fixture' },
  calendar: [
    { date: '12-03', title: '미국 고용보고서 발표', importance: 'high', source: 'demo_fixture' },
    { date: '12-10', title: '국내 기준금리 결정', importance: 'high', source: 'demo_fixture' }
  ],
  news: [
    { title: '예시 뉴스 — 반도체 업종 수출 지표 개선', publisher: '예시일보', at: AT, url: null },
    { title: '예시 뉴스 — 환율 변동성 확대', publisher: '예시경제', at: AT, url: null }
  ],
  disclosures: [
    { title: '예시 공시 — 분기 실적 공시', company: '예시전자', ticker: 'KRX:000001', source: 'DART', at: AT, important: true },
    { title: '예시 공시 — 자사주 취득 결정', company: '예시화학', ticker: 'KRX:000002', source: 'KIND', at: AT, important: false }
  ],
  risks: [
    { title: '환율 급변 위험', level: 'medium', note: '원·달러 변동성 확대', basis: 'demo_fixture' },
    { title: '반도체 업황 둔화', level: 'low', note: '재고 지표 확인 필요', basis: 'demo_fixture' }
  ]
};

export const DEMO_REPORTS = [
  { id: 'r-pre-1', type: 'pre_market', title: '예시 장전 보고 — 지수 갭 예상', at: AT, author: 'buffett', body: '합성 예시 보고입니다.' },
  { id: 'r-post-1', type: 'post_market', title: '예시 장후 보고 — 수급 정리', at: '2026-12-01T07:30:00.000Z', author: 'buffett', body: '합성 예시 보고입니다.' },
  { id: 'r-sym-1', type: 'per_symbol', title: '예시전자 실적 리뷰', at: '2026-11-30T00:10:00.000Z', author: 'buffett', symbol: 'KRX:000001', body: '합성 예시 보고입니다.' },
  { id: 'r-disc-1', type: 'disclosure', title: '예시 공시 코멘트', at: '2026-11-29T02:00:00.000Z', author: 'buffett', symbol: 'KRX:000001', disclosureSource: 'DART', body: '합성 예시 보고입니다.' },
  { id: 'r-risk-1', type: 'risk', title: '예시 위험 점검 — 환율', at: '2026-11-28T02:00:00.000Z', author: 'buffett', body: '합성 예시 보고입니다.' },
  { id: 'r-week-1', type: 'weekly', title: '예시 주간 리뷰', at: '2026-11-27T10:00:00.000Z', author: 'buffett', body: '합성 예시 보고입니다.' },
  { id: 'r-month-1', type: 'monthly', title: '예시 월간 리뷰', at: '2026-11-30T23:00:00.000Z', author: 'buffett', body: '합성 예시 보고입니다.' },
  { id: 'r-watch-1', type: 'watchlist', title: '예시 관심종목 점검', at: '2026-11-26T05:00:00.000Z', author: 'buffett', body: '합성 예시 보고입니다.' }
];

export const DEMO_INVESTMENT_INPUT = {
  dataMode: 'demo',
  approved: false,
  sheetValues: DEMO_SHEET_VALUES,
  sheetReadAt: AT,
  sheetSource: 'demo_fixture',
  indexQuotes: DEMO_INDEX_QUOTES,
  indexSeries: DEMO_INDEX_SERIES,
  marketExtras: DEMO_MARKET_EXTRAS,
  reports: DEMO_REPORTS,
  flows: { deposits: 12_000_000, withdrawals: 1_000_000, netContributions: 11_000_000, source: 'demo_fixture', asOf: AT },
  dividends: { total: 96_000, source: 'demo_fixture', asOf: AT, entries: [{ ticker: 'KRX:000001', name: '예시전자', at: '2026-11-27', amount: 96_000, source: 'demo_fixture' }] },
  targets: { annualReturn: 2_000_000, annualAsset: 20_000_000, year: 2027, monthsElapsed: 11 },
  history: { points: [{ period: '2026-07', value: 780_000 }, { period: '2026-08', value: 910_000 }, { period: '2026-09', value: 1_020_000 }, { period: '2026-10', value: 1_180_000 }, { period: '2026-11', value: 1_350_000 }], previousValue: 3_150_000, source: 'demo_fixture', asOf: AT },
  mandalaKpi: { goalId: 'M27-07-02', title: '예시 — 투자 수익 목표', target: 2_000_000, measured: 1_546_000, progress: 77.3, source: 'demo_fixture' },
  journalEntries: [
    { id: 'j1', at: '2026-11-20T00:30:00.000Z', ticker: 'KRX:000001', title: '예시전자 분할 매수 계획', decision: '관망', reason: '실적 발표 전 변동성', source: 'demo_fixture' }
  ],
  dividendEvents: [
    { ticker: 'KRX:000001', name: '예시전자', exDate: '2026-12-15', payDate: '2026-12-28', amount: null, source: 'demo_fixture', status: 'confirmed' }
  ],
  yearlyTargets: [
    { year: 2026, amount: 15_000_000, actual: 14_200_000, source: 'demo_fixture' },
    { year: 2027, amount: 20_000_000, actual: null, source: 'demo_fixture' }
  ],
  stockDisclosures: [
    { ticker: 'KRX:000001', company: '예시전자', title: '예시 공시 — 실적 발표', at: AT, source: 'DART', important: true }
  ],
  clock: () => Date.parse('2026-12-02T00:05:00+09:00')
};

/* ------------------------------------------------------------------ *
 * Office(건물·직원·업무) 합성 데이터 — 스토어 모양만 같은 평범한 객체
 * ------------------------------------------------------------------ */
const task = (over = {}) => ({
  id: 'demo-task',
  title: '예시 업무',
  description: '합성 예시 업무입니다.',
  assigneeId: 'kkomi',
  projectId: 'ai-village',
  goalIds: [],
  priority: 'normal',
  status: 'in_progress',
  dueAt: null,
  createdAt: '2026-11-28T01:00:00.000Z',
  updatedAt: '2026-12-01T01:00:00.000Z',
  completedAt: null,
  approvalRequired: true,
  evidenceRefs: [],
  history: [{ from: null, to: 'pending', timestamp: '2026-11-28T01:00:00.000Z' }, { from: 'pending', to: 'in_progress', timestamp: '2026-11-29T01:00:00.000Z' }],
  ...over
});

export const DEMO_OFFICE = {
  taskStore: {
    list: () => [
      task({ id: 'demo-task-1', title: '예시 — 12월 콘텐츠 캘린더 정리', assigneeId: 'kkomi', status: 'in_progress', dueAt: '2026-12-04T10:00:00.000Z', goalIds: ['M27-04-01'], evidenceRefs: ['office:demo-1'] }),
      task({ id: 'demo-task-2', title: '예시 — 신규 상세페이지 카피 검수', assigneeId: 'porori', status: 'review', dueAt: '2026-12-03T09:00:00.000Z' }),
      task({ id: 'demo-task-3', title: '예시 — 승인 대기 결재함 정리', assigneeId: 'gomdeng', status: 'approval_pending', dueAt: '2026-12-02T05:00:00.000Z' }),
      task({ id: 'demo-task-4', title: '예시 — 주간 브리핑 초안', assigneeId: 'chatty', status: 'completed', completedAt: '2026-11-30T09:00:00.000Z' }),
      task({ id: 'demo-task-5', title: '예시 — 학습 노트 아카이빙', assigneeId: 'porori', status: 'completed', completedAt: '2026-11-29T10:00:00.000Z' })
    ]
  },
  approvalStore: {
    list: () => [
      { id: 'demo-approval-1', taskId: 'demo-task-3', category: 'task_completion', status: 'pending', requestedBy: 'gomdeng', createdAt: '2026-12-01T02:00:00.000Z' }
    ]
  },
  staffStore: {
    list: () => [
      { id: 'gomdeng', name: '곰뎅', department: '경영총괄실', effectiveStatus: 'reviewing', statusLabel: '검토 중', isStale: false, reportedBuildingId: 'hq', lastReportedAt: '2026-12-01T08:40:00.000Z', source: 'agent_report' },
      { id: 'chatty', name: '채티', department: '전략기획실', effectiveStatus: 'idle', statusLabel: '업무 대기', isStale: false, reportedBuildingId: 'hq', lastReportedAt: '2026-12-01T08:10:00.000Z', source: 'agent_report' },
      { id: 'kkomi', name: '꼬미', department: '콘텐츠마케팅부', effectiveStatus: 'working', statusLabel: '업무 중', isStale: false, reportedBuildingId: 'automation', lastReportedAt: '2026-12-01T08:55:00.000Z', source: 'agent_report' },
      { id: 'porori', name: '포로리', department: '콘텐츠사업부', effectiveStatus: 'unknown', statusLabel: '상태 미확인', isStale: true, reportedBuildingId: null, lastReportedAt: null, source: null }
    ]
  },
  activityLog: {
    list: ({ staffId } = {}) => [
      { type: 'task.status_changed', staffId, taskId: 'demo-task-1', occurredAt: '2026-12-01T01:00:00.000Z' },
      { type: 'approval.requested', staffId, taskId: 'demo-task-3', occurredAt: '2026-12-01T02:00:00.000Z' }
    ].filter(item => !staffId || item.staffId === staffId)
  }
};

/** Data 스냅샷(합성) — 건물 실적 카드가 '연결' 상태를 보여 주기 위한 최소값. */
export const DEMO_DATA_SNAPSHOT = {
  connection: { status: 'connected', contractStatus: 'connected', checkedAt: AT, errorSources: [] },
  metrics: [
    { scope: 'business', sourceId: 'kpi', metric: 'tasks_done', value: 12, unit: 'count', period: '2026-11', sourceObservedAt: AT },
    { scope: 'business', sourceId: 'kpi', metric: 'tasks_verified', value: 9, unit: 'count', period: '2026-11', sourceObservedAt: AT },
    { scope: 'business', sourceId: 'blog', metric: 'published', value: 14, unit: 'count', period: '2026-11', sourceObservedAt: AT },
    { scope: 'business', sourceId: 'revenue', metric: 'observed_balance', value: 3500000, unit: 'krw', period: '2026-11', sourceObservedAt: AT },
    { scope: 'business', sourceId: 'crm', metric: 'channel_count', value: 3, unit: 'count', period: '2026-11', sourceObservedAt: AT }
  ]
};

/** 버핏 보고(직원 패널의 '최근 보고') · 건물 보고. */
export const DEMO_REPORTS_PROVIDER = {
  forBuilding: id => (id === 'investment' ? [{ id: 'rb-1', title: '예시 — 주식연구소 주간 리서치', summary: '합성 예시 보고입니다.', source: 'buffett', at: AT }] : null),
  forStaff: id => (id === 'buffett'
    ? [{ id: 'rs-1', title: '예시 — 장전 보고', summary: '합성 예시 보고입니다.', source: 'buffett', at: AT }]
    : null)
};
