for full in [False,True]:
 for i in range(1,6):
  for g in [1,6]:
   for v in ([0,1] if i%2 else [1,0]):
    name=f'{"full" if full else "short"}-{g*7}-{i}-{v}.json'
    if p.Path(name).exists():continue
    page.goto(url(v)+'bench.html')
    page.evaluate('window.check='+p.Path('fence.js').read_text()+';void 0')
    page.evaluate('f=>window.full=f',full)
    data=page.evaluate(p.Path('bench.js').read_text(),[v,g,'check'])
    assert data['completed'] and len(data['rows'])==(1800 if full else 30)
    assert sum(r['held'] for r in data['rows'])==(480 if full else 12)
    save(name,data)
