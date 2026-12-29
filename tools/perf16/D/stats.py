import json,csv,statistics
from pathlib import Path
import numpy as np
def data(path):
 return json.loads(path.read_text())
def metrics(rows,walls,wasm):
 q=[]
 for k in ('sim','collect','expand','prepare','draw','total'):
  q+=list(np.round(np.percentile([r[k] for r in rows],[50,95]),4)) if k in rows[0] else ['','']
 sums=[sum(x.get(k,0) for x in rows) for k in ('stamps','transparent','outside')]
 return [len(rows),*q,*sums,round(sums[0]*16/len(rows),1),max(wasm) if wasm else '',round(statistics.median(walls),4) if walls else '']
with open('timing.csv','w') as file:
 w=csv.writer(file)
 w.writerow('mode group variant round frames sim50 sim95 collect50 collect95 expand50 expand95 prepare50 prepare95 draw50 draw95 total50 total95 kept transparent outside bytesPerFrame wasmBytes fenceMedianMs'.split())
 for mode in ['cpu','mask','fence']:
  for g in [7,42]:
   for v in ([0,1] if mode=='fence' else [0,2,1]):
    allrows=[];walls=[];wasm=[]
    for i in range(1,6):
     f=Path(f'{mode}-{g}-{i}-{v}.json')
     if not f.exists(): continue
     a=data(f);r=a['rows'];allrows+=r
     assert len(r)==(1800 if mode=='cpu' else 30)
     if mode=='fence':
      assert a['completed']
      walls.append(a['ms'])
     else:
      wasm.append(a['wasm'])
      if v and (b:=Path(f'{mode}-{g}-{i}-0.json')).exists():
       assert all(all(row[k]==orig[k] for k in ['stamps','transparent','outside']) for row,orig in zip(r,data(b)['rows']))
     w.writerow([mode,g,v,i,*metrics(r,walls[-1:],wasm[-1:])])
    if allrows:w.writerow([mode,g,v,'all',*metrics(allrows,walls,wasm)])
with open('pairs.csv','w') as out:
 w=csv.writer(out)
 w.writerow('group variant round frames prepare50 prepare95 draw50 draw95 total50 total95'.split())
 for g in (7,42):
  for v in (0,1,2):
   allrows=[]
   for i in range(1,11):
    rows=[x for r in data(Path(f'paired-{g}-{i}.json')) for x in r if x['v']==v]
    assert len(rows)==30
    allrows+=rows
    def quant(a):return [round(float(t),4) for k in ['prepare','draw','total'] for t in np.percentile([x[k] for x in a],[50,95])]
    w.writerow([g,v,i,len(rows),*quant(rows)])
   w.writerow([g,v,'all',len(allrows),*quant(allrows)])
