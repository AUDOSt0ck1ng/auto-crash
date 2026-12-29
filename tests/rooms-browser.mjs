// Several browsers play in one room together: the start screen, joining, getting ready, a race, coming back and leaving,
// in every theme, wide and upright. The room server runs in Cloudflare's simulator on this computer.
// Give a folder to keep a picture of every step, and themes or theme-size pairs (toybox, toybox-tall) to run only those.
// ROOMS_URL=https://…/ plays on a deployed game instead of one started here.
// One combination after the other and at low priority, so the computer stays free for other work.
import {readQr} from './readQr.mjs'
import {skipTours} from './skipTours.mjs'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {constants,setPriority} from 'node:os'
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {Connection} from '../src/room/connection.ts'
import {animal} from './animalFixture.mjs'

const shots=process.argv[2]
setPriority(constants.priority.PRIORITY_LOW)
const wide={width:1280,height:800},tall={width:1080,height:1920}
const cases=[
  {theme:'pitwall',size:wide,run:racing},{theme:'pitwall',size:tall,run:chaos},
  {theme:'paddock',size:wide,run:chaos},{theme:'paddock',size:tall,run:racing},
  {theme:'toybox',size:wide,run:racing},{theme:'toybox',size:tall,run:chaos}
]
const server=process.env.ROOMS_URL?undefined:await createServer({server:{port:0},logLevel:'error'})
await server?.listen()
const url=process.env.ROOMS_URL??server.resolvedUrls.local[0]
const browser=await chromium.launch(process.platform==='win32'?{args:['--enable-gpu','--use-angle=d3d11']}:{})

const everybody=[]
// A browser of its own, so nobody shares names or tokens.
async function person(name,{theme,size}){
  const context=await browser.newContext({viewport:size,permissions:['clipboard-read','clipboard-write']}),page=await context.newPage()
  page.setDefaultTimeout(20000)
  const errors=[]
  page.on('pageerror',error=>errors.push(`${name}: ${error.message}`))
  await page.addInitScript(([theme,name])=>{
    // Blank pages in between have no storage.
    if(!globalThis.location.host)return
    localStorage.setItem('autoCrash.theme',theme)
    if(name && !localStorage.getItem('autoCrash.name'))localStorage.setItem('autoCrash.name',name)
  },[theme,name])
  await skipTours(page)
  everybody.push(page)
  return Object.assign(page,{errors,who:name})
}
const snap=async(page,name)=>{if(shots)writeFileSync(`${shots}/${name}.jpg`,await page.screenshot({type:'jpeg',quality:85}))}
// Gives a player an animal of their own as the driver of the first car, as if imported in the hangar.
async function adopt(page,card){
  await page.goto(url)
  await page.waitForSelector('#goPlay')
  await page.evaluate(card=>new Promise((resolve,reject)=>{
    localStorage.setItem('auto-crash.rider.starter-standard',`pet:${card.id}@${card.revision}`)
    localStorage.setItem('auto-crash.crew.starter-standard',JSON.stringify({seat:{position:[0,1.5,0],scale:1,pose:'seated'}}))
    const open=globalThis.indexedDB.open('auto-crash-animals')
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const tx=open.result.transaction('animals','readwrite')
      tx.objectStore('animals').put({key:`pet:${card.id}@${card.revision}`,card})
      tx.oncomplete=()=>{open.result.close();resolve()}
    }
  }),card)
  // The invitation is opened afresh, or only the part after # would change.
  await page.goto('about:blank')
}
const collected=page=>page.evaluate(()=>new Promise(resolve=>{
  const open=globalThis.indexedDB.open('auto-crash-animals')
  open.onsuccess=()=>{
    const count=open.result.transaction('animals').objectStore('animals').count()
    count.onsuccess=()=>{open.result.close();resolve(count.result)}
  }
}))
// Nothing sticks out of the window or its box, overlaps its neighbours or hides behind them.
async function tidy(page,what){
  const problems=await page.evaluate(()=>{
    const {document,innerWidth,innerHeight,getComputedStyle}=globalThis,found=[]
    const box=e=>e.getBoundingClientRect(),shown=e=>e.checkVisibility() && box(e).width>0
    const parts=['.topbar','.roster','.tray','dialog[open]','.startPanel'].flatMap(s=>[...document.querySelectorAll(s)]).filter(shown)
    for(const part of parts){
      const r=box(part)
      if(r.left<-1||r.top<-1||r.right>innerWidth+9||r.bottom>innerHeight+9)found.push(`${part.className||part.tagName} off screen`)
      if(part.scrollWidth>part.clientWidth+1 && getComputedStyle(part).overflowX!=='visible')found.push(`${part.className} scrolls sideways`)
    }
    const [bar,roster,tray]=['.topbar','.roster','.tray'].map(s=>document.querySelector(s))
    if(roster && shown(roster)){
      if(box(roster).top<box(bar).bottom-1)found.push('roster under the top bar')
      if(box(roster).bottom>box(tray).top)found.push('roster reaches the tray')
      for(const seat of roster.querySelectorAll('.seat'))if(box(seat).bottom>box(roster).bottom+7)found.push(`seat cut off: ${seat.textContent}`)
    }
    for(const e of document.querySelectorAll('main button,main .seat,main .raceInfo,main .go span')){
      if(!shown(e) || e.closest('#menuList') || e.closest('#paintEditor'))continue
      if(e.scrollWidth>e.clientWidth+2 && getComputedStyle(e).display!=='inline')found.push(`text cut or spilling: ${e.textContent.trim().slice(0,40)}`)
      if(e.scrollHeight>e.clientHeight+6 && getComputedStyle(e).display!=='inline')found.push(`too tall inside: ${e.textContent.trim().slice(0,40)}`)
    }
    for(const seat of document.querySelectorAll('.seat')){
      const name=seat.querySelector('.who span')
      if(name.scrollWidth>name.clientWidth+1 && name.clientWidth<48)found.push(`name squeezed: ${seat.textContent}`)
      if(name.children.length)found.push('markup in a name')
    }
    return found
  })
  assert.deepEqual(problems,[],what)
}
const text=(page,selector)=>page.locator(selector).innerText()
const action=page=>page.locator('#mainAction')
const says=(page,pattern)=>page.waitForFunction(([source])=>new RegExp(source).test(globalThis.document.querySelector('#mainAction')?.textContent??''),[pattern.source])
const seated=(page,count)=>page.waitForFunction(count=>globalThis.document.querySelectorAll('.seat[data-id]').length===count,count)
async function create(page){
  await page.goto(url)
  await page.click('#goPlay')
  await page.click('#friends')
  await page.click('.friends [value=create]')
  await page.waitForSelector('.roomCode strong')
  return (await text(page,'.roomCode strong')).trim()
}
async function follow(page,code){
  await page.goto(`${url}#${code}`)
  await page.waitForSelector('.roster .seat.me')
}
async function ready(page){
  await page.locator('.cards button').first().click()
  await says(page,/我準備好了/)
  await action(page).click()
  await says(page,/取消準備/)
}
// Presses start and waits until the race is on everybody's screen.
async function race(host,all,name){
  await says(host,/開始比賽/)
  await action(host).click()
  await Promise.all(all.map(p=>p.waitForSelector('#gridDraw .receiving:not([hidden])')))
  await host.waitForTimeout(800)
  await tidy(host,`${name} draw`)
  await snap(host,`${name}-5-draw`)
  await Promise.all(all.map(p=>p.waitForSelector('#abortRace')))
}
const standing=page=>page.locator('.results .row .who').allTextContents()
const plain=rows=>rows.map(r=>r.replace(/\((你|電腦)\)$/,''))

async function racing(look,name){
  const host=await person('阿德',look),guest=await person('',look),third=await person('<b>阿凱</b>',look),all=[host,guest,third]
  await host.goto(url)
  await host.waitForSelector('#goPlay')
  await tidy(host,`${name} start`)
  await snap(host,`${name}-1-start`)
  // From the garage, with the mode and laps chosen there.
  await host.click('#goPlay')
  await host.click('#editRace')
  await host.fill('#lapCount','1')
  await host.click('#done')
  await tidy(host,`${name} garage`)
  await host.click('#friends')
  await tidy(host,`${name} friends`)
  await snap(host,`${name}-2-friends`)
  await host.click('.friends [value=create]')
  await host.waitForSelector('.roomCode strong')
  const code=(await text(host,'.roomCode strong')).trim()
  await host.waitForFunction(()=>/1 圈/.test(globalThis.document.querySelector('.raceInfo').textContent))
  await host.click('.roomCode')
  await host.waitForFunction(()=>/已複製/.test(globalThis.document.querySelector('.roomCode').textContent))
  await host.click('#menuButton')
  assert.deepEqual(await host.evaluate(()=>{
    const list=globalThis.document.querySelector('#menuList'),outer=list.getBoundingClientRect()
    return [...list.querySelectorAll('button')].filter(b=>{
      const {left,right}=b.getBoundingClientRect()
      return left<outer.left || right>outer.right || b.scrollWidth>b.clientWidth
    }).map(b=>b.textContent)
  }),[],'the menu holds its buttons')
  await host.click('#menuButton')
  await host.click('#invite')
  await host.waitForFunction(()=>/已複製/.test(globalThis.document.querySelector('#invite').textContent))
  assert.equal(await host.evaluate(()=>navigator.clipboard.readText()),`${url.replace('//localhost','//friend.localhost')}#${code}`)
  // The same link to scan.
  await host.click('#roomQr')
  assert.equal(await readQr(host),`${url.replace('//localhost','//friend.localhost')}#${code}`)
  await tidy(host,`${name} QR code`)
  await snap(host,`${name}-2-qr`)
  await host.click('.person [value=close]')

  // The guest drives with an animal nobody else has. It is the only one in the room, so only its model asks for the palette.
  await adopt(guest,await animal())
  const palette=host.waitForRequest(request=>request.url().endsWith('/pets/Textures/colormap.png'))
  palette.catch(()=>{})
  const builtIn=[]
  host.on('request',request=>{if(request.url().endsWith('.glb') && request.url().includes('/pets/'))builtIn.push(request.url())})

  // Without a name yet the invitation asks for one.
  await guest.goto(`${url}#${code}`)
  await guest.click('.friends [value=join]')
  assert.match(await text(guest,'.problem'),/名字/)
  await guest.fill('#playerName','一二三四五六七八九十十一')
  await tidy(guest,`${name} invitation`)
  await guest.click('.friends [value=join]')
  await guest.waitForSelector('.roster .seat.me')
  await palette
  assert.deepEqual([builtIn,await collected(host),await collected(guest)],[[],0,1],'the animal is shown, not collected')
  await snap(host,`${name}-3-animal`)
  // The third types the code, with a slip first.
  await third.goto(url)
  await third.click('#goJoin')
  await third.fill('#roomCode','K0')
  await third.click('[value=join]')
  assert.match(await text(third,'.problem'),/4 個/)
  await third.fill('#roomCode',code.toLowerCase())
  await third.press('#roomCode','Enter')
  await Promise.all(all.map(p=>seated(p,3)))
  assert.equal(await guest.locator('#editRace').count(),0)

  // Three refreshes, and a reload brings no more.
  for(const left of [2,1]){
    await guest.click('#refresh')
    await guest.waitForFunction(left=>globalThis.document.querySelector('#refresh').textContent.includes(`剩 ${left} 次`),left)
  }
  await guest.click('#refresh')
  await guest.waitForFunction(()=>globalThis.document.querySelector('#refresh').disabled)
  const offered=await guest.locator('.cards button').allInnerTexts()
  await guest.reload()
  await guest.waitForSelector('.roster .seat.me')
  assert.deepEqual(await guest.locator('.cards button').allInnerTexts(),offered)
  assert.ok(await guest.locator('#refresh').isDisabled())
  // The car of one shows on the other's list.
  await guest.click('.ride [aria-label=下一款車]')
  await guest.selectOption('#driving','aggressive')
  await guest.selectOption('#skill','warp')
  const model=(await text(guest,'#modelName')).trim()
  await host.waitForFunction(model=>[...globalThis.document.querySelectorAll('.seat')].some(s=>/一二三/.test(s.textContent) && s.textContent.includes(model) && s.textContent.includes('瘋狗')),model)
  assert.equal(await guest.inputValue('#driving'),'aggressive')
  await snap(guest,`${name}-3-guest`)
  await tidy(guest,`${name} guest`)
  assert.match(await action(host).innerText(),/先選一個零件/)
  await host.locator('.cards button').nth(1).click()
  await says(host,/等 2 個人準備好/)
  await ready(guest)
  await says(host,/等<b>阿凱<\/b>準備好/)
  assert.ok(await guest.locator('.cards button').first().isDisabled())
  await ready(third)
  await says(host,/大家都好了/)
  await tidy(host,`${name} host`)
  await snap(host,`${name}-4-host`)

  await race(host,all,name)
  // One reloads in the middle and lands in the same race. Another leaves for the room and goes back.
  await guest.waitForSelector('#countdown',{state:'detached'})
  await guest.waitForTimeout(2500)
  await guest.reload()
  await guest.waitForSelector('#abortRace')
  assert.equal(await guest.locator('#gridDraw').count(),0)
  await third.click('#abortRace')
  await says(third,/回去看比賽/)
  await tidy(third,`${name} room during a race`)
  await snap(third,`${name}-6-during`)
  await action(third).click()
  await third.waitForSelector('#abortRace')
  await snap(host,`${name}-7-race`)
  await Promise.all(all.map(p=>p.waitForSelector('.results',{timeout:40000})))
  const [a,b,c]=await Promise.all(all.map(standing))
  assert.deepEqual(plain(a),plain(b))
  assert.deepEqual(plain(a),plain(c))
  const times=await Promise.all(all.map(p=>p.locator('.results .row > small').allTextContents()))
  assert.deepEqual(times[0],times[1])
  assert.deepEqual(times[0],times[2])
  await tidy(host,`${name} results`)
  await snap(host,`${name}-8-results`)
  await Promise.all(all.map(p=>p.click('.results .go')))
  await Promise.all(all.map(p=>p.waitForSelector('.roster .seat.me')))
  await guest.waitForFunction(()=>globalThis.document.querySelector('#refresh').textContent.includes('剩 3 次'))
  assert.match(await action(host).innerText(),/先選一個零件/)

  // The race is on record in the room as well. A replay goes on while the next race starts, and offers the way back.
  await ready(guest)
  await ready(third)
  await host.locator('.cards button').first().click()
  await guest.click('#menuButton')
  await guest.click('#records')
  await guest.getByRole('button',{name:'重播',exact:true}).first().click()
  await guest.waitForSelector('#scrub')
  await race(host,[host,third],`${name}-again`)
  await guest.waitForSelector('.roomCall')
  assert.equal(await guest.locator('#scrub').count(),1)
  assert.equal(await guest.locator('#gridDraw').count(),0)
  await snap(guest,`${name}-9-call`)
  await guest.click('.roomCall button')
  await guest.waitForSelector('#scrub',{state:'detached'})
  await guest.waitForSelector('#abortRace')
  assert.equal(await guest.locator('.roomCall').count(),0)
  await Promise.all(all.map(p=>p.waitForSelector('.results',{timeout:40000})))
  assert.deepEqual(plain(await standing(guest)),plain(await standing(host)))
  await Promise.all(all.map(p=>p.click('.results .go')))
  await Promise.all(all.map(p=>p.waitForSelector('.roster .seat.me')))

  // The connection goes and comes back.
  await guest.context().setOffline(true)
  await guest.evaluate(()=>globalThis.dispatchEvent(new Event('offline')))
  await guest.waitForSelector('.offline',{timeout:10000})
  await tidy(guest,`${name} offline`)
  await snap(guest,`${name}-9-offline`)
  await host.waitForFunction(()=>/重連中 \d+ 秒/.test(globalThis.document.querySelector('.roster').textContent))
  await guest.context().setOffline(false)
  // It returns by itself, without a click.
  await guest.waitForSelector('.offline',{state:'detached'})

  // The host leaves, and the next one can change the race. The start screen offers no way back then.
  await host.click('#leaveRoom')
  await host.waitForSelector('#friends')
  await guest.waitForSelector('#editRace')
  await host.goto('about:blank')
  await host.goto(url)
  await host.waitForSelector('#goPlay')
  assert.equal(await host.locator('#goBack').count(),0)
  // Closing the page without leaving does offer one.
  await third.goto('about:blank')
  await third.goto(url)
  assert.match(await text(third,'#goBack'),new RegExp(code))
  await tidy(third,`${name} start with a way back`)
  await snap(third,`${name}-10-back`)
  await third.click('#goBack')
  await third.waitForSelector('.roster .seat.me')
  return all
}
// Fills a seat without a screen: gets ready when told and says when it has the race.
function extra(code,name,model){
  let told
  const link=new Connection(code,{name,car:{model}},undefined,{ended(){},refused(){},welcome(){},change(){
    const {recording,view}=link
    if(recording && view?.race?.id===recording.race && told!==recording.race){
      told=recording.race
      link.send({type:'received',race:told})
    }
  }},url)
  extras.push(link)
  return Object.assign(link,{ready(){
    link.send({type:'choose',slot:0})
    link.send({type:'ready',on:true})
  }})
}
const extras=[]
async function chaos(look,name){
  const long=['阿德','小明','WWWWWWWWWWWW','一二三四五六七八九十十一','阿玲🚗','婷婷','<b>阿凱</b>','大雄']
  // Three real screens. The other seats belong to players without one.
  const host=await person(long[0],look),guest=await person(long[1],look)
  const code=await create(host)
  await follow(guest,code)
  const others=long.slice(2,7).map((name,i)=>extra(code,name,['jeep','agile','growth','motorcycle','duck'][i]))
  await seated(host,7)
  const last=await person(long[7],look)
  await follow(last,code)
  await seated(host,8)
  assert.match(await text(host,'.roster'),/下一場優先/)
  assert.match(await text(last,'.label strong'),/先觀戰/)
  assert.ok(await last.locator('#refresh').isHidden())
  await tidy(last,`${name} watching`)
  await snap(last,`${name}-3-watching`)
  await host.click('#editRace')
  await host.click('[data-value=chaos]')
  await host.waitForFunction(()=>globalThis.document.querySelector('.raceSettings [data-value=chaos]').getAttribute('aria-pressed')==='true')
  // Each circuit brings its own lap count.
  for(const [track,laps] of [['industrial-a','3'],['forest','10'],['night-market-c','3'],['forest','10']]){
    await host.click(`.raceSettings [data-value=${track}]`)
    await host.waitForFunction(([track,laps])=>globalThis.document.querySelector(`.raceSettings [data-value=${track}]`).getAttribute('aria-pressed')==='true' &&
      globalThis.document.querySelector('.raceSettings #lapCount').value===laps,[track,laps])
  }
  await host.fill('#lapCount','1')
  await host.press('#lapCount','Tab')
  await tidy(host,`${name} settings`)
  await snap(host,`${name}-4-settings`)
  await host.click('#done')
  await Promise.all([host,guest,last].map(p=>p.waitForFunction(()=>globalThis.document.querySelectorAll('.teams .seat').length===8 && /1 圈/.test(globalThis.document.querySelector('.raceInfo').textContent))))
  // The host moves somebody over, and the full other team sends one back.
  const team=page=>page.locator('.teams .group').first().locator('.seat .who').allInnerTexts()
  const before=await team(host)
  await host.locator('.seat',{hasText:'小明'}).click()
  await host.click('.person [value=team]')
  await host.waitForFunction(()=>/小明/.test(globalThis.document.querySelector('.teams .group').textContent))
  assert.notDeepEqual(await team(host),before)
  // Dragging does it in one go: the two change places, and the click that ends it opens nothing.
  const drag=async(from,to)=>{
    const [a,b]=await Promise.all([from,to].map(l=>l.boundingBox()))
    await host.mouse.move(a.x+30,a.y+a.height/2)
    await host.mouse.down()
    await host.mouse.move(b.x+20,b.y+b.height/2,{steps:6})
    await host.waitForSelector('.seatGhost')
    assert.equal(await host.locator('.dropHere').count(),1)
    await snap(host,`${name}-4e-drag`)
    await host.mouse.up()
    assert.equal(await host.locator('.seatGhost').count(),0)
  }
  const group=who=>host.locator('.teams .group',{has:host.locator('.seat',{hasText:who})}).getAttribute('data-team')
  const seat=who=>host.locator('.seat',{hasText:who})
  const [mine,theirs]=[await group('小明'),await group('大雄')]
  assert.notEqual(mine,theirs)
  for(const [one,two] of [[theirs,mine],[mine,theirs]]){
    await drag(seat('小明'),seat('大雄'))
    await host.waitForFunction(team=>/小明/.test(globalThis.document.querySelector(`.teams [data-team="${team}"]`).textContent),one)
    assert.equal(await group('大雄'),two)
  }
  assert.equal(await host.locator('dialog[open]').count(),0)
  // With both teams full nobody can change alone.
  await guest.click('.seat.me')
  assert.ok(await guest.locator('.friends .team').isDisabled())
  assert.equal(await guest.locator('[data-join]').count(),0)
  await tidy(guest,`${name} full teams`)
  await snap(guest,`${name}-4c-full`)
  await guest.click('.friends .plain')
  // And sends the last one away, who is told so and cannot return until allowed.
  await host.locator('.seat',{hasText:'大雄'}).click()
  await host.click('.person [value=kick]')
  await tidy(host,`${name} sending away`)
  await host.click('.person [value=kick]')
  await last.waitForSelector('.notice[open]')
  assert.match(await text(last,'.notice[open]'),/房主請你離開/)
  // That leaves a seat, and a click on it takes a player over; the own dialog leads back.
  const side=page=>page.locator('.teams .group:has(.seat.me)').evaluate(e=>e.style.getPropertyValue('--team'))
  const red=await guest.locator('.teams .group:has([data-join])').evaluate(e=>e.style.getPropertyValue('--team'))
  assert.notEqual(await side(guest),red)
  await tidy(guest,`${name} free seat`)
  await snap(guest,`${name}-4d-free`)
  await guest.click('[data-join]')
  const sits=(page,team)=>page.waitForFunction(team=>globalThis.document.querySelector('.teams .group:has(.seat.me)')?.style.getPropertyValue('--team')===team,team)
  await sits(guest,red)
  // The list itself stays: blue on top for everybody.
  assert.deepEqual(await guest.locator('.teams .groupName').allInnerTexts(),['藍隊','紅隊'])
  await guest.click('.seat.me')
  await guest.click('.friends .team')
  await guest.waitForFunction(team=>globalThis.document.querySelector('.teams .group:has(.seat.me)')?.style.getPropertyValue('--team')!==team,red)
  await last.goto('about:blank')
  await last.goto(`${url}#${code}`)
  await last.waitForSelector('.notice[open]:not(.entering)')
  assert.match(await text(last,'.notice[open]:not(.entering)'),/房主請你離開/)
  await host.click('#bannedList')
  await host.click('.bannedRow button')
  await host.waitForSelector('#bannedList',{state:'detached'})
  await last.goto('about:blank')
  await follow(last,code)
  await seated(host,8)
  // The hangar opens and closes without disturbing the room.
  await guest.click('#paint')
  await guest.waitForSelector('#leaveHangar')
  await guest.click('#leaveHangar')
  await guest.waitForSelector('#paintEditor',{state:'detached'})
  assert.equal(await guest.locator('.roomCode strong').innerText(),code)

  const all=[host,guest,last]
  for(const other of others)other.ready()
  await Promise.all([ready(guest),ready(last)])
  await host.locator('.cards button').first().click()
  await says(host,/大家都好了/)
  await tidy(host,`${name} eight`)
  await snap(host,`${name}-4b-eight`)
  await race(host,all,name)
  await host.waitForSelector('#countdown',{state:'detached'})
  await host.waitForTimeout(1500)
  await snap(host,`${name}-7-race`)
  await snap(guest,`${name}-7b-race`)
  await Promise.all(all.map(p=>p.waitForSelector('.results',{timeout:60000})))
  const places=await Promise.all(all.map(standing))
  for(const list of places)assert.deepEqual(plain(list),plain(places[0]))
  await snap(host,`${name}-8-results`)
  // A second window takes over, and the first says so.
  const second=await guest.context().newPage()
  await second.goto(`${url}#${code}`)
  await second.waitForSelector('.roster .seat.me')
  await guest.click('.results .go')
  await guest.waitForSelector('.notice[open]')
  assert.match(await text(guest,'.notice[open]'),/另一個分頁/)
  return all
}

const started=Date.now()
try{
  const chosen=cases.filter(c=>process.argv.length<4 || process.argv.slice(3).some(a=>a===c.theme || a===`${c.theme}-${c.size===tall?'tall':'wide'}`))
  assert.ok(chosen.length)
  // One visit first, so the page and the room server are up before everybody asks at once.
  const first=await person('先來的',cases[0])
  await create(first)
  await first.context().close()
  const alone=await person('',cases[0])
  await alone.route('**/api/rooms',route=>route.fulfill({status:503}))
  await alone.goto(url)
  await alone.click('#goPlay')
  await alone.click('#friends')
  await alone.fill('#playerName','阿德')
  await alone.click('[value=create]')
  await alone.waitForSelector('.notice[open]:not(.entering)')
  assert.match(await text(alone,'.notice[open]'),/額度.*恢復/)
  await alone.click('.notice[open] button')
  await alone.goto(`${url}#AAAA`)
  await alone.waitForFunction(()=>/已經關了/.test(globalThis.document.querySelector('.notice[open]:not(.entering)')?.textContent??''))
  await alone.context().close()
  for(const {run,...look} of chosen){
    const name=`${look.theme}-${look.size===tall?'tall':'wide'}`
    const people=await run(look,name).catch(error=>{throw new Error(`${name}: ${error.message}`,{cause:error})})
    assert.deepEqual(people.flatMap(p=>p.errors),[])
    await Promise.all(people.map(p=>p.context().close()))
  }
  console.log(`Rooms passed in ${chosen.length} combinations of theme and size, ${Math.round((Date.now()-started)/1000)} s.`)
}catch(error){
  // What everybody saw when it went wrong.
  await Promise.all(everybody.filter(p=>!p.isClosed()).map((p,i)=>snap(p,`failed-${i}`).catch(()=>{})))
  console.error(error,everybody.flatMap(p=>p.errors))
  process.exitCode=1
}finally{
  for(const link of extras)link.close()
  await browser.close()
  await server?.close()
}
process.exit()
