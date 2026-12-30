// Animal cards in the hangar: the gallery, importing, deleting, a car card whose animal is missing, the keyboard and the layout.
// node tests/animals-browser.mjs [chromium|webkit] [folder for pictures] [part of a step's name]
// One page after the other and at low priority, so the computer stays free for other work.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {constants,setPriority} from 'node:os'
import * as playwright from 'playwright-core'
import {createServer} from 'vite'
import {parseAnimalCard} from '../src/garage/animalCard.ts'
import {animal,editGlb,petBytes} from './animalFixture.mjs'
import {packAnimal} from '../src/garage/animalModel.ts'
import {skipTours} from './skipTours.mjs'

const [kind='chromium',shots,only='']=process.argv.slice(2)
setPriority(constants.priority.PRIORITY_LOW)
const file=(card,name=card.name+'.json')=>({name,mimeType:'application/json',buffer:Buffer.from(typeof card==='string'?card:JSON.stringify(card))})
const corgi=await animal({author:'小明',description:'短腿，但開很快。'}),bee=await animal({id:'my-bee',name:'嗡嗡'},'bee')
const marked=await animal({id:'marked',name:'<b>壞</b>'},'cat')

const server=await createServer({server:{port:0},logLevel:'error'})
await server.listen()
const browser=await playwright[kind].launch(kind==='chromium'&&process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader']}:kind==='chromium'&&process.platform==='win32'?{args:['--enable-gpu','--use-angle=d3d11']}:{})
async function hangar({size={width:1280,height:800},theme='pitwall'}={}){
  const context=await browser.newContext({viewport:size,acceptDownloads:true}),page=await context.newPage(),errors=[]
  page.setDefaultTimeout(15000)
  page.on('pageerror',error=>errors.push(error.message))
  await skipTours(page)
  await page.addInitScript(theme=>{if(globalThis.location.host)localStorage.setItem('autoCrash.theme',theme)},theme)
  // Without the server's storage the cards stay in this empty browser.
  await page.route('**/api/**',route=>route.fulfill({status:404}))
  await page.goto(server.resolvedUrls.local[0])
  await enter(page)
  return Object.assign(page,{errors,done:async()=>{
    assert.deepEqual(errors,[])
    await context.close()
  }})
}
async function enter(page){
  await page.getByText('開始玩',{exact:true}).click()
  await page.click('#paint')
  await page.getByRole('button',{name:'外觀造型'}).click()
  if(!await page.locator('#crewFold').evaluate(e=>e.open))await page.click('#crewFold > summary')
}
const crew=page=>page.locator('.crew:visible')
const seats=page=>crew(page).locator('.crewName').allTextContents()
const add=page=>crew(page).locator('.crewAdd').click()
const tile=(page,name)=>page.locator('.animalGallery .animalTile',{hasText:name})
async function choose(page,button,card,name){
  const waiting=page.waitForEvent('filechooser')
  await button.click()
  await (await waiting).setFiles(file(card,name))
}
const importHere=(page,card,name)=>choose(page,page.locator('.animalAdd'),card,name)
const gone=page=>page.waitForFunction(()=>!globalThis.document.querySelector('.animalGallery,.cardImport,.gallery'))
// Collects the animal on show without seating it.
async function keep(page,total){
  await page.getByRole('button',{name:'只收藏'}).click()
  await page.waitForFunction(()=>!globalThis.document.querySelector('.cardImport'))
  if(total)await page.waitForFunction(total=>globalThis.document.querySelectorAll('.ownAnimal').length===total,total)
}
const snap=async(page,name)=>{if(shots)writeFileSync(`${shots}/${kind}-${name}.png`,await page.screenshot())}
async function step(name,run){
  if(!name.includes(only))return
  const from=performance.now()
  await run()
  console.log(`✔ ${name} (${((performance.now()-from)/1000).toFixed(1)} s)`)
}
// What sticks out of the window or its box.
const fits=page=>page.evaluate(()=>{
  const {document,innerWidth,innerHeight}=globalThis,found=[]
  for(const e of document.querySelectorAll('dialog.animalGallery,dialog.cardImport,.palette,.crew,.crewRow,.animalMenu')){
    if(!e.checkVisibility())continue
    const r=e.getBoundingClientRect()
    if(r.left<-1||r.right>innerWidth+1||(e.matches('dialog')&&(r.top<-1||r.bottom>innerHeight+1)))found.push(e.className+' off screen')
    if(e.scrollWidth>e.clientWidth+1)found.push(e.className+' scrolls sideways')
  }
  return found
})

try{
  await step('animal sharing and community import',async()=>{
    const page=await hangar()
    let posted
    const category={name:'動物卡分享',slug:'animals',id:'animals'}
    await page.route('**/api/github/device',route=>route.fulfill({json:route.request().headers()['x-device-code']==='start'
      ?{device_code:'mock',user_code:'CODE',interval:1,expires_in:60}:{access_token:'mock'}}))
    await page.route('**/api/github/community*',route=>route.fulfill({json:{discussionCategories:{nodes:[category]}}}))
    await page.route('https://api.github.com/graphql',route=>{
      const {query,variables}=route.request().postDataJSON()
      const discussion={id:'demo',number:123,url:'https://github.com/AUDOSt0ck1ng/auto-crash/discussions/123'}
      if(query.includes('createDiscussion')){
        posted=variables.input
        return route.fulfill({json:{data:{createDiscussion:{discussion}}}})
      }
      const node={...discussion,...posted}
      return route.fulfill({json:{data:{viewer:{id:'tester',login:'test'},repository:{id:'repo',
        discussionCategories:{nodes:[category]},discussion:node,discussions:{nodes:[node],pageInfo:{hasNextPage:false}}}}}})
    })
    await page.reload()
    await enter(page)
    await add(page)
    await importHere(page,corgi)
    await keep(page,1)
    await page.click('.animalMore')
    await page.click('.animalMenu .share')
    await page.locator('.shareSheet').waitFor()
    await page.getByRole('button',{name:'使用 GitHub 登入'}).click()
    const confirm=page.getByRole('button',{name:'確認公開發布'})
    await confirm.waitFor()
    assert.equal(posted,undefined)
    await confirm.click()
    await page.getByText('查看已發布的作品').waitFor()
    assert.equal(posted.categoryId,'animals')
    assert.match(posted.title,/【動物卡】/)
    await page.click('.shareSheet .galleryHead button')
    await page.click('.animalMore')
    await page.click('.animalMenu .delete')
    await page.click('.garageRemoval [value=remove]')
    await page.locator('.ownAnimal').waitFor({state:'detached'})
    await page.click('.browseAnimals')
    await page.locator('.gallery input').fill('https://github.com/AUDOSt0ck1ng/auto-crash/discussions/123')
    await page.keyboard.press('Enter')
    await page.getByRole('button',{name:'加入並上車'}).click()
    await gone(page)
    assert.deepEqual(await seats(page),['柯基'])
    await page.done()
  })

  await step('pick, import, keep and find again',async()=>{
    const page=await hangar()
    await add(page)
    await tile(page,'貓咪').click()
    await gone(page)
    assert.deepEqual(await seats(page),['貓咪'])
    assert.ok(await crew(page).getByRole('button',{name:'移除第 1 隻貓咪'}).isVisible())
    // Cancelling leaves nothing behind.
    await add(page)
    assert.ok(await page.locator('.animalHint').isVisible())
    await importHere(page,corgi)
    assert.equal(await page.locator('.cardImport h3').textContent(),'柯基')
    await page.waitForTimeout(400)
    await snap(page,'preview')
    await page.getByRole('button',{name:'取消'}).click()
    assert.equal(await page.locator('.ownAnimal').count(),0)
    // Collecting only goes back to the gallery.
    await importHere(page,bee)
    await keep(page,1)
    assert.deepEqual(await seats(page),['貓咪'])
    await importHere(page,corgi)
    await page.getByRole('button',{name:'加入並上車'}).click()
    await gone(page)
    assert.deepEqual(await seats(page),['貓咪','柯基'])
    // What is already here is not kept twice.
    await add(page)
    await importHere(page,corgi)
    await page.locator('.cardImport').waitFor()
    assert.equal(await page.getByRole('button',{name:'只收藏'}).count(),0)
    await page.getByRole('button',{name:'上車',exact:true}).click()
    await gone(page)
    assert.deepEqual(await seats(page),['貓咪','柯基','柯基'])
    await page.waitForFunction(()=>[...globalThis.document.querySelectorAll('.crew .riderThumb')].filter(e=>e.checkVisibility()).every(e=>e.style.backgroundImage))
    await page.reload()
    await enter(page)
    await add(page)
    assert.deepEqual(await page.locator('.ownAnimal .animalTile').allTextContents(),['柯基','嗡嗡'])
    await page.done()
  })

  await step('swapping keeps the seat and the last choice wins',async()=>{
    const page=await hangar(),size=()=>crew(page).getByLabel('大小數值')
    await add(page)
    await tile(page,'狐狸').click()
    await gone(page)
    await size().fill('2')
    await size().press('Tab')
    for(const name of ['水牛','老虎','企鵝']){
      await crew(page).locator('.crewSwap:visible').click()
      await tile(page,name).click()
      await gone(page)
    }
    assert.deepEqual(await seats(page),['企鵝'])
    assert.equal(await size().inputValue(),'2')
    await crew(page).locator('.crewSwap:visible').click()
    assert.deepEqual(await page.locator('.animalTile[aria-pressed=true]').allTextContents(),['企鵝'])
    // Closing changes nothing.
    await page.locator('.animalGallery .close').click()
    assert.deepEqual(await seats(page),['企鵝'])
    for(let i=0;i<3;i++){
      await add(page)
      await tile(page,'小雞').click()
      await gone(page)
    }
    assert.ok(await crew(page).locator('.crewAdd').isDisabled())
    await page.done()
  })

  await step('a wrong file says why and the gallery stays',async()=>{
    const page=await hangar(),error=page.locator('.cardImport [role=status].bad')
    await add(page)
    const other=await animal({},'cat'),wrong=[
      [JSON.stringify({...corgi,description:'x'.repeat(81*1024)}),/80 KB/],['{',/JSON/],[{version:2,name:'車',model:'nope',skin:{id:'starter-duck'}},/車輛卡/]
    ]
    for(const [card,why] of wrong){
      await importHere(page,card,'corgi.json')
      await error.waitFor()
      assert.match(await error.textContent(),/^無法匯入「corgi\.json」：/)
      assert.match(await error.textContent(),why)
      await page.click('.cardImport .close')
      assert.ok(await page.isVisible('.animalGallery'))
    }
    await importHere(page,corgi)
    await keep(page,1)
    await importHere(page,other,'other.json')
    const refused=async why=>{
      await page.locator('.cardImport .paneError',{hasText:why}).waitFor()
      // Nothing to press.
      assert.ok(await page.locator('.paneActions').evaluate(e=>e.inert))
      await page.click('.cardImport .close')
    }
    await refused(/ID「corgi」.*請更換動物卡的 ID/)
    await importHere(page,{...corgi,id:'flat',glb:'AAAA'})
    await refused(/壓縮/)
    // Fine by the rules, but nothing the game can open: it must not be collected as an animal nobody ever sees.
    const odd=await packAnimal(editGlb(petBytes(),j=>{j.meshes[0].primitives[0].material=99}),{id:'odd',revision:1,name:'怪',author:'',description:''})
    await importHere(page,odd,'odd.json')
    await refused(/無法開啟/)
    assert.equal(await page.locator('.ownAnimal').count(),1)
    // A name is text, whatever is in it.
    await importHere(page,marked)
    assert.equal(await page.locator('.cardImport h3').textContent(),'<b>壞</b>')
    await page.getByRole('button',{name:'加入並上車'}).click()
    await gone(page)
    assert.deepEqual(await seats(page),['<b>壞</b>'])
    assert.equal(await page.evaluate(()=>[...globalThis.document.querySelectorAll('b')].some(b=>b.textContent==='壞')),false)
    await page.done()
  })

  await step('a car card outlives its animal',async()=>{
    const page=await hangar()
    await add(page)
    await tile(page,'狐狸').click()
    await gone(page)
    await add(page)
    await importHere(page,corgi)
    await page.getByRole('button',{name:'加入並上車'}).click()
    await gone(page)
    await crew(page).getByLabel('大小數值').locator('visible=true').fill('1.7')
    await crew(page).getByLabel('大小數值').locator('visible=true').press('Tab')
    await page.click('.skinGrid .skinTile')
    // Another skin starts without animals, so they are put in once more on the card.
    await page.click('#toCard')
    await page.fill('[name=name]','短腿號')
    for(const name of ['狐狸','柯基']){
      await add(page)
      await tile(page,name).click()
      await gone(page)
    }
    const size=()=>crew(page).getByLabel('大小數值').locator('visible=true')
    await size().fill('1.7')
    await size().press('Tab')
    await page.click('#storeCar')
    await page.getByText('車輛卡已儲存').waitFor()
    await page.click('#editCar')
    // Delete it from the gallery while it sits in the car.
    await add(page)
    await page.locator('.animalMore').click()
    await page.locator('.animalMenu .delete').click()
    assert.match(await page.locator('#removalDetail').textContent(),/^1 張車輛卡正在使用。/)
    await page.locator('.garageRemoval [value=remove]').click()
    await page.waitForFunction(()=>!globalThis.document.querySelector('.ownAnimal'))
    await page.locator('.animalGallery .close').click()
    assert.deepEqual(await seats(page),['狐狸','柯基這台電腦沒有這隻動物'])
    await snap(page,'missing')
    await page.click('#storeCar')
    await page.getByText('車輛卡已儲存').waitFor()
    assert.match(await page.locator('.carNow').textContent(),/狐狸 · 缺少動物「柯基」/)
    await page.reload()
    await enter(page)
    await page.getByRole('button',{name:'車輛卡',exact:true}).click()
    await page.click('#openCars')
    await page.locator('.carPick').click()
    await page.click('#editCar')
    // Another animal is recognised as such.
    const get=crew(page).locator('.crewImport')
    await choose(page,get,bee)
    assert.equal(await page.locator('.cardPane .paneNote.warn').textContent(),'這不是缺少的「柯基」')
    await keep(page)
    assert.equal(await get.count(),1)
    await choose(page,get,'{','x.json')
    await page.locator('.cardImport .bad',{hasText:'無法匯入「x.json」'}).waitFor()
    await page.click('.cardImport .close')
    await choose(page,get,corgi)
    await page.locator('.cardImport').waitFor()
    assert.equal(await page.locator('.cardPane .paneNote.warn').isVisible(),false)
    await page.getByRole('button',{name:'加入並上車'}).click()
    await gone(page)
    assert.deepEqual(await seats(page),['狐狸','柯基'])
    assert.equal(await size().inputValue(),'1.7')
    // Or the other one takes the seat.
    await add(page)
    await page.locator('.animalMore').last().click()
    await page.locator('.animalMenu .delete').click()
    await page.locator('.garageRemoval [value=remove]').click()
    await page.waitForFunction(()=>globalThis.document.querySelectorAll('.ownAnimal').length===1)
    await page.locator('.animalGallery .close').click()
    const left=(await seats(page)).join()
    if(left.includes('沒有這隻')){
      await choose(page,get,bee)
      await page.getByRole('button',{name:'改坐這隻'}).click()
      await gone(page)
      assert.deepEqual(await seats(page),['狐狸','嗡嗡'])
      assert.equal(await size().inputValue(),'1.7')
    }else assert.fail('柯基 should be the last of the own animals')
    await page.done()
  })

  await step('car cards follow the collection and keep the names',async()=>{
    const page=await hangar(),shelf=page.locator('.carNow'),cardsTab=page.getByRole('button',{name:'車輛卡',exact:true})
    await add(page)
    await importHere(page,corgi)
    await page.getByRole('button',{name:'加入並上車'}).click()
    await gone(page)
    await page.click('#toCard')
    await page.fill('[name=name]','短腿號')
    await page.click('#storeCar')
    await page.getByText('車輛卡已儲存').waitFor()
    assert.doesNotMatch(await shelf.textContent(),/缺少/)
    // Deleted next door, with the cards already loaded.
    await page.getByRole('button',{name:'外觀造型'}).click()
    await add(page)
    await page.locator('.animalMore').click()
    await page.locator('.animalMenu .delete').click()
    await page.locator('.garageRemoval [value=remove]').click()
    await page.waitForFunction(()=>!globalThis.document.querySelector('.ownAnimal'))
    await page.locator('.animalGallery .close').click()
    await cardsTab.click()
    assert.match(await shelf.textContent(),/缺少動物「柯基」/)
    // After a reload only the card knows the name. A new card made from it still does.
    await page.reload()
    await enter(page)
    await cardsTab.click()
    await page.click('#openCars')
    assert.match(await page.locator('.carTile').textContent(),/柯基.*缺少動物/)
    await page.locator('.carPick').click()
    await page.click('#editPaint')
    await page.click('#toCard')
    assert.deepEqual(await seats(page),['柯基這台電腦沒有這隻動物'])
    await page.done()
  })

  await step('a damaged animal can be deleted or imported again',async()=>{
    const page=await hangar(),own=page.locator('.ownAnimal')
    const damage=()=>page.evaluate(()=>new Promise(resolve=>{
      const open=globalThis.indexedDB.open('auto-crash-animals')
      open.onsuccess=()=>{
        const tx=open.result.transaction('animals','readwrite')
        tx.objectStore('animals').put({key:'pet:corgi@1',card:{version:1,kind:'animal',id:'corgi',revision:1,name:'柯基'}})
        tx.oncomplete=()=>{open.result.close();resolve()}
      }
    }))
    await damage()
    await page.reload()
    await enter(page)
    await add(page)
    assert.match(await own.textContent(),/柯基資料損壞/)
    await snap(page,'damaged')
    await page.locator('.animalMore').click()
    assert.deepEqual(await page.locator('.animalMenu button').allTextContents(),['刪除'])
    await page.locator('.animalMenu .delete').click()
    await page.locator('.garageRemoval [value=remove]').click()
    await page.waitForFunction(()=>!globalThis.document.querySelector('.ownAnimal'))
    await damage()
    await page.reload()
    await enter(page)
    await add(page)
    await importHere(page,corgi)
    await page.getByRole('button',{name:'加入並上車'}).click()
    await gone(page)
    assert.deepEqual(await seats(page),['柯基'])
    await page.reload()
    await enter(page)
    await add(page)
    assert.deepEqual(await page.locator('.ownAnimal .animalTile').allTextContents(),['柯基'])
    await page.done()
  })

  await step('a crowd of different animals leaves nothing on the graphics card',async()=>{
    const page=await hangar(),cards=[]
    for(let i=0;i<90;i++)cards.push(await packAnimal(editGlb(petBytes(),j=>{j.asset.generator='n'+i}),{id:'n'+i,revision:1,name:'路人',author:'',description:''}))
    // Counts what WebGL makes and deletes, in the page's own scene.
    const seen=await page.evaluate(async cards=>{
      const gl=globalThis.document.querySelector('canvas').getContext('webgl2'),live={Texture:0,Buffer:0}
      for(const kind of Object.keys(live)){
        const make=gl['create'+kind].bind(gl),drop=gl['delete'+kind].bind(gl)
        gl['create'+kind]=()=>{live[kind]++;return make()}
        gl['delete'+kind]=thing=>{live[kind]--;drop(thing)}
      }
      const {applyPaint}=await import('/src/rendering/scene.ts'),{defaultPaint}=await import('/src/garage/paint.ts')
      const seat={position:[0,1.5,0],scale:1,pose:'seated'},counts=[]
      // Four at once, always others.
      for(let i=0;i<cards.length;i+=4){
        const four=cards.slice(i,i+4),[rider,...others]=four.map(c=>`pet:${c.id}@1`)
        applyPaint(0,{...defaultPaint('standard','starter-standard'),rider,seat,passengers:others.map(rider=>({rider,seat}))},undefined,undefined,four)
        await new Promise(resolve=>setTimeout(resolve,120))
        counts.push({...live})
      }
      return counts
    },cards)
    if(shots)console.log(JSON.stringify(seen))
    const [half,end]=[seen[Math.floor(seen.length/2)],seen.at(-1)]
    assert.ok(half.Buffer>0,'they were drawn')
    assert.ok(end.Texture<=2,`${end.Texture} textures`)
    assert.ok(end.Buffer<=half.Buffer*1.1,`${half.Buffer} buffers, then ${end.Buffer}`)
    await page.done()
  })

  await step('all of it with the keyboard',async()=>{
    const page=await hangar(),{keyboard}=page
    await add(page)
    await importHere(page,corgi)
    await keep(page,1)
    await page.locator('.animalGallery .close').click()
    await crew(page).locator('.crewAdd').focus()
    await keyboard.press('Enter')
    await keyboard.type('柯')
    assert.equal(await page.locator('.animalTile[data-rider]').count(),1)
    await page.locator('.animalMore').focus()
    await keyboard.press('Enter')
    assert.equal(await page.evaluate(()=>globalThis.document.activeElement.textContent),'匯出')
    // Escape closes the menu first, then the gallery.
    await keyboard.press('Escape')
    assert.equal(await page.locator('.animalMenu').count(),0)
    assert.ok(await page.locator('.animalGallery').isVisible())
    await keyboard.press('Enter')
    const [saved]=await Promise.all([page.waitForEvent('download'),keyboard.press('Enter')])
    assert.equal(saved.suggestedFilename(),'柯基.animal.json')
    assert.deepEqual(parseAnimalCard(JSON.parse(readFileSync(await saved.path(),'utf8'))),corgi)
    await keyboard.press('Escape')
    await gone(page)
    assert.ok(await page.locator('#paintEditor').isVisible())
    assert.equal(await page.evaluate(()=>globalThis.document.activeElement.className),'crewAdd')
    await keyboard.press('Enter')
    await keyboard.type('沒有這種')
    assert.ok(await page.locator('.animalNone').isVisible())
    await page.locator('.animalGallery input').fill('貓熊')
    await page.locator('.animalGallery input').fill('貓咪')
    await tile(page,'貓咪').focus()
    await keyboard.press('Enter')
    await gone(page)
    assert.deepEqual(await seats(page),['貓咪'])
    assert.equal(await page.evaluate(()=>globalThis.document.activeElement.tagName),'SUMMARY')
    await page.done()
  })

  await step('every theme, wide, upright and on a phone',async()=>{
    const long=await animal({id:'long',name:'名字特別特別長的一隻自製動物駕駛員',author:'一位名字也很長的作者',description:'說明'.repeat(60)},'dragon')
    for(const theme of ['pitwall','paddock','toybox']){
      const page=await hangar({theme})
      await add(page)
      await importHere(page,corgi)
      await keep(page,1)
      for(const [name,size] of [['wide',{width:1280,height:800}],['tall',{width:1080,height:1920}],['phone',{width:375,height:760}]]){
        await page.setViewportSize(size)
        await page.locator('.animalMore').first().click()
        assert.deepEqual(await fits(page),[],`gallery ${theme} ${name}`)
        await snap(page,`gallery-${theme}-${name}`)
        await page.locator('.animalMore').first().click()
        await importHere(page,long)
        await page.waitForTimeout(250)
        assert.deepEqual(await fits(page),[],`preview ${theme} ${name}`)
        await snap(page,`preview-${theme}-${name}`)
        await page.getByRole('button',{name:'取消'}).click()
      }
      // A seat whose animal is gone, on the phone.
      await tile(page,'柯基').click()
      await gone(page)
      await add(page)
      await page.locator('.animalMore').click()
      await page.locator('.animalMenu .delete').click()
      assert.match(await page.locator('#removalDetail').textContent(),/^目前沒有車輛卡使用。/)
      await page.locator('.garageRemoval [value=remove]').click()
      await page.waitForFunction(()=>!globalThis.document.querySelector('.ownAnimal'))
      await page.locator('.animalGallery .close').click()
      assert.deepEqual(await seats(page),['柯基這台電腦沒有這隻動物'])
      await crew(page).locator('.crewMissing').scrollIntoViewIfNeeded()
      assert.deepEqual(await fits(page),[],`missing ${theme}`)
      await snap(page,`missing-${theme}-phone`)
      await page.done()
    }
  })
}finally{
  await browser.close()
  await server.close()
}
