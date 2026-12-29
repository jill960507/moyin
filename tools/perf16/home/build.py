"""Build isolated, immutable test pages. No product source is modified."""
import io, pathlib, tarfile, subprocess, shutil, sys, re
P=pathlib.Path
repo=P(subprocess.check_output(['git','rev-parse','--show-toplevel'],text=True).strip())
root=P(sys.argv[1]).resolve()
root.mkdir(parents=True,exist_ok=True)
refs=['6f696c7','73de22b','5b0b38e','36b19e9','b737339']
def change(src,a,b):
    if src.count(a)!=1: raise ValueError(a)
    return src.replace(a,b)
for ref in refs:
    d=root/ref
    d.mkdir(exist_ok=True)
    data=subprocess.check_output(['git','archive',ref,'docs/index.html','docs/style.css','docs/js','docs/pkg/ink_web.js','docs/pkg/ink_web_bg.wasm'],cwd=repo)
    with tarfile.open(fileobj=io.BytesIO(data)) as t:
        for item in t:
            if item.isfile():
                dest=d/item.name.removeprefix('docs/')
                dest.parent.mkdir(exist_ok=True)
                dest.write_bytes(t.extractfile(item).read())
    index=d/'index.html'
    index.write_text(re.sub('<link [^>]*https://[^>]*>', '',index.read_text()))
    src=(d/'js/main.js').read_text()
    src=src[:src.index('  let paperTimer')]
    src=change(src,'crypto.getRandomValues(new Uint32Array(1))[0]','82')
    src=src.replace('async function start(){','export async function start(){')
    src=src.replace('ageScroll(scrollEl);','''let rng=82;
Math.random=()=>((rng=Math.imul(1664525,rng)+1013904223>>>0)/4294967296);
ageScroll(scrollEl);''')
    (d/'js/main.js').write_text(src+P('replay.js').read_text())
    display=d/'js/incense-display.js'
    code=display.read_text()
    code=change(code,'    world.collectIncense();','    if (window.mode==="C") return;\n    world.collectIncense();')
    code=change(code,'    if (!layer.hidden){','    if(window.mode==="B"){layer.hidden=true;return;}\n    if (!layer.hidden){')
    code=change(code,'if (world.strandsLen()){','if (window.mode!=="T" && world.strandsLen()){')
    display.write_text(code)
for f in ['audit.html','audit.js','summary.js']:
    if P(f).exists():shutil.copy(f,root/f)
