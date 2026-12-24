import {mountAgencySettlementPanels} from '../modules/studio/agency-settlement-panel.mjs?v=20261212-home-task-split';
let active=null;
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
    const controller=mountAgencySettlementPanels({hosts,bridge,getPrincipal:()=>bridge.getPrincipal(),onSummary:(uid,value)=>window.OfficeHomeRemaining?.updateSettlement(uid,value)});
    active={bridge,release:controller.release,controller};
    for(const host of hosts){if(host.id!=="av-home-settlement")host.hidden=false;}
  }
  active.controller.syncAuth();
  if(bridge.getPrincipal())void active.controller.refresh();
}
for(const type of ['pickle:sheets-ready','pickle:sheets-authorized','pickle:auth-cleared','hashchange','pickle:home-remaining-refresh'])
  window.addEventListener(type,sync);
sync();
