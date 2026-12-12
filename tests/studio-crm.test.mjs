import {test} from 'node:test';
import a from 'node:assert/strict';
import {parseStudioCrm,studioCrmRanges} from '../modules/studio/crm-source.mjs';
export function payload(c,{conflict=false}={}){
 const l=c==='리빙',u='https://naver.me/sample',u2='https://naver.me/other',account=l?'mirca1004':'xsangraalx',post='https://blog.naver.com/'+account+'/1234';
 const reco=(k,p)=>['1','88',...(l?['테마']:[]),k,'4','3','','2','',5,'유지','보완','',p];
 return [
  [['주문일시','취소일시','주문상태','스토어명','상품명','상품 타입','옵션정보','판매수량','판매금액','예상 수익','실적 유형'],
   ['2026-12-12','-','결제완료','상점','테스트 상품','','',2,'20,000','0','직접 실적'],
   ['2026-12-11','2026-12-11','취소완료','상점','테스트 상품','','',3,3,3,'직접 실적'],
   ['2026-12-10','2026-12-10','부분취소','상점','테스트 상품','','',4,4,4,'직접 실적'],
   ['2026-12-10','-','결제완료','상점','누락 상품','','','','',null,'간접 실적']],
  [['사용여부','카테고리','제품명','URL','연관키워드','수동확정 키워드','우선순위','판매가','추정 리워드율'],['사용','정리','테스트 상품',u,'','','','','30%'],['사용','정리','테스트 상품',u,'','','','','30%'],['사용','건강','다른 상품',u2,'','','','','25%'],['중지','기타','위험 링크','javascript:alert(1)','','','','','']],
  [['사용여부','카테고리','제품명','CRM URL','유관키워드','키워드유형','매칭강도'],['사용','','테스트 상품',u,'유일 키워드'],['사용','','테스트 상품',u,'복수 키워드'],['사용','','다른 상품',u2,'복수 키워드']],
  [['우선순위','추천점수',...(l?['주제']:[]),'키워드','현재순위','이전순위','순위변동','최고순위','마지막등록일','경과일','관리상태','추천방식','대표콘텐츠제목','대표콘텐츠URL'],reco('유일 키워드',''),reco('복수 키워드',''),reco('원고직접키워드',post)],
  [['ID','상태'],['W1','원고완료'],['W2','발행완료'],...(conflict?[['W2','발행완료']]:[])],
  [['메인키워드','서브키워드'],['유일 키워드'],['원고직접키워드']],
  [['발행URL(선택)'],[],[post]],
  [['AI선정키워드','CRM추천제품','이미지 드라이브 URL','CRM추천URL'],[],['','','',u2]],
  [['최종발행키워드'],[],['원고직접키워드']]
 ].map((values,i)=>({values:i===0?[values[0].map((h,j)=>j===5?'상품 유형':h),...values.slice(1)]:values}));
}
test('verified sales only and no blank or unwritten zero',()=>{
 const x=parseStudioCrm({channel:'뷰티',valueRanges:payload('뷰티')});
 a.equal(x.sales.rows.length,2);a.equal(x.sales.rows[0].qty,2);a.equal(x.sales.rows[0].sales,20000);a.equal(x.sales.rows[0].estimated,0);
 a.equal(x.sales.rows[1].qty,null);a.equal(x.sales.rows[1].estimated,null);
});
test('exact links, dual channel separation, no ambiguous recommendation match',()=>{
 for(const channel of ['뷰티','리빙']){
  const x=parseStudioCrm({channel,valueRanges:payload(channel)});
  a.equal(x.channel,channel);a.equal(x.products.rows.length,3);
  a.equal(x.products.rows.find(r=>r.name==='위험 링크').link,null);
  a.equal(x.recommendations.rows[0].product,'테스트 상품');
  a.equal(x.recommendations.rows[0].workId,'W1');
  a.equal(x.recommendations.rows[1].product,null);
  a.equal(x.recommendations.rows[2].workId,'W2');
  a.equal(x.recommendations.rows[2].product,'다른 상품');
 }
});
test('independent malformed or empty data, changed schema, invalid owner ranges',()=>{
 const ranges=studioCrmRanges('리빙'),p=payload('리빙',{conflict:true});p[0].values[0][4]='틀린 헤더';
 const x=parseStudioCrm({channel:'리빙',valueRanges:p});
 a.equal(x.sales.available,false);a.equal(x.joinAvailable.content,false);
 a.equal(x.products.available,true);a.equal(x.recommendations.rows[0].product,'테스트 상품');
 a.equal(x.recommendations.rows[0].workId,null);a.equal(ranges.length,9);
 a.throws(()=>studioCrmRanges('생건'));a.throws(()=>parseStudioCrm({channel:'리빙',valueRanges:[]}));
});
