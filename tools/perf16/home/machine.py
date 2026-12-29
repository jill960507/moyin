import sys,pathlib,json,time,threading,functools,http.server
from playwright.sync_api import sync_playwright
root=pathlib.Path(sys.argv[1]).resolve()
out=pathlib.Path(sys.argv[2]).resolve()
out.mkdir(exist_ok=True,parents=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=root))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
refs=['6f696c7','73de22b','5b0b38e','36b19e9','b737339']
def run(v,n,m,i,frames,sample=False):
 path=out/f'{n}-{m}-{i}-{v}.json'
 if path.exists():return
 page=browser.new_page(viewport={'width':1366,'height':768},device_scale_factor=1)
 page.on('pageerror',lambda e:print('pageerror',e))
 page.goto(f'{url}{v}/index.html?n={n}&mode={m}&frames={frames}&sample={int(sample)}')
 data=page.evaluate('window.result')
 if not data or 'error' in data:raise ValueError(data)
 assert len(data['rows'])==(90 if sample else frames)
 data.update(ref=v,round=i)
 path.write_text(json.dumps(data,separators=(',',':')))
 page.close()
 print(path.name, time.ctime(),flush=True)
with sync_playwright() as pw:
 browser=pw.chromium.launch(headless=False,executable_path='/usr/bin/chromium',args=['--use-gl=angle','--use-angle=gl','--disable-background-timer-throttling','--no-sandbox','--ignore-gpu-blocklist'])
 for task in sys.argv[3:]:
  if task=='dirty':
   for n in [7,42,62]:run(refs[-1],n,'A',1,1800,True)
  if task=='smoke':
   for v in refs:run(v,62,'A',0,10)
  if task=='check':
   for n in (7,42,62):
    for v in refs:run(v,n,'check',1,1800)
  if task=='compare':
   for i in range(5):
    for n in (7,42,62):
     order=refs[i:]+refs[:i]
     for v in order:run(v,n,'A',i+1,1800,True)
  if task=='control':
   for i in range(5):
    for n in (7,42,62):
     modes='AT' if n==62 else 'ABCDEFG'
     for m in modes[i%len(modes):]+modes[:i%len(modes)]:run(refs[-1],n,m,i+1,90)
 browser.close()
server.shutdown()
