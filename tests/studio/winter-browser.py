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
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for width in (390,1280):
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
        assert page.locator('nav button').all_text_contents()==['한눈에 보기','원고 관리','발행 관리']
        assert page.locator('.studio-channels button').all_text_contents()==['리빙','뷰티','생건','대행']
        assert page.locator('figure time').count()==5
        assert page.locator('tbody tr').count()==10
        assert page.locator('th').all_text_contents()==['키워드','이전 → 현재','원고 상태','다음 행동','최근 실제 이벤트']
        page.get_by_text('10개 더 보기').click()
        assert page.locator('tbody tr').count()==11
        page.get_by_role('button',name='생건',exact=True).click()
        page.get_by_role('button',name='원고 관리').click()
        assert page.get_by_role('button',name='생건',exact=True).get_attribute('aria-pressed')=='true'
        assert page.get_by_text('합성 원고').is_visible()
        assert page.locator('article a').first.get_attribute('href').endswith('/edit#heading=h.demo')
        assert page.locator('tbody tr').count()==1
        assert page.get_by_text('보완 요청',exact=True).is_disabled()
        page.get_by_text('보완 요청',exact=True).evaluate('(b)=>b.click()')
        assert page.evaluate('calls')==0
        page.get_by_role('button',name='발행 관리').click()
        assert page.get_by_text('합성 원고').is_visible()
        assert page.locator('figure time').count()==5 and page.locator('table').count()==0
        page.get_by_role('button',name='뷰티',exact=True).click()
        assert page.get_by_text('뷰티 발행 예정').is_visible()
        page.get_by_role('button',name='대행',exact=True).click()
        page.get_by_role('button',name='원고 관리').click()
        assert page.locator('article button').all_text_contents()==['원고','이미지','시트']
        assert page.get_by_text('원고 연결 미확인').is_visible()
        page.locator('summary').click()
        assert page.locator('details li').count()==5
        assert '제작 대기 · 1건' in page.locator('details').inner_text()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        page.evaluate('revoke()')
        assert page.get_by_text('소유자 확인 후 열 수 있습니다.').is_visible()
        assert not errors,errors
        print(f'PASS {width}px')
        page.close()
    browser.close()
