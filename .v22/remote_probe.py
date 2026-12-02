#!/usr/bin/env python3
"""원격 뷰어 여러 후보를 실제로 열어 렌더 여부 확인."""
import sys
from playwright.sync_api import sync_playwright

SHA = 'ad274545525a4600d59335e4b806d03bf90902ab'
RAW = f'https://raw.githubusercontent.com/xsangraalx/pickle-office/{SHA}/preview/character-preview.standalone.html'
CANDIDATES = [
    ('githack-sha-noquery',
     f'https://raw.githack.com/xsangraalx/pickle-office/{SHA}/preview/character-preview.standalone.html'),
    ('htmlpreview',
     f'https://htmlpreview.github.io/?{RAW}?shot=1&chrome=0&view=detail&id=gomdeng'),
    ('githack-query',
     f'https://raw.githack.com/xsangraalx/pickle-office/{SHA}/preview/character-preview.standalone.html?shot=1&chrome=0&view=detail&id=gomdeng'),
]

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    for name, url in CANDIDATES:
        pg = b.new_page(viewport={'width': 800, 'height': 800})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        try:
            pg.goto(url, wait_until='load', timeout=60000)
        except Exception as e:
            print(name, 'goto failed', e)
        pg.wait_for_timeout(9000)
        state = pg.evaluate("""() => ({
            ready: window.__ready === true,
            title: document.title,
            canvas: !!document.querySelector('canvas'),
            hasOpen: /Open the page/i.test(document.body.innerText || '')
        })""")
        path = f'/workspace/downloads/pickle-character-design-v22/remote-{name}.png'
        pg.screenshot(path=path, timeout=60000)
        print(name, state, 'errors:', errs[:2], '->', path)
        pg.close()
    b.close()
