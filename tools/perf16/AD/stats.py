import json, statistics as s, math, csv, pathlib
def q(a,p):
 return sorted(a)[math.ceil(len(a)*p)-1]
rows=[]
for mode,n in [('short',30),('full',1800)]:
 for g in [7,42]:
  times=[[],[]]
  for i in range(1,6):
   files=[pathlib.Path(f'{mode}-{g}-{i}-{v}.json') for v in [0,1]]
   if not all(f.exists() for f in files):continue
   a,b=[json.loads(f.read_text()) for f in files]
   assert a['meta']==b['meta']
   for x,y in zip(a['rows'],b['rows']):
    assert x['held']==y['held'] and x['f']==y['f']
    assert x['stamps']==y['stamps']+y['transparent']+y['outside']
    assert x['bytes']==16*x['stamps'] and y['bytes']==16*y['stamps']
   for v,d in enumerate([a,b]):
    assert d['completed'] and len(d['rows'])==n
    times[v].append(d['ms'])
    r=dict(mode=mode,strands=g,run=i,version=v,ms=d['ms'])
    for key in ['prepare','submit','bytes','stamps']:
     values=[x[key] for x in d['rows']]
     r[key+'50']=q(values,.5)
     r[key+'95']=q(values,.95)
     r[key+'Mean']=s.mean(values)
    rows.append(r)
  if times[0]:
   t,u=map(s.median,times)
   print(mode,g,len(times[0]),round(t,3),round(u,3),round(t/u,3),sum(a>b for a,b in zip(*times)),[[round(x,2) for x in l] for l in times])
if rows:
 with open('results.csv','w') as f:
  w=csv.DictWriter(f,rows[0]);w.writeheader();w.writerows(rows)
