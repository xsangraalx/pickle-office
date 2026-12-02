#!/usr/bin/env python3
"""텍스처 디버그 페이지 캡처 — knit 패턴을 직접 눈으로 검수."""
import functools, http.server, os, socketserver, threading, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = '/workspace/downloads/pickle-character-design-v22'


def serve():
    class Q(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **k):
            super().__init__(*a, directory=ROOT, **k)

        def log_message(self, *a):
            pass
    httpd = socketserver.TCPServer(('127.0.0.1', 0), Q)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, httpd.server_address[1]


def main():
    page_path = sys.argv[1] if len(sys.argv) > 1 else '.v22/knit.html'
    out = sys.argv[2] if len(sys.argv) > 2 else 'knit.png'
    w = int(sys.argv[3]) if len(sys.argv) > 3 else 1220
    h = int(sys.argv[4]) if len(sys.argv) > 4 else 900
    httpd, port = serve()
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = b.new_page(viewport={'width': w, 'height': h})
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.goto(f'http://127.0.0.1:{port}/{page_path}', wait_until='load')
        try:
            pg.wait_for_function('() => window.__ready === true', timeout=30000)
        except Exception as e:
            print('not ready', e)
        pg.wait_for_timeout(300)
        path = os.path.join(OUT, out)
        pg.screenshot(path=path, full_page=True, timeout=120000)
        print('saved', path, 'errors:', errs[:4])
        b.close()
    httpd.shutdown()


if __name__ == '__main__':
    main()
