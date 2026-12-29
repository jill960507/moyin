for v,folder in [(1,'profile'),(2,'newprofile')]:
 shutil.copytree(folder,root/str(v)/'docs/pkg',dirs_exist_ok=True)
 js=root/str(v)/'docs/js/incense-raster.js'
 js.write_text(js.read_text().replace('const rgba =','return;const rgba ='))
js=p.Path('paired.js').read_text().replace('[0,1,2].map','[1,2].map').replace('f=-3;f<30','f=-15;f<120').replace('order[(f+3+round)%6]','((f+round)%2?[0,1]:[1,0])').replace('(f<12)','(f<30||f>=80)')
for i in range(1,6):
 for g in (1,6):
  page.goto(url(1)+'bench.html')
  rows=page.evaluate(js,[g,i])
  assert len(rows)==120
  save(f'mix-{g*7}-{i}.json',rows)
