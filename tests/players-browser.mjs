// Races with made-up people (?players, development server only) in every theme, wide and tall.
// Give a folder to keep a picture of every step, and themes to run only those.
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {skipTours} from './skipTours.mjs'

const shots=process.argv[2]
const wide={width:1280,height:800},tall={width:1080,height:1920}
const cases=[
  {theme:'pitwall',size:wide,mode:'chaos',seat:'4'},
  {theme:'pitwall',size:tall,mode:'race',seat:'1'},
  {theme:'paddock',size:wide,mode:'race',seat:'watch'},
  {theme:'paddock',size:tall,mode:'chaos',seat:'0'},
  {theme:'toybox',size:wide,mode:'chaos',seat:'watch'},
  {theme:'toybox',size:tall,mode:'race',seat:'3'}
]
const server=await createServer({server:{port:0},logLevel:'error'})
await server.listen()
const url=server.resolvedUrls.local[0]
const browser=await chromium.launch(process.platform==='win32'?{args:['--enable-gpu','--use-angle=d3d11']}:{})

// Everything in a panel stays inside it, and nothing the players typed became an element.
async function tidy(page,panel,what){
  const problems=await page.evaluate(panel=>{
    const box=globalThis.document.querySelector(panel),outer=box.getBoundingClientRect(),found=[]
    if(outer.left<0||outer.top<0||outer.right>globalThis.innerWidth+1||outer.bottom>globalThis.innerHeight+1)found.push('panel off screen')
    if(box.scrollWidth>box.clientWidth+1)found.push('panel scrolls sideways')
    for(const row of box.querySelectorAll('.row,li')){
      const {left,right,height}=row.getBoundingClientRect()
      // Cars that keep tying roll again and again, and their dice wrap.
      if(height>(row.querySelectorAll('svg').length>3?120:70))found.push(`row ${Math.round(height)} px high: ${row.textContent}`)
      for(const part of row.children){
        const r=part.getBoundingClientRect()
        if(r.width && (r.left<left-1||r.right>right+1))found.push(`sticks out: ${part.textContent}`)
      }
      const name=row.querySelector('.who span')
      if(name && name.scrollWidth>name.clientWidth+1 && name.clientWidth<56)found.push(`name squeezed: ${row.textContent}`)
    }
    for(const tag of box.querySelectorAll('.who .tag'))if(globalThis.getComputedStyle(tag).backgroundImage!=='none')found.push('a pattern behind '+tag.textContent)
    if(panel==='.results')for(const small of box.querySelectorAll('.row>small'))if(small.scrollWidth>small.clientWidth+1)found.push(`result cut: ${small.textContent}`)
    if(box.querySelector('.who b,strong b'))found.push('markup in a name')
    return found
  },panel)
  assert.deepEqual(problems,[],what)
}
async function begin(page){
  await page.locator('.cards button').first().click()
  await page.clock.pauseAt(await page.evaluate(()=>Date.now())+8000)
  await page.click('.actions .go')
  await page.waitForSelector('#gridDraw')
  await page.clock.fastForward(700)
}
async function go(page){
  await page.click('#gridDraw button')
  await page.clock.resume()
  await page.waitForSelector('#abortRace')
  await page.waitForSelector('#countdown',{state:'detached'})
}
const all=(page,selector)=>page.locator(selector).allTextContents()
async function play({theme,size,mode,seat}){
  const name=`${theme}-${size===tall?'tall':'wide'}-${mode}-${seat}`,errors=[]
  const page=await browser.newPage({viewport:size})
  await skipTours(page)
  page.setDefaultTimeout(30000)
  page.on('pageerror',error=>errors.push(error.message))
  const snap=async step=>{if(shots)writeFileSync(`${shots}/${name}-${step}.jpg`,await page.screenshot({type:'jpeg',quality:85}))}
  await page.addInitScript(theme=>localStorage.setItem('autoCrash.theme',theme),theme)
  await page.clock.install()
  await page.goto(url+'?players='+seat)
  await page.waitForSelector('.cards button')
  if(mode==='chaos'){
    await page.click('#editRace')
    await page.click('[data-mode=chaos]')
    await page.click('#done')
  }
  await begin(page)
  const cars=mode==='chaos'?8:4,me=seat==='watch'?-1:Number(seat)
  const drawn=await all(page,'#gridDraw li strong')
  assert.equal(drawn.length,cars)
  drawn.forEach((text,i)=>assert.equal(/（你）$/.test(text),i===me,text))
  assert.match(drawn[cars-2],/（電腦）$/)
  if(mode==='chaos')assert.ok(drawn.includes('<b>阿凱</b>'))
  await tidy(page,'#gridDraw',`${name} draw`)
  await snap('1-draw')
  await go(page)
  await page.clock.fastForward(9000)
  await page.waitForTimeout(500)
  // The small panel holds the own car, or the followed one for a spectator.
  await tidy(page,'aside',`${name} race`)
  assert.equal(await page.locator('aside .row').count(),1)
  await page.keyboard.down('Tab')
  await page.waitForSelector('aside.full')
  await tidy(page,'aside',`${name} status panel`)
  const rows=await all(page,'aside .row .who')
  assert.equal(rows.length,cars)
  assert.equal(rows.filter(r=>r.endsWith('(你)')).length,me<0?0:1)
  assert.equal(await page.locator('aside .row.me').count(),me<0?0:1)
  await page.keyboard.up('Tab')
  await page.waitForSelector('aside.mini')
  if(me>=0)assert.equal(await page.textContent('footer .follow .name'),'阿德')
  if(mode==='chaos'){
    const score=await page.textContent('.teamScore')
    assert.match(score,me<0?/藍隊.*紅隊/:/我方.*敵方/)
    const color=await page.locator('.teamScore span').first().evaluate(e=>e.style.getPropertyValue('--team'))
    assert.equal(color,me>=4?'#ff4b4b':'#2f9bff')
  }
  await snap('2-race')
  await page.clock.fastForward(900000)
  await page.waitForSelector('.results')
  await page.waitForTimeout(300)
  await tidy(page,'.results',`${name} results`)
  await snap('3-results')
  const ranking=await all(page,'.results .row .who')
  // The stored race replays with the same people.
  await page.click('#replay')
  await page.waitForSelector('#scrub')
  await page.click('#pauseRace')
  await page.locator('#scrub input').evaluate(range=>{
    range.value=range.max
    range.dispatchEvent(new Event('input'))
  })
  await page.keyboard.down('Tab')
  await page.waitForSelector('aside.full')
  assert.deepEqual((await all(page,'aside .row .who')).toSorted(),ranking.toSorted())
  await page.keyboard.up('Tab')
  assert.equal(await page.locator('#scrub .mark b').count(),0)
  await page.click('#abortRace')
  await page.click('#menuButton')
  await page.click('#records')
  assert.match(await page.textContent('#history li small'),new RegExp(`^${mode==='race'?3:me<0?6:7} 人 · `))
  await page.keyboard.press('Escape')
  // Alone again: stock names, and nothing of the others left on the cars.
  await page.evaluate(()=>globalThis.history.replaceState(null,'','/'))
  await begin(page)
  assert.equal((await all(page,'#gridDraw li strong'))[0],'赤焰（你）')
  await go(page)
  await page.keyboard.down('Tab')
  await page.waitForSelector('aside.full')
  assert.deepEqual((await all(page,'aside .row .who')).filter(r=>/你|電腦/.test(r)),['赤焰(你)'])
  await page.keyboard.up('Tab')
  await snap('4-alone')
  const alone=await page.evaluate(()=>localStorage.getItem('auto-crash.history'))
  assert.ok(alone)
  assert.deepEqual(errors,[])
  await page.close()
}
try{
  const chosen=cases.filter(c=>process.argv.length<4 || process.argv.slice(3).includes(c.theme))
  assert.ok(chosen.length)
  // One load first, so the server has everything ready before the pages ask for it at once.
  const first=await browser.newPage()
  await first.goto(url)
  await first.waitForSelector('#goPlay')
  await first.close()
  // One after the other, so the computer stays free for other work.
  for(const one of chosen)await play(one)
  console.log(`Races with several people passed in ${chosen.length} combinations of theme, size and seat.`)
}finally{
  await browser.close()
  await server.close()
}
