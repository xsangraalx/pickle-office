/* 원고 본문 클립보드 복사 — 성공/실패를 화면이 구분할 수 있게 결과 문자열로 돌려줍니다.
 *
 * 순서: Clipboard API(https·권한 있을 때) → execCommand('copy') 대체 경로.
 * 둘 다 실패하면 'failed' — 화면은 성공 토스트를 띄우지 않습니다.
 */
export async function copyText(win,text){
  if(typeof text!=='string'||!text.trim())return 'empty';
  const nav=win?.navigator;
  try{
    if(nav?.clipboard&&typeof nav.clipboard.writeText==='function'&&win.isSecureContext!==false){
      await nav.clipboard.writeText(text);
      return 'copied';
    }
  }catch{/* 권한 거부·미지원 — 대체 경로로 */}
  try{
    const doc=win?.document;
    if(!doc||typeof doc.createElement!=='function')return 'unsupported';
    const area=doc.createElement('textarea');
    area.value=text;
    area.setAttribute('readonly','');
    area.setAttribute('aria-hidden','true');
    area.style.position='fixed';
    area.style.top='-1000px';
    area.style.opacity='0';
    (doc.body||doc.documentElement).append(area);
    if(typeof area.select==='function')area.select();
    const ok=typeof doc.execCommand==='function'&&doc.execCommand('copy')===true;
    if(typeof area.remove==='function')area.remove();
    return ok?'copied':'failed';
  }catch{return 'failed';}
}
