// A race and a replay on a phone held upright, in every theme: nothing covers anything, and two fingers zoom.
// Give a folder to keep the pictures, and themes to run only those. One after the other and at low priority.
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {constants,setPriority} from 'node:os'
import {chromium} from 'playwright-core'
import sharp from 'sharp'
import {createServer} from 'vite'
import {chaosConfig} from '../src/game/chaos.ts'
import {Race,solo} from '../src/game/race.ts'
import {createRecord} from '../src/history/history.ts'
import {skipTours} from './skipTours.mjs'

const shots=process.argv[2],themes=process.argv.slice(3)
setPriority(constants.priority.PRIORITY_LOW)
const recordOf=config=>{
  const race=new Race(structuredClone(config))
  while(!race.done)race.step()
  return createRecord(config,race)
}
const records=[recordOf(solo(7,0)),recordOf(chaosConfig(5,2,{model:'standard',part:0}))]
const server=await createServer({server:{port:0},logLevel:'error'})
await server.listen()
const browser=await chromium.launch(process.platform==='win32'?{args:['--enable-gpu','--use-angle=d3d11']}:{})

// least is the share of the window left between the two bars.
async function tidy(page,what,least){
  const {found,free}=await page.evaluate(()=>{
    const {document,innerWidth,innerHeight}=globalThis,found=[],box=e=>e.getBoundingClientRect()
    const name=e=>e.id||e.getAttribute('aria-label')||e.className||e.textContent.trim().slice(0,20)
    const controls=[...document.querySelectorAll('footer button,.raceTools>button,#carStates button')].filter(e=>e.checkVisibility())
    for(const e of controls){
      const r=box(e),at=document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2)
      if(r.height<43.5 || r.width<43.5)found.push(`${name(e)} is ${r.width} × ${r.height}`)
      if(r.left<0 || r.right>innerWidth || r.bottom>innerHeight)found.push(`${name(e)} off screen`)
      if(e.scrollWidth>e.clientWidth+1)found.push(`${name(e)} cut`)
      if(!e.contains(at))found.push(`${name(e)} under ${at && name(at)}`)
    }
    for(const e of document.querySelectorAll('aside,footer,#scrub,#carStates'))if(e.scrollWidth>e.clientWidth+1)found.push(`${name(e)} spills`)
    const leave=box(document.querySelector('#abortRace'))
    for(const e of document.querySelectorAll('aside :is(.place,.who,.row small,.teamScore span,.skill span)')){
      const r=box(e)
      if(r.right>leave.left && r.left<leave.right && r.top<leave.bottom && r.bottom>leave.top)found.push(`${e.textContent} under the way out`)
    }
    const low=document.querySelector('#scrub')??document.querySelector('footer'),aside=document.querySelector('aside')
    const states=document.querySelector('#carStates')
    if(states && (box(states).bottom>box(low).top || box(states).top<box(aside).bottom))found.push('car states over a bar')
    return {found,free:(box(low).top-box(aside).bottom)/innerHeight}
  })
  assert.deepEqual(found,[],what)
  assert.ok(free>=least,`${what}: ${Math.round(free*100)}% left`)
}
async function run(theme){
  const context=await browser.newContext({viewport:{width:390,height:760},isMobile:true,hasTouch:true,deviceScaleFactor:2})
  const page=await context.newPage(),errors=[]
  page.setDefaultTimeout(15000)
  page.on('pageerror',error=>errors.push(error.message))
  await page.route('**/api/**',route=>route.fulfill({status:404}))
  await page.addInitScript(([theme,records])=>{
    localStorage.setItem('autoCrash.theme',theme)
    localStorage.setItem('auto-crash.history',records)
  },[theme,JSON.stringify(records)])
  await skipTours(page)
  const snap=async name=>{if(shots)writeFileSync(`${shots}/race-${theme}-${name}.jpg`,await page.screenshot({type:'jpeg',quality:85}))}
  await page.goto(server.resolvedUrls.local[0])
  await page.click('#goPlay')
  await page.locator('.cards button').first().click()
  await page.click('#mainAction')
  await page.click('#gridDraw button')
  await page.waitForSelector('#countdown')
  await page.waitForSelector('#countdown',{state:'detached'})
  await page.waitForTimeout(1200)
  await tidy(page,`${theme} race`,.74)
  await snap('race')
  // A tap opens every car, another closes it. The hints are chosen there.
  await page.tap('#statusHold')
  assert.equal(await page.locator('#carStates .row').count(),4)
  await page.tap('[data-hints=all]')
  assert.equal(await page.getAttribute('[data-hints=all]','aria-pressed'),'true')
  assert.equal(await page.evaluate(()=>localStorage.getItem('auto-crash.hints.all')),'1')
  await tidy(page,`${theme} car states`,.74)
  await snap('cars')
  await page.tap('#statusHold')
  assert.equal(await page.locator('#carStates').count(),0)
  await page.tap('footer [data-step="1"]')
  assert.equal(await page.textContent('footer .name'),'海浪')
  await page.tap('#abortRace')

  const replay=async index=>{
    await page.waitForSelector('.cards button')
    await page.click('#menuButton')
    await page.click('#records')
    await page.getByRole('button',{name:'重播',exact:true}).nth(index).click()
    await page.waitForSelector('#countdown')
    await page.waitForSelector('#countdown',{state:'detached'})
    await page.waitForTimeout(1500)
    await page.tap('#pauseRace')
    await page.waitForTimeout(700)
  }
  await replay(0)
  await tidy(page,`${theme} replay`,.68)
  await snap('replay')

  // Two fingers on a paused picture. Further away and back again gives the picture from before.
  const cdp=await context.newCDPSession(page)
  const touch=(type,...at)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:at.map(([x,y],id)=>({x,y,id}))})
  const clip={x:0,y:150,width:390,height:400}
  const look=async()=>{
    await page.waitForTimeout(400)
    return sharp(await page.screenshot({clip})).greyscale().resize(98,100).raw().toBuffer()
  }
  const change=(a,b)=>a.reduce((sum,v,i)=>sum+Math.abs(v-b[i]),0)/a.length
  const pinch=async(from,to)=>{
    await touch('touchStart',[195-from,380],[195+from,380])
    for(let i=1;i<=5;i++)await touch('touchMove',[195-from-(to-from)*i/5,380],[195+from+(to-from)*i/5,380])
    await touch('touchEnd')
  }
  const before=await look()
  assert.ok(change(before,await look())<1,'a paused picture stands still')
  await pinch(120,60)
  const far=await look()
  await snap('far')
  assert.ok(change(before,far)>4,`${theme}: two fingers leave the picture as it was`)
  await pinch(60,120)
  assert.ok(change(before,await look())<2,`${theme}: zooming back`)
  // One finger is lifted, and the other goes on turning the camera.
  await touch('touchStart',[100,380],[290,380])
  // A point left out of the list is a finger lifted.
  await touch('touchMove',[100,380])
  await touch('touchMove',[190,380])
  await touch('touchEnd')
  assert.ok(change(before,await look())>4,`${theme}: turning after a pinch`)
  await page.tap('footer [data-view="2"]')
  assert.ok(await page.locator('footer [data-view="2"].selected').count())
  await page.tap('#pauseRace')
  assert.equal(await page.locator('#paused').isVisible(),false)
  await page.tap('#abortRace')

  await replay(1)
  await page.tap('#statusHold')
  assert.equal(await page.locator('#carStates .row').count(),8)
  await tidy(page,`${theme} chaos`,.66)
  await snap('chaos')
  assert.deepEqual(errors,[])
  await context.close()
}
try{
  for(const theme of themes.length?themes:['pitwall','paddock','toybox']){
    await run(theme)
    console.log(`${theme} races on a phone`)
  }
}finally{
  await browser.close()
  await server.close()
}
