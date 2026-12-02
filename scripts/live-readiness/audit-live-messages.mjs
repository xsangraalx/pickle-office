#!/usr/bin/env node
/**
 * FINAL-K01 | 라이브 `/messages` 감사 (읽기 전용, 본문 미출력)
 *
 *   PICKLE_RTDB_AUTH=/path/to/service-account.json \
 *   node scripts/live-readiness/audit-live-messages.mjs [--limit 40]
 *
 * - 자격 증명 경로는 **환경 변수로만** 받습니다(저장소에 경로·키를 두지 않음).
 * - GET 만 합니다. PATCH·POST·DELETE 없음.
 * - 출력은 개수·코드·대상뿐입니다. 메시지 본문·발신자 이름은 찍지 않습니다.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';

import { audit, recipientsOf, isDirective } from '../../integration/live-readiness/contract.mjs';

const DB = 'https://gomdeng-pickle-office-default-rtdb.asia-southeast1.firebasedatabase.app';
const authPath = process.env.PICKLE_RTDB_AUTH;
if (!authPath || !fs.existsSync(authPath)) {
  console.error('PICKLE_RTDB_AUTH 환경 변수에 서비스 계정 JSON 경로가 필요합니다.');
  process.exit(2);
}
const limitArg = process.argv.indexOf('--limit');
const limit = limitArg > -1 ? Math.max(1, Math.min(500, Number(process.argv[limitArg + 1]) || 40)) : 40;

const account = JSON.parse(fs.readFileSync(authPath, 'utf8'));
if (!account.private_key || !account.client_email) {
  console.error('서비스 계정 JSON 형식이 아닙니다(포함: private_key, client_email).');
  process.exit(2);
}

function b64url(input) {
  return Buffer.from(input).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}

function mint(account) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email',
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600
  }));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claims}`);
  const signature = signer.sign(account.private_key).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  return `${header}.${claims}.${signature}`;
}

async function accessToken(account) {
  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion: mint(account)
  });
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  if (!response.ok) throw new Error(`token exchange failed: HTTP ${response.status}`);
  return (await response.json()).access_token;
}

const token = await accessToken(account);

// 전체 건수(얕게) — 잘라 읽을 때는 원문이 창 밖에 있는 답장을 고아로 오판하지 않습니다.
let total = null;
try {
  const shallow = await fetch(`${DB}/messages.json?shallow=true&access_token=${encodeURIComponent(token)}`, { cache: 'no-store' });
  if (shallow.ok) {
    const keys = await shallow.json();
    total = keys && typeof keys === 'object' ? Object.keys(keys).length : 0;
  }
} catch { total = null; }

const query = `orderBy=${encodeURIComponent('"createdAt"')}&limitToLast=${limit}`;
const response = await fetch(`${DB}/messages.json?${query}&access_token=${encodeURIComponent(token)}`, { cache: 'no-store' });
if (!response.ok) {
  console.error(`GET /messages 실패: HTTP ${response.status}`);
  process.exit(1);
}
const messages = (await response.json()) ?? {};
const complete = total === null || total <= limit;
const report = audit(messages, { now: Date.now(), complete });

console.log(`AUDIT ${Object.keys(messages).length}/${total ?? '?'} messages (limit ${limit}, ${complete ? 'complete' : 'window'})`);
console.log(`status   ${JSON.stringify(report.byStatus)}`);
console.log(`sender   ${JSON.stringify(report.bySender)}`);
console.log(`legacy   ${JSON.stringify(report.legacy)}`);
console.log(`pending  ${report.pending.length} — by recipient ${JSON.stringify(report.pendingByRecipient)}`);
for (const item of report.pending) {
  console.log(`  · ${item.id} sender=${item.senderId} mentions=${item.mentions.join(',')} recipients=${item.recipients.join(',')}`);
}
console.log(`anomaly  ${JSON.stringify(report.anomalyCounts)}`);

// 본문 없이 대상 판정만 따로 확인(계약: 개별·복수·전체).
const directives = Object.entries(messages).filter(([, message]) => isDirective(message));
const wrong = directives.filter(([, message]) => recipientsOf(message).staff.length === 0);
console.log(`directives ${directives.length} (no recipient: ${wrong.length})`);
