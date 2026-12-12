import {studioChannelRanges,readStudioChannelSheet,applyStudioChannelSheet} from '../studio/channel-sheets.mjs?v=20261212-backlog';
import {snsRosterRanges,projectSnsRoster} from '../sns/roster-sheet.mjs';
import {channels} from '../studio/source.mjs';
import {createOwnerSheetReader} from './owner-sheet-reader.mjs';
import {createAgencyOwnerBridge} from '../studio/agency-owner-bridge.mjs?v=20261212-backlog';
import {agencyRanges} from '../studio/agency-sheet.mjs';
import {agencySettlementRanges} from '../studio/agency-settlement-projection.mjs?v=20261212-backlog';
import {createPoniqOwnerHost} from '../poniq/owner-sheets-host.mjs?v=20261212-poniq-home-agenda';
import {poniqRanges} from '../poniq/sheet-source.mjs?v=20261212-poniq-home-agenda';

export function installOfficeSheets(win,config){
  const {getPrincipal,workbookId,launchWorkbookId,sourcingWorkbookId,initTokenClient}=config;
  const ids=[workbookId,launchWorkbookId,sourcingWorkbookId];
  if(win.OfficeSheets || new Set(ids).size!==3 || ids.some(id=>typeof id!=='string'||!/^[\w-]{10,180}$/.test(id))
     || typeof getPrincipal!=='function'||typeof initTokenClient!=='function')throw Error('invalid_owner_config');
  const books={...config.studioWorkbookIds};
  const allowed={};
  for(const [channel,id] of Object.entries(books)){
    if(!Object.hasOwn(channels,channel)||typeof id!=='string'||!/^[\w-]{10,180}$/.test(id)||[workbookId,launchWorkbookId,sourcingWorkbookId].includes(id))throw Error('invalid_channel_config');
    ids.push(id);
    allowed[id]=[...new Set([...(allowed[id]||[]),...studioChannelRanges(channel)])];
  }
  const sns=config.snsWorkbookId;
  if(sns){if(!/^[\w-]{10,180}$/.test(sns)||ids.includes(sns))throw Error('invalid_sns_config');allowed[sns]=snsRosterRanges;}
  const reader=createOwnerSheetReader({...config,allowlist:{...allowed,
    [workbookId]:[...new Set([...agencyRanges,...agencySettlementRanges])],
    [launchWorkbookId]:poniqRanges.launch,[sourcingWorkbookId]:poniqRanges.sourcing
  }});
  function hasChannel(channel){return Object.hasOwn(books,channel);}
  async function readChannel(channel,{force=false}={}){
    if(!hasChannel(channel))throw Error('unknown_channel');
    const principal=getPrincipal();
    const result=await readStudioChannelSheet({readRanges:reader.readRanges,spreadsheetId:books[channel],
      principal,channel,account:channels[channel],refresh:force});
    if(!principal||principal!==getPrincipal())throw Error('session_changed');
    return applyStudioChannelSheet({},result);
  }
  async function readSnsRoster({force=false}={}){
    const principal=getPrincipal();
    if(!principal||!sns)throw Object.assign(Error('sns_source_unconfigured'),{code:'sns_source_unconfigured'});
    const response=await reader.readRanges({spreadsheetId:sns,ranges:snsRosterRanges,principal,refresh:force});
    if(principal!==getPrincipal())throw Object.assign(Error('session_changed'),{code:'session_changed'});
    return {...projectSnsRoster(response),error:response.error??null};
  }
  const host=Object.freeze({hasSnsRoster:()=>!!sns,readSnsRoster,hasChannel,readChannel,...createAgencyOwnerBridge({...config,reader}),...createPoniqOwnerHost({...config,reader})});
  win.OfficeSheets=host;
  win.addEventListener('pickle:auth-cleared',reader.clear);
  win.addEventListener('pagehide',reader.clear);
  win.dispatchEvent(new Event('pickle:sheets-ready'));
  return host;
}
if(typeof window!=='undefined'){
  const start=()=>{
    if(!window.OfficeSheets && window.OfficeOwnerConfig)installOfficeSheets(window,window.OfficeOwnerConfig);
  };
  window.addEventListener('pickle:owner-config-ready',start);
  start();
}
