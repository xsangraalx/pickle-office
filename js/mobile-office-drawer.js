/* Mobile-only work-space drawer. Existing links and routing remain canonical. */
(() => {
  'use strict';
  const mq = matchMedia('(max-width:760px)');
  if (!window.HTMLDialogElement || typeof HTMLDialogElement.prototype.showModal !== 'function') return;
  const states = new WeakMap();
  const selector = '#office-sidebar,#village-office-nav,#poniqBoard .common-office-nav';
  const groups = [
    ['핵심 업무', ['board','automation','sns','groupbuy','poniq','revenue']],
    ['전략 · 성장', ['stocklab','hq','learning']],
    ['라운지 · 기록', ['lounge','pensive']]
  ];
  const extra = {groupbuy:['공동구매 관리','▦','index.html#groupbuy'],pensive:['펜시브','🔮','index.html#pensive']};
  const icons = {
    home:'M3 10l9-7 9 7v11h-6v-7H9v7H3z',
    board:'M3 21V8l9-5 9 5v13H3m6 0v-7h6v7M7 10h2m6 0h2',
    automation:'M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3z',
    sns:'M4 3v17h17M8 16v-4m5 4V8m5 8V5',
    groupbuy:'M5 7h14l2 14H3zM9 7V4h6v3',
    poniq:'M12 12c-6-3-8-8-3-8 2 0 3 2 3 4 0-2 1-4 3-4 5 0 3 5-3 8 4-2 8 0 8 3 0 4-5 4-8-1-3 5-8 5-8 1 0-3 4-5 8-3v10',
    revenue:'M3 7h17v14H3zM3 7l3-4h12v4m2 5h-6v5h6',
    stocklab:'M3 18l6-6 4 4 7-9m-5 0h5v5',
    hq:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10M12 12h.01',
    learning:'M3 5c4-1 7 0 9 2 2-2 5-3 9-2v15c-4-1-7 0-9 2-2-2-5-3-9-2zM12 7v15',
    lounge:'M4 9h12v7a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10h2a3 3 0 0 1 0 6h-2M7 2v4m5-4v4',
    pensive:'M3 5h18v4H3zM5 9v12h14V9m-9 4h4',
    menu:'M4 6h16M4 12h16M4 18h16',close:'M6 6l12 12M18 6L6 18'
  };
  const tones = {home:'lavender',board:'lavender',automation:'blue',sns:'pink',groupbuy:'peach',poniq:'pink',revenue:'green',stocklab:'green',hq:'lavender',learning:'blue',lounge:'peach',pensive:'lavender'};
  let serial=0;
  function icon(name) {
    const ns='http://www.w3.org/2000/svg', svg=document.createElementNS(ns,'svg'), path=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('fill','none');
    svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.7');
    svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');
    path.setAttribute('d',icons[name]||icons.board);svg.append(path);return svg;
  }
  function button(name, label, className) {
    const b=document.createElement('button');b.type='button';b.className=className;b.setAttribute('aria-label',label);b.append(icon(name));return b;
  }
  function makeLink(source, key, fallback, nested) {
    let a;
    if(source) {a=source.cloneNode(true);a.removeAttribute('id');}
    else {a=document.createElement('a');a.dataset.space=key;a.href=fallback[2];a.textContent=fallback[0];}
    const label=(a.querySelector('span[aria-hidden=true]')?.nextSibling?.textContent||a.textContent).trim();
    const badge=document.createElement('span');badge.className='po-drawer-icon';badge.dataset.tone=tones[key]||'lavender';badge.setAttribute('aria-hidden','true');badge.append(icon(key));
    const title=document.createElement('span');title.className='po-drawer-label';title.textContent=key==='home'?'홈으로':label;
    a.replaceChildren(badge,title);a.classList.add('po-drawer-link');
    // In the in-page PONIQ modal, these two index-only destinations need an actual index URL.
    if(nested && /^#(?:groupbuy|pensive)$/.test(a.getAttribute('href')||''))a.href='index.html'+a.getAttribute('href');
    return a;
  }
  function init(source) {
    if(states.has(source))return;
    const original=source.querySelector(':scope > details > nav');
    if(!original)return;
    const index=source.id==='office-sidebar', nested=!!source.closest('#poniqBoard');
    const host=index?document.querySelector('.topbar .top-right'):source;
    if(!host)return;
    // The PONIQ controller clones the desktop rail; do not retain a cloned trigger.
    source.querySelectorAll(':scope > .po-drawer-trigger, :scope > .po-mobile-drawer').forEach(el=>el.remove());
    const trigger=button('menu','업무 공간 열기','po-drawer-trigger');
    if(!index){const label=document.createElement('span');label.textContent='업무 공간';trigger.prepend(label);}
    const drawer=document.createElement('dialog');drawer.className='po-mobile-drawer';drawer.id='po-mobile-drawer-'+(++serial);drawer.setAttribute('aria-label','업무 공간');
    trigger.setAttribute('aria-controls',drawer.id);trigger.setAttribute('aria-haspopup','dialog');trigger.setAttribute('aria-expanded','false');
    const heading=document.createElement('div');heading.className='po-drawer-head';
    const brand=document.createElement('strong');brand.textContent='Pickle Office';
    const close=button('close','업무 공간 닫기','po-drawer-close');heading.append(brand,close);
    const nav=document.createElement('nav');nav.className='po-drawer-nav';nav.setAttribute('aria-label','업무 공간');
    drawer.append(heading,nav);
    (nested?source:document.body).append(drawer);host.append(trigger);
    source.dataset.officeMobileReady='true';
    states.set(source,{trigger,drawer});
    const hide=()=>{if(drawer.open)drawer.close();};
    function fill() {
      const entries=new Map([...original.querySelectorAll('a[data-space]')].map(a=>[a.dataset.space,a]));
      const brandHome= index?document.querySelector('.office-brand-home'):null;
      const home=entries.get('home')||null;
      nav.replaceChildren();
      const homeLink=makeLink(home,'home',['홈으로','⌂',index?'#home':nested?'#home':'./'],nested);
      if(brandHome?.hasAttribute('aria-current'))homeLink.setAttribute('aria-current','page');
      nav.append(homeLink);
      entries.delete('home');
      for(const [heading,keys] of groups) {
        const section=document.createElement('div');section.className='po-drawer-section';
        const title=document.createElement('h2');title.textContent=heading;section.append(title);
        for(const key of keys){
          const existing=entries.get(key);
          if(existing||extra[key])section.append(makeLink(existing,key,extra[key],nested));
          entries.delete(key);
        }
        nav.append(section);
      }
      // No unknown or future existing route is dropped.
      for(const [key,a] of entries)nav.append(makeLink(a,key,null,nested));
    }
    trigger.addEventListener('click',()=>{
      if(!mq.matches||drawer.open)return;
      fill();
      drawer.showModal();
      trigger.setAttribute('aria-expanded','true');
      close.focus({preventScroll:true});
    });
    close.addEventListener('click',hide);
    drawer.addEventListener('close',()=>{trigger.setAttribute('aria-expanded','false');if(trigger.isConnected && mq.matches)trigger.focus({preventScroll:true});});
    drawer.addEventListener('click',e=>{
      const a=e.target.closest('a[href]');
      if(a){hide();return;}
      if(e.target===drawer){const r=drawer.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)hide();}
    });
    for(const name of ['hashchange','popstate','pagehide'])window.addEventListener(name,hide);
    mq.addEventListener('change',e=>{if(!e.matches)hide();});
  }
  function scan(root=document){if(root.matches?.(selector))init(root);root.querySelectorAll?.(selector).forEach(init);}
  scan();
  // Existing PONIQ in-page navigation may add its cloned sidebar asynchronously.
  new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)if(node.nodeType===1)scan(node);}).observe(document.body,{childList:true,subtree:true});
})();
