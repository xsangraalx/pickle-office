from playwright.sync_api import sync_playwright

JS = """() => { const c = document.createElement('canvas');
 const gl = c.getContext('webgl2');
 return gl ? gl.getParameter(gl.VERSION) + ' | ' + gl.getParameter(gl.RENDERER) : 'no webgl2'; }"""

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    pg = b.new_page()
    pg.set_content('<html><body></body></html>')
    print(pg.evaluate(JS))
    b.close()
