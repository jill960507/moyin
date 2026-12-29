import pathlib as p,json,csv
from PIL import Image
import numpy as np
def load(f):return json.loads(p.Path(f).read_text())['rows']
def events(rows):
 out=[];prev=[0]*len(rows[0]['abs'])
 for row in rows:
  if row['abs']!=prev:out.append([row['f'],row['abs']]);prev=row['abs']
 return out
def compare(a,b):
 assert len(a)==len(b)==1800
 return {k:[i for i in range(len(a)) if a[i].get(k)!=b[i].get(k)] for k in ['n','layout','xy','stamps','abs','raw','points','total']}
def delta(a,b):
 return np.max(np.abs(a.astype(int)-b.astype(int)),axis=2)
info={}
with open('simd-pixels.csv','w') as file:
 w=csv.writer(file);w.writerow(['group','frame','changedPixels','maxDelta','nonempty0','nonempty1'])
 for g in [7,42,'home']:
  a,b=[load(f'check-{g}-{v}.json') for v in [0,2]]
  info[g]=dict(diff=compare(a,b),events0=events(a),events1=events(b),end=a[-1]['abs'],points=sum(x['n'] for x in a))
  for row in a:
   if 'raw' not in row: continue
   f=row['f'];base=f'images/{g}-{f}'
   x,y=[np.asarray(Image.open(f'{base}-{i}.png').convert('RGBA')) for i in [0,2]]
   d=delta(x,y);Image.fromarray(np.minimum(d*16,255).astype('uint8')).save(base+'-simd-diff.png')
   w.writerow([g,f,np.count_nonzero(d),d.max(),np.count_nonzero(x[:,:,3]),np.count_nonzero(y[:,:,3])])
  if g==7:
   import copy
   test=copy.deepcopy(a);test[100]['xy']='control'
   assert compare(a,test)['xy']==[100]
   z=x.copy();z[1,2,3]^=1
   assert np.count_nonzero(delta(x,z))==1 and delta(x,z)[1,2]==1
p.Path('simd-correctness.json').write_text(json.dumps(info,indent=1))
