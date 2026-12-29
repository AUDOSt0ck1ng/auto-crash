// The guided tours in every theme, wide and tall. Give a folder to keep a picture of every step,
// and themes or combinations such as toybox-tall to run only those.
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {createServer} from 'vite'

const shots=process.argv[2]
const wide={width:1280,height:800},tall={width:1080,height:1920},phone={width:390,height:844}
const cases=[['pitwall',wide],['pitwall',tall],['paddock',wide],['paddock',tall],['toybox',wide],['toybox',tall],['pitwall',phone]]
const server=await createServer({server:{port:0},logLevel:'error'})
await server.listen()
const browser=await chromium.launch(process.platform==='win32'?{args:['--enable-gpu','--use-angle=d3d11']}:{})

const title=page=>page.textContent('.tourCard strong')
// Goes through every step: the words are on screen, and only cover their target where a phone leaves no room.
async function walk(page,name,small){
  const titles=[]
  for(;;){
    await page.waitForTimeout(400)
    const seen=await page.evaluate(()=>{
      const box=s=>{const {left,top,right,bottom}=globalThis.document.querySelector(s).getBoundingClientRect();return {left,top,right,bottom}}
      return {spot:box('.tour .spot'),card:box('.tourCard'),width:globalThis.innerWidth,height:globalThis.innerHeight,
        last:globalThis.document.querySelector('.tourCard .next').textContent==='知道了'}
    })
    const {spot,card,width,height,last}=seen,at=`${name} ${await title(page)}`
    titles.push(await title(page))
    if(shots)writeFileSync(`${shots}/${name}-${titles.length}.jpg`,await page.screenshot({type:'jpeg',quality:75}))
    assert.ok(spot.right-spot.left>30 && spot.bottom-spot.top>30,`${at}: nothing framed`)
    for(const b of [spot,card])assert.ok(b.left>=0 && b.top>=0 && b.right<=width+1 && b.bottom<=height+1,`${at}: off screen ${JSON.stringify(b)}`)
    const overlap=card.left<spot.right && card.right>spot.left && card.top<spot.bottom && card.bottom>spot.top
    assert.ok(small||!overlap,`${at}: the words cover their target`)
    await page.click('.tourCard .next')
    if(last)break
  }
  await page.waitForSelector('dialog.tour',{state:'detached'})
  return titles
}
const nameOf=([theme,size])=>`${theme}-${size===wide?'wide':size===tall?'tall':'phone'}`
async function play([theme,size]){
  const name=nameOf([theme,size]),small=size===phone,errors=[]
  const page=await browser.newPage({viewport:size})
  page.setDefaultTimeout(15000)
  page.on('pageerror',error=>errors.push(error.message))
  await page.addInitScript(theme=>localStorage.setItem('autoCrash.theme',theme),theme)
  await page.goto(server.resolvedUrls.local[0])
  await page.click('#goPlay')
  // A phone has steps of its own, for the numbers and the names it folds away.
  assert.equal((await walk(page,name+'-garage',small)).length,small?10:8)
  // Once is enough, until asked for again. Escape leaves it.
  await page.reload()
  await page.click('#goPlay')
  await page.waitForSelector('.cards button')
  assert.equal(await page.locator('dialog.tour').count(),0)
  await page.click('#menuButton')
  await page.click('#tour')
  const first=await title(page)
  await page.keyboard.press('ArrowRight')
  assert.notEqual(await title(page),first)
  await page.keyboard.press('ArrowLeft')
  assert.equal(await title(page),first)
  await page.keyboard.press('Escape')
  await page.waitForSelector('dialog.tour',{state:'detached'})
  // Who suits the circuit: closed until asked for, then a click puts that car on the grid.
  assert.equal(await page.locator('.cards .partFit').count(),3)
  assert.equal(await page.locator('.fitOpen.new').count(),1)
  await page.click('.fitOpen')
  assert.equal(await page.locator('.fitRow').count(),6)
  if(small)assert.equal(await page.locator('button.fitRow').count(),0)
  else{
    await page.click('.fitRow[data-model=agile]')
    assert.equal(await page.locator('#modelName').innerText(),'靈活型')
    assert.equal(await page.getAttribute('.fitRow[data-model=agile]','aria-current'),'true')
  }
  const list=await page.locator('.fitList').boundingBox(),tray=await page.locator('.tray').boundingBox()
  assert.ok(list.x>=0 && list.y>=0 && list.x+list.width<=size.width && list.y+list.height<=tray.y,`${name}: the list of cars stands over the tray`)
  // It follows the circuit, stays open for the next visit and is there in chaos mode too.
  await page.click('#editRace')
  await page.click('[data-track=industrial-a]')
  await page.click('#done')
  assert.match(await page.locator('.fitHead').innerText(),/工業港/)
  await page.reload()
  await page.click('#goPlay')
  await page.waitForSelector('.fitList')
  await page.click('#editRace')
  await page.click('[data-mode=chaos]')
  await page.click('#done')
  assert.ok(await page.locator('.fitList').isVisible())
  assert.equal(await page.locator('.cards .partFit').count(),3)
  await page.click('#editRace')
  await page.click('[data-mode=race]')
  await page.click('#done')
  await page.click('.fitClose')
  assert.equal(await page.locator('.fitOpen.new').count(),0)
  // The hangar has a tour of its own and ends on the tab it started from.
  await page.click('#paint')
  assert.equal((await walk(page,name+'-hangar',small)).length,8)
  assert.equal(await page.getAttribute('.views button:first-child','aria-pressed'),'true')
  await page.click('.views button:nth-child(2)')
  await page.click('#menuButton')
  await page.click('#tour')
  assert.equal(await title(page),'展示台')
  await page.click('.tourCard .skip')
  await page.waitForSelector('dialog.tour',{state:'detached'})
  assert.equal(await page.getAttribute('.views button:nth-child(2)','aria-pressed'),'true')
  await page.click('#leaveHangar')
  // The first race says how to look around, and carries on meanwhile.
  await page.locator('.cards button').first().click()
  await page.click('.actions .go')
  await page.click('#gridDraw button')
  await page.waitForSelector('.raceHint')
  const [hint,footer]=await Promise.all(['.raceHint','footer'].map(s=>page.locator(s).boundingBox()))
  assert.ok(hint.x>=0 && hint.x+hint.width<=size.width && hint.y+hint.height<=footer.y,`${name}: the hint covers the buttons`)
  if(shots)writeFileSync(`${shots}/${name}-race.jpg`,await page.screenshot({type:'jpeg',quality:75}))
  await page.click('#abortRace')
  await page.waitForSelector('.cards button')
  assert.equal(await page.locator('dialog.tour').count(),0)
  assert.deepEqual(errors,[])
  await page.close()
}
try{
  // One after the other, so the computer stays free for other work.
  const chosen=cases.filter(one=>process.argv.length<4 || process.argv.slice(3).some(want=>want===one[0]||want===nameOf(one)))
  assert.ok(chosen.length)
  for(const one of chosen)await play(one)
  console.log(`The tours passed in ${chosen.length} combinations of theme and size.`)
}finally{
  await browser.close()
  await server.close()
}
