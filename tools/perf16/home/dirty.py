"""Build a separate pixel-readback fixture and reuse machine.py's runner."""
import pathlib,sys,subprocess
P=pathlib.Path
root=P(sys.argv[1])
if root.exists():raise FileExistsError(root)
subprocess.run([sys.executable,'build.py',str(root)],check=True)
def edit(src,a,b):
 if src.count(a)!=1:raise ValueError(a)
 return src.replace(a,b)
f=root/'b737339/js/main.js'
s=f.read_text()
s=edit(s,"  const start=now();",P('dirty.js').read_text()+"\n  let previous=null;\n  const start=now();")
s=edit(s,"const flat=check?","const flat=sampled?")
s=edit(s,"    if(check){\n      if(read){","    {\n      {")
s=edit(s,"        const hash=digest;", """        const merged=flat.getImageData(0,0,composite.width,composite.height).data;
        const ink=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        if(keep){
          if(previous?.f!==f-1)throw Error('non-adjacent');
          checks.push({f,smoke:changes(rgba,previous.rgba,layer.width,layer.height),
            ink:changes(ink,previous.ink,canvas.width,canvas.height),
            merged:changes(merged,previous.merged,composite.width,composite.height)});
        }
        previous={f,rgba,merged,ink};""")
s=edit(s,"        checks.push([f,await hash(rgba),await hash(flat.getImageData(0,0,composite.width,composite.height).data)]);","")
f.write_text(s)
# Reuse the test page setup on a separate display, always outside measured runs.
subprocess.run([sys.executable,'-u','machine.py',str(root),sys.argv[2],'dirty'],check=True)
