import {chromium} from 'playwright-core'
import fs from 'node:fs'
const tag=process.argv[2]||'after'
const b=await chromium.launch({executablePath:process.env.LOCALAPPDATA+'/ms-playwright/chromium-1243/chrome-win64/chrome.exe',args:['--enable-unsafe-swiftshader']})
try{
const p=await b.newPage({viewport:{width:960,height:540}})
p.on('pageerror',console.error)
p.on('console',m=>{if(['error','warning'].includes(m.type()))console.log(m.text().slice(0,120))})
await p.route('**/scene.ts*',async r=>{
 const res=await r.fetch()
 await r.fulfill({response:res,body:(await res.text())+'\nwindow.bench={renderer,scene,camera};'})
})
await p.route('**/main.ts*',r=>r.fulfill({contentType:'text/javascript',body:`
import {render} from '/src/rendering/scene.ts'
import {Race,solo} from '/src/game/race.ts'
document.body.style.margin=0
const cfg=solo(42,1);cfg.cars[2].model='duck'
const race=new Race(cfg)
window.show=(d,mode=1)=>{race.cars.forEach(c=>c.d=d);render(race,mode,0,1,1,true,{yaw:0,pitch:0},d===0?3:0)}
window.show(0)
window.pits=()=>{const {camera,scene,renderer}=window.bench;camera.position.set(2,6,-44);camera.lookAt(20,2,-17);camera.fov=53;camera.updateProjectionMatrix();renderer.render(scene,camera)};window.access=()=>{const {camera,scene,renderer}=window.bench;camera.position.set(-24,72,0);camera.lookAt(12,0,0);camera.fov=52;camera.updateProjectionMatrix();renderer.render(scene,camera)};window.ready=performance.now()
`}))
await p.goto('http://localhost:5173/')
await p.waitForFunction(()=>window.ready,null,{timeout:12000})
const stats=await p.evaluate(async()=>{
 const t=performance.now()
 for(let i=0;i<20;i++){await new Promise(requestAnimationFrame);show(60)}
 return {load:ready,fps:20000/(performance.now()-t),...bench.renderer.info.render}
})
console.log(stats)
fs.writeFileSync('forest-review/'+tag+'-stats.json',JSON.stringify(stats))
for(const [name,d,mode] of [['grid',0,1],['straight',36,1],['bend',166,1],['overview',0,2],['finish',463,1]]){
 await p.evaluate(([d,m])=>window.show(d,m),[d,mode])
 await p.screenshot({path:'forest-review/'+tag+'-'+name+'.jpg',quality:90})
}
await p.evaluate(()=>window.pits());await p.screenshot({path:'forest-review/'+tag+'-pits.jpg',quality:90})
await p.evaluate(()=>window.access());await p.screenshot({path:'forest-review/'+tag+'-access.jpg',quality:90})
}finally{await b.close()}