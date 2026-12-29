import os,sys,subprocess as sp,pathlib as p,tempfile,http.server,threading,functools,json,time
from playwright.sync_api import sync_playwright
out=p.Path(__file__).resolve().parent
os.chdir(out)
repo=os.environ.get('REPO','../moyin')
temp=tempfile.TemporaryDirectory()
root=p.Path(temp.name)
refs=['b737339']
for v,ref in enumerate(refs):
 d=root/str(v);d.mkdir()
 sp.run(['tar','x','-C',d],input=sp.check_output(['git','-C',repo,'archive',ref,'docs']),check=True)
 (d/'docs/bench.html').write_text('<style>body{margin:0}</style><canvas width="640" height="600"></canvas>')
import shutil
shutil.copytree('pkg',root/'0/docs/pkg',dirs_exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=root))
threading.Thread(target=s.serve_forever,daemon=True).start()
pw=sync_playwright().start()
os.environ.update(EGL_PLATFORM='x11',LIBGL_ALWAYS_SOFTWARE='1',LP_NUM_THREADS='2')
browser=pw.chromium.launch(headless=False,executable_path='/usr/bin/chromium',args=['--use-gl=angle','--use-angle=gl','--ignore-gpu-blocklist','--enable-gpu','--disable-software-rasterizer','--no-sandbox'])
page=browser.new_page(viewport={'width':1366,'height':768})
page.on('pageerror',lambda e:print(e,flush=True))
def url(v):return f'http://127.0.0.1:{s.server_port}/{v}/docs/'
def save(name,data):
 (out/name).write_text(json.dumps(data,separators=(',',':')))
 print(name,time.ctime(),flush=True)
for check in [True,False]:
 for i in range(1,2 if check else 6):
  for g in (1,6):
   page.goto(url(0)+'bench.html')
   save(f'{"check" if check else "bench"}-{g*7}-{i}.json',page.evaluate(p.Path('bench.js').read_text(),[g,i,check]))
browser.close();pw.stop()
