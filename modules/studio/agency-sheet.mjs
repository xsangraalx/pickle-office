// The shared owner-authorized Sheets reader supplies values; no tokens or sheet IDs stored here.
export const agencyRanges=Object.freeze(["'2026년 발행리스트'!B4:L1002","'당근 소식글'!A1:N299","'원고 후보'!A1:R1000"]);
const str=v=>String(v??'').trim();
export function parseAgencySheets(valueRanges){
 if(!Array.isArray(valueRanges)||valueRanges.length!==3||valueRanges.some(v=>!Array.isArray(v.values)))throw Error('대행 원본 조회 불완전');
 const [pub,carrot,drafts]=valueRanges.map(v=>v.values);
 const check=(row,expected)=>{if(!expected.every((v,i)=>!v||str(row?.[i])===v))throw Error('대행 원본 열 변경');};
 check(pub[1],['No.','발행일','진행 현황','블로그 제목','URL']);
 check(carrot[0],['원고 ID','발행일','원고 작성일','콘텐츠 유형','원본 블로그 제목','당근 소식 제목']);
 check(drafts[0],['ID','발행일','원고 유형','상태']);
 const publications=pub.slice(2).filter(r=>/^\d+$/.test(str(r[0]))).map(r=>({id:str(r[0]),date:r[1],status:r[2],title:r[3],url:r[4]}));
 const settlements=pub.flatMap(r=>{const m=/^(\d+)차/.exec(str(r[9]));if(!m)return [];const note=str(r[10]);const amount=/([\d,]+)\s*원/.exec(note);return [{round:Number(m[1]),status:note||null,amount:amount?Number(amount[1].replace(/,/g,'')):null}];});
 return {publications,settlements,carrot:carrot.slice(1).filter(r=>str(r[0])).map(r=>({id:str(r[0]),date:r[1],title:r[5],status:r[9],url:r[12],body:r[6],image:r[8]})),drafts:drafts.slice(1).filter(r=>str(r[0])).map(r=>({id:str(r[0]),date:r[1],status:r[3],title:r[8],body:r[11],imagePlan:r[13]}))};
}
export async function readAgencySheets(readRanges){
 if(typeof readRanges!=='function')throw Error('공통 Sheets 인증 연결 필요');
 return parseAgencySheets(await readRanges(agencyRanges));
}
