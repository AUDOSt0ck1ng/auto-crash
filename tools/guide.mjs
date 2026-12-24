// Plays the guided tours and keeps a picture of every step in docs/images/guide, then writes docs/guide.md.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {starterId} from '../src/garage/looks.ts'
import {guidePage,picture,racePicture} from './guidePage.mjs'

const docs=join(import.meta.dirname,'../docs')
// The guide is public, so it shows made-up cards and never the collection on this computer.
const cards=[['小紅','standard'],['鴨鴨一號','duck'],['山路吉普','jeep']]
  .map(([name,model],i)=>({id:'demo-'+i,card:{version:2,name,model,skin:{id:starterId(model)}}}))
mkdirSync(join(docs,'images/guide'),{recursive:true})
const server=await createServer({server:{port:0},logLevel:'error'})
await server.listen()
const browser=await chromium.launch(process.platform==='win32'?{args:['--enable-gpu','--use-angle=d3d11']}:{})
try{
  const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[]
  page.setDefaultTimeout(20000)
  page.on('pageerror',error=>errors.push(error.message))
  // Without the server's storage the game keeps everything in this empty browser, as the public site does.
  await page.route('**/api/**',route=>route.fulfill({status:404}))
  await page.addInitScript(cards=>{
    localStorage.setItem('auto-crash.carCards.v2',cards)
    // The same parts and cars every time.
    let x=7
    const next=()=>(x=Math.imul(x,48271)>>>0)
    Math.random=()=>next()/2**32
    crypto.getRandomValues=list=>{
      for(let i=0;i<list.length;i++)list[i]=next()
      return list
    }
  },JSON.stringify(cards))
  async function keep(file){
    const png=(await page.screenshot()).toString('base64')
    const webp=await page.evaluate(async png=>{
      const image=new globalThis.Image()
      image.src='data:image/png;base64,'+png
      await image.decode()
      const canvas=globalThis.document.createElement('canvas')
      canvas.width=image.width
      canvas.height=image.height
      canvas.getContext('2d').drawImage(image,0,0)
      return canvas.toDataURL('image/webp',.82).split(',')[1]
    },png)
    writeFileSync(join(docs,file),Buffer.from(webp,'base64'))
  }
  async function tour(name){
    for(let i=0;;i++){
      // The light has to arrive first.
      await page.waitForTimeout(600)
      const last=await page.textContent('.tourCard .next')==='知道了'
      await keep(picture(name,i))
      await page.click('.tourCard .next')
      if(last)break
    }
    await page.waitForSelector('dialog.tour',{state:'detached'})
  }
  await page.goto(server.resolvedUrls.local[0])
  await page.click('#goAlone')
  await page.waitForSelector('dialog.tour')
  await page.evaluate(()=>globalThis.document.fonts.ready.then(()=>true))
  await tour('garage')
  await page.click('#paint')
  await tour('hangar')
  await page.click('#leaveHangar')
  await page.locator('.cards button').first().click()
  await page.click('.actions .go')
  await page.click('#gridDraw button')
  await page.waitForSelector('.raceHint')
  await page.waitForSelector('#countdown',{state:'detached'})
  await page.waitForTimeout(1500)
  await keep(racePicture)
  assert.deepEqual(errors,[])
  writeFileSync(join(docs,'guide.md'),guidePage())
  console.log('docs/guide.md and its pictures are up to date.')
}finally{
  await browser.close()
  await server.close()
}
