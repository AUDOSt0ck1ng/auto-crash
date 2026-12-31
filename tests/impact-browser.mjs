// Screenshots of the 撞擊特效: finds a hard crash in a chaos race, replays it and stops the clock just
// before the hit, at the hit (freeze and flash) and a moment later (sparks), in the chase view as it
// starts and turned to the side by dragging (自由跟拍). Usage: node tests/impact-browser.mjs [folder], by default docs/images/impact.
import {skipTours} from './skipTours.mjs'
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {chromium} from 'playwright-core'
import {createServer} from 'vite'
import {Race} from '../src/game/race.ts'
import {chaosConfig} from '../src/game/chaos.ts'
import {createRecord} from '../src/history/history.ts'
import {names} from '../src/game/names.ts'
import {hz} from '../rulesets/v26/race.ts'
import {hitWatcher} from '../src/rendering/effects/impactFx.ts'

const folder=process.argv[2]??'docs/images/impact'
// The hardest crash between two cars, well after the start and away from any disaster, in the first seeds.
function findCrash(){
  let best
  for(let seed=1;seed<=6 && !best;seed++){
    const config=chaosConfig(seed,4,{model:'duck',part:0}),race=new Race(structuredClone(config)),watch=hitWatcher()
    let quiet=0
    while(!race.done && race.tick<45*hz){
      race.step()
      quiet=race.fate?0:quiet+1
      for(const hit of watch(race)){
        if(race.tick<6*hz || quiet<3*hz || hit.partner<0)continue
        if(!best || hit.strength>best.hit.strength)best={seed,config,tick:race.tick,hit}
      }
    }
  }
  assert.ok(best,'No hard crash found')
  const race=new Race(structuredClone(best.config))
  while(!race.done)race.step()
  return {...best,record:createRecord(best.config,race)}
}

// Runs in the page before the game: a clock the script can slow down and stop, for performance.now and
// the animation frames. Stopped, the race, the freeze and the flash stand still and can be photographed.
function clock(){
  const real=performance.now.bind(performance),frame=globalThis.requestAnimationFrame.bind(globalThis)
  let base=0,from=0,scale=1,stop=Infinity
  const now=()=>Math.min(stop,base+(real()-from)*scale)
  performance.now=now
  globalThis.requestAnimationFrame=callback=>frame(()=>callback(now()))
  globalThis.__clock={now,stopped:()=>now()>=stop,run(speed,ms){
    base=now()
    from=real()
    scale=speed
    stop=ms===undefined?Infinity:base+ms
  }}
}

async function webp(page,png){
  return Buffer.from(await page.evaluate(async png=>{
    const image=new globalThis.Image()
    image.src='data:image/png;base64,'+png
    await image.decode()
    const canvas=new globalThis.OffscreenCanvas(960,540)
    canvas.getContext('2d').drawImage(image,0,0,960,540)
    const blob=await canvas.convertToBlob({type:'image/webp',quality:.7})
    return [...new Uint8Array(await blob.arrayBuffer())]
  },png.toString('base64')))
}

// view is 'chase' (the camera as it starts) or 'orbit' (dragged round to look at the crash from the
// side and above); turn sets how far.
async function shoot(browser,crash,view,turn={x:0,y:0}){
  const page=await browser.newPage({viewport:{width:960,height:540}}),errors=[]
  await skipTours(page)
  page.setDefaultTimeout(30000)
  page.on('pageerror',error=>errors.push(error.message))
  await page.addInitScript(clock)
  await page.addInitScript(record=>localStorage.setItem('auto-crash.history',JSON.stringify([record])),crash.record)
  await page.goto(url)
  await page.click('#goPlay')
  await page.click('#menuButton')
  await page.click('#records')
  await page.locator('#history button',{hasText:/^重播$/}).first().click()
  await page.waitForSelector('#scrub')
  await page.click('#pauseRace')
  // The slider keeps to tenths of a second.
  const start=Math.floor((crash.tick/hz-1.2)*10)/10,lead=(crash.tick/hz-start)*1000
  await page.locator('#scrub input').evaluate((range,start)=>{
    range.value=String(start)
    range.dispatchEvent(new Event('input'))
  },start)
  const follow=names[crash.hit.id]
  for(let i=0;i<8 && !(await page.textContent('footer')).includes(follow);i++)await page.keyboard.press('KeyE')
  assert.ok((await page.textContent('footer')).includes(follow),`Cannot follow ${follow}`)
  if(turn.x || turn.y){
    // Right-drag turns the chase camera round the car.
    await page.mouse.move(480,200)
    await page.mouse.down({button:'right'})
    await page.mouse.move(480+turn.x,200+turn.y,{steps:8})
    await page.mouse.up({button:'right'})
  }
  await page.locator('#scrub input').blur()
  const shots={}
  const stopAt=async(speed,ms,name)=>{
    await page.evaluate(([speed,ms])=>globalThis.__clock.run(speed,ms),[speed,ms])
    await page.waitForFunction(()=>globalThis.__clock.stopped())
    // A few frames at the stopped time, so the picture is the one of that moment.
    await page.evaluate(()=>new Promise(done=>globalThis.requestAnimationFrame(()=>globalThis.requestAnimationFrame(done))))
    shots[name]=await page.evaluate(()=>{
      const flash=globalThis.document.querySelector('.impactFlash')
      return {flash:flash && !flash.hidden?Number(flash.style.opacity):0}
    })
    const file=`${folder}/${view}-${name}.webp`
    writeFileSync(file,await webp(page,await page.screenshot()))
    console.log(file,shots[name])
  }
  await page.evaluate(()=>globalThis.__clock.run(0))
  await page.click('#pauseRace')
  await stopAt(1,lead-250,'before')
  // Slowed down ten times, so frames come close together around the hit.
  await stopAt(.1,270,'impact')
  // Just after the freeze and the flash are over, while the sparks burn brightest.
  await stopAt(.1,110,'sparks')
  assert.deepEqual(errors,[])
  await page.close()
  return shots
}

mkdirSync(folder,{recursive:true})
const crash=findCrash()
console.log(`Seed ${crash.seed}: ${names[crash.hit.id]} hit by ${names[crash.hit.partner]} at ${(crash.tick/hz).toFixed(2)} s, strength ${crash.hit.strength.toFixed(2)}`)
const server=await createServer({server:{port:0},logLevel:'error'})
await server.listen()
const url=server.resolvedUrls.local[0]
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader']})
try{
  const chase=await shoot(browser,crash,'chase')
  assert.equal(chase.before.flash,0)
  assert.ok(chase.impact.flash>0,'No flash at the hit in the chase view')
  assert.equal(chase.sparks.flash,0)
  const orbit=await shoot(browser,crash,'orbit',{x:-190,y:70})
  assert.ok(orbit.impact.flash>0,'No flash at the hit in the orbited chase view')
  assert.equal(orbit.sparks.flash,0)
}finally{
  await browser.close()
  await server.close()
}
