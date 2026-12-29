import json,statistics as s
for g in (7,42):
 d=json.load(open(f'gpu-{g}.json'))
 rows=d['rows']
 assert len(rows)==7 and all(x['different']==0 for x in rows)
 a=[r for r in rows if r['side']==16]
 assert len(a)==5
 print(g,d['gpu'],[(r['f'],r['stamps'],r['bytes'],round(r['submitAndWait'],1)) for r in a])
 print('16 median', {k:round(s.median(x[k] for x in a),2) for k in ('bin','bytes','submitAndWait')})
 print('payload ratio',sum(x['bytes'] for x in a)/(16*sum(x['stamps'] for x in a)))
