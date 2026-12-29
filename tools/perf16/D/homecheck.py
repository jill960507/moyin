area=dict(w=1005,h=768,cx=502.5,cy=384)
import base64
for repeat in [1,2]:
 page.goto(url(repeat)+'bench.html')
 data=page.evaluate(p.Path('homecheck.js').read_text(),area)
 for f,b in data.pop('shots').items():
  p.Path(f'images/home-{f}-{repeat}.png').write_bytes(base64.b64decode(b.split(',')[1]))
 save(f'check-home-{repeat}.json',data)
