/* ?demo=1 전용 합성 자료 — 실데이터가 아닙니다.
 *
 * 목적: 로그인·비공개 노드 없이도 화면 경로(채널 전환 · 발행 목록 · 원고 복사 · 폴더 링크)를
 * 그대로 통과시켜 확인하기 위해서입니다. 제목에 `샘플`을 붙이고 화면에도 `합성 데모`로 표시합니다.
 * 실제 원고 본문·폴더·시트 행을 이 파일에 넣지 않습니다.
 */
const draft = id => `https://docs.google.com/document/d/${id}/edit`;
const image = id => `https://drive.google.com/open?id=${id}`;
const sheet = (id, gid, range) => `https://docs.google.com/spreadsheets/d/${id}/edit?gid=${gid}#gid=${gid}&range=${range}`;
const folder = id => `https://drive.google.com/drive/folders/${id}`;
const post = (account, n) => `https://blog.naver.com/${account}/${n}`;

const body = (title, lines) => [`[샘플 원고] ${title}`, '', ...lines, '', '#샘플 #합성데모'].join('\n');

export function demoRaw(now = Date.now()) {
  const day = 86400000, kst = 9 * 3600000;
  const date = offset => new Date(now + kst - offset * day).toISOString().slice(0, 10);
  const days = (rows) => rows.map(([offset, value], i) => rows[i]);
  const pdays = values => values.map((value, i) => ({ date: date(4 - i), count: value }));
  const vdays = values => values.map((value, i) => ({ date: date(5 - i), visitors: value }));

  return {
    sample: true,
    observedAt: '합성 데모',
    keyword_top3: [{
      source: 'registered-rank-history-v1', account: 'xsangraalx', measuredAt: '2026-01-01 08:00:00',
      total: 2, observed: 2, counts: { new: 0, pending: 1, recovered: 1 }, historyUrl: sheet('1SampleSheetBeauty0000000000000000', 0, 'A1'),
      groups: {
        new: [],
        pending: [{
          keyword: '샘플 키워드(이탈)', rank: 6, from: 2, exitAt: '2025-12-30 08:00:00', previousRank: 4,
          draftState: '검수 대기', requestState: '미요청', workId: 'sample-work-1', revision: 'r1'
        }],
        recovered: [{ keyword: '샘플 키워드(회복)', rank: 2, from: 3, exitAt: '2025-12-27 08:00:00' }]
      }
    }],
    publicationDays: { xsangraalx: pdays([2, 1, 1, 2, 3]), mirca1004: pdays([4, 4, 4, 5, 4]) },
    visitorDays: { xsangraalx: vdays([3293, 3092, 2854, 3381, 2851]), mirca1004: vdays([4002, 3765, 3493, 4103, 3339]) },
    blogItems: {
      xsangraalx: [{
        workId: 'sample-work-1', title: '샘플 원고 · 검수 대기', draftState: '검수 대기',
        draftUrl: draft('1SampleDocBeauty000000000000000001'),
        imageUrl: image('1SampleImageBeauty000000000000001'), imageId: '1SampleImageBeauty000000000000001',
        sheetRowUrl: sheet('1SampleSheetBeauty0000000000000000', 0, 'B12:D12'),
        body: body('검수 대기', ['이 문단은 화면 확인용 합성 본문입니다.', '원고 복사 버튼을 누르면 이 텍스트가 클립보드로 갑니다.']),
        folderName: '샘플-원고-검수대기', folderUrl: folder('1SampleFolderBeauty00000000000000001')
      }, {
        workId: 'sample-work-2', title: '샘플 원고 · 발행 예정', draftState: '발행 예정',
        draftUrl: draft('1SampleDocBeauty000000000000000002'),
        sheetRowUrl: sheet('1SampleSheetBeauty0000000000000000', 0, 'B18:D18'),
        body: body('발행 예정', ['예약 발행 대기 중인 합성 원고입니다.']),
        folderName: '샘플-원고-발행예정', folderUrl: folder('1SampleFolderBeauty00000000000000002')
      }, {
        workId: 'sample-work-3', title: '샘플 원고 · 발행 완료', draftState: '발행 완료',
        publishedOn: date(1), publishedUrl: post('xsangraalx', 22334455),
        sheetRowUrl: sheet('1SampleSheetBeauty0000000000000000', 0, 'B22:D22'),
        body: body('발행 완료', ['이미 게시된 합성 원고입니다.']),
        folderName: '샘플-원고-발행완료'
      }],
      mirca1004: [{
        workId: 'sample-work-4', title: '샘플 원고 · 리빙 검수 완료', draftState: '검수 완료',
        draftUrl: draft('1SampleDocLiving000000000000000001'),
        imageUrl: image('1SampleImageLiving000000000000001'), imageId: '1SampleImageLiving000000000000001',
        sheetRowUrl: sheet('1SampleSheetLiving0000000000000000', 1203, 'B31:D31'),
        body: body('리빙 검수 완료', ['리빙 채널 합성 원고입니다.']),
        folderName: '샘플-리빙-원고ID_키워드', folderUrl: folder('1SampleFolderLiving00000000000000001')
      }]
    },
    challenge: {
      window: '합성 데모 · 누적 참여 키워드',
      topics: [
        { topic: '뷰티', owner: '곰뎅', joined: 1218, tracked: 20, top3: 6, state: '실데이터', asOf: '2026-12-02 06:23:47' },
        { topic: '리빙', owner: '꼬미', joined: 842, tracked: 20, top3: 2, state: '실데이터', asOf: '2026-12-02 06:23:50' },
        { topic: '육아', owner: '대기', joined: null, tracked: null, top3: null, state: '미수집', asOf: null }
      ]
    },
    manuscripts: {
      series: [
        { name: '뷰티 (콘텐츠관리)', channel: '뷰티', published: 97, ready: 114, hold: 4, readyNow: 0, count: 211, note: '합성 데모 — 실제 수치 아님' },
        { name: '리빙 (콘텐츠관리)', channel: '리빙', published: 31, ready: 61, hold: 13, readyNow: 11, count: 105 },
        { name: '생활건강', channel: '생건', published: 1, ready: 95, hold: 0, readyNow: null, count: 96 }
      ],
      note: '합성 데모용 요약입니다.'
    },
    sheetLinks: {
      beauty: { label: '뷰티 자동화', url: 'https://docs.google.com/spreadsheets/d/1SampleSheetBeauty0000000000000000/edit', tab: '콘텐츠관리' },
      living: { label: '리빙 자동화', url: 'https://docs.google.com/spreadsheets/d/1SampleSheetLiving0000000000000000/edit', tab: '콘텐츠관리' }
    },
    daangnStudio: {
      version: 1, partial: false,
      rows: [{
        id: 'sample-daangn-1', title: '샘플 대행 · 당근 소식글 1', stage: '검수 대기',
        draftUrl: draft('1SampleDocDaangn000000000000000001'),
        imageUrl: image('1SampleImageDaangn000000000000001'), imageId: '1SampleImageDaangn000000000000001',
        sheetRowUrl: sheet('1SampleSheetDaangn0000000000000000', 0, 'B5:H5'), revision: 'r1',
        body: body('대행 소식글 1', ['당근 소식글 합성 본문입니다.']),
        folderName: '샘플-당근-원고ID'
      }, {
        id: 'sample-daangn-2', title: '샘플 대행 · 당근 소식글 2', stage: '검수 대기',
        draftUrl: draft('1SampleDocDaangn000000000000000002'),
        imageUrl: image('1SampleImageDaangn000000000000000002'), imageId: '1SampleImageDaangn000000000000002',
        sheetRowUrl: sheet('1SampleSheetDaangn0000000000000000', 0, 'B6:H6'), revision: 'r1',
        body: body('대행 소식글 2', ['두 번째 합성 본문입니다.']),
        folderUrl: folder('1SampleFolderDaangn00000000000000002')
      }]
    }
  };
}

export function demoSession(win) {
  return { active: () => true, read: async () => demoRaw(Date.now()) };
}
