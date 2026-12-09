"""Local-only Playwright QA. Stub existing auth and Firebase; no remote I/O.
Run at repo root: CHROMIUM_PATH=/path/to/chrome python tests/investment-center/workspace-page.browser.py
"""
import json
import os
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

server = ThreadingHTTPServer(('127.0.0.1', 0), QuietHandler)
Thread(target=server.serve_forever, daemon=True).start()
host = 'http://127.0.0.1:' + str(server.server_port)
workspace = '/village.html?stocklab=1'
market_paths = ['quotes', 'feed', 'swing', 'rates']
auth_stub = """const owner = new URLSearchParams(location.search).get('fixture') !== 'nonowner';
const user = {uid:'test-uid',getIdToken:async()=> 'fixture-token'};
window.firebase = {auth:()=>({currentUser:user})};
window.VillageAccess = {authorize:()=>true, authState:()=>({signedIn:true,uid:user.uid})};
setTimeout(()=>{
  window.PAV_OWNER_VERIFIED = owner;
  window.PAV_OWNER_VERIFY = {uid:user.uid};
  document.dispatchEvent(new Event('pav:owner-checked'));
},100);"""

with sync_playwright() as api:
    chrome = api.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'), args=['--no-sandbox'])
    for width, height in [(1440, 940), (390, 844)]:
        p = chrome.new_page(viewport={'width': width, 'height': height}, is_mobile=width<700, has_touch=width<700)
        p.set_default_timeout(8000)
        paths = []
        def rid(route):
            url = urlparse(route.request.url)
            if url.netloc.startswith('127.0.0.1:'):
                if url.path.endswith('/village-access-boot.js'):
                    return route.fulfill(status=200, content_type='application/javascript', body=auth_stub)
                return route.continue_()
            if url.hostname and url.hostname.endswith('.firebasedatabase.app'):
                if not url.path.startswith(('/investmentPrivate/', '/village/stockLab/')):
                    return route.fulfill(status=200, json=None)
                assert route.request.method == 'GET', route.request.method
                assert url.query == 'auth=fixture-token', url.query
                paths.append(url.path)
                value = {}
                if url.path.endswith('/ledger.json'):
                    value = {'trades': []}
                elif url.path.endswith('/opening.json'):
                    value = []
                return route.fulfill(status=200, headers={'ETag':'fixture-ledger'}, json=value)
            return route.abort()
        p.route('**/*', rid)
        for idx in range(2):
            if idx == 0: p.goto(host + workspace)
            else: p.reload()
            root = p.locator('#av-stocklab-page .sl3--page')
            root.get_by_role('tab').first.wait_for(state='visible')
            assert p.locator('#app').is_hidden()
            assert p.locator('#village-office-nav a[aria-current=page]').get_attribute('data-space') == 'stocklab'
            assert root.locator('.sl3-backdrop, .sl3-head .sl3-close, .sl3-sheet[aria-modal], .sl3-sheet[role=dialog]').count() == 0
            bounds = root.locator('.sl3-sheet').bounding_box()
            assert bounds['x'] == (220 if width>700 else 0), bounds
            assert abs(bounds['width'] - (width - bounds['x'])) <= 1, bounds
            assert abs(bounds['y'] - (0 if width>700 else 44)) <= 1, bounds
            assert abs(bounds['height'] - (height - bounds['y'])) <= 1, bounds
            assert root.get_by_role('tab').count() == 3
            for tab in ('단타 후보', '공시·뉴스', '내 종목'):
                target = root.get_by_role('tab', name=tab)
                target.click()
                assert target.get_attribute('aria-selected') == 'true'
                assert root.get_by_role('tabpanel').count() == 1
            p.keyboard.press('Escape')
            assert root.is_visible(), 'Escape must not close the workspace'
        assert set(['/investmentPrivate/test-uid/ledger.json','/investmentPrivate/test-uid/ledger/opening.json']).issubset(paths), paths
        assert set('/village/stockLab/'+name+'.json' for name in market_paths[:3]).issubset(paths), paths
        p.evaluate("""window.PAV_OWNER_VERIFIED=false; window.PAV_OWNER_VERIFY=null;
          window.VillageAccess.authorize=()=>false; document.dispatchEvent(new Event('pickle:auth-cleared'));""")
        assert p.locator('#av-stocklab-page .sl3-sheet').count() == 0
        # Direct route cannot cause owner paths to be fetched by a non-owner.
        paths.clear()
        p.goto(host + workspace + '&fixture=nonowner')
        p.locator('#av-stocklab-page .sl3-tab').first.wait_for(state='visible')
        assert not paths, paths
        # Existing demo popup has unchanged modal semantics and dismiss button.
        p.goto(host + '/village.html?stocklab=demo')
        modal = p.locator('body > .sl3 .sl3-sheet')
        modal.get_by_role('tab').first.wait_for(state='visible')
        assert modal.get_attribute('aria-modal') == 'true'
        assert p.locator('body > .sl3 > .sl3-backdrop').is_visible()
        modal.locator('.sl3-head .sl3-close').press('Enter')
        assert modal.is_hidden()
        print(f'{width}px: direct/reload, full workspace, tabs, owner paths, non-owner no reads, legacy modal OK')
        p.close()
    chrome.close()
server.shutdown()
