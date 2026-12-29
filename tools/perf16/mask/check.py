js=p.Path('paired.js').read_text().replace('([g,round])','([g,scale])').replace('c.width=640;c.height=600','c.width=640*scale;c.height=600*scale').replace('mask.begin(640,600)','mask.begin(c.width,c.height)')
js=js[:js.index('   return {v,prepare')]+"""   return {count:mask.data.length/4,bytes:c.getContext('2d').getImageData(0,0,c.width,c.height).data}
  }
 }))
 let bytes=0
 for(let f=-3;f<30;f++){
  const [c,d,n]=versions.map(fn=>fn(f<12))
  if(c.count!==n.count || d.count!==n.count)throw Error('stamp count')
  for(let i=0;i<n.bytes.length;i++)if(c.bytes[i]!==n.bytes[i]||d.bytes[i]!==n.bytes[i])throw Error([g,scale,f,i])
  bytes+=n.bytes.length
 }
 return {scale,g,frames:33,bytes,differentBytes:0}
}"""
results=[]
for g in [1,6]:
 for scale in [.5,.75,1]:
  page.goto(url(1)+'bench.html')
  results.append(page.evaluate(js,[g,scale]))
save('canvas.json',results)
