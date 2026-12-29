import pathlib,json,sys,statistics,math,csv
data=[]
for n in (7,42,62):
 f=pathlib.Path(sys.argv[1])/f'{n}-A-1-b737339.json'
 items=json.loads(f.read_text())['checks']
 assert len(items)==90
 for layer in ['smoke','ink','merged']:
  a=[item[layer] for item in items]
  for k in ['pixels','cleared','bbox',8,16,32,64]:
   values=sorted(100*(x[k] if isinstance(k,str) else x['areas'][[8,16,32,64].index(k)])/(x['w']*x['h']) for x in a)
   data.append([n,layer,k,round(statistics.median(values),2),round(values[math.ceil(len(values)*.9)-1],2)])
w=csv.writer(sys.stdout,lineterminator='\n')
w.writerow(['n','layer','region','medianPercent','p90Percent']);w.writerows(data)
