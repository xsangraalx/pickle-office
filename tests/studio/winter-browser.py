import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[2]
fixture = """<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><main></main><link rel="stylesheet" href="/modules/studio/panel.css"><script type="module">
import {mountStudio} from '/modules/studio/panel.mjs';
let enabled=true;
const stamp='2026-01-01 08:00:00';
const sample={account:'mirca1004',measuredAt:stamp,source:'registered-rank-history-v1',observed:12,total:12,
 counts:{new:12,pending:0,recovered:0},groups:{new:Array.from({length:12},(_,i)=>({keyword:'fixture-'+i,channel:i===11?'생건':null,rank:4+i,from:2,exitAt:stamp})),pending:[],recovered:[]}};
window.calls=0;
mountStudio(document.querySelector('main'),{transport:()=>({active:()=>enabled,read:async()=>({keyword_top3:[sample],blogItems:{tatu1545:[{workId:"sample",title:"합성 원고",draftState:"발행 예정",draftUrl:"https://docs.google.com/document/d/example/edit?usp=sharing#heading=h.demo"}]},daangnStudio:{version:1,partial:false,rows:[{id:'fixture',stage:'제작 대기',title:'fixture'}]}}),
 enqueue:async()=>{window.calls++;return '접수됨 · 실행 미확인'}})});
window.revoke=()=>{enabled=false;document.dispatchEvent(new Event('pav:owner-checked'))};
</script>"""
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN','/usr/bin/chromium'),args=['--no-sandbox'])
    for width in (360,390,412,1280):
        page=browser.new_page(viewport={'width':width,'height':800})
        errors=[]
        page.on('pageerror',lambda err:errors.append(str(err)))
        def route(r):
            from urllib.parse import urlsplit
            u=urlsplit(r.request.url)
            if u.hostname!='fixture.invalid': return r.abort()
            if u.path=='/':return r.fulfill(body=fixture,content_type='text/html')
            path=root/u.path.lstrip('/')
            r.fulfill(body=path.read_bytes(),content_type='text/css' if path.suffix=='.css' else 'text/javascript')
        page.route('**/*',route)
        page.goto('https://fixture.invalid/')
        headings=['리빙 · mirca1004','뷰티 · xsangraalx','생건 · tatu1545','대행']
        labels=['한눈에 보기','원고 관리','발행 관리']
        assert page.locator('nav button').all_text_contents()==labels
        assert page.locator('.studio-channels').count()==0
        compact=page.locator('[data-studio-account="리빙"] .st-rank-compact')
        assert compact.locator('li').count()==11
        assert 'fixture-0' in compact.locator('li').all_text_contents()
        assert compact.locator('article').count()==0
        assert '20위' not in compact.inner_text()
        for label in labels:
            page.get_by_role('button',name=label,exact=True).click()
            assert page.locator('[data-studio-account] .st-title h3').all_text_contents()==headings
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.get_by_role('button',name='원고 관리').click()
        search=page.get_by_role('searchbox',name='원고 검색')
        assert search.count()==1
        assert page.get_by_text('합성 원고',exact=True).is_visible()
        search.fill('존재하지 않는 원고')
        assert not page.get_by_text('합성 원고',exact=True).is_visible()
        search.fill('합성 원고')
        assert page.get_by_text('합성 원고',exact=True).is_visible()
        assert page.get_by_role('link',name='원고 문서').get_attribute('href').endswith('/edit#heading=h.demo')
        assert page.get_by_text('fixture',exact=True).is_visible()
        assert page.evaluate('calls')==0
        page.evaluate('revoke()')
        assert page.get_by_text('소유자 확인 후 열 수 있습니다.').is_visible()
        assert not errors,errors
        print(f'PASS {width}px')
        page.close()
    browser.close()
