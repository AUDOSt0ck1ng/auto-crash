// The catalogue of car cards: pictures, filters, favourites, picking one and the layout.
// node tests/cars-browser.mjs [chromium|webkit] [folder for pictures]
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {constants,setPriority} from 'node:os'
import * as playwright from 'playwright-core'
import {createServer} from 'vite'
import {starterId} from '../src/garage/looks.ts'
import {modelIds} from '../src/game/modelIds.ts'
import {skipTours} from './skipTours.mjs'

const [kind='chromium',shots]=process.argv.slice(2)
setPriority(constants.priority.PRIORITY_LOW)
const seat={position:[0,1.6,0],scale:1,pose:'seated'}
const cards=Array.from({length:24},(_,i)=>{
  const model=modelIds[i%modelIds.length]
  return {id:'car-'+i,card:{version:2,name:'測試車 '+i,model,skin:{id:starterId(model)},...(i%2&&{rider:'fox',seat})}}
})
cards.push({id:'lost',card:{version:2,name:'失落的車',model:'duck',skin:{id:'not-here',name:'不在這裡',revision:1}}})
const server=await createServer({server:{port:0},logLevel:'error'})
await server.listen()
const browser=await playwright[kind].launch(kind==='chromium'&&process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader']}:kind==='chromium'&&process.platform==='win32'?{args:['--enable-gpu','--use-angle=d3d11']}:{})
async function open(theme,size){
  const context=await browser.newContext({viewport:size}),page=await context.newPage(),errors=[]
  page.setDefaultTimeout(15000)
  page.on('pageerror',error=>errors.push(error.message))
  await skipTours(page)
  await page.addInitScript(([theme,cards])=>{
    if(!globalThis.location.host)return
    localStorage.setItem('autoCrash.theme',theme)
    localStorage.setItem('auto-crash.carCards.v2',cards)
  },[theme,JSON.stringify(cards)])
  await page.route('**/api/**',route=>route.fulfill({status:404}))
  await page.goto(server.resolvedUrls.local[0])
  await enter(page)
  return {page,async done(){
    assert.deepEqual(errors,[])
    await context.close()
  }}
}
async function enter(page){
  await page.getByText('開始玩',{exact:true}).click()
  await page.click('#paint')
  await page.click('.views button:first-child')
  await page.click('#openCars')
  await page.locator('.carGallery .carPhoto img').first().waitFor()
}
const names=page=>page.locator('.carTile strong').allTextContents()
try{
  for(const [name,theme,size] of [['pitwall','pitwall',{width:1280,height:800}],['paddock','paddock',{width:1080,height:1500}],
    ['toybox','toybox',{width:1280,height:800}],['phone','pitwall',{width:390,height:800}]]){
    const {page,done}=await open(theme,size)
    await page.waitForTimeout(1500)
    if(shots)writeFileSync(`${shots}/${kind}-cars-${name}.png`,await page.screenshot())
    const box=await page.locator('.carGallery').boundingBox()
    assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=size.width+1&&box.y+box.height<=size.height+1,name+': off screen')
    assert.deepEqual(await page.evaluate(()=>[...globalThis.document.querySelectorAll('.carGallery,.carGrid,.carModels,.carFilters')]
      .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className)),[],name+': scrolls sideways')
    await done()
  }
  const {page,done}=await open('pitwall',{width:1280,height:800})
  assert.equal((await names(page)).length,25)
  // Only what is seen gets drawn, and no two models look the same.
  const pictures=await page.locator('.carGallery .carPhoto img').evaluateAll(images=>images.map(i=>i.src))
  assert.ok(pictures.length<25)
  assert.ok(new Set(pictures).size>=Math.min(pictures.length,modelIds.length))
  assert.match(await page.locator('.carTile',{hasText:'失落的車'}).textContent(),/缺少造型/)
  await page.click('.carGallery [data-model=duck]')
  const ducks=cards.filter(({card})=>card.model==='duck')
  assert.deepEqual(await names(page),ducks.map(({card})=>card.name))
  assert.equal(await page.textContent('.carGallery [data-model=duck] b'),String(ducks.length))
  await page.selectOption('.carFilters select','with')
  assert.deepEqual(await names(page),ducks.filter(({card})=>card.rider).map(({card})=>card.name))
  // Nobody is a favourite yet. The way out clears everything.
  await page.click('.onlyFavorites')
  assert.match(await page.textContent('.carNone'),/還沒有最愛/)
  await page.click('.carNone button')
  assert.equal((await names(page)).length,25)
  await page.fill('.carFilters input','測試車 17')
  assert.deepEqual(await names(page),['測試車 17'])
  await page.click('.carStar')
  assert.equal(await page.getAttribute('.carStar','aria-pressed'),'true')
  await page.fill('.carFilters input','')
  await page.click('.onlyFavorites')
  assert.deepEqual(await names(page),['測試車 17'])
  // Stays after a reload, and picking one puts it on the turntable.
  await page.reload()
  await enter(page)
  await page.click('.onlyFavorites')
  await page.click('.carPick')
  await page.waitForSelector('.carGallery',{state:'detached'})
  assert.equal(await page.textContent('.bayLabel strong'),'測試車 17')
  assert.match(await page.textContent('.carNow'),/測試車 17.*狐狸/)
  if(shots)writeFileSync(`${shots}/${kind}-cars-side.png`,await page.screenshot())
  await page.click('#openCars')
  assert.equal(await page.locator('.carPick[aria-pressed=true]:focus').count(),1)
  await page.keyboard.press('Escape')
  await page.waitForSelector('.carGallery',{state:'detached'})
  assert.ok(await page.isVisible('#paintEditor'))
  // Deleting the card takes its star along.
  await page.click('.cardTools summary')
  await page.click('#removeCar')
  await page.click('.garageRemoval [value=remove]')
  await page.waitForFunction(()=>globalThis.document.querySelector('#openCars b').textContent==='24')
  assert.equal(await page.evaluate(()=>localStorage.getItem('auto-crash.favoriteCars')),'[]')
  await done()
  console.log('✔ the car catalogue')
}finally{
  await browser.close()
  await server.close()
}
