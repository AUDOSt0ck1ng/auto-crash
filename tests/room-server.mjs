// Several made-up browsers use the room server, which runs in Cloudflare's simulator on this computer.
import assert from 'node:assert/strict'
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises'
import {request} from 'node:http'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
process.env.WRANGLER_SEND_METRICS='false'
process.env.WRANGLER_LOG??='error'
const {unstable_startWorker}=await import('wrangler')
import {Race,ruleset} from '../src/game/race.ts'
import {Connection} from '../src/room/connection.ts'
import {limits,protocolVersion} from '../src/room/protocol.ts'
import {record} from '../src/recording/record.ts'
import {pack,unpack} from '../src/recording/pack.ts'
import {playback} from '../src/recording/playback.ts'

const temporary=await mkdtemp(join(tmpdir(),'auto-crash-rooms-')),site=join(temporary,'site')
await mkdir(site)
await writeFile(join(site,'index.html'),'the game')
let worker,address
async function boot(){
  worker=await unstable_startWorker({config:'wrangler.jsonc',assets:site,dev:{persist:join(temporary,'state'),watch:false,inspector:false,server:{port:0}}})
  await worker.ready
  address=(await worker.url).href
}
const open=[]
class Player{
  constructor(code,name,token){
    Object.assign(this,{code,name,token,state:null,looks:new Map(),errors:[],recording:null,packed:null,sent:0,received:0,closed:null})
    this.ws=new WebSocket(new URL('/api/rooms/'+code,address).href.replace('http','ws'))
    this.ws.binaryType='arraybuffer'
    open.push(this)
    this.ws.onmessage=({data})=>this.take(data)
    this.ws.onclose=({reason})=>{this.closed=reason||'closed'}
    this.opened=new Promise((resolve,reject)=>{
      this.ws.onopen=resolve
      this.ws.onerror=()=>reject(new Error('cannot connect'))
    })
  }
  static async enter(code,name,{token,...more}={}){
    const player=new Player(code,name,token)
    await player.opened
    player.send('hello',{version:protocolVersion,ruleset,name,car:{model:'standard'},...token?{token}:{},...more})
    return player
  }
  static async join(...args){
    const player=await Player.enter(...args)
    await player.until(()=>player.state)
    return player
  }
  take(data){
    this.received+=data.byteLength??data.length
    if(typeof data!=='string'){
      this.parts.push(Buffer.from(data))
      const packed=Buffer.concat(this.parts)
      if(packed.length===this.recording.size)this.packed=packed
      return
    }
    const message=JSON.parse(data)
    if(message.type==='state')this.state=message
    if(message.type==='welcome')Object.assign(this,{id:message.id,token:message.token})
    if(message.type==='look')this.looks.set(message.id,message)
    if(message.type==='error')this.errors.push(message.code)
    if(message.type==='recording')Object.assign(this,{recording:message,parts:[],packed:null})
  }
  send(type,extra={}){
    this.sent++
    this.ws.send(JSON.stringify({type,...extra}))
  }
  upload(race,packed,seconds){
    this.send('recording',{race,size:packed.length,seconds})
    for(let i=0;i<packed.length;i+=limits.part){
      this.sent++
      this.ws.send(packed.subarray(i,i+limits.part))
    }
  }
  async until(check,what=String(check),ms=8000){
    // Counts looks instead of time: working out a race holds up this whole script, and messages wait meanwhile.
    let looks=ms/10
    while(!check()){
      if(!looks--)throw new Error(`${this.name} waited too long for ${what}; errors ${this.errors}, closed ${this.closed}, state ${JSON.stringify(this.state)?.slice(0,600)}`)
      await wait(10)
    }
  }
  async refused(code){
    await this.until(()=>this.errors.includes(code),'the error '+code)
    this.errors=[]
  }
  me(){return this.state.members.find(m=>m.id===this.id)}
  async ready(){
    if(this.me().playing)this.send('choose',{slot:0})
    this.send('ready',{on:true})
    await this.until(()=>this.me().ready)
  }
}
const create=async()=>(await (await fetch(new URL('/api/rooms',address),{method:'POST'})).json()).code
// Everybody is ready and the host has pressed start.
async function making(host,...others){
  await Promise.all(others.map(p=>p.ready()))
  host.send('choose',{slot:0})
  await host.until(()=>host.state.members.filter(m=>m.id!==host.id && m.playing).every(m=>m.ready))
  host.send('start')
  await host.until(()=>host.state.race)
  return host.state.race
}
const paint=color=>({paint:{color}})

async function wholeRace(){
  const code=await create(),host=await Player.join(code,'P1')
  assert.match(code,/^[A-Z0-9]{4}$/)
  const others=await Promise.all(Array.from({length:7},(_,i)=>Player.join(code,'P'+(i+2)))),all=[host,...others]
  const extra=await Player.enter(code,'late')
  await extra.refused('full')
  host.send('settings',{settings:{mode:'chaos',laps:10}})
  for(const p of all)p.send('look',{look:paint(p.name)})
  await Promise.all(all.map(p=>p.until(()=>p.looks.size===7,'seven looks')))
  assert.deepEqual(others[0].looks.get(host.id),{type:'look',id:host.id,rev:1,look:paint('P1')})
  const started=Date.now(),race=await making(host,...others)
  const recording=record(race.config),packed=Buffer.from(await pack(recording))
  // It really takes a few minutes. The server only counts the seconds it is told.
  host.upload(race.id,packed,1)
  await Promise.all(others.map(p=>p.until(()=>p.packed,'the recording')))
  for(const p of others)assert.ok(p.packed.equals(packed),'everybody has the same bytes')
  for(const p of others)p.send('received',{race:race.id})
  await Promise.all(all.map(p=>p.until(()=>p.state.race?.startsAt,'the start')))
  assert.equal(new Set(all.map(p=>p.state.race.startsAt)).size,1)
  const ready=Date.now()-started
  const seen=playback(await unpack(others[3].packed))
  while(!seen.done)seen.step()
  const live=new Race(structuredClone(race.config))
  while(!live.done)live.step()
  assert.ok(live.cars.some(c=>c.time>0))
  assert.deepEqual(seen.cars.map(c=>c.time),live.cars.map(c=>c.time))
  await Promise.all(all.map(p=>p.until(()=>!p.state.race,'the room after the race',12_000)))
  assert.ok(host.state.members.every(m=>!m.ready))
  assert.equal(host.state.mine.refreshes,3)
  const sum=key=>all.reduce((total,p)=>total+p[key],0)
  return {messagesIn:sum('sent'),connections:all.length,recordingKB:Math.round(packed.length/1024),downKB:Math.round(sum('received')/1024),startMs:ready}
}
async function rejoining(){
  const code=await create(),host=await Player.join(code,'host'),guest=await Player.join(code,'guest')
  for(let i=0;i<4;i++)guest.send('refresh')
  await guest.refused('no-refresh')
  const mine=guest.state.mine
  assert.equal(mine.refreshes,0)
  guest.ws.close()
  await host.until(()=>!host.state.members[1].online)
  assert.ok(host.state.members[1].until>host.state.now)
  const back=await Player.join(code,'guest',{token:guest.token})
  assert.deepEqual([back.id,back.state.mine],[guest.id,mine])
  // A second window takes over from the first, and the room still counts one player.
  const window=await Player.join(code,'guest',{token:guest.token})
  await back.until(()=>back.closed)
  assert.ok(back.errors.includes('replaced'))
  await wait(200)
  assert.equal(window.state.members.length,2)
  assert.ok(window.me().online)

  // A big recording goes in pieces, and somebody joining later gets all of it.
  const race=await making(host,window),big=Buffer.from(crypto.getRandomValues(new Uint8Array(60_000)))
  const packed=Buffer.concat(Array.from({length:30},()=>big))
  host.upload(race.id,packed,3)
  await window.until(()=>window.packed)
  assert.ok(window.packed.equals(packed))
  window.send('received',{race:race.id})
  await window.until(()=>window.state.race.phase==='running')
  const late=await Player.join(code,'late')
  await late.until(()=>late.packed)
  assert.ok(late.packed.equals(packed))
  assert.equal(late.state.race.startsAt,window.state.race.startsAt)
  assert.ok(late.state.now<late.state.race.startsAt+3000)
  // Whoever still has it does not get it again.
  const again=await Player.join(code,'guest',{token:guest.token,have:race.id})
  await wait(200)
  assert.equal(again.recording,null)
  host.ws.close()
  await late.until(()=>!late.state.race,'the race to end without its host',10_000)
}
async function hostGone(){
  const code=await create(),host=await Player.join(code,'host'),guest=await Player.join(code,'guest')
  const race=await making(host,guest)
  host.send('recording',{race:race.id,size:limits.part*2,seconds:5})
  host.ws.send(new Uint8Array(limits.part))
  host.ws.close()
  await guest.until(()=>guest.state.cancelled===race.id && !guest.state.race)
  assert.equal(guest.state.host,guest.id)
  assert.ok(guest.me().ready)
  assert.equal(guest.recording,null)
  // The new host can start, and the pieces of the old recording do not get in the way.
  const back=await Player.join(code,'host',{token:host.token})
  const next=await making(guest,back)
  guest.upload(next.id,Buffer.from('small'),1)
  await back.until(()=>back.packed)
  assert.equal(back.packed.toString(),'small')
}
async function badUploads(){
  const code=await create(),host=await Player.join(code,'host'),guest=await Player.join(code,'guest')
  host.ws.send(new Uint8Array(5))
  await host.refused('upload')
  const race=await making(host,guest)
  guest.upload(race.id,Buffer.from('mine'),1)
  await guest.refused('upload')
  host.send('recording',{race:race.id,size:5,seconds:1})
  host.ws.send(new Uint8Array(6))
  await host.refused('upload')
  assert.equal(guest.recording,null)
  // A second try is fine.
  host.upload(race.id,Buffer.from('good'),1)
  await guest.until(()=>guest.packed)
  assert.equal(guest.packed.toString(),'good')
}
async function sentAway(){
  const code=await create(),host=await Player.join(code,'host'),guest=await Player.join(code,'guest')
  guest.send('kick',{id:host.id})
  await guest.refused('not-host')
  guest.send('settings',{settings:{laps:9}})
  await guest.refused('not-host')
  host.send('kick',{id:guest.id})
  await guest.until(()=>guest.closed)
  assert.deepEqual(guest.errors,['kicked'])
  await host.until(()=>host.state.members.length===1 && host.state.banned.length===1)
  const again=await Player.enter(code,'guest',{token:guest.token})
  await again.until(()=>again.closed)
  assert.deepEqual(again.errors,['kicked'])
  host.send('unban',{id:guest.id})
  await host.until(()=>!host.state.banned.length)
  const back=await Player.join(code,'guest',{token:guest.token})
  assert.equal(back.id,guest.id)
  back.send('leave')
  await host.until(()=>host.state.members.length===1)
}
async function nonsense(){
  const code=await create(),host=await Player.join(code,'host')
  for(const bad of ['','{','[]','{"type":"nope"}'])host.ws.send(bad)
  await host.until(()=>host.errors.length===4)
  assert.deepEqual(new Set(host.errors),new Set(['bad-message']))
  host.send('hello',{version:protocolVersion,ruleset,name:'x',car:{model:'duck'}})
  await host.until(()=>host.errors.length===5)
  // Nobody can do anything before saying hello.
  const quiet=new Player(code,'quiet')
  await quiet.opened
  quiet.send('start')
  await quiet.refused('bad-message')
  assert.equal(quiet.state,null)
  for(const change of [{version:99},{ruleset:1}]){
    const old=await Player.enter(code,'old',change)
    await old.until(()=>old.closed)
    assert.deepEqual(old.errors,['outdated'])
  }
  const flood=await Player.join(code,'flood')
  for(let i=0;i<100;i++)flood.send('ready',{on:false})
  await flood.until(()=>flood.closed)
  assert.ok(flood.errors.includes('too-many'))
  await host.until(()=>host.state.members.some(m=>m.name==='flood' && !m.online))
  const nowhere=await Player.enter('AAAA','lost')
  await nowhere.until(()=>nowhere.closed)
  assert.deepEqual(nowhere.errors,['no-room'])
  host.ws.send('ping')
  const pong=await new Promise(resolve=>{host.ws.onmessage=({data})=>resolve(data)})
  assert.equal(pong,'pong')
}
// A browser says which website it is on. Node's WebSocket cannot, so ask by hand.
const upgrade=(code,origin)=>new Promise((resolve,reject)=>{
  const ask=request(new URL('/api/rooms/'+code,address),{headers:{Connection:'Upgrade',Upgrade:'websocket',
    'Sec-WebSocket-Version':'13','Sec-WebSocket-Key':Buffer.alloc(16).toString('base64'),...origin?{Origin:origin}:{}}})
  ask.on('upgrade',(answer,socket)=>{
    socket.destroy()
    resolve(answer.statusCode)
  }).on('response',answer=>{
    answer.resume()
    resolve(answer.statusCode)
  }).on('error',reject).end()
})
async function addresses(){
  const code=await create(),{origin}=new URL(address)
  const status=async(path,init)=>(await fetch(new URL(path,address),init)).status
  assert.equal(await (await fetch(address)).text(),'the game')
  for(const path of ['/api','/api/rooms','/api/other','/api/rooms/'+code,'/api/rooms/TOOLONG','/nothing'])assert.equal(await status(path),404,path)
  assert.equal(await status('/api/rooms',{method:'POST',headers:{Origin:'https://example.com'}}),403)
  assert.equal(await upgrade(code,'https://example.com'),403)
  assert.equal(await upgrade(code,'null'),403)
  assert.equal(await upgrade(code,origin),101)
}
async function restart(){
  const code=await create(),host=await Player.join(code,'host'),guest=await Player.join(code,'guest')
  host.send('settings',{settings:{laps:7}})
  host.send('look',{look:paint('red')})
  guest.send('refresh')
  await guest.until(()=>guest.state.mine.refreshes===2 && guest.looks.size===1)
  const race=await making(host,guest),packed=Buffer.from('x'.repeat(limits.part+100))
  host.upload(race.id,packed,40)
  await guest.until(()=>guest.packed)
  guest.send('received',{race:race.id})
  await guest.until(()=>guest.state.race.startsAt)
  const {startsAt}=guest.state.race,{mine}=guest.state
  // The game's own connection comes back without help. The new server has another port, so the address is changed under it.
  const base=new URL(address),ended=[]
  let drops=0,waiting=()=>{}
  const steady=new Connection(code,{name:'steady',car:{model:'duck'}},undefined,{ended:code=>ended.push(code),refused(){},welcome(){},change(){
    if(!steady.online)drops++
    waiting()
  }},base)
  const settled=met=>new Promise((resolve,reject)=>{
    const late=setTimeout(()=>reject(new Error('the connection did not come back')),20000)
    waiting=()=>{
      if(!met())return
      clearTimeout(late)
      resolve()
    }
    waiting()
  })
  try{
    await settled(()=>steady.online && steady.recording)
    const {you}=steady.view,{recording}=steady
    await worker.dispose()
    await settled(()=>!steady.online)
    assert.ok(steady.lostAt)
    await boot()
    base.port=new URL(address).port
    await settled(()=>steady.online)
    assert.equal(steady.view.you,you)
    assert.equal(steady.view.race.startsAt,startsAt)
    assert.equal(steady.lostAt,undefined)
    assert.equal(steady.recording,recording,'what it already has is not sent again')
    assert.ok(drops)
    assert.deepEqual(ended,[])
  }finally{steady.close()}
  const back=await Player.join(code,'guest',{token:guest.token})
  assert.deepEqual([back.id,back.state.mine,back.state.settings.laps,back.state.race.startsAt],[guest.id,mine,7,startsAt])
  await back.until(()=>back.packed && back.looks.size===1)
  assert.ok(back.packed.equals(packed))
  assert.deepEqual(back.looks.get(host.id).look,paint('red'))
  assert.ok(!back.state.members.find(m=>m.id===host.id).online,'connections of the old server are gone')
}

const started=Date.now()
try{
  await boot()
  // Each in a room of its own, all at once. They would disturb each other if rooms were not separate.
  const [usage]=await Promise.all([wholeRace,rejoining,hostGone,badUploads,sentAway,nonsense,addresses].map(run=>run().catch(error=>{
    throw new Error(`${run.name}: ${error.message}`,{cause:error})
  })))
  await restart()
  console.log(`Room server passed in ${Math.round((Date.now()-started)/1000)} s. A chaos race with eight players: ${JSON.stringify(usage)}`)
}catch(error){
  console.error(error)
  process.exitCode=1
}finally{
  for(const {ws} of open)ws.close()
  await worker?.dispose()
  await wait(300)
  await rm(temporary,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{})
}
process.exit()
