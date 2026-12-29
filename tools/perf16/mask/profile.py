for i in range(1,6):
 for g in (1,6):
  page.goto(url(1)+'bench.html')
  save(f'profile-{g*7}-{i}.json',page.evaluate(p.Path('profile.js').read_text(),[g,i]))
