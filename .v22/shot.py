#!/usr/bin/env python3
"""V2.2 캐릭터 미리보기 렌더 캡처 — 로컬 서버 + headless chromium(swiftshader)."""
import argparse, functools, http.server, os, socketserver, sys, threading, time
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
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, port


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--shots', required=True, help='name=query pairs, comma separated')
    ap.add_argument('--w', type=int, default=1000)
    ap.add_argument('--h', type=int, default=1100)
    ap.add_argument('--prefix', default='v22')
    args = ap.parse_args()

    os.makedirs(OUT, exist_ok=True)
    httpd, port = serve()
    base = f'http://127.0.0.1:{port}'
    shots = []
    for item in args.shots.split(','):
        item = item.strip()
        if not item:
            continue
        name, _, query = item.partition('=')
        shots.append((name, query))

    results = []
    with sync_playwright() as p:
        for name, query in shots:
            b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader',
                                        '--enable-unsafe-swiftshader'])
            ctx = b.new_context(viewport={'width': args.w, 'height': args.h},
                                device_scale_factor=1)
            pg = ctx.new_page()
            errs = []
            pg.on('console', lambda m: errs.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
            pg.on('pageerror', lambda e: errs.append(f'pageerror: {e}'))
            if query.startswith('page='):
                url = base + '/' + query[5:]
            else:
                url = f'{base}/character-preview.html?shot=1&chrome=0&{query}'
            pg.goto(url, wait_until='load')
            try:
                pg.wait_for_function('() => window.__ready === true', timeout=45000)
            except Exception as e:
                errs.append(f'NOT_READY: {e}')
            pg.wait_for_timeout(400)
            path = os.path.join(OUT, f'{args.prefix}-{name}.png')
            if errs:
                for e in errs[:8]:
                    print('   console:', e[:300])
            pg.evaluate('() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))')
            pg.screenshot(path=path, timeout=180000)
            info = pg.evaluate('''() => { const r = window.__stats ? window.__stats() : null;
              const dbg = window.__dbg ? window.__dbg() : null;
              return { stats: r, dbg, err: window.__err || [] }; }''')
            results.append((name, path, errs, info))
            pg.close()
            ctx.close()
            b.close()
    httpd.shutdown()
    for name, path, errs, info in results:
        print(f'--- {name}: {path}')
        print('    err:', errs[:6] if errs else 'none')
        print('    info:', info)


if __name__ == '__main__':
    main()
