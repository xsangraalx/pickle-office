import {mountAgencySettlementPanels} from '../modules/studio/agency-settlement-panel.mjs?v=20261212-home-cleanup';
let active=null;
const buttons=new Set();
function sync(){
  const bridge=window.OfficeSheets;
  // This staged UI stays hidden until the existing owner bootstrap provides a trusted bridge.
  if(typeof bridge?.readSettlement!=='function'||typeof bridge?.getPrincipal!=='function'){
    active?.release();active=null;
    for(const host of document.querySelectorAll('[data-agency-settlement]'))host.hidden=true;
    return;
  }
  if(active?.bridge!==bridge){
    active?.release();
    const hosts=[...document.querySelectorAll('[data-agency-settlement]')];
    const controller=mountAgencySettlementPanels({hosts,bridge,getPrincipal:()=>bridge.getPrincipal()});
    active={bridge,release:controller.release,controller};
    for(const host of hosts){
      if(host.id==="av-home-settlement")continue; // Home shows actionable settlements only.
      host.hidden=false;
      if(!bridge.authorizeFromClick)continue;
      const btn=document.createElement("button");btn.type="button";btn.textContent="대행 정산 새로고침";
      btn.onclick=async()=>{
        if(!bridge.getPrincipal())return;
        btn.disabled=true;
        try{await bridge.authorizeFromClick();if(active?.bridge===bridge)await controller.refresh({force:true});}
        catch{btn.textContent="원장 연결 재시도";}finally{btn.disabled=false;}
      };
      buttons.add(btn);host.after(btn);const release=active.release;active.release=()=>{buttons.delete(btn);btn.remove();release();};
    }
  }
  active.controller.syncAuth();
  for(const btn of buttons)btn.hidden=!bridge.getPrincipal();
  if(bridge.getPrincipal())void active.controller.refresh();
}
for(const type of ['pickle:sheets-ready','pickle:auth-cleared','hashchange'])
  window.addEventListener(type,sync);
sync();
