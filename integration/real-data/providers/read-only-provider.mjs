/**
 * FINAL-G02 | 읽기 전용 명령 게이트웨이
 *
 * 실제 데이터는 이미 연결된 CLI(`gog`, `notion`, `gh`)로만 읽습니다.
 * 이 파일의 목적은 세 가지입니다.
 *  1. **쓰기 명령이 구조적으로 불가능**하게 만듭니다(허용 접두사 목록).
 *  2. 호출 간격·재시도를 한 곳에서 관리합니다(Sheets 무료 쿼터 429 대응).
 *  3. 실패를 **고정 코드**로 바꿉니다(원문 메시지·값을 밖으로 흘리지 않음).
 *
 * 외부 프로세스 결과는 데이터입니다. 여기서는 파싱만 하고, 그 안의 문장을 지시로 쓰지 않습니다.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { REASON } from '../catalog.mjs';

/**
 * 허용 접두사 — 읽기만 합니다.
 * `gog` 는 `--readonly` 가 서비스 앞에 붙은 형태만, `notion` 은 조회 명령만 허용합니다.
 */
export const ALLOWED_COMMANDS = Object.freeze([
  'gog --readonly sheets get',
  'gog --readonly sheets metadata',
  'gog --readonly calendar events',
  'gog --readonly drive get',
  'gog --readonly drive search',
  'notion search',
  'notion pages inspect',
  'gh repo view'
]);

/**
 * 시트 값 표시 형식 — `gog sheets get --render` 와 같은 이름만 허용합니다.
 * 금액은 `UNFORMATTED_VALUE`(숫자 원본)로 읽습니다(FINAL-G03).
 */
export const SHEET_RENDERS = Object.freeze(['FORMATTED_VALUE', 'UNFORMATTED_VALUE', 'FORMULA']);

export const PROVIDER_ERROR = Object.freeze({
  ACCESS_DENIED: REASON.ACCESS_DENIED,
  RATE_LIMITED: REASON.RATE_LIMITED,
  NETWORK_ERROR: REASON.NETWORK_ERROR,
  INVALID_RESPONSE: REASON.INVALID_RESPONSE,
  TIMEOUT: REASON.TIMEOUT,
  SOURCE_NOT_FOUND: REASON.SOURCE_NOT_FOUND,
  SOURCE_NOT_CONFIGURED: REASON.SOURCE_NOT_CONFIGURED,
  PROVIDER_UNAVAILABLE: REASON.PROVIDER_UNAVAILABLE
});

export class ProviderError extends Error {
  constructor(code, detail = null) {
    super(code);
    this.code = Object.values(PROVIDER_ERROR).includes(code) ? code : PROVIDER_ERROR.NETWORK_ERROR;
    this.detail = detail;
  }
}

/** 명령 문자열을 공백 기준으로 자릅니다. 값에 공백이 있으면 배열로 넘기세요. */
export function argvOf(command, args = []) {
  return [...String(command).trim().split(/\s+/), ...args.map(arg => String(arg))];
}

/** 허용 접두사 검사 — 통과하지 못하면 실행하지 않습니다. */
export function isAllowedCommand(argv) {
  const joined = argv.join(' ');
  return ALLOWED_COMMANDS.some(prefix => joined === prefix || joined.startsWith(`${prefix} `));
}

const MARKER_PATTERN = /^<<<(?:END_)?EXTERNAL_UNTRUSTED_CONTENT[^>]*>>>$/;

/** CLI 표준출력 → JSON. 외부 표식 줄이 섞여 있어도 무시합니다. */
export function parseEnvelope(stdout) {
  const text = String(stdout ?? '')
    .split('\n')
    .filter(line => !MARKER_PATTERN.test(line.trim()))
    .join('\n')
    .trim();
  if (!text) throw new ProviderError(PROVIDER_ERROR.INVALID_RESPONSE, 'EMPTY_OUTPUT');
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ProviderError(PROVIDER_ERROR.INVALID_RESPONSE, 'NOT_JSON');
  }
  if (!parsed || typeof parsed !== 'object') {
    throw new ProviderError(PROVIDER_ERROR.INVALID_RESPONSE, 'NOT_OBJECT');
  }
  return parsed;
}

/** CLI 오류 코드 → 고정 사유 코드. 모르는 코드는 네트워크 오류로 낮춥니다. */
export function mapFailure(envelope, stderr = '') {
  const code = String(envelope?.code ?? '').toLowerCase();
  const text = `${code} ${String(envelope?.message ?? '')} ${stderr}`.toLowerCase();
  if (code === 'rate_limited' || text.includes('rate limit') || text.includes('429')) return PROVIDER_ERROR.RATE_LIMITED;
  // CLI 는 쿼터·일시 장애도 `provider_error` 로 묶어 돌려줍니다. 재시도 대상으로 올립니다.
  if (code === 'provider_error' && (text.includes('quota') || text.includes('exceeded') || text.includes('temporarily'))) {
    return PROVIDER_ERROR.RATE_LIMITED;
  }
  if (code === 'forbidden' || code === 'access_denied' || text.includes('permission') || text.includes('403')) return PROVIDER_ERROR.ACCESS_DENIED;
  if (code === 'not_found' || text.includes('404')) return PROVIDER_ERROR.SOURCE_NOT_FOUND;
  if (text.includes('timeout') || text.includes('etimedout')) return PROVIDER_ERROR.TIMEOUT;
  if (code === 'auth_error' || code === 'unauthorized') return PROVIDER_ERROR.ACCESS_DENIED;
  if (code) return PROVIDER_ERROR.NETWORK_ERROR;
  return PROVIDER_ERROR.INVALID_RESPONSE;
}

/** 결과 본문 꺼내기 — 제품 봉투(`data`)와 결과(`data.result`)를 모두 받습니다. */
export function unwrapEnvelope(envelope) {
  const data = envelope?.data;
  if (data === undefined || data === null) return null;
  if (data.result !== undefined) return data.result;
  return data;
}

const defaultSleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** 실제 CLI 실행 — 셸을 거치지 않고 인자 배열로만 넘깁니다. */
export function spawnExec({ timeoutMs = 120000 } = {}) {
  return argv => {
    const [command, ...rest] = argv;
    const result = spawnSync(command, rest, {
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: 32 * 1024 * 1024
    });
    return {
      status: result.status ?? 1,
      stdout: result.stdout ?? '',
      stderr: result.stderr ?? '',
      error: result.error ? String(result.error.code ?? result.error.message ?? '') : null
    };
  };
}

/**
 * @param {object} [options]
 * @param {(argv:string[]) => {status:number, stdout:string, stderr:string, error?:string|null}} [options.exec]
 * @param {(ms:number)=>Promise<void>} [options.sleep]
 * @param {()=>number} [options.clock]
 * @param {number} [options.minIntervalMs]   호출 사이 최소 간격(기본 1200ms)
 * @param {number} [options.maxRetries]      429 재시도 횟수(기본 2)
 * @param {number} [options.retryDelayMs]    재시도 기본 대기(기본 4s, 지수 증가)
 */
export function createReadOnlyProvider({
  exec = spawnExec(),
  sleep = defaultSleep,
  clock = () => Date.now(),
  minIntervalMs = 1200,
  maxRetries = 3,
  retryDelayMs = 6000,
  workspaceRoot = process.env.PICKLE_WORKSPACE || '/workspace'
} = {}) {
  let lastCallAt = 0;
  const callLog = [];
  const metaCache = new Map();

  async function pace() {
    const wait = lastCallAt === 0 ? 0 : Math.max(0, minIntervalMs - (clock() - lastCallAt));
    if (wait > 0) await sleep(wait);
    lastCallAt = clock();
  }

  async function request(command, args = []) {
    const argv = argvOf(command, args);
    if (!isAllowedCommand(argv)) {
      throw new ProviderError(PROVIDER_ERROR.PROVIDER_UNAVAILABLE, 'COMMAND_NOT_ALLOWED');
    }
    let attempt = 0;
    for (;;) {
      await pace();
      let outcome;
      try {
        outcome = await exec(argv);
      } catch (error) {
        throw new ProviderError(PROVIDER_ERROR.NETWORK_ERROR, String(error?.code ?? 'EXEC_FAILED'));
      }
      callLog.push({ at: new Date(clock()).toISOString(), command: argv.slice(0, 3).join(' ') });
      let envelope;
      try {
        envelope = parseEnvelope(outcome?.stdout);
      } catch (error) {
        envelope = null;
      }
      if (envelope && envelope.ok === true) {
        return { envelope, value: unwrapEnvelope(envelope), warnings: envelope.warnings ?? [] };
      }
      // `gh` 처럼 제품 봉투 없이 JSON 만 내는 CLI 는 본문을 그대로 값으로 씁니다.
      if (envelope && typeof envelope.ok !== 'boolean' && !('code' in envelope)) {
        return { envelope: null, value: envelope, warnings: [] };
      }
      const code = envelope ? mapFailure(envelope, outcome?.stderr) : mapFailure(null, outcome?.stderr);
      if (code === PROVIDER_ERROR.RATE_LIMITED && attempt < maxRetries) {
        attempt += 1;
        await sleep(retryDelayMs * attempt);
        continue;
      }
      throw new ProviderError(code, envelope?.code ?? null);
    }
  }

  /**
   * CLI 가 큰 결과를 파일로 넘겼을 때(`data.saved_to`) 그 파일을 읽습니다.
   * 파일 경로는 워크스페이스 루트 기준입니다. 여기서도 읽기만 합니다.
   */
  function readSavedOutput(savedTo) {
    if (typeof savedTo !== 'string' || !savedTo.trim()) {
      throw new ProviderError(PROVIDER_ERROR.INVALID_RESPONSE, 'SAVED_OUTPUT_PATH_MISSING');
    }
    const candidates = [path.resolve(workspaceRoot, savedTo)];
    for (const candidate of candidates) {
      if (!fs.existsSync(candidate)) continue;
      let envelope;
      try {
        envelope = parseEnvelope(fs.readFileSync(candidate, 'utf8'));
      } catch {
        throw new ProviderError(PROVIDER_ERROR.INVALID_RESPONSE, 'SAVED_OUTPUT_UNREADABLE');
      }
      return unwrapEnvelope(envelope);
    }
    throw new ProviderError(PROVIDER_ERROR.INVALID_RESPONSE, 'SAVED_OUTPUT_NOT_FOUND');
  }

  function sheetValues(value, range) {
    const raw = value?.values;
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw === 'object' && raw.omitted) {
      const saved = readSavedOutput(value.saved_to);
      if (Array.isArray(saved?.values)) return saved.values;
    }
    throw new ProviderError(PROVIDER_ERROR.INVALID_RESPONSE, 'SHEET_VALUES_MISSING');
  }

  return Object.freeze({
    request,
    callLog: () => callLog.map(item => ({ ...item })),
    /**
     * 시트 값 읽기 — 범위 문자열 그대로.
     * @param {string} spreadsheetId
     * @param {string} range A1 범위
     * @param {{render?: 'FORMATTED_VALUE'|'UNFORMATTED_VALUE'|'FORMULA'}} [options]
     *   금액·날짜를 표시 문자열이 아니라 원본 값으로 받으려면 `UNFORMATTED_VALUE` 를 넘깁니다.
     *   (기본값은 지금까지와 같은 표시 문자열입니다 — 호출부를 바꾸지 않은 reader 는 그대로 동작합니다.)
     */
    async sheetsGet(spreadsheetId, range, options = {}) {
      const requested = options && options.render ? String(options.render) : null;
      if (requested !== null && !SHEET_RENDERS.includes(requested)) {
        throw new ProviderError(PROVIDER_ERROR.INVALID_RESPONSE, 'SHEET_RENDER_NOT_ALLOWED');
      }
      const args = [spreadsheetId, range];
      if (requested) args.push('--render', requested);
      const { value } = await request('gog --readonly sheets get', args);
      return { range: value?.range ?? range, values: sheetValues(value, range), render: requested ?? 'FORMATTED_VALUE' };
    },
    /** 시트 탭 목록(이름·행수). */
    async sheetsMetadata(spreadsheetId) {
      const { value } = await request('gog --readonly sheets metadata', [spreadsheetId]);
      const sheets = Array.isArray(value?.sheets) ? value.sheets : [];
      return {
        title: value?.title ?? null,
        timeZone: value?.timeZone ?? null,
        tabs: sheets.map(sheet => ({
          title: sheet?.properties?.title ?? null,
          hidden: sheet?.properties?.hidden === true,
          rowCount: sheet?.properties?.gridProperties?.rowCount ?? null
        })).filter(tab => tab.title)
      };
    },
    /** 파일 메타데이터 — 마지막 수정 시각(원본 관측 시각으로만 사용). */
    async fileMeta(fileId, fields = 'id,name,mimeType,modifiedTime') {
      const cacheKey = `${fileId}|${fields}`;
      if (metaCache.has(cacheKey)) return metaCache.get(cacheKey);
      const { value } = await request('gog --readonly drive get', [fileId, '--fields', fields]);
      const file = value?.file ?? value;
      if (!file || typeof file !== 'object') {
        throw new ProviderError(PROVIDER_ERROR.INVALID_RESPONSE, 'FILE_META_MISSING');
      }
      const meta = { id: file.id ?? null, name: file.name ?? null, mimeType: file.mimeType ?? null, modifiedTime: file.modifiedTime ?? null };
      metaCache.set(cacheKey, meta);
      return meta;
    },
    /** 일정 목록 — 기간 문자열은 호출자가 만듭니다. */
    async calendarEvents(calendarId, { from, to }) {
      const { value } = await request('gog --readonly calendar events', [
        calendarId,
        '--from', from,
        '--to', to,
        '--all-pages',
        '--results-only',
        '--select', 'id,summary,start,end,location,status'
      ]);
      const events = Array.isArray(value) ? value : Array.isArray(value?.events) ? value.events : [];
      return { events };
    },
    async notionSearch(query, { limit = 20 } = {}) {
      const { value } = await request('notion search', [query, '--limit', String(limit)]);
      const results = Array.isArray(value?.results) ? value.results : Array.isArray(value) ? value : [];
      return { results };
    },
    async notionPage(pageId) {
      const { value } = await request('notion pages inspect', [pageId]);
      return { page: value };
    },
    async githubRepo(fullName) {
      const { value } = await request('gh repo view', [fullName, '--json', 'name,visibility,pushedAt']);
      return { repo: value };
    }
  });
}
