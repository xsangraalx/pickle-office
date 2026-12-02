from playwright.sync_api import sync_playwright
SHA='ad274545525a4600d59335e4b806d03bf90902ab'
URL=(f'https://raw.githack.com/xsangraalx/pickle-office/{SHA}/preview/character-preview.standalone.html'
     '?shot=1&chrome=0&view=detail&id=gomdeng')
with sync_playwright() as p:
    b=p.chromium.launch(args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    ctx=b.new_context(viewport={'width':800,'height':900})
    pg=ctx.new_page()
    pg.goto(URL, wait_until='load', timeout=60000)
    pg.wait_for_timeout(1200)
    info = pg.evaluate("""() => {
        const els=[...document.querySelectorAll('a')].map(a=>({t:a.innerText.trim(), h:a.getAttribute('href')}));
        return els.filter(e=>/Open|page/i.test(e.t)).slice(0,5);
    }""")
    print('links:', info)
    try:
        pg.click('text=Open the page', timeout=8000)
        print('clicked')
    except Exception as e:
        print('click err', str(e)[:200])
    try:
        pg.wait_for_function('() => window.__ready === true', timeout=90000)
        print('READY')
    except Exception as e:
        print('not ready', str(e)[:120])
    pg.screenshot(path='/workspace/downloads/pickle-character-design-v22/remote-opened2.png', timeout=90000)
    print('url now', pg.url[:120])
    b.close()
