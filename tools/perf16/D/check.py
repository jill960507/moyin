import base64
p.Path('images').mkdir(exist_ok=True)
for g in [1,6]:
 for v in [1,2]:
  name=f'check-{g*7}-{v}.json'
  if p.Path(name).exists():continue
  page.goto(url(v)+'bench.html')
  page.evaluate('window.validate=true;window.check='+p.Path('check.js').read_text()+';void 0')
  data=page.evaluate(p.Path('bench.js').read_text(),[v,g,'check'])
  for f,b in data.pop('shots').items():
   p.Path(f'images/{g*7}-{f}-{v}.png').write_bytes(base64.b64decode(b.split(',')[1]))
  save(name,data)
