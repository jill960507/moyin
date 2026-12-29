# Direct 42 cost split. Nested fractions from serial used only to set sensitivity weights.
import csv,statistics as s
def means(file,keys):
 rows=[r for r in csv.DictReader(open(file+'.csv')) if r['n']=='42' and r.get('on','1')=='1']
 return [s.mean(float(r[k]) for r in rows) for k in keys.split()]
p,d,h,c=means('direct','step display heart compose')
gen,render,copy,put=means('serial','generate render copy put')
scale=d/(gen+render+copy+put)
g,r,m=[scale*x for x in (gen,render,copy+put)]
t=p+d+h+c
print('P G R M H C',p,g,r,m,h,c)
# P G R M H C speed divisors and added overhead in ms. Zero means ideal elimination.
cases={
'base':[(1,1,1,1,1,1,0)]*3,
'spans':[(1,1,.8,1,1,1,.2),(1,1,1.3,1,1,1,.1),(1,1,2,1,1,1,.05)],
'bands':[(1,1,1,1,1,1,1),(1,1,2,1,1,1,.5),(1,1,4,1,1,1,.25)],
'compute':[(1,1,1,1,1,1,3),(1,1,4,3,1,1.5,1),(1,1,12,8,1,3,.4)],
'optical':[(1,1,1,1,1,1,1),(1,1,3,3,1,1.5,.6),(1,1,8,6,1,3,.25)],
'curve':[(1,1,.7,1,1,1,1),(1,2,3,3,1,1.5,.7),(1,4,8,6,1,3,.3)],
'joint':[(1,1,1,1,1,1,2),(1,2,4,4,2,3,1),(2,5,10,10,4,8,.4)]}
for name,rows in cases.items():
 costs=[p,g,r,m,h,c]
 cap=sum(x for i,x in enumerate(costs) if all(a[i]==1 for a in rows))
 print(name,*[round(t/(sum(x/y for x,y in zip(costs,a))+a[-1]),3) for a in rows],round(t/cap,3) if cap else 'no fixed floor')
