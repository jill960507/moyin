import json,statistics,csv,math
out=[]
for g in (7,42):
 checks=json.load(open(f'check-{g}-1.json'))
 assert len(checks['rows'])==108
 print(g,'bytes',checks['bytesChecked'])
 runs=[json.load(open(f'bench-{g}-{i}.json'))['rows'] for i in range(1,6)]
 assert all(len(rows)==120 for rows in runs)
 for side in (0,16,8,32):
  rows=[r for run in runs for r in run if r['side']==side]
  r=dict(g=g,side=side)
  for k in ('stamps','indices','bin','mix','pack','total'):
   a=[row[k] for row in rows if row[k]!=None]
   for p in (50,95):
    r[k+str(p)]=round(sorted(a)[math.ceil(len(a)*p/100)-1],3) if a else None
  out.append(r)
  print(r)
with open('summary.csv','w') as f:
 w=csv.DictWriter(f,out[0],lineterminator='\n');w.writeheader();w.writerows(out)
