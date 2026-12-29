"""Optional foreground trace on a host with headed Chromium. Local, disposable origin.
No product writes. This is not a GPU-completion or physical presentation timer.
"""
import argparse,json,threading,http.server,functools,pathlib,subprocess,tempfile,tarfile,io
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser()
p.add_argument('--repo',required=True)
p.add_argument('--chrome',required=True)
p.add_argument('--out',required=True)
p.add_argument('--width',type=int,default=1366)
p.add_argument('--height',type=int,default=768)
p.add_argument('--dpr',type=float,default=1)
p.add_argument('--n',type=int,choices=[5,7,14,28,42,62],default=42)
args=p.parse_args()
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
 data=subprocess.check_output(['git','-C',args.repo,'archive','b737339','docs'])
 with tarfile.open(fileobj=io.BytesIO(data)) as t:t.extractall(tmp,filter='data')
 root=pathlib.Path(tmp)/'docs'
 server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory=root))
 threading.Thread(target=server.serve_forever,daemon=True).start()
 origin=f'http://127.0.0.1:{server.server_port}'
 browser=pw.chromium.launch(executable_path=args.chrome,headless=False)
 page=browser.new_page(viewport=dict(width=args.width,height=args.height),device_scale_factor=args.dpr)
 def route(r):
  url=r.request.url
  if not url.startswith(origin+'/') or r.request.method!='GET':return r.abort()
  if url!=origin+'/js/main.js':return r.continue_()
  source=(root/'js/main.js').read_text(encoding='utf-8')
  def change(old,new):
   nonlocal source
   assert source.count(old)==1,old
   source=source.replace(old,new)
  change('crypto.getRandomValues(new Uint32Array(1))[0]','82')
  change('setupPace(world);','''setupPace(world);
    world.setSpawnInterval(.5);
    for(let i=0;i<5000 && world.thoughts()<Math.min(42,window.N);i++) world.step(STEP);
    world.setSpawnInterval(10);
    for(let i=0;i<65;i++) world.step(STEP);
    if(window.N===62){
      for(let i=0;i<10;i++) world.releaseTodoFromRight((i+1)*area.h/11);
      for(let i=0;i<10;i++)world.step(STEP);
    }
    if(world.total()!==window.N) throw Error('invalid start');''')
  change('if (!resting) quality.observe(interval);','if(resting || document.hidden) throw Error("invalid foreground");')
  change('const interval =','const begin=performance.now(); const interval =')
  change('statusAcc += dt;', '''window.auditRows.push([now,interval,performance.now()-begin,world.time(),world.total(),world.absorbed(),holding,quality.scale,document.querySelector('#incense').width,document.querySelector('#incense').height]);
    statusAcc += dt;''')
  r.fulfill(status=200,content_type='text/javascript',body=source)
 page.route('**/*',route)
 page.add_init_script(f'window.N={args.n};window.auditRows=[];window.invalid=false;document.addEventListener("visibilitychange",()=>window.invalid=true)')
 page.goto(origin+'/index.html')
 page.wait_for_function('window.auditRows.length>1')
 page.mouse.move(95,120)
 for ms,action in [(5000,'down'),(1000,'up'),(6000,'down'),(1000,'up'),(3000,'down'),(6000,'up'),(8000,None)]:
  page.wait_for_timeout(ms)
  if action:getattr(page.mouse,action)()
 result=page.evaluate('''()=>({frames:window.auditRows,invalid:window.invalid||document.hidden,ua:navigator.userAgent,dpr:devicePixelRatio,viewport:[innerWidth,innerHeight]})''')
 assert not result['invalid'] and all(row[7]==1 for row in result['frames'])
 result['n']=args.n
 result['keys']='raf interval cpuBeforeStatus simTime live absorbed holding quality w h'.split()
 with open(args.out,'x') as f:json.dump(result,f)
 browser.close();server.shutdown()
