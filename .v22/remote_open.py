#!/usr/bin/env python3
"""githack 안내 페이지에서 'Open the page' 클릭 후 실제 렌더 확인."""
from playwright.sync_api import sync_playwright

SHA = 'ad274545525a4600d59335e4b806d03bf90902ab'
URL = (f'https://raw.githack.com/xsangraalx/pickle-office/{SHA}/'
       'preview/character-preview.standalone.html?shot=1&chrome=0&view=detail&id=gomdeng')

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 800, 'height': 900})
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto(URL, wait_until='load', timeout=60000)
    pg.wait_for_timeout(1500)
    try:
        pg.get_by_role('link', name='Open the page').click(timeout=8000)
    except Exception as e:
        print('click failed:', e)
    try:
        pg.wait_for_function('() => window.__ready === true', timeout=90000)
        print('READY on remote')
    except Exception as e:
        print('not ready:', e)
    pg.wait_for_timeout(600)
    path = '/workspace/downloads/pickle-character-design-v22/remote-opened.png'
    pg.screenshot(path=path, timeout=90000)
    print('saved', path, 'errors:', errs[:3])
    b.close()
