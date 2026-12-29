import sys,pathlib, json
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
    page=b.new_page(viewport={'width':390,'height':844},device_scale_factor=2)
    page.on('pageerror',lambda e:print('pageerror',str(e)[:220]))
    page.on('console',lambda e: print(e.type,e.text[:150]) if e.type=='error' else None)
    import http.server,functools,threading,tempfile,shutil
    tmp=tempfile.TemporaryDirectory()
    shutil.copy(sys.argv[1],tmp.name+'/index.html')
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=tmp.name))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    page.goto(f'http://127.0.0.1:{server.server_port}/')
    print('screen',page.locator('#env').inner_text())
    page.select_option('#count','7')
    page.click('#start')
    page.wait_for_function('!document.querySelector("#start").disabled',timeout=180000)
    print('status',page.locator('#status').inner_text())
    assert page.locator('tbody tr').count()==5
    for t in ['json','csv']:
        with page.expect_download() as download:page.click('#'+t)
        path=download.value.path()
        if t=='json':
            d=json.loads(path.read_text())
            assert d['complete'] and all(len(r['rows'])==90 for r in d['runs'])
        else:assert len(path.read_text().splitlines())==6
    page.click('#start')
    page.click('#stop')
    page.wait_for_function('!document.querySelector("#start").disabled')
    assert '中止' in page.locator('#status').inner_text()
    print('OK')
    b.close()
