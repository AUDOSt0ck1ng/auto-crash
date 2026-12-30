// The community gallery and the one way in for files of every kind.
// node tests/community-browser.mjs [chromium|webkit] [folder for pictures] [part of a step's name]
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {constants,setPriority} from 'node:os'
import * as playwright from 'playwright-core'
import {createServer} from 'vite'
import {animalPost} from '../src/garage/animalPost.ts'
import {casterJson,casterPost} from '../src/commentary/casterText.ts'
import {animal} from './animalFixture.mjs'
import {skipTours} from './skipTours.mjs'

const [kind='chromium',shots,only='']=process.argv.slice(2)
setPriority(constants.priority.PRIORITY_LOW)
const site='https://github.com/AUDOSt0ck1ng/auto-crash/discussions/'
const skin=(id,name)=>({version:1,revision:1,id,name,model:'duck',body:'duck',description:'湯還是熱的。',
  paintable:['body','rim','bill'],defaults:{body:'#ffcc08',rim:'#ffffff',bill:'#ff5519'}})
const evil='<img src=x onerror=window.hacked=1>'
const cards={
  car:{version:2,name:'當歸鴨',author:'阿明',description:'請於湯汁耗盡前抵達。',model:'duck',skin:skin('soup','湯碗')},
  skin:skin('ginger','薑母鴨'),
  animal:await animal({name:'柯基',author:'小美'}),
  caster:JSON.parse(casterJson({name:'深夜阿伯',persona:evil,gags:['又撞了','先進廣告']}))
}
const block=data=>'```json\n'+JSON.stringify(data)+'\n```'
const post=(number,body,login='tester')=>({number,title:'作品 '+number,body,author:{login}})
const posts=[
  post(1,block(cards.car)+'\n\n<!-- auto-crash-preview data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA -->'),
  post(2,animalPost(cards.animal,'')),
  post(3,casterPost(cards.caster).body),
  post(4,'```json\n{oops\n```'),
  post(5,'```json\nnull\n```'),
  post(6,'大家好，只是閒聊'),
  post(7,block(cards.skin)),
  post(8,block({...cards.car,name:'綠吉普',model:'jeep',skin:{id:'starter-jeep'}}))
]
const page1={discussions:{nodes:posts,pageInfo:{hasNextPage:true,endCursor:'next'}},discussion:null,discussionCategories:{nodes:[]}}
const page2={...page1,discussions:{nodes:[posts[0],post(9,block({...cards.car,name:'第二頁的車'}))],pageInfo:{hasNextPage:false,endCursor:null}}}

const server=await createServer({server:{port:0},logLevel:'error'})
await server.listen()
const browser=await playwright[kind].launch(kind==='chromium'&&process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader']}:kind==='chromium'&&process.platform==='win32'?{args:['--enable-gpu','--use-angle=d3d11']}:{})
// home: there is a dev server with casters behind the page.
async function open({size={width:1280,height:800},theme='pitwall',home=false,answer}={}){
  const context=await browser.newContext({viewport:size,acceptDownloads:true}),page=await context.newPage(),errors=[],asked=[]
  const people=[{id:'old',avatar:null,name:'老前輩',persona:'',gags:[],agent:'codex',dub:'windows',voice:null,simplify:false}]
  page.setDefaultTimeout(15000)
  page.on('pageerror',error=>errors.push(error.message))
  await skipTours(page)
  await page.addInitScript(theme=>{if(globalThis.location.host)localStorage.setItem('autoCrash.theme',theme)},theme)
  await page.route('**/api/**',async route=>{
    const url=new URL(route.request().url()),path=url.pathname
    if(path==='/api/github/community'){
      const number=url.searchParams.get('number'),after=url.searchParams.get('after')
      asked.push(number?'#'+number:after||'first')
      const json=await answer?.(asked.at(-1))??(number?{...page1,discussion:posts.find(p=>p.number===Number(number))??null}:after?page2:page1)
      return route.fulfill({json}).catch(()=>{})
    }
    if(home&&path==='/api/commentary/status')return route.fulfill({json:{enabled:true,tts:true,prompt:true,
      agents:[{name:'codex',found:true}],dubs:[{name:'windows',provider:'edge',found:true}],cards:people}})
    if(home&&path==='/api/commentary/cards'){
      const made={id:'new',avatar:null,...route.request().postDataJSON()}
      people.push(made)
      return route.fulfill({json:made})
    }
    return route.fulfill({status:404})
  })
  await page.goto(server.resolvedUrls.local[0])
  await page.getByText('開始玩',{exact:true}).click()
  return Object.assign(page,{asked,people,done:async()=>{
    assert.deepEqual(errors,[])
    assert.equal(await page.evaluate(()=>globalThis.hacked),undefined)
    await context.close()
  }})
}
const menu=async page=>{
  await page.click('#menuButton')
  await page.click('#community')
  await page.locator('.workTile').first().waitFor()
}
const hangar=async(page,tab)=>{
  await page.click('#paint')
  if(tab)await page.getByRole('button',{name:tab,exact:true}).click()
}
const file=(data,name='card.json')=>({name,mimeType:'application/json',buffer:Buffer.from(typeof data==='string'?data:JSON.stringify(data))})
async function choose(page,selector,data,name){
  const waiting=page.waitForEvent('filechooser')
  await page.click(selector)
  await (await waiting).setFiles(file(data,name))
}
const names=page=>page.locator('.workTile strong').allTextContents()
const side=page=>page.locator('.workSide')
const stored=page=>page.evaluate(async()=>{
  const {indexedDB}=globalThis
  const count=(name,store)=>new Promise(resolve=>{
    const request=indexedDB.open(name)
    request.onsuccess=()=>{
      const db=request.result
      if(!db.objectStoreNames.contains(store)){db.close();return resolve(0)}
      const all=db.transaction(store).objectStore(store).count()
      all.onsuccess=()=>{db.close();resolve(all.result)}
    }
  })
  const dbs=(await indexedDB.databases()).map(d=>d.name)
  const find=async word=>{
    const name=dbs.find(n=>n.includes(word))
    if(!name)return 0
    const store=await new Promise(resolve=>{const r=indexedDB.open(name);r.onsuccess=()=>{const s=r.result.objectStoreNames[0];r.result.close();resolve(s)}})
    return store?count(name,store):0
  }
  return {cars:JSON.parse(localStorage.getItem('auto-crash.carCards.v2')??'[]').length,skins:await find('skin'),animals:await find('animals')}
})
const snap=async(page,name)=>{if(shots)writeFileSync(`${shots}/${kind}-community-${name}.png`,await page.screenshot())}
async function step(name,run){
  if(!name.includes(only))return
  const from=performance.now()
  await run()
  console.log(`✔ ${name} (${((performance.now()-from)/1000).toFixed(1)} s)`)
}
try{
  await step('one file button takes every kind',async()=>{
    const page=await open({home:true})
    await hangar(page,'車輛卡')
    const none=await stored(page)
    for(const [type,label,keep] of [['car','車輛卡','收進車輛圖鑑'],['skin','造型','收進造型圖鑑'],['animal','動物卡','收進動物圖鑑'],['caster','主播卡','加入主播名單']]){
      const before=await stored(page)
      if(!await page.isVisible('.cardTools'))await page.getByRole('button',{name:'車輛卡',exact:true}).click()
      await page.click('.cardTools summary')
      await choose(page,'#importCar',cards[type])
      await page.locator('.cardImport [role=status]',{hasText:'認出來了：'+label}).waitFor()
      const button=page.locator('.cardImport').getByRole('button',{name:keep})
      await button.waitFor()
      assert.deepEqual(await stored(page),before,type+': stored before anybody agreed')
      await page.waitForFunction(()=>!globalThis.document.querySelector('.paneActions').inert)
      if(type==='caster')assert.equal(await page.textContent('.paneWords'),evil)
      // Twice, as fast as a hand can.
      await button.evaluate(b=>{b.click();b.click()})
      await page.waitForSelector('.cardImport',{state:'detached'})
      if(type==='car')assert.equal(await page.textContent('.bayLabel strong'),'當歸鴨')
      if(type==='skin')assert.match(await page.textContent('.bayLabel small'),/薑母鴨/)
    }
    assert.deepEqual(none,{cars:0,skins:0,animals:0})
    assert.deepEqual(await stored(page),{cars:1,skins:2,animals:1})
    assert.deepEqual(page.people.map(p=>p.name),['老前輩','深夜阿伯'])
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('auto-crash.commentary')).caster),'old')
    await page.done()
  })

  await step('files that cannot come in say why',async()=>{
    const page=await open()
    await hangar(page,'外觀造型')
    await choose(page,'#importLook','{oops','broken.json')
    const status=page.locator('.cardImport [role=status].bad')
    await status.waitFor()
    assert.match(await status.textContent(),/^無法匯入「broken\.json」：檔案內容不是 JSON/)
    for(const [data,why] of [[{version:1,config:{},results:[]},/比賽紀錄/],[{hello:1},/認不出/],[{...cards.animal,glb:'A'.repeat(82000)},/動物卡.*80 KB/]]){
      await choose(page,'.cardImport .another',data,'x.json')
      await page.waitForFunction(why=>new RegExp(why).test(globalThis.document.querySelector('.cardImport .bad')?.textContent),why.source)
      assert.equal(await page.locator('.paneActions button').count(),0)
    }
    // The public site has nowhere to keep a caster.
    await choose(page,'.cardImport .another',cards.caster)
    const waiting=page.waitForEvent('download')
    await page.getByRole('button',{name:'下載 JSON'}).click()
    assert.equal((await waiting).suggestedFilename(),'深夜阿伯.caster.json')
    assert.match(await page.textContent('.cardPane .warn'),/線上版不能存主播/)
    await page.keyboard.press('Escape')
    await page.waitForSelector('.cardImport',{state:'detached'})
    assert.ok(await page.isVisible('#paintEditor'))
    await page.done()
  })

  await step('a full browser keeps nothing of a car',async()=>{
    const page=await open()
    await hangar(page,'車輛卡')
    await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')}})
    await page.click('.cardTools summary')
    await choose(page,'#importCar',cards.car)
    await page.getByRole('button',{name:'收進車輛圖鑑'}).click()
    await page.locator('.paneError:not(:empty)').waitFor()
    assert.deepEqual(await stored(page),{cars:0,skins:0,animals:0})
    await page.done()
  })

  await step('the gallery shows, filters and keeps',async()=>{
    const page=await open({home:true})
    await menu(page)
    const all=['當歸鴨','柯基','深夜阿伯','綠吉普']
    assert.deepEqual(await names(page),all)
    assert.equal(await page.getAttribute('.workKinds button:first-child','aria-pressed'),'true')
    // The first one is open already.
    assert.equal(await side(page).locator('h3').textContent(),'當歸鴨')
    assert.equal(await side(page).locator('a').getAttribute('href'),site+'1')
    await page.getByRole('button',{name:'主播',exact:true}).click()
    assert.deepEqual(await names(page),['深夜阿伯'])
    assert.equal(await side(page).locator('.paneWords').textContent(),evil)
    assert.equal(await page.isVisible('.workModels'),false)
    await page.getByRole('button',{name:'車輛',exact:true}).click()
    assert.deepEqual(await names(page),['當歸鴨','綠吉普'])
    await page.click('.workModels [data-model=jeep]')
    assert.deepEqual(await names(page),['綠吉普'])
    await page.getByRole('button',{name:'全部',exact:true}).click()
    await page.fill('.gallery input','又撞了')
    assert.deepEqual(await names(page),['深夜阿伯'])
    // Nothing here, but there may be on the next page.
    await page.fill('.gallery input','第二頁')
    assert.deepEqual(await names(page),[])
    assert.ok(await page.isVisible('.noWorks'))
    assert.deepEqual(page.asked,['first'])
    await page.click('.moreWorks')
    await page.locator('.workTile',{hasText:'第二頁的車'}).waitFor()
    assert.deepEqual(page.asked,['first','next'])
    assert.equal(await page.locator('.moreWorks').count(),0)
    await page.fill('.gallery input','')
    assert.deepEqual(await names(page),[...all,'第二頁的車'])
    // Kept, and the gallery stays for the next one.
    await page.locator('.workTile',{hasText:'當歸鴨'}).click()
    await side(page).getByRole('button',{name:'收進車輛圖鑑'}).click()
    await page.locator('.workTile',{hasText:'當歸鴨'}).locator('.workOwned').waitFor()
    assert.match(await side(page).textContent(),/已經在你的收藏裡/)
    await page.locator('.workTile',{hasText:'柯基'}).click()
    await side(page).locator('canvas').waitFor()
    await side(page).getByRole('button',{name:'收進動物圖鑑'}).click()
    await page.locator('.workTile',{hasText:'柯基'}).locator('.workOwned').waitFor()
    await page.locator('.workTile',{hasText:'深夜阿伯'}).click()
    await side(page).getByRole('button',{name:'加入主播名單'}).click()
    await page.locator('.workTile',{hasText:'深夜阿伯'}).locator('.workOwned').waitFor()
    // A file goes in the same preview.
    await choose(page,'.importFile',cards.skin)
    await side(page).getByRole('button',{name:'收進造型圖鑑'}).waitFor()
    assert.match(await side(page).textContent(),/認出來了：造型/)
    await page.keyboard.press('Escape')
    await page.waitForSelector('.gallery',{state:'detached'})
    // The card kept without the hangar is there, and the gallery remembers what is owned.
    await hangar(page,'車輛卡')
    await page.waitForFunction(()=>globalThis.document.querySelector('#openCars b').textContent==='1')
    await page.click('#browseWorks')
    await page.locator('.workOwned').first().waitFor()
    assert.deepEqual(await names(page),['當歸鴨','綠吉普'])
    // From the hangar a car goes straight on the turntable.
    await page.locator('.workTile',{hasText:'綠吉普'}).click()
    await side(page).getByRole('button',{name:'收進車輛圖鑑'}).click()
    await page.waitForSelector('.gallery',{state:'detached'})
    assert.equal(await page.textContent('.bayLabel strong'),'綠吉普')
    await page.click('#editCar')
    assert.ok(await page.isDisabled('#browseWorks'))
    await page.click('#cancelCar')
    assert.equal(await page.isDisabled('#browseWorks'),false)
    // Choosing for a seat starts with the animals.
    await page.getByRole('button',{name:'外觀造型',exact:true}).click()
    await page.click('#crewFold > summary')
    await page.locator('.crew:visible .crewAdd').click()
    await page.click('.browseAnimals')
    await page.locator('.workTile').waitFor()
    assert.deepEqual(await names(page),['柯基'])
    await side(page).getByRole('button',{name:'上車',exact:true}).click()
    await page.waitForFunction(()=>!globalThis.document.querySelector('.gallery,.animalGallery'))
    assert.deepEqual(await page.locator('.crew:visible .crewName').allTextContents(),['柯基'])
    await page.done()
  })

  await step('the hangar hears of everything that is kept',async()=>{
    const page=await open(),count=n=>page.waitForFunction(n=>globalThis.document.querySelector('#openCars b').textContent===n,n)
    let release
    const held=new Promise(resolve=>{release=resolve}),saved=[]
    // A slow server for the car cards.
    await page.route('**/api/car-cards',async route=>{
      if(route.request().method()==='GET')return route.fulfill({json:saved})
      if(saved.length)await held
      const entry={id:'car-'+saved.length,card:route.request().postDataJSON()}
      saved.push(entry)
      return route.fulfill({json:entry})
    })
    // Kept from the lobby, between two visits.
    await hangar(page,'車輛卡')
    await page.getByText('還沒有收藏',{exact:false}).waitFor()
    await page.click('#leaveHangar')
    await menu(page)
    await side(page).getByRole('button',{name:'收進車輛圖鑑'}).click()
    await page.locator('.workOwned').waitFor()
    await page.click('.gallery .close')
    await hangar(page,'車輛卡')
    await count('1')
    // Closed before the next one is stored.
    await page.click('.cardTools summary')
    await choose(page,'#importCar',{...cards.car,name:'慢郵件'})
    await page.getByRole('button',{name:'收進車輛圖鑑'}).click()
    await page.click('.cardImport .close')
    await page.waitForSelector('.cardImport',{state:'detached'})
    const shown=await page.textContent('.bayLabel strong')
    release()
    await count('2')
    // It joins the list without taking the turntable.
    assert.equal(await page.textContent('.bayLabel strong'),shown)
    await page.getByRole('button',{name:'外觀造型',exact:true}).click()
    await page.click('#skinWall [data-model=duck]')
    assert.match((await page.locator('.skinGrid').textContent()),/湯碗/)
    await page.done()
  })

  await step('skins are picked from their pictures',async()=>{
    const page=await open(),fleet=()=>page.textContent('.fleet [aria-pressed=true]')
    const shown=()=>page.locator('.skinGrid .skinTile').evaluateAll(tiles=>tiles.map(t=>t.dataset.skin))
    const worn=()=>page.locator('.skinGrid [aria-pressed=true]').evaluateAll(tiles=>tiles.map(t=>t.dataset.skin))
    const filter=()=>page.getAttribute('#skinWall [data-model][aria-pressed=true]','data-model')
    await hangar(page,'外觀造型')
    assert.deepEqual([await filter(),await shown(),await worn()],['standard',['starter-standard'],['starter-standard']])
    for(let i=0;i<8;i++){
      await choose(page,'#importLook',{...cards.skin,id:'s'+i,name:'造型 '+i})
      await page.getByRole('button',{name:'收進造型圖鑑'}).click()
      await page.waitForSelector('.cardImport',{state:'detached'})
      assert.deepEqual(await worn(),['s'+i])
    }
    // What came in last is in view, with its picture.
    await page.waitForFunction(()=>globalThis.document.querySelector('[data-skin=s7] img')?.naturalWidth>0)
    assert.ok(await page.evaluate(()=>{
      const box=s=>globalThis.document.querySelector(s).getBoundingClientRect()
      return box('[data-skin=s7]').bottom<=box('.skinGrid').bottom+1
    }))
    await snap(page,'skins')
    assert.deepEqual([await filter(),(await shown())[0]],['duck','starter-duck'])
    // Everything: a skin of another model takes the car along, and the filter stays.
    await page.click('#skinWall [data-model=""]')
    assert.equal((await shown()).length,14)
    await page.click('[data-skin=starter-jeep]')
    assert.deepEqual([await fleet(),await filter(),await worn()],['越野吉普','',['starter-jeep']])
    assert.match(await page.textContent('.bayLabel small'),/森林綠/)
    await page.locator('.fleet button',{hasText:'橡皮鴨'}).click()
    assert.deepEqual([await filter(),await worn()],['',['starter-duck']])
    // One model: the filter follows the car.
    await page.click('#skinWall [data-model=duck]')
    await page.locator('.fleet button',{hasText:'微型'}).click()
    assert.equal((await shown()).length,1)
    await page.locator('.fleet button',{hasText:'橡皮鴨'}).click()
    // The keyboard keeps its place, and the list does not jump.
    await page.focus('[data-skin=s3]')
    await page.keyboard.press('Enter')
    assert.deepEqual(await worn(),['s3'])
    assert.equal(await page.evaluate(()=>globalThis.document.activeElement.dataset.skin),'s3')
    await page.click('#removeLook')
    await page.click('.garageRemoval [value=remove]')
    await page.locator('[data-skin=s3]').waitFor({state:'detached'})
    assert.deepEqual(await worn(),['starter-duck'])
    // Who drives is on the fold, open or not.
    assert.equal(await page.textContent('#crewFold > summary'),'動物駕駛 · 沒有')
    assert.equal(await page.isVisible('.crewAdd'),false)
    await page.click('#crewFold > summary')
    await page.click('.crewAdd')
    await page.click('[data-rider=fox]')
    await page.waitForSelector('.animalGallery',{state:'detached'})
    assert.equal(await page.textContent('#crewFold > summary'),'動物駕駛 · 狐狸')
    await page.click('#toCard')
    // Being edited, the card must not lose its skin.
    assert.ok(await page.locator('.skinGrid .skinTile').evaluateAll(tiles=>tiles.every(t=>t.disabled)))
    await page.click('#cancelCar')
    await page.done()
  })

  await step('the numbers fold out under the name',async()=>{
    const page=await open(),toggle='#numbersToggle'
    const numbers=()=>page.locator('.specs dd').allTextContents()
    await hangar(page)
    // Skins come first, and there is no tab for the numbers.
    assert.deepEqual(await page.locator('.views button').allTextContents(),['車輛卡','外觀造型'])
    assert.ok(await page.isVisible('.skinGrid'))
    assert.equal(await page.isVisible('.specs'),false)
    await page.click(toggle)
    assert.deepEqual(await numbers(),['140.4 km/h','79.2 km/h','12','1','2%','4%'])
    assert.equal(await page.locator('.specs .against').count(),0)
    await page.locator('.fleet button',{hasText:'微型'}).click()
    assert.deepEqual(await numbers(),['133.2 km/h−7.2','82.8 km/h+3.6','8.9−3.1','0.7−0.3','1.4%−0.6','7.5%+3.5'])
    // Losses are better when they are low, weight is neither.
    assert.deepEqual(await page.locator('.specs dd small').evaluateAll(all=>all.map(e=>e.className)),['worse','better','worse','','better','worse'])
    assert.match(await page.textContent('.specs'),/標準型/)
    await snap(page,'numbers')
    // Raced right from the skins, and nothing is kept as a card.
    await choose(page,'#importLook',cards.skin)
    await page.getByRole('button',{name:'收進造型圖鑑'}).click()
    await page.waitForSelector('.cardImport',{state:'detached'})
    await page.click('#equip')
    await page.waitForSelector('#paintEditor',{state:'detached'})
    assert.equal(await page.textContent('#modelName strong'),'橡皮鴨')
    assert.equal((await stored(page)).cars,0)
    // Open again next time, against the new car. Its skin is still on, also after a look at another model.
    await page.click('#paint')
    const worn=()=>page.getAttribute('.skinGrid [aria-pressed=true]','data-skin')
    assert.ok(await page.isVisible('.specs'))
    assert.match(await page.textContent('.specs'),/這款就是目前的出賽車輛/)
    assert.equal(await worn(),'ginger')
    await page.locator('.fleet button',{hasText:'越野吉普'}).click()
    assert.equal(await worn(),'starter-jeep')
    await page.locator('.fleet button',{hasText:'橡皮鴨'}).click()
    assert.equal(await worn(),'ginger')
    // Taken away, it leaves the starter behind.
    await page.click('#removeLook')
    await page.click('.garageRemoval [value=remove]')
    await page.locator('[data-skin=ginger]').waitFor({state:'detached'})
    assert.equal(await worn(),'starter-duck')
    await page.click(toggle)
    assert.equal(await page.isVisible('.specs'),false)
    await page.done()
  })

  await step('the numbers fit every theme and leave the car in view',async()=>{
    for(const theme of ['pitwall','paddock','toybox'])for(const [name,size] of [['wide',{width:1280,height:800}],['tall',{width:1080,height:1920}],['phone',{width:390,height:760}],['low',{width:800,height:360}]]){
      const page=await open({theme,size}),over=size.width<1010
      await hangar(page)
      await page.locator('.fleet button',{hasText:'微型'}).click()
      await page.click('#numbersToggle')
      await page.waitForTimeout(700)
      const found=await page.evaluate(()=>{
        const box=s=>globalThis.document.querySelector(s).getBoundingClientRect(),stage=box('.turntable'),numbers=box('.specs'),toggle=box('#numbersToggle'),out=[]
        for(const [what,b] of [['numbers',numbers],['toggle',toggle]])if(b.left<stage.left-1||b.right>stage.right+1||b.top<stage.top-1||b.bottom>stage.bottom+1)out.push(what+' outside')
        const e=globalThis.document.querySelector('.specs')
        if(e.scrollWidth>e.clientWidth+1)out.push('sideways')
        if(!globalThis.document.elementFromPoint(toggle.x+toggle.width/2,toggle.y+toggle.height/2)?.closest('#numbersToggle'))out.push('toggle covered')
        return out
      })
      assert.deepEqual(found,[],theme+' '+name)
      await snap(page,'numbers-'+theme+'-'+name)
      if(over){
        // Escape uncovers the car first, and the next visit starts without them.
        await page.keyboard.press('Escape')
        assert.equal(await page.isVisible('.specs'),false)
        assert.ok(await page.isVisible('#paintEditor'))
      }
      await page.done()
    }
  })

  await step('pictures wait until they are scrolled to, and a missing animal opens the fold',async()=>{
    const page=await open()
    await page.evaluate(card=>localStorage.setItem('auto-crash.carCards.v2',JSON.stringify([{id:'a',card}])),
      {version:2,name:'沒有柯基',model:'duck',skin:{id:'starter-duck'},rider:'pet:gone@1',seat:{position:[0,1.5,0],scale:1,pose:'seated'},animalNames:{'pet:gone@1':'柯基'}})
    await hangar(page,'車輛卡')
    await page.click('#openCars')
    await page.click('.carPick')
    await page.click('#editPaint')
    assert.equal(await page.textContent('#crewFold > summary'),'動物駕駛 · 柯基')
    assert.ok(await page.isVisible('.crewImport'))
    await page.click('#crewFold > summary')
    await page.click('[data-skin=starter-duck]')
    assert.equal(await page.isVisible('.crewAdd'),false)
    await page.setViewportSize({width:1000,height:420})
    await page.click('#skinWall [data-model=""]')
    await page.waitForFunction(()=>globalThis.document.querySelector('[data-skin=starter-standard] img'))
    await page.waitForTimeout(400)
    const last=page.locator('.skinGrid .skinTile').last()
    assert.equal(await last.locator('img').count(),0)
    await last.scrollIntoViewIfNeeded()
    await last.locator('img').waitFor()
    await page.done()
  })

  await step('the pictures fit every theme and a phone',async()=>{
    for(const theme of ['pitwall','paddock','toybox'])for(const [name,size] of [['wide',{width:1280,height:800}],['phone',{width:390,height:760}],['narrow',{width:560,height:420}]]){
      const page=await open({theme,size})
      await hangar(page,'外觀造型')
      await page.click('#skinWall [data-model=""]')
      await page.locator('.skinGrid img').first().waitFor()
      await page.waitForTimeout(300)
      assert.deepEqual(await page.evaluate(()=>[...globalThis.document.querySelectorAll('.palette,.skinGrid,#skinWall .carModels,.skinTile,html')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className||e.tagName)),[],theme+' '+name)
      await snap(page,'wall-'+theme+'-'+name)
      await page.done()
    }
  })

  await step('late answers do not replace newer ones',async()=>{
    let release
    const held=new Promise(resolve=>{release=resolve})
    const page=await open({answer:async asked=>{if(asked==='first')await held}})
    await page.click('#menuButton')
    await page.click('#community')
    // Nothing is known yet, which is not the same as nothing found.
    await page.getByRole('button',{name:'動物',exact:true}).click()
    assert.equal(await page.textContent('.noWorks'),'載入中…')
    await page.fill('.gallery input',site+'8')
    await page.keyboard.press('Enter')
    await page.locator('.workTile').waitFor()
    release()
    await page.waitForTimeout(300)
    assert.deepEqual(await names(page),['綠吉普'])
    for(const [link,why] of [[site+'6',/沒有可以匯入/],[site+'99',/找不到討論串/],['https://example.com/1',/本專案/]]){
      await page.fill('.gallery input',link)
      await page.keyboard.press('Enter')
      await page.waitForFunction(why=>new RegExp(why).test(globalThis.document.querySelector('.gallery > [role=status]').textContent),why.source)
    }
    // Closed while it loads.
    await page.fill('.gallery input',site+'2')
    await page.keyboard.press('Enter')
    await page.click('.gallery .close')
    await page.waitForTimeout(300)
    await page.done()
  })

  await step('it fits every theme and a phone',async()=>{
    for(const theme of ['pitwall','paddock','toybox'])for(const [name,size] of [['wide',{width:1280,height:800}],['phone',{width:390,height:800}]]){
      const page=await open({size,theme})
      await menu(page)
      if(name==='phone'){
        assert.equal(await side(page).isVisible(),false)
        await snap(page,theme+'-list')
        await page.locator('.workTile',{hasText:'當歸鴨'}).click()
      }
      await side(page).locator('h3').waitFor()
      await page.waitForTimeout(400)
      await snap(page,theme+'-'+name)
      assert.deepEqual(await page.evaluate(()=>[...globalThis.document.querySelectorAll('.gallery,.works,.workSide,.workKinds,.cardPane')]
        .filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.className)),[],`${theme} ${name}: scrolls sideways`)
      const box=await side(page).boundingBox()
      assert.ok(box.x>=0&&box.x+box.width<=size.width+1&&box.y+box.height<=size.height+1,`${theme} ${name}: preview off screen`)
      if(name==='phone'){
        await page.keyboard.press('Escape')
        assert.equal(await side(page).isVisible(),false)
        assert.ok(await page.isVisible('.gallery'))
        await page.keyboard.press('Escape')
        await page.waitForSelector('.gallery',{state:'detached'})
      }
      await page.done()
    }
  })
}finally{
  await browser.close()
  await server.close()
}
