"""Pack the generated static snapshots as one offline HTML page."""
from pathlib import Path
from base64 import b64encode
import json,re,sys
root=Path(sys.argv[1])
def b64(data):return b64encode(data).decode()
pages={}
for d in root.iterdir():
    if not (d/'index.html').is_file():continue
    html=(d/'index.html').read_text().replace('<link rel="stylesheet" href="style.css">','<style>'+(d/'style.css').read_text()+'</style>')
    imports={}
    for f in [*sorted((d/'js').glob('*.js')),d/'pkg/ink_web.js']:
        if f.name=='perf.js':continue
        src=f.read_text()
        src=re.sub(r"""from ['"](?:\./|\.\./pkg/)([\w-]+\.js)['"]""",r"from 'audit/\1'",src)
        if f.name=='main.js':
            wasm=b64((d/'pkg/ink_web_bg.wasm').read_bytes())
            src=src.replace('await init();',"await init({module_or_path:Uint8Array.from(atob('"+wasm+"'),c=>c.charCodeAt(0))});")
            src=src.replace('new URLSearchParams(location.search)','new URLSearchParams(window.testOptions)')
        imports['audit/'+f.name]='data:text/javascript;base64,'+b64(src.encode())
    markup='<script>window.testOptions="__OPTIONS__"</script><script type="importmap">'+json.dumps(dict(imports=imports))+'</script><script type="module">import "audit/main.js"</script>'
    pages[d.name]=html.replace('<script type="module" src="js/main.js"></script>',markup)
script=(root/'audit.js').read_text().split('\n',1)[1]
script=script.replace("frame.src=job.ref+'/index.html?'+new URLSearchParams(job);","frame.srcdoc=pages[job.ref].replace('__OPTIONS__',new URLSearchParams(job).toString());")
js='const pages='+json.dumps(pages,ensure_ascii=False).replace('</','<\\/')+';\n'+(root/'summary.js').read_text()+script
html=(root/'audit.html').read_text().replace('<script type="module" src="audit.js"></script>','<script type="module">'+js+'</script>')
Path(sys.argv[2]).write_text(html)
