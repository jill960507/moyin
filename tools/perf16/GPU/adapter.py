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
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
s=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=root))
threading.Thread(target=s.serve_forever,daemon=True).start()
pw=sync_playwright().start()
os.environ.update(EGL_PLATFORM='x11',LIBGL_ALWAYS_SOFTWARE='1',LP_NUM_THREADS='2')
browser=pw.chromium.launch(headless=False,executable_path='/usr/bin/chromium',args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-webgpu','--enable-features=Vulkan','--use-vulkan=swiftshader','--ignore-gpu-blocklist','--enable-gpu','--disable-software-rasterizer','--no-sandbox'])
page=browser.new_page(viewport={'width':1366,'height':768})
page.on('pageerror',lambda e:print(e,flush=True))
def url(v):return f'http://127.0.0.1:{s.server_port}/{v}/docs/'
def save(name,data):
 (out/name).write_text(json.dumps(data,separators=(',',':')))
 print(name,time.ctime(),flush=True)
page.goto(url(0)+'bench.html')
save('adapter.json',page.evaluate("""async()=>{
 const result={browser:navigator.userAgent,secure:isSecureContext,api:!!navigator.gpu}
 if (!navigator.gpu) return result
 const adapter=await navigator.gpu.requestAdapter()
 result.adapter=!!adapter
 if(adapter){
  result.description=adapter.info.description
  result.vendor=adapter.info.vendor
  result.architecture=adapter.info.architecture
  result.fallback=adapter.info.isFallbackAdapter
 }
 return result
}"""))
browser.close();pw.stop()
