import csv, statistics as st, sys,json,pathlib
def read(name):
 with open(name+'.csv') as f:return [{k:float(v) for k,v in x.items()} for x in csv.DictReader(f)]
def groups(name,keys,cols,fn=st.median):
 data=read(name);print(name,keys,cols)
 for key in sorted(set(tuple(int(d[k]) if d[k].isdigit() else float(d[k]) if '.' in d[k] else d[k] for k in keys.split()) for d in csv.DictReader(open(name+'.csv')))):
  rows=[d for d in data if tuple(d[k] for k in keys.split())==key]
  print(key,*[round(fn([d[k] for d in rows]),5) for k in cols.split()])
if len(sys.argv)>1:
 for d in read('prior'):
  n,j,v=[int(d[k]) for k in ('n','j','v')]
  def get(i):return json.loads((pathlib.Path(sys.argv[1])/f'full-{n}-{j}-{i}.json').read_text())
  a,b=get(0),get(1)
  assert a['completed'] and b['completed'] and len(a['rows'])==len(b['rows'])==1800
  for f,(x,y) in enumerate(zip(a['rows'],b['rows'])):
   assert f==x['f']==y['f'] and x['held']==y['held']==(300<=f<360 or 720<=f<780 or 960<=f<1320)
   assert x['stamps']==y['stamps']+y['outside']+y['transparent']
   assert all(z['bytes']==16*z['stamps'] for z in [x,y])
  obj=[a,b][v]
  assert abs(obj['total']/1800-d['ms'])<1e-6
  for k in ('prepare','submit','bytes'):assert abs(st.mean(r[k] for r in obj['rows'])-d[k])<1e-6
groups('prior','n v','ms prepare submit bytes noStamps')
groups('home','n','full off stepOnly frozen generate fixed render empty copy put raw kept')
groups('sweep','d scale centers','render empty')
groups('cpu','mode','ms')
gl=list(csv.DictReader(open('gl.csv')))
for mode in sorted(set(d['mode'] for d in gl)):
 print(mode,*[st.median(float(d[k]) for d in gl if d['mode']==mode) for k in ['submit','wait','total']])
for name in ['serial','direct']:
 for n in [7,42]:
  rows=[d for d in read(name) if d['n']==n and d.get('on',1)]
  t=st.mean(d['total'] for d in rows)
  print(name,n,t,[(k,round(m,4),round(t/(t-m),4)) for k in ('step generate render copy put heart compose' if name=='serial' else 'step display heart compose').split() if (m:=st.mean(d[k] for d in rows))])
  if name=='direct':
   off=st.mean(d['total'] for d in read(name) if d['n']==n and not d['on'])
   print('off, cap',off,t/off)
   for target in (2,5,10):print(target,t/target,(t-off)/(t/target-off) if t/target>off else 'blocked')
   for factors in [[1,1,1,1],[1,1.3,1,1],[1,2,1,1],[1,3,1,1],[1,5,1,1],[1,10,1,1],[1,2,1,2],[1,5,1,3],[1,10,1,5],[2,5,2,5],[4,10,3,10],[8,20,5,15]]:
    print(factors,round(t/sum(st.mean(d[k] for d in rows)/s for k,s in zip(['step','display','heart','compose'],factors)),3))
for name in ['pair','long']:
 for n in (7,42):
  data=[d for d in read(name) if d['n']==n]
  if len(data)<10:continue
  for v in (0,1):
   rows=[d for d in data if d['v']==v and d.get('j',1)]
   vals=[sum(d['total'] for d in rows if d.get('j',d.get('round'))==j)/sum(d.get('count',1) for d in rows if d.get('j',d.get('round'))==j) for j in range(1,6)]
   print(name,n,v,vals,st.median(vals))
