bench=p.Path('bench.js').read_text().split('let prev=await raf()')[0]+"""
for(let i=0;i<3;i++)generate(true)
for(let {w,m} of scenes){w.free();m.free()}
scenes=create()
for(let f=0;f<1800;f++){
 const t=now(),row=generate(heldAt(f))
 rows.push({...row,prepare:now()-t,stamps:sp.data.length/4})
}
return {meta,rows,wasm:cur.memory.buffer.byteLength}
}"""
mask=bench.replace("const sp=candidate?(await import('./js/incense-raster.js')).canvasInkRaster(document.createElement('canvas').getContext('2d'),cur.memory,640):raw", """const layer=document.createElement('canvas');layer.width=640;layer.height=600
const raster=(await import('./js/incense-raster.js')).canvasInkRaster(layer.getContext('2d'),cur.memory,640)
const sp=candidate?raster:raw""").replace('sp.begin(640,600,true','sp.begin(640,600,false').replace('for(let i=0;i<3;i++)generate(true)','for(let i=0;i<3;i++){generate(true);raster.draw(sp)}').split('for(let {w,m} of scenes)')[0]+"""
for(let f=0;f<30;f++){
 const t=now(),row=generate(f<12)
 const ready=now()
 raster.draw(sp)
 const end=now()
 rows.push({...row,prepare:ready-t,draw:end-ready,total:end-t,stamps:sp.data.length/4})
}
return {meta,rows,wasm:cur.memory.buffer.byteLength}
}"""
for mode in ['cpu','mask']:
 for i in range(1,6):
  for g in [1,6]:
   order=[[0,1],[1,0]][(i-1)%2] if mode=='fence' else [[0,2,1],[1,2,0],[2,0,1],[1,0,2],[0,1,2]][i-1]
   for v in order:
    name=f'{mode}-{g*7}-{i}-{v}.json'
    if p.Path(name).exists():continue
    page.goto(url(v)+'bench.html')
    if mode=='fence':page.evaluate('window.check='+p.Path('fence.js').read_text()+';void 0')
    a=page.evaluate({'cpu':bench,'mask':mask,'fence':p.Path('bench.js').read_text()}[mode],[1,g,'check' if mode=='fence' else 'full'])
    save(name,a)
