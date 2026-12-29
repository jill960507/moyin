import json,glob,math,csv
for kind in ['profile','paired','mix']:
 rows=[]
 for g in [7,42]:
  by={}
  for file in sorted(glob.glob(f'{kind}-{g}-*.json')):
   for f,data in enumerate(json.load(open(file))):
    for pos,r in enumerate(data if kind!='profile' else [data]):
     rows.append(dict(file=file,frame=f,pos=pos,**r))
     by.setdefault(r['v'],[]).append(r)
  for v,a in sorted(by.items()):
   def q(k,n):return round(sorted(r[k] for r in a)[math.ceil(n*len(a))-1],3)
   print(kind,g,v,len(a),{k:[q(k,.5),q(k,.95)] for k in a[0] if k!='v'})
 if rows:
  with open(kind+'.csv','w') as out:
   w=csv.DictWriter(out,rows[0]);w.writeheader();w.writerows(rows)
 if kind!='profile' and rows:
  import statistics
  for g in [7,42]:
   for metric in ['draw','total']:
    a=[]
    for file in sorted(glob.glob(f'{kind}-{g}-*.json')):
     samples=json.load(open(file))
     def percentile(v):
      return sorted(next(r[metric] for r in frame if r['v']==v) for frame in samples)[math.ceil(len(samples)*.95)-1]
     a.append(round(percentile(2)-percentile(1),3))
    if a: print(kind,g,metric,'per-round P95 change',a, 'median',statistics.median(a))
