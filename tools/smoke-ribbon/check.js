// 自查測試頁：node check.js <頁面資料夾> <phone|laptop> <寬> <高> [run]
// 加上 run 會跑完整的測速，截圖存在頁面資料夾。需要 Playwright。
const {chromium}=require('playwright'),path=require('path');
const [,,page,name,w,h,run]=process.argv,dir=path.resolve(page);(async()=>{
 const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
 const p=await b.newPage({viewport:{width:+w,height:+h},deviceScaleFactor:name=='phone'?2:1,hasTouch:name=='phone'});
 p.on('pageerror',e=>console.log(name,'ERR',e.message));p.on('console',m=>m.type()=='error'&&console.log(name,m.text()));
 await p.goto(`file://${dir}/index.html`);await p.waitForTimeout(3500);
 await p.screenshot({path:`${dir}/${name}.png`});
 console.log(name,await p.textContent('#fps'),'overflow',await p.evaluate('document.documentElement.scrollWidth-innerWidth'));
 if(!run){await p.click('#n42');await p.click('#mEco');const s=await p.locator('#stage').boundingBox();await p.mouse.move(s.x+60,s.y+60);await p.mouse.down();await p.waitForTimeout(1500);await p.locator('#stage').screenshot({path:`${dir}/${name}-hold.png`});await p.mouse.up();await p.click('#mHalf');await p.waitForTimeout(1500);await p.locator('#stage').screenshot({path:`${dir}/${name}-half.png`});}
 else{const t=Date.now();await p.click('#run');await p.waitForSelector('#result:not([hidden])',{timeout:100000});console.log(name,'sec',(Date.now()-t)/1000,await p.textContent('#verdict'),'\n'+await p.textContent('#text'));await p.waitForTimeout(700);await p.screenshot({path:`${dir}/${name}-result.png`});}
 await b.close();})().catch(e=>{console.log(name,e.message);process.exit(1)});
