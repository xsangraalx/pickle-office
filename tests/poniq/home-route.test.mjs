import test from 'node:test';import assert from 'node:assert/strict';
import {installHomePoniq,poniqDestination} from '../../js/home-poniq-route.mjs';
const direct='https://example.test/pickle-office/village.html',home='https://example.test/pickle-office/index.html#home';
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function mock({uid='owner',principal='owner',defer=false}={}){
 const win=new EventTarget(), doc=new EventTarget(), nav={state:null,locations:[],pushes:0};
 let routeState={url:home,state:null}, forwards=[], prior=[], log=[];
 const dialog={open:false,querySelector(){return null;},showModal(){this.open=true}};
 win.document=doc;doc.getElementById=id=>id==='poniqBoard'?dialog:null;
 win.location={get href(){return routeState.url},assign(v){nav.locations.push(v);routeState.url=v}};
 win.history={get state(){return routeState.state},pushState(state,_,url){prior.push({...routeState});forwards=[];routeState={url,state};nav.pushes++},back(){forwards.push({...routeState});routeState=prior.pop()??routeState;let e=new Event('popstate');e.state=routeState.state;win.dispatchEvent(e)},forward(){prior.push({...routeState});routeState=forwards.pop()??routeState;let e=new Event('popstate');e.state=routeState.state;win.dispatchEvent(e)}};
 win.OfficeAuth={current:()=>uid?{uid}:null};win.OfficeSheets={getPrincipal:()=>principal,clearPoniq(){assert.fail('ordinary navigation must not clear lease');}};
 win.OfficeSheetsConnect={render(){log.push('render')}}
 let callback,resolve;const binder={bindPoniqEntry(el,opt){callback=opt;return {open(tab){assert.equal(opt.verifyOwner('owner'),true);assert.equal(opt.verifyOwner('another'),false);dialog.showModal();log.push(tab);return true;},close(){dialog.open=false;log.push('closed');}}}};
 installHomePoniq(win,{direct,loadPanel:()=>defer?new Promise(r=>{resolve=r;}):Promise.resolve(binder)});
 function click({href=direct+'?building=poniq&poniqTab=board',target='',...flags}={}){
   const e=new Event('click',{cancelable:true});Object.assign(e,{button:0,...flags});
   const a={href,target,hasAttribute:k=>k==='download'&&flags.download,isConnected:true,focus(){log.push('focus')}};
   Object.defineProperty(e,'target',{value:{closest:()=>a}});
   doc.dispatchEvent(e);return e.defaultPrevented;
 }
 return {win,doc,dialog,nav,log,click,setUid:x=>uid=x,setPrincipal:x=>principal=x,completeLoad:()=>resolve(binder),close:()=>{dialog.open=false;callback.returnToMap();}};
}
test('same-document live owner can open exact original direct URL, Back/Forward and custom return keep lease',async()=>{
 const x=mock();assert.equal(x.click(),true);await flush();
 assert.equal(x.win.location.href,direct+'?building=poniq&poniqTab=board');assert.equal(x.dialog.open,true);assert.equal(x.nav.pushes,1);
 x.win.history.back();assert.equal(x.dialog.open,false);assert.equal(x.win.location.href,home);
 x.win.history.forward();await flush();assert.equal(x.dialog.open,true);
 x.close();assert.equal(x.dialog.open,false);assert.equal(x.win.location.href,home);
 assert.equal(x.log.filter(i=>i==='board').length,2);assert.ok(x.log.includes('focus'));assert.deepEqual(x.nav.locations,[]);
});
test('unverified or mismatched owner, separate tabs, native modifiers and other URLs not intercepted',async()=>{
 for(const options of [{uid:null},{principal:'another'}])assert.equal(mock(options).click(),false);
 const x=mock();for(const flags of [{ctrlKey:true},{metaKey:true},{target:'_blank'},{download:true},{button:1},{href:'https://other.test/pickle-office/village.html?building=poniq'},{href:direct+'?building=poniq&mode=demo'},{href:direct+'?building=poniq&building=poniq'}])assert.equal(x.click(flags),false);
});
test('identity change while renderer downloads does not open or navigate',async()=>{
 const x=mock({defer:true});assert.equal(x.click(),true);await flush();x.setUid('another');x.completeLoad();await flush();
 assert.equal(x.dialog.open,false);assert.equal(x.nav.pushes,0);assert.equal(x.win.location.href,home);
});
test('existing query values preserved, rejects malformed or duplicate tab routing',()=>{
 assert.deepEqual(poniqDestination(direct+'?building=poniq&poniqTab=sourcing',home,direct),{href:direct+'?building=poniq&poniqTab=sourcing',tab:'sourcing'});
 for(const url of [direct+'?building=poniq&poniqTab=???',direct+'?building=poniq&poniqTab=board&poniqTab=overview',direct+'?building=poniq#test'])assert.equal(poniqDestination(url,home,direct),null);
});

test('a home click during shared owner bootstrap opens in place after ready',async()=>{
 const x=mock({principal:null});x.win.OfficeSheetsConnectionStatus='checking';
 assert.equal(x.click(),true);assert.equal(x.dialog.open,false);assert.deepEqual(x.nav.locations,[]);
 x.setPrincipal('owner');x.win.dispatchEvent(new Event('pickle:sheets-ready'));await flush();
 assert.equal(x.dialog.open,true);assert.deepEqual(x.nav.locations,[]);
});
test('pending home click is cancelled on owner change or bootstrap failure',async()=>{
 for (const change of ['logout','config_denied']){
   const x=mock({principal:null});x.win.OfficeSheetsConnectionStatus='checking';assert.equal(x.click(),true);
   if(change==='logout'){x.setUid(null);x.win.dispatchEvent(new Event('pickle:auth-cleared'));x.setUid('owner');}
   else {x.win.OfficeSheetsConnectionStatus=change;x.win.dispatchEvent(new Event('pickle:sheets-connection'));}
   x.setPrincipal('owner');x.win.dispatchEvent(new Event('pickle:sheets-ready'));await flush();
   assert.equal(x.dialog.open,false);assert.deepEqual(x.nav.locations,[]);
 }
});
