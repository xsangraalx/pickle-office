#!/usr/bin/env python3
"""원격 미리보기(raw.githack) 실제 렌더 확인."""
import os, sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else (
    'https://raw.githack.com/xsangraalx/pickle-office/feature/village-character-design/'
    'preview/character-preview.standalone.html'
)
OUT = sys.argv[2] if len(sys.argv) > 2 else '/workspace/downloads/pickle-character-design-v22/remote-check.png'

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page(viewport={'width': 900, 'height': 1000})
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(URL + '?shot=1&chrome=0&view=detail&id=gomdeng&rot=0', wait_until='load', timeout=90000)
    try:
        pg.wait_for_function('() => window.__ready === true', timeout=120000)
    except Exception as e:
        print('not ready:', e)
    pg.wait_for_timeout(600)
    pg.screenshot(path=OUT, timeout=120000)
    print('saved', OUT)
    print('errors:', errs[:5])
    b.close()
