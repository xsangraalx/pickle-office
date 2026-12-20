import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mountGroupbuy} from '../../modules/sns/groupbuy-view.mjs';

/* groupbuy-view 가 쓰는 만큼만 흉내내는 최소 DOM. 화면에 그려진 글자·단계 상태만 봅니다. */
function createDom(){
 const doc={defaultView:null};
 doc.createElement=tag=>{
  const el={tagName:String(tag).toUpperCase(),ownerDocument:doc,children:[],attributes:{},style:{},dataset:{},className:'',_text:'',
   open:false,disabled:false,type:'',title:'',href:null,target:'',rel:'',onclick:null,ontoggle:null};
  el.append=(...nodes)=>el.children.push(...nodes);
  el.replaceChildren=(...nodes)=>{el.children=[...nodes];};
  el.setAttribute=(name,value)=>{el.attributes[name]=String(value);};
  el.getAttribute=name=>Object.prototype.hasOwnProperty.call(el.attributes,name)?el.attributes[name]:null;
  el.scrollIntoView=()=>{};
  el.querySelector=()=>null;
  Object.defineProperty(el,'childNodes',{get:()=>el.children});
  Object.defineProperty(el,'textContent',{get(){
   const own=el._text;const rest=el.children.map(c=>c&&typeof c==='object'?c.textContent:String(c??'')).join(' ');
   return [own,rest].filter(Boolean).join(' ');
  },set(value){el._text=value==null?'':String(value);el.children=[];}});
  return el;
 };
 return {doc,root:doc.createElement('section')};
}
function walk(el,visit){visit(el);for(const c of el.children||[])if(c&&typeof c==='object')walk(c,visit);}
function collect(root,predicate){const out=[];walk(root,el=>{if(predicate(el))out.push(el);});return out;}

function row(overrides={}){
 return {id:'groupbuy-x',sheetRow:75,product:'제품 A',channel:'리빙',type:'공동구매',round:'',sourceNo:'75',
  always:false,start:'2026-12-01',end:'2026-12-30',intervalUnclear:false,cancelled:false,closed:false,
  stages:[true,true,true,false,true,false],completed:4,draftReady:true,
  currentStage:'공구 마감',currentStageIndex:5,photo:null,
  startNote:'',endNote:'',keywords:'',benefits:'',provided:'',rate:null,
  salePrice:null,saleQty:null,settlement:null,guide:null,sale:null,crm:null,...overrides};
}
function mount(rows){
 const {doc,root}=createDom();
 const view=mountGroupbuy(root,{});
 view.render({rows,status:'ready',observedAt:Date.parse('2026-12-20T23:53:00+09:00')});
 return root;
}

test('사진촬영(X)이 공란인데 배포완료가 확인된 행은 미니바에서 사진촬영을 현재 단계로 강조하지 않는다',()=>{
 const root=mount([row()]);
 const steps=collect(root,el=>el.className==='gb-step');
 assert.deepEqual(steps.map(s=>[s.textContent,s.dataset.state]),[['✓ 수령','done'],['2 사진촬영','todo'],['✓ 원고','done'],['✓ 발행','done']]);
 const next=collect(root,el=>el.className==='gb-nextbar')[0];
 assert.match(next.textContent,/마감·정산 확인/);
 assert.doesNotMatch(next.textContent,/사진 촬영/);
 assert.equal(collect(root,el=>el.className==='gb-chip')[0].dataset.done,'true');
});

test('사진촬영이 아직 확인되지 않고 뒤 단계도 없으면 사진촬영이 현재 단계다',()=>{
 const root=mount([row({stages:[true,true,true,false,false,false],completed:3,draftReady:false,currentStage:'사진 촬영',currentStageIndex:3})]);
 const steps=collect(root,el=>el.className==='gb-step');
 assert.deepEqual(steps.map(s=>[s.textContent,s.dataset.state]),[['✓ 수령','done'],['2 사진촬영','current'],['3 원고','todo'],['4 발행','todo']]);
 const next=collect(root,el=>el.className==='gb-nextbar')[0];
 assert.match(next.textContent,/사진 촬영/);
});

test('X열 사진촬영 날짜가 원장에 확인되면 촬영 단계가 완료되고 상세에 촬영일이 보인다',()=>{
 const root=mount([row({stages:[true,true,true,true,false,false],completed:4,draftReady:true,currentStage:'원고 배포',currentStageIndex:4,photo:'2026-12-09'})]);
 const steps=collect(root,el=>el.className==='gb-step');
 assert.deepEqual(steps.map(s=>[s.textContent,s.dataset.state]),[['✓ 수령','done'],['✓ 사진촬영','done'],['✓ 원고','done'],['4 발행','current']]);
 assert.match(collect(root,el=>el.className==='gb-facts')[0].textContent,/사진 촬영일 2026-12-09/);
});
