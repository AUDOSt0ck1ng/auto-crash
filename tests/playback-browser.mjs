// Plays the same recordings in every installed browser, and in the game itself. Browsers that are not installed are skipped.
import {skipTours} from './skipTours.mjs'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {chromium,firefox,webkit} from 'playwright-core'
import {createServer} from 'vite'
import {Race,solo} from '../src/game/race.ts'
import {chaosConfig} from '../src/game/chaos.ts'
import {createRecord} from '../src/history/history.ts'
import {record} from '../src/recording/record.ts'
import {pack} from '../src/recording/pack.ts'

const configs={
  chaos:chaosConfig(5,4,{model:'duck',part:0}),
  industrial:{...solo(4,1,4,1),track:'industrial-a'},
  market:{...solo(6,1,4,1),track:'night-market-c'}
}
const packed={}
for(const [name,config] of Object.entries(configs))packed[name]=Buffer.from(await pack(record(config))).toString('base64')

// Runs in the page: every number on screen at every tick, boiled down to one hash.
async function digest(packed){
  const [{unpack},{playback},{smooth,countdown,exact,eventNames}]=await Promise.all(['pack','playback','fields'].map(name=>import(`/src/recording/${name}.ts`)))
  const out={}
  for(const [name,text] of Object.entries(packed)){
    const race=playback(await unpack(Uint8Array.from(atob(text),c=>c.charCodeAt(0)))),events=[]
    for(const type of eventNames)race.events.on(type,e=>events.push(e))
    const numbers=[...Object.keys(smooth),...countdown],values=new Float64Array(numbers.length*race.cars.length),bits=new Uint32Array(values.buffer)
    let hash=0x811c9dc5
    const mix=n=>{hash=Math.imul(hash^n,0x01000193)>>>0}
    while(!race.done){
      race.step()
      let i=0
      for(const c of race.cars)for(const key of numbers)values[i++]=c[key]
      bits.forEach(mix)
      if(race.tick%12===0)for(const letter of JSON.stringify(race.cars.map(c=>exact.map(key=>String(c[key])))))mix(letter.charCodeAt(0))
    }
    out[name]={hash,ticks:race.tick,results:race.order.map(({id,time,hits})=>({id,time,hits})),events:JSON.stringify(events)}
  }
  return out
}

async function sameEverywhere(browser){
  const page=await browser.newPage()
  await page.goto(url+'LICENSE')
  const seen=await page.evaluate(digest,packed)
  await page.close()
  return seen
}
async function refusesBadSettings(browser){
  const page=await browser.newPage()
  await page.goto(url+'LICENSE')
  const message=await page.evaluate(async()=>{
    const {recordInWorker}=await import('/src/recording/recordInWorker.ts')
    return recordInWorker({version:26,cars:[]}).then(()=>'recorded',error=>error.message)
  })
  assert.match(message,/RangeError|TypeError/)
  await page.close()
}
const stored=createRecord(configs.chaos,(()=>{
  const race=new Race(structuredClone(configs.chaos))
  while(!race.done)race.step()
  return race
})())
// Replays one stored race in the game, worked out live or shown from a recording, and stops it at several times.
async function watch(browser,query,shots){
  const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[]
  await skipTours(page)
  page.setDefaultTimeout(30000)
  page.on('pageerror',error=>errors.push(error.message))
  let workers=0
  page.on('worker',()=>workers++)
  await page.addInitScript(record=>localStorage.setItem('auto-crash.history',JSON.stringify([record])),stored)
  await page.goto(url+query)
  if(!query)await page.click('#goAlone')
  await page.click('#menuButton')
  await page.click('#records')
  await page.locator('#history button',{hasText:/^重播$/}).first().click()
  await page.waitForSelector('#scrub')
  await page.click('#pauseRace')
  const boards=[]
  // Forwards, back again, and forwards.
  for(const seconds of [6,31,12,40]){
    await page.locator('#scrub input').evaluate((range,seconds)=>{
      range.value=String(seconds)
      range.dispatchEvent(new Event('input'))
    },seconds)
    await page.waitForTimeout(700)
    boards.push(await page.textContent('aside'))
    if(shots)writeFileSync(`${shots}/${query?'playback':'live'}-${seconds}.png`,await page.screenshot())
  }
  await page.locator('#scrub input').evaluate(range=>{
    range.value=range.max
    range.dispatchEvent(new Event('input'))
  })
  await page.click('#pauseRace')
  await page.waitForSelector('.results')
  boards.push(await page.textContent('.results'))
  assert.deepEqual(errors,[])
  await page.close()
  return {boards,workers}
}

const server=await createServer({server:{port:0},logLevel:'error'})
await server.listen()
const url=server.resolvedUrls.local[0]
const browsers=[]
try{
  for(const [name,type] of Object.entries({chromium,firefox,webkit})){
    try{browsers.push({name,browser:await type.launch()})}catch(error){
      if(!/Executable doesn't exist/.test(error.message))throw error
      console.log(`${name} is not installed: skipped`)
    }
  }
  assert.ok(browsers.length,'No browser is installed')
  const seen=await Promise.all(browsers.map(({browser})=>sameEverywhere(browser)))
  seen.forEach((result,i)=>assert.deepEqual(result,seen[0],`${browsers[i].name} differs from ${browsers[0].name}`))
  await Promise.all(browsers.map(({browser})=>refusesBadSettings(browser)))
  const [{browser}]=browsers,shots=process.argv[2]
  const live=await watch(browser,'',shots),played=await watch(browser,'?playback',shots)
  assert.equal(live.workers,0)
  assert.equal(played.workers,1)
  assert.deepEqual(played.boards,live.boards)
  console.log(`Playback is the same in ${browsers.map(b=>b.name).join(', ')} and in the game.`,Object.entries(seen[0]).map(([name,r])=>`${name} ${r.ticks} ticks ${r.hash.toString(16)}`).join(', '))
}finally{
  await Promise.all(browsers.map(({browser})=>browser.close()))
  await server.close()
}
