/**
 * 캡처 글자 읽기(OCR) — 브라우저 안에서만 (2026-12-07)
 *
 * 왜 필요한가
 *  - 사진 한 장만 던지면 파일 이름에 단서가 없어 자동 분류가 불가능합니다.
 *  - 캡처에 보이는 글자를 읽으면 강의·툴·프롬프트를 링크와 같은 규칙으로 나눌 수 있습니다.
 *
 * 원칙
 *  - **무료·오픈소스만**(Tesseract.js). 유료 OCR API 없음.
 *  - 사진은 서버로 보내지 않습니다. 라이브러리(wasm·언어 데이터)만 CDN 에서 받아
 *    브라우저 안에서 돌립니다. 실패하면 조용히 알리고 분류는 주소·메모 규칙으로 계속합니다.
 *  - 처음 한 번은 내려받느라 느릴 수 있어, 화면은 진행 상태를 보여 주고 사용자가 취소할 수 있습니다.
 */

const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/+esm';

async function defaultRecognizer({ image, languages = 'kor+eng', onProgress }) {
  const module = await import(/* @vite-ignore */ TESSERACT_CDN);
  const Tesseract = module.default && module.default.createWorker ? module.default : module;
  if (typeof Tesseract.createWorker !== 'function') throw new Error('OCR_UNAVAILABLE');
  const worker = await Tesseract.createWorker(languages, 1, {
    logger: message => {
      if (typeof onProgress === 'function' && message) onProgress(message);
    }
  });
  try {
    const { data } = await worker.recognize(image);
    return { text: data && data.text ? String(data.text) : '', confidence: data && data.confidence ? Number(data.confidence) : null };
  } finally {
    try { await worker.terminate(); } catch (error) { /* 무시 */ }
  }
}

/**
 * 사진 한 장에서 글자를 읽습니다.
 * @param {object} options
 * @param {Blob|string} options.image  data URL 또는 Blob
 * * @param {Function} [options.recognizer]  테스트용 대체 인식기
 * @returns {Promise<{ok:boolean,text:string,confidence:number|null,code?:string,seconds:number}>}
 */
export async function readTextFromImage({ image, languages = 'kor+eng', recognizer = defaultRecognizer, onProgress, timeoutMs = 90000 } = {}) {
  const started = Date.now();
  if (!image) return { ok: false, text: '', confidence: null, code: 'IMAGE_REQUIRED', seconds: 0 };
  let timer = null;
  try {
    const run = recognizer({ image, languages, onProgress });
    const result = await Promise.race([
      run,
      new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('OCR_TIMEOUT'), { code: 'OCR_TIMEOUT' })), timeoutMs);
      })
    ]);
    const text = String((result && result.text) || '').trim();
    return {
      ok: Boolean(text),
      text,
      confidence: result && Number.isFinite(result.confidence) ? result.confidence : null,
      code: text ? '' : 'OCR_EMPTY',
      seconds: Math.round((Date.now() - started) / 100) / 10
    };
  } catch (error) {
    return {
      ok: false,
      text: '',
      confidence: null,
      code: (error && (error.code || error.message)) || 'OCR_FAILED',
      seconds: Math.round((Date.now() - started) / 100) / 10
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** 화면 안내 문구 — 실패해도 사용자가 다음에 할 일을 알 수 있게. */
export function ocrErrorText(code) {
  if (code === 'OCR_TIMEOUT') return '글자를 읽는 데 시간이 오래 걸립니다. 잠시 뒤 다시 시도하거나 유형을 직접 골라 주세요.';
  if (code === 'OCR_EMPTY') return '사진에서 글자를 찾지 못했습니다. 유형을 직접 고르거나 메모를 적어 주세요.';
  if (code === 'IMAGE_REQUIRED') return '읽을 사진이 없습니다.';
  return '이 브라우저에서 글자 읽기를 쓰지 못했습니다(네트워크·차단). 유형을 직접 골라 주세요.';
}
