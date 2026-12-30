import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {skipTours} from './skipTours.mjs'
import {modelLooks,modelCatalog} from '../src/garage/looks.ts'
import {Race} from '../src/game/race.ts'
import {chaosConfig} from '../src/game/chaos.ts'
import {createRecord} from '../src/history/history.ts'

function storedSkin(page,id){
  return page.evaluate(id=>new Promise((resolve,reject)=>{
    const open=globalThis.indexedDB.open('auto-crash-skins')
    open.onerror=()=>reject(open.error)
    open.onsuccess=()=>{
      const db=open.result
      const request=db.transaction('cards').objectStore('cards').get(id)
      request.onsuccess=()=>resolve(request.result)
      request.onerror=()=>reject(request.error)
      db.close()
    }
  }),id)
}

// The dashboard at the bottom centre: a number for speed, clear of the bars under it, and what
// comes and goes near the bottom (captions, the first race's hint) above it. Both are put in for the check.
function dashboard(page){
  return page.evaluate(()=>{
    const doc=globalThis.document,box=s=>doc.querySelector(s)?.getBoundingClientRect()
    const dash=box('#dash'),low=box('#scrub')??box('footer'),footer=doc.querySelector('footer')
    const extra=['<p class="raceHint">試</p>','<p id="caption">試</p>'].map(html=>{
      footer.insertAdjacentHTML('beforebegin',html)
      return footer.previousElementSibling
    })
    const clear=extra.every(e=>e.getBoundingClientRect().bottom<=dash.top)
    extra.forEach(e=>e.remove())
    return {speed:/^\d+$/.test(doc.querySelector('#dash .speed').textContent),above:dash.bottom<=low.top,clear,
      inside:dash.left>=0 && dash.right<=globalThis.innerWidth,events:globalThis.getComputedStyle(doc.querySelector('#dash')).pointerEvents}
  })
}
const placed={speed:true,above:true,clear:true,inside:true,events:'none'}
// Switches between racing and chaos mode and starts a race in each.
const names=['赤焰','海浪','芒果','葡萄','薄荷','櫻花','墨魚','薯條']
// Picks a file with a button that opens the file dialog.
async function pickFile(page,button,data){
  const waiting=page.waitForEvent('filechooser')
  await button.click()
  await (await waiting).setFiles({name:'card.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))})
}
async function chaosFlow(browser,errors){
  const page=await browser.newPage({viewport:{width:1280,height:700}})
  await skipTours(page)
  page.setDefaultTimeout(20000)
  page.on('pageerror',error=>errors.push(error.message))
  await page.clock.install()
  await page.goto(server.resolvedUrls.local[0],{waitUntil:'networkidle'})
  await page.click('#goPlay')
  // The about dialog opens from the menu and links to the repository.
  await page.click('#menuButton')
  await page.click('#about')
  assert.ok(await page.isVisible('dialog.aboutGame[open]'))
  assert.equal(await page.getAttribute('dialog.aboutGame a','href'),'https://github.com/AUDOSt0ck1ng/auto-crash')
  await page.click('dialog.aboutGame .go')
  await page.waitForSelector('dialog.aboutGame',{state:'hidden'})
  // Mode, track, cars and laps all live in the race settings dialog.
  const settings=async()=>{if(!await page.isVisible('#lapCount'))await page.click('#editRace')}
  const pick=async selector=>{
    await settings()
    await page.click(selector)
  }
  const laps=async value=>{
    await settings()
    if(value){
      await page.fill('#lapCount',value)
      await page.press('#lapCount','Tab')
    }
    return page.inputValue('#lapCount')
  }
  const race=async()=>{
    await page.locator('.cards button').first().click()
    // Freeze time so the grid draw cannot close itself before it is clicked.
    // Leave room for a city scene that is still being built.
    await page.clock.pauseAt(await page.evaluate(()=>Date.now())+8000)
    await page.click('.actions .go')
    await page.waitForSelector('#gridDraw')
    const box=await page.locator('#gridDraw').evaluate(d=>({inside:d.scrollHeight<=d.clientHeight+1,rows:d.querySelectorAll('li').length}))
    await page.click('#gridDraw button')
    await page.clock.resume()
    await page.waitForSelector('#countdown',{state:'detached'})
    await page.waitForSelector('aside .lapLine')
    return box
  }
  // How many cars the status panel lists while Tab is held.
  const held=async()=>{
    await page.keyboard.down('Tab')
    await page.waitForSelector('aside.full')
    const rows=await page.locator('aside .row').count()
    await page.keyboard.up('Tab')
    await page.waitForSelector('aside.mini')
    return rows
  }
  // The garage itself no longer shows the mode and track rows.
  assert.equal(await page.isVisible('[data-mode=chaos]'),false)
  await pick('[data-track=industrial-a]')
  await pick('[data-mode=chaos]')
  assert.equal(await page.getAttribute('[data-mode=chaos]','aria-pressed'),'true')
  // The harbour stays chosen, and each circuit has its own lap count.
  assert.equal(await page.getAttribute('[data-track=industrial-a]','aria-pressed'),'true')
  assert.equal(await laps('4'),'4')
  await page.click('#done')
  assert.deepEqual(await race(),{inside:true,rows:8})
  assert.equal(await page.locator('aside .row').count(),0)
  assert.equal(await held(),8)
  await page.click('#abortRace')
  await page.waitForSelector('#paint')
  assert.match(await page.textContent('.raceInfo'),/A 工業港.*惡搞 4v4・4 圈/)
  await pick('[data-track=forest]')
  assert.equal(await laps(),'10')
  assert.equal(await page.isVisible('.lapHint'),false)
  assert.equal(await page.isVisible('.rivalNote'),false)
  // Advanced settings: folded away, remembered, marked when changed, and part of the race.
  const setting=key=>page.locator(`[data-setting=${key}] input`)
  assert.equal(await setting('calm').isVisible(),false)
  await page.click('.advanced summary')
  await setting('calm').fill('5')
  await page.locator('.points input').first().fill('99')
  await page.locator('.points input').first().press('Tab')
  assert.equal(await page.locator('.points input').first().inputValue(),'20')
  assert.equal(await page.textContent('.advanced summary small'),'已改 2 項')
  assert.ok(await page.locator('[data-setting=calm].changed').count())
  assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('auto-crash.chaos'))),{calm:5,points:[20,8,6,5,4,3,2,1]})
  // The die: its odds follow the faces, and the interval stays longer than its longest event.
  await page.locator('.dice select').first().selectOption('none')
  assert.match(await page.textContent('.odds'),/平安無事 12.5%/)
  await setting('every').fill('6')
  assert.equal(await setting('every').inputValue(),'20')
  assert.ok(await page.isVisible('.everyNote'))
  assert.match(await page.textContent('.lapTime'),/約擲 6 次骰子/)
  await page.click('.resetSettings')
  assert.equal(await setting('calm').inputValue(),'3')
  assert.equal(await page.evaluate(()=>localStorage.getItem('auto-crash.chaos')),null)
  await setting('speed').fill('230')
  await page.click('#done')
  assert.match(await page.textContent('.raceInfo'),/自訂/)
  assert.equal(await laps('3'),'3')
  assert.match(await page.textContent('.lapHint'),/圈數多一點才好玩，建議 10 圈以上/)
  await page.click('.lapHint button')
  assert.equal(await page.inputValue('#lapCount'),'10')
  assert.equal(await page.isVisible('.lapHint'),false)
  await page.click('#done')
  assert.deepEqual(await race(),{inside:true,rows:8})
  // The small panel: lap and place on one line, the team score under it.
  assert.equal(await page.locator('aside.mini .row').count(),0)
  assert.match(await page.textContent('aside .lapLine'),/^LAP 1\/10P\d\/8$/)
  assert.match(await page.textContent('.teamScore'),/預估.*藍隊.*紅隊/s)
  // The followed car on the dashboard: its dash charge on the right ring and its team colour on the edge.
  assert.deepEqual(await dashboard(page),placed)
  assert.equal(await page.getAttribute('#dash','data-team'),'1')
  assert.match(await page.textContent('#dash .skillT'),/衝鋒充能/)
  // It shows the car the camera follows: going once round all eight passes both team colours.
  const edge=()=>page.locator('#dash').evaluate(e=>e.style.getPropertyValue('--team'))
  const ownEdge=await edge(),edges=new Set([ownEdge])
  for(let i=0;i<8;i++){
    await page.click('footer [data-step="1"]')
    await page.evaluate(()=>new Promise(done=>globalThis.requestAnimationFrame(()=>globalThis.requestAnimationFrame(done))))
    edges.add(await edge())
  }
  assert.equal(edges.size,2,'the dashboard follows the camera to the other team')
  assert.equal(await edge(),ownEdge)
  if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/desktop-chaos.png`})
  // The status panel, held with Tab: every car in the racing format, tires and skill bar, inside the screen above the footer.
  await page.keyboard.down('Tab')
  await page.waitForSelector('aside.full')
  const full=await page.evaluate(()=>{
    const doc=globalThis.document,panel=doc.querySelector('aside').getBoundingClientRect()
    return {rows:doc.querySelectorAll('aside .row').length,tires:doc.querySelectorAll('aside .tire').length,
      skills:doc.querySelectorAll('aside .skill progress').length,score:!!doc.querySelector('aside .teamScore'),
      clear:panel.bottom<=doc.querySelector('footer').getBoundingClientRect().top}
  })
  assert.deepEqual(full,{rows:8,tires:8,skills:8,score:true,clear:true})
  await page.keyboard.up('Tab')
  await page.waitForSelector('aside.mini')
  assert.equal(await page.locator('aside .row').count(),0)
  // The other team: the own car is a red one, from the draw to the race.
  const blueEdge=ownEdge
  await page.click('#abortRace')
  await page.waitForSelector('#paint')
  await pick('[data-team="1"]')
  assert.equal(await page.getAttribute('[data-team="1"]','aria-pressed'),'true')
  if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/team-pick.png`})
  await page.click('#done')
  assert.match(await page.textContent('.roster .seat.me'),/薄荷.*紅隊/s)
  assert.deepEqual(await race(),{inside:true,rows:8})
  assert.notEqual(await edge(),blueEdge)
  assert.match(await page.textContent('.teamScore'),/藍隊.*紅隊/s)
  if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/team-red.png`})
  await page.click('#abortRace')
  await page.waitForSelector('#paint')
  await pick('[data-team="0"]')
  await pick('[data-track=night-market-c]')
  assert.match(await page.textContent('.raceInfo'),/惡搞 4v4・3 圈/)
  await pick('[data-mode=race]')
  assert.equal(await page.getAttribute('[data-track=night-market-c]','aria-pressed'),'true')
  await pick('[data-track=forest]')
  assert.doesNotMatch(await page.textContent('.raceInfo'),/自訂/)
  assert.equal(await page.locator('.advanced:not([hidden])').count(),0)
  assert.match(await page.textContent('.raceInfo'),/競速・4 台・3 圈/)
  await page.click('#done')
  assert.deepEqual(await race(),{inside:true,rows:4})
  assert.equal(await page.locator('aside .row').count(),0)
  assert.equal(await held(),4)
  assert.equal(await page.locator('.teamScore').count(),0)
  assert.deepEqual(await dashboard(page),placed)
  assert.equal(await page.getAttribute('#dash','data-team'),'')
  // District C can be chosen, builds its scene and starts a race.
  await page.click('#abortRace')
  await page.waitForSelector('#paint')
  await pick('[data-track=night-market-c]')
  assert.equal(await page.getAttribute('[data-track=night-market-c]','aria-pressed'),'true')
  assert.equal(await page.getAttribute('[data-track=forest]','aria-pressed'),'false')
  await page.click('#done')
  assert.deepEqual(await race(),{inside:true,rows:4})
  assert.equal(await page.locator('aside .row').count(),0)
  assert.equal(await held(),4)
  // Play a finished one-lap chaos record through to its results.
  await page.click('#abortRace')
  await page.waitForSelector('#paint')
  const config=chaosConfig(4,1,{model:'jeep',part:0}),run=new Race(structuredClone(config))
  while(!run.done)run.step()
  const record=createRecord(config,run)
  await page.evaluate(record=>localStorage.setItem('auto-crash.history',JSON.stringify([record])),record)
  await page.click('#menuButton')
  await page.click('#records')
  assert.match(await page.textContent('#history li small'),/惡搞 · (藍隊|紅隊)勝 \d+:\d+/)
  assert.equal(await page.locator('#history li .redo').count(),1)
  await page.getByRole('button',{name:'重播',exact:true}).click()
  await page.waitForSelector('#scrub input')
  const first=Math.min(...record.results.map(r=>r.time))
  const seek=time=>page.locator('#scrub input').evaluate((range,t)=>{
    range.value=String(t)
    range.dispatchEvent(new Event('input',{bubbles:true}))
    range.dispatchEvent(new Event('change',{bubbles:true}))
  },time)
  await seek(first+1)
  await page.waitForSelector('#finishCount:not([hidden])')
  assert.match(await page.textContent('.teamScore'),/得分/)
  // In a replay the dashboard stands on the seek bar.
  assert.deepEqual(await dashboard(page),placed)
  const count=await page.evaluate(()=>{
    const doc=globalThis.document,a=doc.querySelector('#finishCount').getBoundingClientRect(),b=doc.querySelector('#dash').getBoundingClientRect()
    return a.bottom<=b.top || b.bottom<=a.top
  })
  assert.ok(count,'the finish countdown stays clear of the dashboard')
  // The countdown runs in real time: skip to its end.
  await seek(Math.max(...record.results.map(r=>r.time))-1)
  await page.waitForSelector('.results')
  assert.equal(await page.locator('#dash').count(),0)
  assert.match(await page.textContent('.results strong'),/(藍隊|紅隊)獲勝/)
  assert.equal(await page.locator('.results .row').count(),8)
  assert.equal(await page.locator('#finishCount').count(),0)
  // Replay a race whose die always sends a car back: the banner, the camera on that car, and back to the player's.
  const fated=chaosConfig(5,3,{model:'standard',part:0})
  fated.chaos={dice:Array(8).fill('back')}
  const sent=new Race(structuredClone(fated))
  let target
  sent.events.on('OnFate',e=>{target??=names[e.carId]})
  while(!sent.done)sent.step()
  await page.evaluate(record=>localStorage.setItem('auto-crash.history',JSON.stringify([record])),createRecord(fated,sent))
  await page.reload({waitUntil:'networkidle'})
  await page.click('#goPlay')
  await page.click('#menuButton')
  await page.click('#records')
  assert.match(await page.textContent('#history li small'),/自訂設定/)
  await page.getByRole('button',{name:'重播',exact:true}).click()
  await page.waitForSelector('#scrub input')
  await page.click('#pauseRace')
  const follows=()=>page.locator('footer .follow .name').textContent()
  await seek(26)
  await page.waitForSelector('#fate:not([hidden])')
  assert.match(await page.textContent('#fate'),/突發事件/)
  await seek(30)
  await page.locator('#fate span',{hasText:`${target}：我抗議！`}).waitFor()
  assert.match(await follows(),new RegExp(target))
  await seek(40)
  await page.waitForSelector('#fate',{state:'hidden'})
  assert.match(await follows(),/赤焰/)
  await page.close()
}
// Starts a race from the garage and waits for the countdown to end.
async function raceFrom(page){
  await page.locator('.cards button').first().click()
  await page.clock.pauseAt(await page.evaluate(()=>Date.now())+8000)
  await page.click('.actions .go')
  await page.waitForSelector('#gridDraw')
  await page.click('#gridDraw button')
  await page.clock.resume()
  await page.waitForSelector('#countdown',{state:'detached'})
  await page.waitForSelector('aside .lapLine')
}
// Following another car with ◀ ▶ and Q / E, and the debug tools only once switched on in the menu.
async function controlsFlow(browser,errors){
  const page=await browser.newPage({viewport:{width:1280,height:800}})
  await skipTours(page)
  page.setDefaultTimeout(20000)
  page.on('pageerror',error=>errors.push(error.message))
  await page.clock.install()
  await page.goto(server.resolvedUrls.local[0],{waitUntil:'networkidle'})
  await page.click('#goPlay')
  const name=()=>page.textContent('footer .follow .name')
  // The garage preview switches cars the same way.
  await page.click('#menuButton')
  assert.equal(await page.getAttribute('#debugTools','aria-pressed'),'false')
  await page.click('#preview')
  await page.waitForSelector('.preview footer .follow')
  assert.equal(await page.locator('#dash').count(),0)
  assert.equal(await name(),'赤焰')
  await page.click('.preview footer [data-step="1"]')
  assert.equal(await name(),'海浪')
  await page.keyboard.press('KeyE')
  assert.equal(await name(),'芒果')
  await page.keyboard.press('KeyQ')
  assert.equal(await name(),'海浪')
  await page.keyboard.press('Escape')
  await page.waitForSelector('.preview',{state:'detached'})
  // A race: debug is off, so there is no debug panel and D does nothing.
  await raceFrom(page)
  assert.equal(await page.locator('#debug').count(),0)
  assert.equal(await page.getByText('Debug').count(),0)
  await page.keyboard.press('KeyD')
  assert.equal(await page.locator('#debug').count(),0)
  assert.equal(await page.locator('footer .follow .name').evaluate(e=>e.tagName),'SPAN')
  assert.equal(await name(),'赤焰')
  await page.click('footer [data-step="1"]')
  assert.equal(await name(),'海浪')
  await page.click('footer [data-step="-1"]')
  await page.click('footer [data-step="-1"]')
  assert.equal(await name(),'葡萄','◀ wraps round to the last car')
  await page.click('footer [data-step="1"]')
  assert.equal(await name(),'赤焰','▶ wraps round to the first car')
  await page.keyboard.press('KeyQ')
  assert.equal(await name(),'葡萄')
  await page.keyboard.press('KeyE')
  assert.equal(await name(),'赤焰')
  // Tab no longer switches cars: it holds the status panel open.
  await page.keyboard.down('Tab')
  await page.waitForSelector('aside.full')
  assert.equal(await page.locator('aside .row').count(),4)
  assert.equal(await page.locator('aside .tire').count(),4)
  assert.equal(await page.locator('aside .skill').count(),4)
  assert.equal(await name(),'赤焰')
  await page.keyboard.up('Tab')
  await page.waitForSelector('aside.mini')
  assert.equal(await page.locator('aside .row').count(),0)
  assert.match(await page.textContent('aside .place'),/^P\d\/4$/)
  // The dashboard: the own car's speed and the skill ring.
  assert.deepEqual(await dashboard(page),placed)
  if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/desktop-race.png`})
  await page.click('#abortRace')
  await page.waitForSelector('#paint')
  // Switched on in the menu: the debug panel, the D key and the hitboxes, still there after a reload.
  await page.click('#menuButton')
  await page.click('#debugTools')
  assert.equal(await page.getAttribute('#debugTools','aria-pressed'),'true')
  assert.equal(await page.evaluate(()=>localStorage.getItem('autoCrash.debug')),'on')
  await page.reload({waitUntil:'networkidle'})
  await page.click('#goPlay')
  await page.click('#menuButton')
  assert.equal(await page.getAttribute('#debugTools','aria-pressed'),'true')
  await page.keyboard.press('Escape')
  await raceFrom(page)
  assert.equal(await page.locator('#debug summary').textContent(),'Debug　[D]')
  await page.keyboard.press('KeyD')
  assert.equal(await page.getAttribute('#debug','open'),'')
  assert.ok(await page.isVisible('#hitboxes'))
  await page.click('#abortRace')
  await page.waitForSelector('#paint')
  await page.close()
}
// A phone held upright: a tap opens the state of every car.
async function phoneFlow(browser,errors,shots){
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2})
  const page=await context.newPage()
  await skipTours(page)
  page.setDefaultTimeout(20000)
  page.on('pageerror',error=>errors.push(error.message))
  await page.clock.install()
  await page.goto(server.resolvedUrls.local[0],{waitUntil:'networkidle'})
  await page.click('#goPlay')
  await raceFrom(page)
  const layout=()=>page.evaluate(()=>{
    const doc=globalThis.document,panel=doc.querySelector('aside').getBoundingClientRect(),footer=doc.querySelector('footer').getBoundingClientRect()
    return {full:doc.querySelector('aside').classList.contains('full'),rows:doc.querySelectorAll('aside .row').length,
      clear:panel.bottom<=footer.top,inside:footer.left>=0 && footer.right<=globalThis.innerWidth && panel.right<=globalThis.innerWidth}
  })
  assert.deepEqual(await layout(),{full:false,rows:0,clear:true,inside:true})
  assert.deepEqual(await dashboard(page),placed)
  if(shots)await page.screenshot({path:`${shots}/phone-mini.png`})
  // A tap opens every car over the buttons and stays open; another closes it.
  await page.tap('#statusHold')
  assert.equal(await page.locator('#carStates .row').count(),4)
  await page.waitForTimeout(900)
  const [states,footer]=await Promise.all(['#carStates','footer'].map(s=>page.locator(s).boundingBox()))
  assert.ok(states.y+states.height<=footer.y,'the cars stay clear of the buttons')
  assert.deepEqual(await layout(),{full:false,rows:0,clear:true,inside:true})
  if(shots)await page.screenshot({path:`${shots}/phone-full.png`})
  await page.tap('#statusHold')
  assert.equal(await page.locator('#carStates').count(),0)
  await context.close()
}
// Exercise dist without the local plugins, user data or external commentary services.
const server=await preview({configFile:false,preview:{host:'127.0.0.1',port:0}})
try{
  const browser=await chromium.launch({
    executablePath:process.env.CHROMIUM_PATH,
    args:['--enable-unsafe-swiftshader']
  })
  try{
    const page=await browser.newPage()
    await skipTours(page)
    page.setDefaultTimeout(9000)
    const errors=[]
    const audio=new Set()
    page.on('pageerror',error=>errors.push(error.message))
    page.on('response',response=>{
      const url=response.url()
      if(response.status()>=400 && !url.includes('/api/'))errors.push(url)
      if(response.ok() && /\.(wav|ogg)$/.test(url))audio.add(url)
    })
    // As on the owner's computer, where signing in to GitHub is possible.
    await page.route('**/api/github/device',route=>route.fulfill({json:{}}))
    await page.goto(server.resolvedUrls.local[0],{waitUntil:'networkidle'})
    await page.click('#goPlay')
    await page.waitForSelector('#refresh')
    await page.evaluate(()=>globalThis.document.fonts.ready.then(()=>true))
    assert.equal(await page.evaluate(()=>{
      const doc=globalThis.document,heights=new Set()
      for(let i=0;i<30;i++){
        doc.querySelector('#refresh').click()
        heights.add(doc.querySelector('.tray').getBoundingClientRect().height)
      }
      return heights.size
    }),1)
    {
      // Mock both services. Preview and export must not write cards or run commentary.
      const kit={agent:'local-only',dub:'windows',voice:'private-voice',simplify:true}
      const caster={name:'Local',persona:'Local host',gags:['Go!']}
      const original={id:'caster-2',avatar:null,...caster,...kit}
      const incoming={type:'caster',version:1,name:'Guest',persona:'<b>test</b>',gags:['Hello']}
      const created=[]
      await page.route('**/api/commentary/status',route=>route.fulfill({json:{
        enabled:true,agents:[{name:kit.agent,found:true}],dubs:[{name:'windows',found:true,voices:[]}],
        tts:true,prompt:true,cards:[original],castersDir:'local',configFile:'config',promptFile:'prompt'
      }}))
      await page.route('**/api/commentary/cards',route=>{
        const data=route.request().postDataJSON()
        created.push(data)
        return route.fulfill({json:{...data,id:'caster-1',avatar:null}})
      })
      await page.route('**/api/github/community?*',route=>route.fulfill({json:{discussions:{
        nodes:[{number:5,title:'Guest',body:'```json\n'+JSON.stringify(incoming)+'\n```'}],pageInfo:{hasNextPage:false}}}}))
      await page.click('#menuButton')
      await page.click('#casterOpen')
      const bar=page.locator('.casterSharing')
      const [casterDownload]=await Promise.all([page.waitForEvent('download'),bar.getByText('匯出 JSON').click()])
      assert.deepEqual(JSON.parse(await readFile(await casterDownload.path(),'utf8')),{type:'caster',version:1,...caster})
      await bar.getByText('分享主播').click()
      assert.doesNotMatch(await page.inputValue('.casterSheet textarea'),/local-only|private-voice/)
      await page.click('.casterSheet [aria-label=關閉]')
      await pickFile(page,bar.getByText('匯入檔案'),incoming)
      assert.equal(await page.textContent('.cardImport .paneWords'),incoming.persona)
      await page.click('.cardImport .close')
      assert.equal(created.length,0)
      await bar.getByText('瀏覽社群').click()
      // Software rendering takes about nine seconds here.
      await page.getByRole('button',{name:'加入主播名單'}).click({timeout:20000})
      await page.locator('.workOwned').waitFor()
      await page.click('.gallery .close')
      assert.deepEqual(created,[{...kit,name:incoming.name,persona:incoming.persona,gags:incoming.gags}])
      assert.equal(await page.textContent('#casterSettings .hostName'),caster.name)
      assert.equal(await page.locator('#casterSettings .miniCard').count(),3)
      // The desk: a second person sits down, trades places with the caster, and leaves again.
      const seated=()=>page.locator('.desk .seat b').allTextContents()
      const card=name=>page.locator('.miniCard',{hasText:name})
      assert.deepEqual(await seated(),[caster.name,'不找'])
      await page.click('.desk [data-seat=partner]')
      assert.equal(await page.isVisible('.casterCard'),false)
      assert.equal(await card(caster.name).isDisabled(),true)
      await card(incoming.name).click()
      assert.deepEqual(await seated(),[caster.name,incoming.name])
      assert.equal(await page.textContent('#casterSettings .hostName'),incoming.name)
      assert.equal(await page.isVisible('.sameVoice'),true)
      await page.click('.desk .swap')
      assert.deepEqual(await seated(),[incoming.name,caster.name])
      await card(incoming.name).click()
      assert.deepEqual(await seated(),[caster.name,incoming.name])
      await page.click('.deskHint .alone')
      assert.deepEqual(await seated(),[caster.name,'不找'])
      assert.equal(await page.evaluate(()=>JSON.parse(globalThis.localStorage.getItem('auto-crash.commentary')).partner),null)
      await page.click('#closeCaster')
      await page.unroute('**/api/github/community?*')
    }
    await page.click('#paint')
    await page.getByRole('button',{name:'成長型'}).click()
    assert.match(await page.textContent('.bayLabel small'),/暮嶺號/)
    await page.click('#compareScale')
    assert.equal(await page.getAttribute('#compareScale','aria-pressed'),'true')
    await page.click('#drive')
    await page.click('#spin')
    assert.equal(await page.getAttribute('#drive','aria-pressed'),'true')
    await page.click('#drive')
    assert.equal(await page.getAttribute('#drive','aria-pressed'),'false')
    assert.equal(await page.getAttribute('#compareScale','aria-pressed'),'true')
    await page.click('#compareScale')
    assert.equal(await page.getAttribute('#compareScale','aria-pressed'),'false')
    assert.equal(await page.getAttribute('#spin','aria-pressed'),'true')
    await page.click('#spin')
    await page.getByRole('button',{name:'靈活型'}).click()
    // A tall viewport used to push the entire car behind the studio fog.
    const viewport=page.viewportSize()
    await page.setViewportSize({width:989,height:1500})
    const shot=await page.screenshot({clip:{x:100,y:550,width:400,height:400}})
    const redPixels=await page.evaluate(async url=>{
      const image=new globalThis.Image()
      image.src=url
      await image.decode()
      const ctx=globalThis.document.createElement('canvas').getContext('2d')
      ctx.drawImage(image,0,0,100,100)
      const pixels=ctx.getImageData(0,0,100,100).data
      let red=0
      for(let i=0;i<pixels.length;i+=4)if(pixels[i]>150 && pixels[i]>2*pixels[i+1])red++
      return red
    },'data:image/png;base64,'+shot.toString('base64'))
    assert.ok(redPixels>500,'The red car should remain visible in a tall hangar')
    await page.setViewportSize(viewport)
    assert.equal(await page.textContent('.specs dd'),'126.0 km/h')
    await page.click('.lens button:last-child')
    assert.equal(await page.textContent('.lens button:nth-child(2)'),'110%')
    await page.getByRole('button',{name:'外觀造型',exact:true}).click()
    assert.ok(await page.isVisible('#importLook'))
    assert.equal(await page.locator('#downloadLook').count(),0)
    const duckLook={version:1,revision:1,id:'sunny',name:'Sunny',model:'duck',body:'duck',
      paintable:['body','rim','bill'],defaults:{body:'#ffcc08',rim:'#ffffff',bill:'#ff5519'}}
    const importLook=async data=>{
      await pickFile(page,page.locator('#importLook'),data)
      await page.locator('.cardImport .paneActions,.cardImport .paneNote.good').last().waitFor({state:'attached'})
      const keep=page.getByRole('button',{name:'收進造型圖鑑'})
      if(await keep.count())await keep.click()
      else await page.click('.cardImport .close')
      await page.waitForSelector('.cardImport',{state:'detached'})
    }
    const previousLook=await page.inputValue('#lookChoice')
    await page.click('#inspectLook')
    await page.setInputFiles('#inspectFile',{name:'check.json',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify({...duckLook,defaults:{body:'ABC'}}))})
    await page.waitForFunction(()=>globalThis.document.querySelector('.skinReview img')?.naturalWidth>0)
    assert.match(await page.innerText('.skinReview'),/#aabbcc/)
    const [optimizedFile]=await Promise.all([page.waitForEvent('download'),page.click('.skinReview [type=button]')])
    assert.equal(JSON.parse(await readFile(await optimizedFile.path(),'utf8')).defaults.body,'#aabbcc')
    await page.click('.skinReview [autofocus]')
    assert.equal(await page.inputValue('#lookChoice'),previousLook)
    assert.equal(await storedSkin(page,duckLook.id),undefined)
    await importLook(duckLook)
    await page.locator('#lookChoice option[value=sunny]').waitFor({state:'attached'})
    assert.equal(await page.inputValue('#lookChoice'),'sunny')
    assert.equal(await page.textContent('.fleet [aria-pressed=true]'),'橡皮鴨')
    await page.getByRole('button',{name:'靈活型'}).click()
    assert.equal(await page.textContent('#equip'),'存成車輛卡')
    assert.ok(await page.isVisible('#editPaint'))
    await page.getByRole('button',{name:'車輛卡',exact:true}).click()
    async function checkHint(selector,opacity){
      await page.waitForFunction(([selector,opacity])=>globalThis.getComputedStyle(globalThis.document.querySelector(selector),'::after').opacity===opacity,[selector,opacity])
    }
    const collectionHint='.cardTools .helpHint'
    assert.match(await page.getAttribute(collectionHint,'aria-label'),/匯入檔案.*存成車輛卡/)
    await page.hover(collectionHint)
    await checkHint(collectionHint,'1')
    await page.hover('.views')
    await checkHint(collectionHint,'0')
    await page.focus(collectionHint)
    await checkHint(collectionHint,'1')
    assert.equal(await page.textContent('#editPaint'),'瀏覽造型')
    await page.click('#editPaint')
    await page.click('#editPaint')
    await page.click('#paintEditor #menuButton')
    await page.click('#sound')
    assert.equal(await page.getAttribute('#sound','aria-pressed'),'false')
    await page.click('[data-pick=toybox]')
    assert.equal(await page.getAttribute('html','data-theme'),'toybox')
    await page.keyboard.press('Escape')
    assert.equal(await page.isVisible('#menuList'),false)
    await page.click('#shuffle')
    await page.click('#cancelPaint')
    assert.equal(await page.evaluate(()=>localStorage.getItem('auto-crash.paint.agile')),null)
    await page.getByRole('button',{name:'車輛卡',exact:true}).click()
    await page.click('.views button:last-child')
    await page.click('#equip')
    await page.fill('.collection [name=name]','測試刪除')
    await page.click('#storeCar')
    await page.waitForSelector('.carNow.chosen')
    const askDelete=async()=>{
      await page.click('.cardTools summary')
      await page.click('#removeCar')
      await page.getByRole('dialog',{name:'刪除車輛卡「測試刪除」？'}).waitFor()
      assert.ok(await page.isVisible('.garageRemoval [value=cancel]:focus'))
    }
    await askDelete()
    await page.keyboard.press('Escape')
    await page.waitForSelector('.garageRemoval',{state:'detached'})
    assert.equal(await page.textContent('#openCars b'),'1')
    await askDelete()
    await page.click('.garageRemoval [value=remove]')
    await page.waitForSelector('#openCars',{state:'hidden'})
    await page.click('.views button:last-child')
    await page.click('#equip')
    await page.fill('.collection [name=name]','彗星')
    await page.click('#storeCar')
    await page.waitForSelector('.carNow.chosen')
    assert.equal(await page.isVisible('#storeCar'),false)
    const savedCard=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('auto-crash.carCards.v2'))[0].card)
    const original=(await savedCard()).skin
    await page.click('.views button:last-child')
    assert.equal(await page.locator('#lookCar,#newCar,#applyModel').count(),0)
    const saveLook=async(name,description='')=>{
      await page.click('#equip')
      await page.fill('.collection [name=name]',name)
      await page.fill('.collection [name=description]',description)
      await page.click('#storeCar')
      await page.waitForSelector('#storeCar',{state:'hidden'})
    }
    await page.hover('.looks .helpHint')
    await checkHint('.looks .helpHint','1')
    const custom={version:1,revision:1,id:'test-agile',name:'Test Agile',model:'agile',...modelLooks.agile}
    await importLook(custom)
    await page.selectOption('#lookChoice','test-agile')
    await page.click('#editPaint')
    assert.equal(await page.locator('.workshop textarea').count(),0)
    const colors=()=>page.locator('.zones input').evaluateAll(inputs=>inputs.map(input=>input.value))
    await page.click('#shuffle')
    const defaults=await colors()
    await page.fill('.variantName input','新的造型')
    await page.click('#savePaint')
    assert.equal((await savedCard()).skin.id,'starter-agile')
    await saveLook('彗星二號')
    assert.equal(await page.textContent('#openCars b'),'2')
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('auto-crash.carCards.v2'))[1].card.skin),original)
    let applied=await savedCard()
    assert.equal(applied.applied,undefined)
    const variant=applied.skin.id
    assert.match(variant,/^local-/)
    assert.notDeepEqual(applied.skin,original)
    await page.click('.views button:nth-child(2)')
    await page.click('#editCar')
    assert.equal(await page.isVisible('#equip'),false)
    await page.click('#cancelCar')
    await page.click('.cardTools summary')
    await page.click('#copyCar')
    assert.equal(await page.inputValue('.collection [name=name]'),'彗星二號')
    await page.click('#cancelCar')
    assert.equal(await page.isVisible('#equip'),true)
    await page.click('#leaveHangar')
    await page.waitForSelector('#paintEditor',{state:'detached'})
    assert.equal(await page.textContent('#modelName strong'),'標準型')
    await page.click('#paint')
    await page.click('.views button:last-child')
    await page.click('.views button:nth-child(2)')
    await page.click('#openCars')
    await page.locator('.carPick').first().click()
    await page.waitForSelector('.carGallery',{state:'detached'})
    assert.equal(await page.textContent('.bayLabel strong'),'彗星二號')
    await page.click('#editPaint')
    assert.equal(await page.inputValue('#lookModel'),'agile')
    assert.equal(await page.inputValue('#lookChoice'),variant)
    assert.match(await page.textContent('.lookMeta small'),/彗星二號/)
    await page.click('.views button:nth-child(2)')
    await page.click('.views button:last-child')
    assert.equal(await page.inputValue('#lookChoice'),'')
    assert.equal(await page.inputValue('#lookModel'),'standard')
    await page.getByRole('button',{name:'靈活型'}).click()
    await page.selectOption('#lookChoice',variant)
    await page.click('#editPaint')
    await page.click('#resetPaint')
    assert.deepEqual(await colors(),defaults)
    await page.click('#shuffle')
    await page.click('#resetPaint')
    assert.deepEqual(await colors(),defaults)
    await page.click('#cancelPaint')
    assert.equal(await page.textContent('#equip'),'存成車輛卡')
    await page.click('#editPaint')
    await page.click('#shuffle')
    await page.click('#savePaint')
    assert.equal(await page.textContent('#equip'),'存成車輛卡')
    await page.click('.views button:nth-child(2)')
    await page.click('.views button:last-child')
    assert.equal(await page.textContent('#equip'),'存成車輛卡')
    await page.selectOption('#lookChoice','starter-agile')
    await saveLook('彗星三號')
    async function exportCard(){
      await page.click('.views button:nth-child(2)')
      await page.click('.cardTools summary')
      const download=page.waitForEvent('download')
      await page.click('#exportCar')
      assert.match(await page.innerText('.exportSummary'),/外觀/)
      await page.click('.exportSummary [type=submit]')
      return JSON.parse(await readFile(await (await download).path(),'utf8'))
    }
    assert.equal((await savedCard()).applied,undefined)
    const exported=await exportCard()
    assert.equal('special' in exported,false)
    assert.equal('specialOriginal' in exported,false)
    assert.equal('applied' in exported,false)
    assert.deepEqual(exported.skin,original)
    assert.equal((await savedCard()).skin.id,'starter-agile')
    await page.click('.views button:last-child')
    assert.deepEqual((await savedCard()).skin,original)
    await page.selectOption('#lookChoice','test-agile')
    const description='夜間賽道用車。\n第二行簡介。'
    await saveLook('星光',description)
    applied=await savedCard()
    assert.equal(applied.skin.id,custom.id)
    const storedVehicle={version:2,name:'星光',description,model:'agile',skin:{id:custom.id,name:custom.name,revision:1}}
    assert.deepEqual(applied,storedVehicle)
    const vehicle={...storedVehicle,skin:{...custom,author:'',description:''}}
    assert.deepEqual(await exportCard(),vehicle)
    const community='https://github.com/AUDOSt0ck1ng/auto-crash/discussions'
    assert.equal(await page.getAttribute('.community','href'),community)
    await page.route('**/api/github/community?*',route=>route.fulfill({json:{discussionCategories:{nodes:[]}}}))
    let posts=0,updates=0,postState='available'
    await page.route('**/api/github/device',route=>route.fulfill({json:route.request().headers()['x-device-code']==='start'
      ?{device_code:'test-device-code-123456',user_code:'TEST-CODE',interval:1,expires_in:60}:{access_token:'mock'}}))
    const publicSkin={...duckLook,id:'shared-bird',name:'Cloud',shell:[{
      at:[0,0,0],rotate:[0,0,0],mirror:false,rings:[[.6,0,0,0,'body'],[1,0,1,1,'body'],[2,0,0,0,'bill']]
    }]}
    const publicCar={version:2,name:'Cloud Racer',model:'duck',skin:publicSkin}
    const receiver=await browser.newPage()
    await skipTours(receiver)
    receiver.setDefaultTimeout(12000)
    await receiver.goto(server.resolvedUrls.local[0],{waitUntil:'networkidle'})
    await receiver.click('#goPlay')
    await receiver.click('#paint')
    await receiver.click('.views button:nth-child(2)')
    // Usually a third of a second. With software rendering it once took over twelve; the cause is not known.
    const opened=Date.now()
    await receiver.waitForSelector('.collection:not([inert])',{timeout:30000})
    if(Date.now()-opened>5000)console.warn(`Slow: the car cards took ${Date.now()-opened} ms to open.`)
    assert.equal(await receiver.isVisible('#openCars'),false)
    await receiver.click('.cardTools summary')
    await pickFile(receiver,receiver.locator('#importCar'),publicCar)
    await receiver.getByRole('button',{name:'收進車輛圖鑑'}).click()
    await receiver.waitForSelector('.carNow.chosen')
    assert.deepEqual((await storedSkin(receiver,publicSkin.id)).shell,publicSkin.shell)
    await receiver.close()
    const work={number:51,title:'Cloud',author:{login:'tester'},body:'```json\n'+JSON.stringify(publicCar)+'\n```'}
    await page.route('https://api.github.com/graphql',route=>{
      const {variables,query}=route.request().postDataJSON()
      const discussion={id:'d42',number:42,url:community+'/42'}
      if(query.includes('query Original')){
        assert.equal(variables.number,42)
        if(postState==='error')return route.fulfill({json:{errors:[{type:'FORBIDDEN'}]}})
        return route.fulfill({json:{data:{repository:{id:'repo',discussion:postState==='deleted'?null:
          {...discussion,viewerDidAuthor:true,viewerCanUpdate:true}}}}})
      }
      if(variables.input?.discussionId){
        assert.equal(variables.input.discussionId,discussion.id)
        assert.ok(variables.input.body.includes('留言附上車輛照片'))
        updates++
        return route.fulfill({json:{data:{updateDiscussion:{discussion}}}})
      }
      if(variables.number||'after' in variables)return route.fulfill({json:{data:{repository:{
        discussionCategories:{nodes:[]},discussion:work,discussions:{nodes:[work],pageInfo:{hasNextPage:false}}
      }}}})
      if(variables.input){
        posts++
        assert.equal(variables.input.categoryId,'cat')
        assert.ok(variables.input.title.startsWith('【車輛卡】'))
        return route.fulfill({json:{data:{createDiscussion:{discussion}}}})
      }
      return route.fulfill({json:{data:{viewer:{id:'driver-id',login:'driver'},repository:{id:'repo',discussionCategories:{nodes:[{name:'車輛卡分享',slug:'cars',id:'cat'},{name:'Show and tell',slug:'show-and-tell',id:'fallback'}]},labels:{nodes:[]}}}}})
    })
    await page.evaluate(()=>Object.defineProperty(globalThis.navigator,'clipboard',{
      value:{async writeText(text){this.text=text}}
    }))
    async function previewPost(prefix){
      await page.click('.sharePost')
      const link=new URL(await page.getAttribute('.manualActions a','href'))
      assert.equal(link.origin+link.pathname,community+'/new')
      assert.ok(['show-and-tell','cars'].includes(link.searchParams.get('category')))
      assert.ok(link.searchParams.get('title').startsWith(prefix))
      assert.equal(await page.isVisible('.exportSummary textarea'),false)
      const body=await page.inputValue('.exportSummary textarea')
      await page.getByRole('button',{name:'複製內文'}).click()
      await page.locator('#copyPost.copied').waitFor()
      assert.equal(await page.evaluate(()=>globalThis.navigator.clipboard.text),body)
      assert.match(body,/auto-crash-preview data:image\/webp;base64,/ )
      if(posts===0){
        await page.click('.githubAction')
        await page.getByText(/以 @driver .*發布至 車輛卡分享/).waitFor()
        assert.equal(posts,0)
        await page.getByText('確認公開發布',{exact:true}).click()
        await page.locator('.exportSummary a[href$="/42"]').waitFor()
        assert.equal(posts,1)
      }else{
        assert.equal(await page.textContent('.githubAction'),'確認更新原文')
        await page.evaluate(()=>{globalThis.navigator.clipboard.writeText=async()=>{throw Error('denied')}})
        await page.click('#copyPost')
        await page.locator('.shareTools textarea').waitFor()
        assert.equal(await page.locator('.shareTools textarea').evaluate(t=>t.selectionEnd-t.selectionStart),body.length)
        await page.click('.githubAction')
        await page.getByText(/更新成功。可到討論串/).waitFor()
        assert.equal(updates,1)
        assert.equal(posts,1)
      }
      await page.click('.shareSheet .galleryHead button')
      return JSON.parse(body.split('```')[1].slice(4))
    }
    await page.click('.cardTools summary')
    await page.click('#exportCar')
    assert.deepEqual(await previewPost('【車輛卡】'),vehicle)
    await page.click('.cardTools summary')
    await page.click('#exportCar')
    assert.deepEqual(await previewPost('【車輛卡】'),vehicle)
    await page.click('.cardTools summary')
    await page.click('#exportCar')
    await page.click('.sharePost')
    postState='error'
    await page.click('.githubAction')
    await page.getByText(/未確認發布成功/).waitFor()
    assert.equal(posts,1)
    postState='deleted'
    await page.click('.githubAction')
    await page.getByText('確認重新發布',{exact:true}).waitFor()
    assert.equal(posts,1)
    await page.click('.githubAction')
    await page.locator('.exportSummary a[href$="/42"]').waitFor()
    assert.equal(posts,2)
    await page.click('.shareSheet .galleryHead button')
    await page.click('.views button:last-child')
    assert.equal(await page.locator('#exportLook').count(),0)
    const skinCard={...vehicle.skin,id:'test-stardust',name:'星塵'}
    await page.click('.views button:nth-child(2)')
    const shared={...vehicle,skin:skinCard}
    const importShared=async()=>{
      await page.click('.cardTools summary')
      await pickFile(page,page.locator('#importCar'),shared)
      await page.getByRole('button',{name:'收進車輛圖鑑'}).waitFor()
    }
    const countSkin=async id=>Number(!!await storedSkin(page,id))
    await importShared()
    await page.click('.cardImport .close')
    assert.equal(await countSkin(skinCard.id),0)
    await importShared()
    await page.getByRole('button',{name:'收進車輛圖鑑'}).click()
    await page.waitForSelector('.cardImport',{state:'detached'})
    assert.match(await page.textContent('.bayLabel small'),/星塵/)
    assert.equal(await page.inputValue('.collection [name=description]'),description)
    assert.equal(await countSkin(skinCard.id),1)
    assert.deepEqual(await exportCard(),shared)
    await page.click('.views button:last-child')
    await page.selectOption('#lookChoice',skinCard.id)
    await page.click('#editPaint')
    await page.click('#savePaint')
    await page.waitForSelector('#savePaint',{state:'hidden'})
    const copy=await storedSkin(page,await page.inputValue('#lookChoice'))
    assert.notEqual(copy.id,skinCard.id)
    assert.equal(copy.downloadUrl,undefined)
    await importLook(skinCard)
    await page.click('.views button:nth-child(2)')
    assert.equal(await page.textContent('.garage #modelName'),'標準型')
    await page.getByRole('button',{name:'橡皮鴨'}).click()
    await page.click('.views button:last-child')
    await page.click('#equip')
    await page.fill('.collection [name=name]','小黃')
    await page.click('#storeCar')
    await page.waitForSelector('#storeCar',{state:'hidden'})
    await page.click('.views button:last-child')
    assert.equal(await page.textContent('#lookChoice option[value=sunny]'),'塗裝 · Sunny')
    await page.getByRole('button',{name:'靈活型'}).click()
    await page.selectOption('#lookChoice','test-agile')
    await page.getByRole('button',{name:'橡皮鴨'}).click()
    assert.equal(await page.inputValue('#lookChoice'),'')
    assert.equal(await page.inputValue('#lookModel'),'duck')
    assert.deepEqual(await page.locator('#lookModel option').allTextContents(),Object.values(modelCatalog).map(({spec})=>spec.name))
    await page.selectOption('#lookChoice','sunny')
    await page.selectOption('#lookModel','jeep')
    assert.equal(await page.textContent('.fleet [aria-pressed=true]'),'越野吉普')
    assert.equal(await page.textContent('.bayLabel strong'),'越野吉普')
    assert.match(await page.textContent('.bayLabel small'),/森林綠/)
    assert.equal(await page.inputValue('#lookChoice'),'')
    assert.equal(await page.locator('#lookChoice option[value=sunny]').count(),0)
    await page.selectOption('#lookModel','duck')
    assert.equal(await page.inputValue('#lookChoice'),'')
    assert.match(await page.textContent('.bayLabel small'),/檸檬黃/)
    assert.equal(await page.locator('#lookChoice option[value=test-agile]').count(),0)
    await page.click('#browseWorks')
    await page.locator('.workTile').waitFor()
    await page.fill('.gallery input','no-match')
    assert.equal(await page.locator('.workTile').count(),0)
    await page.fill('.gallery input',community+'/51')
    await page.keyboard.press('Enter')
    await page.getByRole('button',{name:'收進車輛圖鑑'}).click()
    await page.waitForSelector('.gallery',{state:'detached'})
    assert.equal(await page.textContent('.bayLabel strong'),'Cloud Racer')
    assert.equal((await savedCard()).skin.id,'shared-bird')
    assert.equal(await countSkin('shared-bird'),1)
    await page.click('.views button:last-child')
    await page.selectOption('#lookChoice','shared-bird')
    await page.click('#editPaint')
    await page.click('#savePaint')
    await page.waitForSelector('#savePaint',{state:'hidden'})
    const modelCopy=await storedSkin(page,await page.inputValue('#lookChoice'))
    assert.deepEqual(modelCopy.shell,publicSkin.shell)
    await page.selectOption('#lookChoice','sunny')
    await saveLook('Sunny 卡')
    await page.click('.views button:last-child')
    await page.click('#removeLook')
    await page.getByRole('dialog',{name:'移除造型「Sunny」？'}).waitFor()
    await page.click('.garageRemoval [value=cancel]')
    assert.equal(await page.inputValue('#lookChoice'),'sunny')
    await page.click('#removeLook')
    await page.click('.garageRemoval [value=remove]')
    await page.locator('#lookChoice option[value=sunny]').waitFor({state:'detached'})
    assert.equal((await savedCard()).skin.id,'starter-duck')
    await importLook(duckLook)
    await page.selectOption('#lookChoice','sunny')
    await saveLook('小黃二號')
    await page.click('.views button:nth-child(2)')
    await page.click('#equip')
    await page.waitForSelector('#paintEditor',{state:'detached'})
    assert.equal(await page.textContent('#modelName strong'),'橡皮鴨')
    await page.click('#menuButton')
    assert.equal(await page.getAttribute('#sound','aria-pressed'),'false')
    assert.equal(await page.getAttribute('[data-pick=toybox]','aria-pressed'),'true')
    await page.click('#sound')
    await page.click('[data-pick=pitwall]')
    await page.click('#records')
    await page.waitForSelector('#history')
    await page.keyboard.press('Escape')
    await page.locator('.cards button').first().click()
    // Hold the draw open while Playwright checks and clicks the revealed button.
    const now=Date.now()
    await page.clock.install({time:now})
    await page.clock.pauseAt(now+1000)
    await page.click('.actions .go')
    await page.clock.fastForward(650)
    await page.waitForSelector('#gridDraw.revealed')
    assert.equal(await page.locator('#gridDraw li').count(),4)
    await page.click('#gridDraw button')
    await page.clock.resume()
    await page.click('#abortRace')
    await page.waitForSelector('#paint')
    await page.close()
    await chaosFlow(browser,errors)
    await controlsFlow(browser,errors)
    await phoneFlow(browser,errors,process.env.SHOTS)
    assert.deepEqual(errors,[])
    for(const track of ['menu','hangar']){
      assert.ok([...audio].some(url=>url.includes('/'+track+'-')&&url.endsWith('.ogg')),track+' music did not load')
    }
    assert.ok([...audio].some(url=>url.endsWith('.wav')), 'Sound effects did not load')
    console.log('Garage, paint, history, race and return passed.',audio.size,'audio files loaded.')
  }finally{
    await browser.close()
  }
}finally{
  await server.close()
}
