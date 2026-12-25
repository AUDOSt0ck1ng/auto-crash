// Screenshots of the chase view's speed blur for docs/images/speed-blur: run `node tools/speed-blur-shots.mjs`
// after `npm run build`. It also checks that the blur leaves the centre's colours alone and that
// players who asked for less motion see exactly the unblurred picture.
import {mkdir} from 'node:fs/promises'
import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {skipTours} from '../tests/skipTours.mjs'
import {Race,solo} from '../src/game/race.ts'
import {chaosConfig} from '../src/game/chaos.ts'
import {createRecord} from '../src/history/history.ts'

const out='docs/images/speed-blur'
await mkdir(out,{recursive:true})
const dashed=solo(1,0,4,3)
Object.assign(dashed.cars[0],{model:'standard',skill:'dash'})
const crash=chaosConfig(5,3,{model:'standard',part:0})
const record=config=>{const run=new Race(structuredClone(config));while(!run.done)run.step();return createRecord(config,run)}
const server=await preview({configFile:false,preview:{host:'127.0.0.1',port:0}})
const browser=await chromium.launch(process.platform==='win32'?{args:['--enable-gpu','--use-angle=d3d11']}:{})
// Replays the race paused at the given second, in the chase view, and returns a PNG.
async function frame(config,seconds,{blur=true,reducedMotion='no-preference'}={}){
  const page=await browser.newPage({viewport:{width:1280,height:720},reducedMotion})
  await skipTours(page)
  await page.addInitScript(([rec,blur])=>{
    if(!globalThis.location.host)return
    localStorage.setItem('auto-crash.history',JSON.stringify([rec]))
    localStorage.setItem('autoCrash.speedBlur',blur?'on':'off')
  },[record(config),blur])
  page.on('pageerror',e=>console.error(e.message))
  await page.goto(server.resolvedUrls.local[0],{waitUntil:'networkidle'})
  await page.click('#goAlone')
  await page.click('#menuButton')
  await page.click('#records')
  await page.getByRole('button',{name:'重播',exact:true}).click()
  await page.waitForSelector('#scrub input')
  await page.waitForTimeout(3500)
  await page.keyboard.press('Space')
  await page.locator('#scrub input').evaluate((range,t)=>{
    range.value=String(t)
    range.dispatchEvent(new Event('input',{bubbles:true}))
    range.dispatchEvent(new Event('change',{bubbles:true}))
  },seconds)
  await page.waitForTimeout(800)
  await page.mouse.move(640,360)
  const png=await page.screenshot()
  await page.close()
  return png
}
async function save(png,name){
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  await page.setContent(`<img src="data:image/png;base64,${png.toString('base64')}" style="display:block">`)
  await page.screenshot({path:`${out}/${name}.jpg`,type:'jpeg',quality:82})
  await page.close()
  console.log('saved',name)
}
// Mean colour difference (0..255) between two PNGs inside a centred box, `share` of each side.
async function differ(a,b,share){
  const page=await browser.newPage()
  const result=await page.evaluate(async([a,b,share])=>{
    const read=async src=>{
      const img=new globalThis.Image()
      img.src=src
      await img.decode()
      const c=new globalThis.OffscreenCanvas(img.width,img.height),ctx=c.getContext('2d')
      ctx.drawImage(img,0,0)
      const w=img.width*share,h=img.height*share
      return ctx.getImageData((img.width-w)/2,(img.height-h)/2,w,h).data
    }
    const [p,q]=await Promise.all([read(a),read(b)])
    let sum=0,n=0
    for(let i=0;i<p.length;i+=4)for(let k=0;k<3;k++){sum+=Math.abs(p[i+k]-q[i+k]);n++}
    return sum/n
  },[a,b].map(x=>'data:image/png;base64,'+x.toString('base64')).concat(share))
  await page.close()
  return result
}
try{
  const cruise=await frame(dashed,10.6),off=await frame(dashed,10.6,{blur:false})
  await save(cruise,'a-fast-cruise')
  const dash=await frame(dashed,17.3)
  await save(dash,'b-dash')
  await save(await frame(crash,6.5),'c-crash-air')
  await save(off,'d-fast-cruise-off')
  console.log('centre difference, blur off vs off (baseline):',(await differ(off,await frame(dashed,10.6,{blur:false}),.25)).toFixed(2))
  console.log('centre difference, blur on vs off:',(await differ(cruise,off,.25)).toFixed(2))
  console.log('edge+centre difference, blur on vs off:',(await differ(cruise,off,1)).toFixed(2))
  // The sharp centre narrows in a dash, so this one is expected to be above zero.
  console.log('dash centre difference, blur on vs off:',(await differ(dash,await frame(dashed,17.3,{blur:false}),.25)).toFixed(2))
  const gentle=await frame(dashed,10.6,{reducedMotion:'reduce'}),gentleOff=await frame(dashed,10.6,{blur:false,reducedMotion:'reduce'})
  console.log('reduced motion, blur on vs off:',(await differ(gentle,gentleOff,1)).toFixed(2))
}finally{await browser.close();server.httpServer.close()}
