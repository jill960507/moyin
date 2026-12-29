for i in range(1,11):
 for g in (1,6):
  page.goto(url(1)+'bench.html')
  save(f'paired-{g*7}-{i}.json',page.evaluate(p.Path('paired.js').read_text(),[g,i]))
