import {rollDriving} from '../src/game/driving.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {Race} from '../src/game/race.ts'
import {act,callOff,createRoom,disconnect,join,nextWake,tick,uploaded,view} from '../src/room/room.ts'
import {codeLetters,limits,protocolVersion,readCode,readMessage} from '../src/room/protocol.ts'

// A room with its own clock and repeatable chance.
function setup(){
  let seed=1,secrets=0
  const ctx={now:1_000_000,random:()=>seed=Math.imul(seed^(seed>>>15),0x2c1b3c6d)+0x9e3779b9>>>0,secret:()=>'secret-'+ ++secrets}
  const room=createRoom('K7QX',ctx.now)
  const game={room,ctx,
    join:(name,extra={})=>join(room,{type:'hello',version:protocolVersion,ruleset:26,name,car:{model:'standard'},...extra},ctx),
    crowd:count=>Array.from({length:count},(_,i)=>game.join('P'+i)),
    act:(member,type,extra={})=>act(room,member.id,{type,...extra},ctx),
    fails:(code,run)=>{
      const before=structuredClone(room)
      assert.throws(run,{code})
      assert.deepEqual(room,before,`${code} must not change the room`)
    },
    ready:(...members)=>members.forEach(m=>{
      if(m.playing)game.act(m,'choose',{slot:0})
      game.act(m,'ready',{on:true})
    }),
    after(ms){
      ctx.now+=ms
      return tick(room,ctx)
    },
    host:()=>room.members.find(m=>m.id===room.host),
    // From ready to the start signal.
    begin(seconds=60){
      game.ready(...room.members.filter(m=>m.online && !m.ready))
      const host=game.host()
      game.act(host,'start')
      const {id}=room.race
      uploaded(room,host.id,id,seconds,ctx.now)
      for(const m of room.members)if(m.online)act(room,m.id,{type:'received',race:id},ctx)
      return room.race
    },
    play(){
      const race=game.begin()
      game.after(race.endsAt-ctx.now)
      assert.equal(room.race,null)
      return race
    }}
  return game
}
const parts=({offers,partSeed,refreshes})=>({offers,partSeed,refreshes})

test('a ninth player is turned away',()=>{
  const g=setup()
  g.crowd(8)
  g.fails('full',()=>g.join('late'))
})
test('racing seats four, and whoever watched goes first next time',()=>{
  const g=setup(),all=g.crowd(6),racing=()=>all.filter(m=>m.playing).map(m=>m.name)
  assert.deepEqual(racing(),['P0','P1','P2','P3'])
  g.play()
  // The host has no privilege.
  assert.deepEqual(racing(),['P0','P1','P4','P5'])
  g.play()
  assert.deepEqual(racing(),['P0','P1','P2','P3'])
})
test('a newcomer takes a free seat but nobody else\'s',()=>{
  const g=setup(),all=g.crowd(5)
  g.act(all[1],'leave')
  assert.ok(all[4].playing)
  const late=g.join('late')
  assert.ok(!late.playing)
})
test('in chaos everybody picks their own team while it has room',()=>{
  const g=setup(),all=g.crowd(6),[host,b,c]=all
  g.act(host,'settings',{settings:{mode:'chaos'}})
  g.act(b,'team',{id:b.id,team:0})
  assert.deepEqual(all.map(m=>m.team),[0,0,0,1,0,1])
  // A full team takes nobody else, not even the host, and nobody is pushed out.
  g.fails('team-full',()=>g.act(all[3],'team',{id:all[3].id,team:0}))
  g.act(host,'team',{id:host.id,team:1})
  g.act(all[3],'team',{id:all[3].id,team:0})
  g.fails('team-full',()=>g.act(host,'team',{id:host.id,team:0}))
  assert.deepEqual(all.map(m=>m.team),[1,0,0,0,0,1])
  // Staying is no move, and others are the host's to move.
  g.act(c,'team',{id:c.id,team:0})
  g.fails('not-host',()=>g.act(c,'team',{id:host.id,team:0}))
  // Whoever is ready takes that back first.
  g.act(c,'choose',{slot:0})
  g.act(c,'ready',{on:true})
  g.fails('locked',()=>g.act(c,'team',{id:c.id,team:1}))
  g.act(c,'ready',{on:false})
  g.act(c,'team',{id:c.id,team:1})
  assert.equal(c.team,1)
})
test('the host makes two players change places',()=>{
  const g=setup(),all=g.crowd(8),[host,b,c,d]=all
  g.act(host,'settings',{settings:{mode:'chaos'}})
  g.act(host,'team',{id:c.id,team:1,with:d.id})
  assert.deepEqual(all.map(m=>m.team),[0,1,1,0,0,1,0,1])
  // Themselves too, though both teams are full.
  g.act(host,'team',{id:host.id,team:1,with:b.id})
  assert.deepEqual(all.map(m=>m.team),[1,0,1,0,0,1,0,1])
  // Too late: they are in one team by now.
  g.act(host,'team',{id:host.id,team:0,with:c.id})
  assert.equal(host.team,1)
  g.fails('not-host',()=>g.act(b,'team',{id:b.id,team:1,with:c.id}))
  g.fails('unknown-member',()=>g.act(host,'team',{id:b.id,team:1,with:'nobody'}))
})
test('chaos seats everyone in two teams that the host can arrange',()=>{
  const g=setup(),all=g.crowd(6)
  g.act(all[0],'settings',{settings:{mode:'chaos'}})
  assert.deepEqual(all.map(m=>m.team),[0,1,0,1,0,1])
  assert.ok(all.every(m=>m.playing))
  g.fails('not-host',()=>g.act(all[1],'team',{id:all[2].id,team:1}))
  g.act(all[0],'team',{id:all[1].id,team:0})
  assert.deepEqual(all.map(m=>m.team),[0,0,0,1,0,1])
  // A full team sends its newest member the other way.
  g.act(all[0],'team',{id:all[3].id,team:0})
  assert.deepEqual(all.map(m=>m.team),[0,0,0,0,1,1])
  g.play()
  assert.deepEqual(all.map(m=>m.team),[0,0,0,0,1,1])
})
test('only the host changes the settings, and only to valid ones',()=>{
  const g=setup(),[host,guest]=g.crowd(2)
  g.fails('not-host',()=>g.act(guest,'settings',{settings:{laps:5}}))
  for(const settings of [{mode:'x'},{track:'moon'},{track:'toString'},{laps:0},{laps:31},{laps:'3'},{cars:5},{chaos:{force:99}},{chaos:{nope:1}},{chaos:'x'}])
    g.fails('settings',()=>g.act(host,'settings',{settings}))
  g.act(host,'settings',{settings:{track:'industrial-a',laps:5,cars:3,extra:'x'}})
  assert.deepEqual(g.room.settings,{mode:'race',track:'industrial-a',laps:5,cars:3})
  g.ready(guest)
  g.act(host,'settings',{settings:{laps:6}})
  assert.ok(guest.ready)
  g.act(host,'settings',{settings:{mode:'chaos',chaos:{force:1.5}}})
  assert.ok(!guest.ready)
})
test('three refreshes, and leaving or reloading gives nothing new',()=>{
  const g=setup(),[,guest]=g.crowd(2),first=parts(guest)
  assert.equal(first.refreshes,3)
  disconnect(g.room,guest.id,g.ctx.now)
  assert.equal(g.join('P1',{token:guest.token}),guest)
  assert.deepEqual(parts(guest),first)
  g.act(guest,'choose',{slot:2})
  g.act(guest,'refresh')
  assert.equal(guest.choice,null)
  assert.notEqual(guest.partSeed,first.partSeed)
  g.act(guest,'refresh')
  g.act(guest,'refresh')
  const last=parts(guest)
  assert.equal(last.refreshes,0)
  g.fails('no-refresh',()=>g.act(guest,'refresh'))
  g.act(guest,'leave')
  const back=g.join('other name',{token:guest.token})
  assert.deepEqual([parts(back),back.id,back.name],[last,guest.id,'other name'])
  g.play()
  assert.equal(back.refreshes,3)
  assert.notEqual(back.partSeed,last.partSeed)
})
test('a made-up token does not become a member\'s token',()=>{
  const g=setup(),member=g.join('A',{token:'mine'})
  assert.notEqual(member.token,'mine')
})
test('ready locks the car until it is taken back',()=>{
  const g=setup(),[,guest]=g.crowd(2)
  g.fails('choose-first',()=>g.act(guest,'ready',{on:true}))
  g.act(guest,'look',{look:{}})
  g.ready(guest)
  for(const [type,extra] of [['me',{car:{model:'duck'}}],['me',{name:'x'}],['look',{look:{}}],['refresh'],['choose',{slot:1}]])
    g.fails('locked',()=>g.act(guest,type,extra))
  g.act(guest,'ready',{on:false})
  g.act(guest,'me',{car:{model:'duck'},name:'鴨'})
  assert.deepEqual([guest.car.model,guest.name,guest.choice],['duck','鴨',0])
})
test('the host is ready with a part chosen and never locked',()=>{
  const g=setup(),[host,guest]=g.crowd(2),shown=()=>view(g.room,guest.id,g.ctx.now).members[0].ready
  assert.ok(!shown())
  g.act(host,'choose',{slot:1})
  assert.ok(shown())
  // Whoever takes over while ready can change the car again.
  g.ready(guest)
  g.act(host,'leave')
  g.act(guest,'refresh')
  g.act(guest,'me',{car:{model:'jeep'}})
  assert.equal(guest.choice,null)
})
test('a race starts only when every racer is ready',()=>{
  const g=setup(),all=g.crowd(5),[host,guest]=all
  g.fails('not-host',()=>g.act(guest,'start'))
  g.fails('choose-first',()=>g.act(host,'start'))
  g.act(host,'choose',{slot:0})
  g.fails('not-ready',()=>g.act(host,'start'))
  g.ready(all[1],all[2],all[3])
  disconnect(g.room,guest.id,g.ctx.now)
  g.fails('not-ready',()=>g.act(host,'start'))
  g.join('P1',{token:guest.token})
  g.ready(guest)
  // P4 only watches and need not be ready.
  g.act(host,'start')
  assert.equal(g.room.race.phase,'making')
  for(const [who,type,extra] of [[host,'start'],[host,'settings',{settings:{laps:2}}],[guest,'refresh'],[guest,'ready',{on:false}],[guest,'choose',{slot:1}]])
    g.fails('busy',()=>g.act(who,type,extra))
})
test('the race puts every player in their own seat, and the game accepts it',()=>{
  const g=setup(),[host,guest]=g.crowd(2)
  g.act(guest,'me',{car:{model:'jeep',skill:'warp'}})
  g.act(host,'settings',{settings:{track:'night-market-c',cars:4}})
  g.act(guest,'choose',{slot:1})
  g.act(guest,'ready',{on:true})
  const race=structuredClone(g.begin())
  assert.deepEqual(race.seats,[host.id,guest.id,null,null])
  assert.deepEqual(race.humans,[true,true,false,false])
  assert.deepEqual(race.names,['P0','P1','芒果','葡萄'])
  const {part,...car}=race.config.cars[1]
  assert.deepEqual(car,{model:'jeep',partSeed:guest.partSeed,tuning:{},skill:'warp'})
  assert.equal(part,guest.offers[1])
  assert.equal(race.config.track,'night-market-c')
  assert.equal(new Race(race.config).cars.length,4)
})
test('strategies reach the race in both modes, and empty seats draw theirs',()=>{
  for(const mode of ['race','chaos']){
    const g=setup(),[host,guest]=g.crowd(2)
    g.act(host,'me',{car:{model:'duck',driving:'safe'}})
    g.act(guest,'me',{car:{model:'jeep',skill:'warp',driving:'aggressive'}})
    g.act(host,'settings',{settings:{mode,cars:4}})
    // In chaos both race for the second team, so that even the first car is the computer's.
    if(mode==='chaos')g.act(host,'team',{id:host.id,team:1})
    const {config,seats}=g.begin()
    assert.equal(config.cars[seats.indexOf(host.id)].driving,'safe')
    assert.equal(config.cars[seats.indexOf(guest.id)].driving,'aggressive')
    config.cars.forEach((car,id)=>{if(!seats[id])assert.equal(car.driving,rollDriving(config.seed,id))})
    new Race(structuredClone(config))
  }
})
test('a chaos race keeps teams together and leaves racing skills out',()=>{
  const g=setup(),all=g.crowd(3)
  g.act(all[1],'me',{car:{model:'duck',skill:'dash'}})
  g.act(all[0],'settings',{settings:{mode:'chaos',track:'industrial-a',chaos:{force:1.5}}})
  g.act(all[0],'team',{id:all[2].id,team:1})
  const race=g.begin()
  assert.deepEqual(race.seats,[all[0].id,null,null,null,all[1].id,all[2].id,null,null])
  assert.deepEqual(race.config.chaos,{force:1.5})
  assert.equal(race.config.track,'industrial-a')
  new Race(structuredClone(race.config))
})
test('fewer cars than players still seats every player',()=>{
  const g=setup(),all=g.crowd(4)
  g.act(all[0],'settings',{settings:{cars:1}})
  assert.equal(g.begin().config.cars.length,4)
})
test('the start waits for everybody, but no longer than fifteen seconds',()=>{
  const g=setup(),[host,guest,slow]=g.crowd(3)
  g.ready(guest,slow)
  g.act(host,'choose',{slot:0})
  g.act(host,'start')
  const {room,ctx}=g,{id}=room.race
  g.fails('upload',()=>uploaded(room,guest.id,id,60,ctx.now))
  g.fails('upload',()=>uploaded(room,host.id,id+1,60,ctx.now))
  uploaded(room,host.id,id,60,ctx.now)
  g.fails('upload',()=>uploaded(room,host.id,id,60,ctx.now))
  g.act(guest,'received',{race:id})
  assert.equal(room.race.phase,'waiting')
  assert.equal(nextWake(room),ctx.now+15_000)
  g.after(14_999)
  assert.equal(room.race.phase,'waiting')
  g.after(1)
  assert.equal(room.race.phase,'running')
  assert.equal(room.race.startsAt,ctx.now+limits.lead)
  assert.equal(room.race.endsAt,room.race.startsAt+60_000)
  // The slow one still says so later, and nothing moves.
  const {startsAt}=room.race
  g.act(slow,'received',{race:id})
  assert.equal(room.race.startsAt,startsAt)
})
test('a wait ends when the last one missing disconnects or is sent away',()=>{
  for(const gone of [(g,m)=>disconnect(g.room,m.id,g.ctx.now),(g,m)=>g.act(g.host(),'kick',{id:m.id}),(g,m)=>g.act(m,'leave')]){
    const g=setup(),[host,guest]=g.crowd(2)
    g.ready(guest)
    g.act(host,'choose',{slot:0})
    g.act(host,'start')
    uploaded(g.room,host.id,g.room.race.id,60,g.ctx.now)
    gone(g,guest)
    assert.equal(g.room.race.phase,'running')
  }
})
test('a lost connection keeps the seat for a minute',()=>{
  const g=setup(),[,guest]=g.crowd(2),before=parts(guest)
  g.ready(guest)
  disconnect(g.room,guest.id,g.ctx.now)
  assert.ok(!guest.ready)
  assert.equal(view(g.room,g.room.host,g.ctx.now).members[1].until,g.ctx.now+60_000)
  assert.equal(nextWake(g.room),g.ctx.now+60_000)
  g.after(59_999)
  assert.equal(g.room.members.length,2)
  g.after(1)
  assert.equal(g.room.members.length,1)
  assert.deepEqual(parts(g.join('P1',{token:guest.token})),before)
})
test('during a race a seat stays until a minute after it',()=>{
  const g=setup(),[,guest]=g.crowd(2),race=g.begin(200)
  disconnect(g.room,guest.id,g.ctx.now)
  assert.equal(view(g.room,g.room.host,g.ctx.now).members[1].until,undefined)
  g.after(150_000)
  assert.equal(g.room.members.length,2)
  g.after(race.endsAt-g.ctx.now)
  assert.equal(g.room.race,null)
  g.after(59_999)
  assert.equal(g.room.members.length,2)
  g.after(1)
  assert.equal(g.room.members.length,1)
})
test('joining during a race means watching it and racing the next',()=>{
  const g=setup()
  g.crowd(2)
  const race=g.begin(),late=g.join('late')
  assert.ok(!late.playing)
  assert.equal(view(g.room,late.id,g.ctx.now).race.startsAt,race.startsAt)
  g.act(late,'look',{look:{}})
  assert.equal(late.look,1)
  g.after(race.endsAt-g.ctx.now)
  assert.ok(late.playing)
})
test('the longest-standing member online takes over from the host',()=>{
  const g=setup(),[host,second,third]=g.crowd(3)
  disconnect(g.room,second.id,g.ctx.now)
  g.act(host,'leave')
  assert.equal(g.room.host,third.id)
  // Coming back does not take it back.
  g.join('P0',{token:host.token})
  assert.equal(g.room.host,third.id)
})
test('a host lost before the race has been sent calls it off, and everybody keeps their parts',()=>{
  for(const gone of [(g,m)=>disconnect(g.room,m.id,g.ctx.now),(g,m)=>g.act(m,'leave'),g=>g.after(30_000),g=>callOff(g.room,g.ctx.now)]){
    const g=setup(),[host,guest]=g.crowd(2)
    g.ready(guest)
    g.act(host,'choose',{slot:0})
    g.act(host,'start')
    const before=parts(guest),{id}=g.room.race
    gone(g,host)
    assert.equal(g.room.race,null)
    assert.equal(g.room.cancelled,id)
    assert.ok(guest.ready)
    assert.deepEqual([parts(guest),guest.choice],[before,0])
    assert.ok(g.room.members.find(m=>m.id===g.room.host).online)
  }
})
test('a host lost once the race has been sent changes nothing about it',()=>{
  const g=setup(),[host]=g.crowd(2),race=g.begin(),{startsAt}=race
  g.act(host,'leave')
  assert.equal(g.room.race.startsAt,startsAt)
  g.after(race.endsAt-g.ctx.now)
  assert.equal(g.room.race,null)
})
test('the host can send people away and let them back in',()=>{
  const g=setup(),[host,guest,other]=g.crowd(3),before=parts(guest)
  g.fails('not-host',()=>g.act(guest,'kick',{id:other.id}))
  g.fails('bad-message',()=>g.act(host,'kick',{id:host.id}))
  g.fails('unknown-member',()=>g.act(host,'kick',{id:'m99'}))
  g.act(host,'kick',{id:guest.id})
  assert.equal(g.room.members.length,2)
  g.fails('kicked',()=>g.join('P1',{token:guest.token}))
  assert.deepEqual(view(g.room,host.id,g.ctx.now).banned,[{id:guest.id,name:'P1'}])
  assert.equal(view(g.room,other.id,g.ctx.now).banned,undefined)
  g.fails('not-host',()=>g.act(other,'unban',{id:guest.id}))
  g.act(host,'unban',{id:guest.id})
  assert.deepEqual(parts(g.join('P1',{token:guest.token})),before)
})
test('somebody sent away during a race still finishes it',()=>{
  const g=setup(),[host,guest]=g.crowd(2),race=g.begin()
  g.act(host,'kick',{id:guest.id})
  assert.deepEqual(race.seats.slice(0,2),[host.id,guest.id])
  assert.equal(race.names[1],'P1')
  g.after(race.endsAt-g.ctx.now)
  assert.equal(g.room.members.length,1)
})
test('an empty room goes after half an hour, but never during a race',()=>{
  const g=setup(),[a,b]=g.crowd(2),race=g.begin(limits.raceSeconds)
  for(const m of [a,b])disconnect(g.room,m.id,g.ctx.now)
  assert.equal(g.after(limits.empty+1),false)
  g.after(race.endsAt-g.ctx.now)
  // The minute for their seats comes first, and then nobody is left.
  g.after(60_000)
  assert.equal(g.room.members.length,0)
  const h=setup(),[only]=h.crowd(1)
  disconnect(h.room,only.id,h.ctx.now)
  h.after(60_000)
  assert.equal(nextWake(h.room),h.room.emptySince+limits.empty)
  assert.equal(h.after(limits.empty-60_001),false)
  assert.equal(h.after(1),true)
  // Somebody returning in time keeps it.
  h.join('P0',{token:only.token})
  assert.equal(h.room.host,only.id)
  assert.equal(h.after(limits.empty*2),false)
})
test('nobody sees another player\'s parts or token',()=>{
  const g=setup(),[host,guest]=g.crowd(2)
  g.begin()
  const seen=view(g.room,guest.id,g.ctx.now),text=JSON.stringify(seen)
  assert.deepEqual(seen.mine.offers,guest.offers)
  for(const m of g.room.members)assert.ok(!text.includes(m.token))
  for(const m of seen.members)assert.ok(!('offers' in m) && !('choice' in m) && !('partSeed' in m))
  g.after(g.room.race.endsAt-g.ctx.now)
  assert.ok(!JSON.stringify(view(g.room,guest.id,g.ctx.now)).includes(host.partSeed))
})
test('a sleeping room always has a next wake that gets it further',()=>{
  const g=setup(),all=g.crowd(8)
  g.begin()
  for(const m of all)disconnect(g.room,m.id,g.ctx.now)
  let wakes=0
  for(;;){
    const at=nextWake(g.room)
    assert.ok(at!==undefined && at>g.ctx.now,'the next wake is in the future')
    assert.ok(++wakes<10)
    if(g.after(at-g.ctx.now))break
  }
})
test('messages are checked before anything reads them',()=>{
  const hello={type:'hello',version:1,ruleset:26,name:' 小明 ',car:{model:'duck',skill:'warp',x:1},y:2}
  assert.deepEqual(readMessage(JSON.stringify(hello)),{type:'hello',version:1,ruleset:26,name:'小明',car:{model:'duck',skill:'warp'}})
  assert.deepEqual(readMessage(JSON.stringify({type:'me',car:{model:'jeep',driving:'safe'}})),{type:'me',car:{model:'jeep',driving:'safe'}})
  assert.throws(()=>readMessage(JSON.stringify({...hello,name:' \u200b'})),{code:'name'})
  for(const bad of ['','x','null','5','[]','{}','{"type":"toString"}',{...hello,car:{model:'toString'}},{...hello,car:null},{...hello,car:{model:'duck',skill:'fly'}},{...hello,car:{model:'duck',driving:'toString'}},
    {...hello,token:5},{...hello,token:'x'.repeat(81)},{...hello,version:'1'},{...hello,have:-1},{type:'choose',slot:3},{type:'choose',slot:.5},{type:'ready'},
    {type:'team',id:'m1',team:2},{type:'team',id:'m1',team:1,with:5},{type:'kick',id:5},{type:'kick',id:'x'.repeat(41)},{type:'look',look:5},{type:'look',look:{}},{type:'settings'},
    {type:'recording',race:1,size:limits.recording+1,seconds:5},{type:'recording',race:1,size:0,seconds:5},{type:'recording',race:1,size:5,seconds:0},
    {type:'recording',race:1,size:5,seconds:1e9},{type:'refresh',pad:'x'.repeat(limits.message)},{type:'look',look:{paint:'x'.repeat(limits.look+200)}}])
    assert.throws(()=>readMessage(typeof bad==='string'?bad:JSON.stringify(bad)),{code:'bad-message'},JSON.stringify(bad).slice(0,80))
})
test('room codes are read loosely and hold no look-alikes',()=>{
  assert.equal(readCode(' k7qx '),'K7QX')
  for(const bad of ['','K7Q','K7QXX','K0QX','KIQX','K7Q!'])assert.equal(readCode(bad),undefined)
  assert.equal(new Set(codeLetters).size,codeLetters.length)
})
