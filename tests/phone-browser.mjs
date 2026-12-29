// Getting ready on a phone held upright, alone and in a room, in every theme: the cars stay in view and everything is within reach.
// Give a folder to keep the pictures, and themes to run only those. One after the other and at low priority.
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {constants,setPriority} from 'node:os'
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {Connection} from '../src/room/connection.ts'
import {readQr} from './readQr.mjs'
import {skipTours} from './skipTours.mjs'

const shots=process.argv[2],themes=process.argv.slice(3)
setPriority(constants.priority.PRIORITY_LOW)
const server=await createServer({server:{port:0},logLevel:'error'})
await server.listen()
const url=server.resolvedUrls.local[0]
const browser=await chromium.launch(process.platform==='win32'?{args:['--enable-gpu','--use-angle=d3d11']}:{})
const extras=[]
function extra(code,name){
  const link=new Connection(code,{name,car:{model:'jeep',skill:'dash'}},undefined,{change(){},ended:code=>console.log(name,"ended",code),refused:code=>console.log(name,"refused",code),welcome(){}},url)
  extras.push(link)
  return link
}
// Returns the share of the window left for the cars.
async function tidy(page,what,least){
  await page.waitForTimeout(250)
  const {found,free}=await page.evaluate(()=>{
    const {document,innerWidth,innerHeight}=globalThis,found=[],box=e=>e.getBoundingClientRect()
    const roster=document.querySelector('.roster'),tray=document.querySelector('.tray')
    if(document.documentElement.scrollWidth>innerWidth)found.push('page scrolls sideways')
    for(const e of document.querySelectorAll('.topbar,.roster,.tray')){
      if(box(e).left<-1 || box(e).right>innerWidth+1 || box(e).bottom>innerHeight+1)found.push(`${e.className} off screen`)
      if(e.scrollWidth>e.clientWidth+1)found.push(`${e.className} scrolls sideways`)
    }
    const controls=[...document.querySelectorAll('.garage button,.garage select,.garage .seat')].filter(e=>e.checkVisibility() && !e.closest('#menuList'))
    for(const e of controls){
      const name=e.id||e.getAttribute('aria-label')||e.textContent.trim().slice(0,20),r=box(e)
      if(r.height<43.5)found.push(`${name} is ${r.height} high`)
      if(e.scrollWidth>e.clientWidth+1)found.push(`${name} cut`)
      if(r.left<0 || r.right>innerWidth)found.push(`${name} off screen`)
      for(const other of controls)if(other!==e && !e.contains(other) && !other.contains(e) && !e.closest('.actions') && !other.closest('.actions')){
        const o=box(other)
        if(Math.min(r.right,o.right)-Math.max(r.left,o.left)>1 && Math.min(r.bottom,o.bottom)-Math.max(r.top,o.top)>1)found.push(`${name} over ${other.id||other.textContent.trim().slice(0,20)}`)
      }
    }
    return {found,free:(box(tray).top-box(roster).bottom)/innerHeight}
  })
  assert.deepEqual(found,[],what)
  assert.ok(free>=least,`${what}: ${Math.round(free*100)}% left for the cars`)
}
const trayHeight=page=>page.evaluate(()=>globalThis.document.querySelector('.tray').offsetHeight)
async function run(theme){
  const context=await browser.newContext({viewport:{width:390,height:760},isMobile:true,hasTouch:true,deviceScaleFactor:2})
  const page=await context.newPage(),errors=[]
  page.setDefaultTimeout(15000)
  page.on('pageerror',error=>errors.push(error.message))
  await page.addInitScript(theme=>{
    if(!globalThis.location.host)return
    localStorage.setItem('autoCrash.theme',theme)
    localStorage.setItem('autoCrash.name','一二三四五六七八')
    // As in the browsers inside other apps.
    Object.defineProperty(globalThis.navigator,'clipboard',{value:{writeText:()=>Promise.reject(new Error('refused'))}})
  },theme)
  await skipTours(page)
  const snap=async name=>{if(shots)writeFileSync(`${shots}/phone-${theme}-${name}.jpg`,await page.screenshot({type:'jpeg',quality:85}))}
  await page.goto(url)
  await page.click('#goPlay')
  await page.waitForSelector('.cards button')
  await page.evaluate(()=>globalThis.document.fonts.ready.then(()=>true))
  await tidy(page,`${theme} alone`,.4)
  await snap('alone')
  // The list of who suits the circuit leaves room for the cars.
  await page.click('.fitOpen')
  await tidy(page,`${theme} list of cars`,.4)
  assert.ok(await page.evaluate(()=>{const box=s=>globalThis.document.querySelector(s).getBoundingClientRect();return box('.fitList').top-box('.roster').bottom>=globalThis.innerHeight*.2}),`${theme}: the cars stay in view`)
  await snap('fit')
  await page.click('.fitClose')
  const at=await page.evaluate(()=>['.brand','#friends','#menuButton'].map(s=>globalThis.document.querySelector(s).getBoundingClientRect().left))
  assert.deepEqual(at,at.toSorted((a,b)=>a-b),'title, friends, menu from left to right')

  // The numbers: the bare car first, then what the picked part changes.
  await page.click('#showStats')
  assert.match(await page.locator('.aboutGame .statsBody').innerText(),/車輛數據/)
  assert.doesNotMatch(await page.locator('.aboutGame .statsBody').innerText(),/→/)
  await page.click('.aboutGame .go')
  const height=await trayHeight(page)
  await page.locator('.cards button').nth(1).click()
  assert.equal(await trayHeight(page),height)
  await page.click('#showStats')
  assert.match(await page.locator('.aboutGame .statsBody').innerText(),/→/)
  await snap('numbers')
  await page.click('.aboutGame .go')
  await page.locator('[data-rival="2"]').click()
  await page.selectOption('.person .ability','dash')
  assert.equal(await page.inputValue('.person .driving'),'random')
  await page.selectOption('.person .driving','safe')
  await page.click('.person .go')

  assert.match(await page.locator('[data-rival="2"]').textContent(),/暴走衝鋒・保險/)
  // One button for skill and strategy, which opens both.
  await page.click('#picksOpen')
  await page.selectOption('#driving','aggressive')
  assert.ok(await page.evaluate(()=>[...globalThis.document.querySelectorAll('#picks,#picks select,#picks .go')].every(e=>{const r=e.getBoundingClientRect();return r.left>=0 && r.right<=globalThis.innerWidth && r.height>=43.5})),`${theme}: the choices fit`)
  await snap('picks')
  await page.click('#picks .go')
  assert.equal(await page.locator('#picksOpen').innerText().then(t=>t.replace(/\s+/g,' ')),'亞空間跳躍 瘋狗')

  // Three digits of laps, a narrow phone and a low one.
  await page.click('#editRace')
  await page.fill('#lapCount','100')
  await page.press('#lapCount','Tab')
  if(await page.locator('.notice[open]').count())await page.click('.notice[open] button')
  await page.click('[data-mode=chaos]')
  await page.click('#done')
  assert.equal(await page.inputValue('#driving'),'aggressive')
  await page.selectOption('#driving','safe')
  await tidy(page,`${theme} chaos alone`,.4)
  await snap('chaos-alone')
  await page.click('#editRace')
  await page.click('[data-mode=race]')
  await page.click('#done')
  assert.equal(await page.inputValue('#driving'),'safe')
  await page.setViewportSize({width:360,height:640})
  await tidy(page,`${theme} small`,.29)
  assert.ok(await page.locator('#mainAction').evaluate(e=>e.getBoundingClientRect().bottom<=globalThis.innerHeight))
  await snap('small')
  await page.setViewportSize({width:390,height:760})

  // In a room: the code takes the place of the invitation, and what it hides is one tap away.
  await page.click('#friends')
  await page.click('.friends [value=create]')
  await page.waitForSelector('.roomCode strong')
  const code=(await page.locator('.roomCode strong').innerText()).trim()
  const names=['小明','WWWWWWWWWWWW','阿玲','婷婷']
  const people=names.map(name=>extra(code,name))
  await page.waitForFunction(()=>globalThis.document.querySelectorAll('.seat[data-id]').length===5)
  const order=names.indexOf(await page.locator('.field .group').first().locator('.seat .who span:first-child').nth(1).innerText())
  people[order].send({type:'choose',slot:0})
  people[order].send({type:'ready',on:true})
  await page.waitForSelector('.roster .state.ok')
  await tidy(page,`${theme} room with a spectator`,.35)
  await snap('room')
  await page.click('.roomCode')
  assert.ok((await readQr(page))?.endsWith('/#'+code),`${theme}: the QR code opens the room`)
  await page.click('.person [value=link]')
  assert.match(await page.locator('.person input').inputValue(),new RegExp(code))
  await snap('room-code')
  await page.click('.person [value=close]')
  await page.click('#watchers')
  assert.equal(await page.locator('.person .seat').count(),1)
  await page.locator('.person .seat').click()
  assert.match(await page.locator('.person .about').innerText(),/暴走衝鋒/)
  await page.click('.person [value=close]')

  await page.click('#editRace')
  await page.click('[data-value=chaos]')
  await page.waitForSelector('.teams')
  await page.click('#done')
  for(const name of ['大雄','阿德','一二三四五六'])extra(code,name)
  await page.waitForFunction(()=>globalThis.document.querySelectorAll('.teams .seat[data-id]').length===8)
  await tidy(page,`${theme} two teams`,.35)
  await snap('teams')
  // A finger drags somebody to the other team.
  const seats=page.locator('.teams .group').nth(1).locator('.seat[data-id]'),moving=await seats.first().getAttribute('data-id')
  const [from,to]=[await seats.first().boundingBox(),await page.locator('.teams .group').first().locator('.seat[data-id]').last().boundingBox()]
  const touch=await page.context().newCDPSession(page),middle=b=>({x:b.x+b.width/2,y:b.y+b.height/2}),p=middle(from),q=middle(to)
  await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]})
  for(const part of [.3,.6,1])await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+(q.x-p.x)*part,y:p.y+(q.y-p.y)*part}]})
  await page.waitForSelector('.dropHere')
  await snap('drag')
  await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
  await page.waitForFunction(id=>globalThis.document.querySelector('.teams .group').querySelector(`[data-id="${id}"]`),moving)
  assert.equal(await page.locator('dialog[open]').count(),0)
  await page.click('.roomCode')
  await page.click('.person [value=leave]')
  await page.waitForSelector('#friends')
  assert.deepEqual(errors,[])
  await context.close()
  for(const link of extras.splice(0))link.close()
}
try{
  for(const theme of themes.length?themes:['pitwall','paddock','toybox']){
    await run(theme)
    console.log(`${theme} fits a phone`)
  }
}finally{
  for(const link of extras)link.close()
  await browser.close()
  await server.close()
}
