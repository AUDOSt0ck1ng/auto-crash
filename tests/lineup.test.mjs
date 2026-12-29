import test from 'node:test'
import assert from 'node:assert/strict'
import {Race,solo} from '../src/game/race.ts'
import {chaosConfig,outcome} from '../src/game/chaos.ts'
import {cleanName,html,inSeatColor,lineupOf,moveSeat,names,readLook,seatPlayers,soloLineup} from '../src/game/lineup.ts'
import {createRecord,parseRecord,teamResult} from '../src/history/history.ts'
import {defaultPaint} from '../src/garage/paint.ts'
import {animals,installAnimal,parseAnimalCard} from '../src/garage/animalCard.ts'
import {bodyShell,findSkin,skins,starterId} from '../src/garage/looks.ts'

const finish=config=>{
  const race=new Race(structuredClone(config))
  while(!race.done)race.step()
  return race
}
test('names are short plain text',()=>{
  assert.equal(cleanName('  小 \n 明  '),'小 明')
  assert.equal(cleanName('一二三四五六七八九十十一十二'),'一二三四五六七八九十十一')
  assert.equal(cleanName('🚗'.repeat(20)),'🚗'.repeat(12))
  // Marks that reverse or hide text, and control characters.
  assert.equal(cleanName('a\u202eb\u0000c\u200b'),'abc')
  assert.equal(cleanName('<b>阿凱</b>'),'<b>阿凱</b>')
  for(const bad of [undefined,null,5,{},'','   ','\u200b'])assert.equal(cleanName(bad),'')
  assert.equal(html('<b>"阿凱" & \'</b>'),'&lt;b&gt;&quot;阿凱&quot; &amp; &#39;&lt;/b&gt;')
})
test('a chaos result names the teams alike from every seat, blue first',()=>{
  const config=chaosConfig(3,1,{model:'jeep',part:2}),race=finish(config)
  const {team,score}=outcome(race.order,config),said=['藍隊','紅隊'][team]+'勝 '+score.join(':')
  for(const me of [0,6])assert.equal(teamResult(createRecord(config,race,new Date(),undefined,{...soloLineup(),me}),'勝 ',':'),said)
})
const zones=findSkin(starterId('motorcycle'))
const card=(id,body)=>({version:1,revision:1,id,model:'motorcycle',name:'朋友的車',author:'',description:'',body:'motorcycle',
  paintable:zones.paintable,defaults:{...zones.defaults,body},shell:bodyShell.motorcycle})
const wearing=c=>({paint:{version:1,model:c.model,skin:c.id,colors:c.defaults,rider:'cat'},card:c})
test('looks of other players are checked and never touch the own collection',()=>{
  const before=skins.length
  const look=readLook(wearing(card('friend-bike','#112233')),'motorcycle')
  assert.equal(look.card.id,'friend-bike')
  assert.equal(look.paint.colors.body,'#112233')
  assert.equal(look.paint.rider,'cat')
  assert.equal(skins.length,before)
  // The same id with other content stays a different look.
  assert.equal(readLook(wearing(card('friend-bike','#445566')),'motorcycle').paint.colors.body,'#445566')
  const plain={paint:defaultPaint('jeep',starterId('jeep'))}
  assert.deepEqual(readLook(plain,'jeep'),{...plain,animals:[]})
  const bad={
    'nothing':undefined,
    'other model':plain,
    'unknown skin without its card':{paint:{...defaultPaint('motorcycle'),skin:'friend-bike'}},
    'card of another skin':{...wearing(card('friend-bike','#112233')),card:card('other-bike','#112233')},
    'broken colour':{paint:{...defaultPaint('motorcycle'),colors:{...defaultPaint('motorcycle').colors,body:'red'}}},
    'too large':{...wearing(card('friend-bike','#112233')),note:'x'.repeat(400*1024)}
  }
  for(const [name,raw] of Object.entries(bad))assert.throws(()=>readLook(raw,'motorcycle'),Error,name)
})
test('the animals of other players come along and stay out of the own collection',async()=>{
  const pet=(fields={})=>parseAnimalCard({version:1,kind:'animal',id:'corgi',revision:1,name:'柯基',glb:'H4sI',...fields})
  const seat={position:[0,1,0],scale:1,pose:'seated'},rider='pet:corgi@1',cat=pet({id:'cat'})
  await installAnimal(pet({glb:'H4sJ'}),false)
  const paint={...defaultPaint('jeep',starterId('jeep')),rider,passengers:[{rider,seat},{rider:'pet:cat@1',seat}]}
  const look=readLook({paint,animals:[pet(),pet(),cat,pet({id:'unused'})]},'jeep')
  assert.deepEqual(look.animals,[pet(),cat])
  assert.deepEqual(animals(),[pet({glb:'H4sJ'})])
  // A broken one only loses itself.
  assert.deepEqual(readLook({paint,animals:[{...pet(),glb:5},null,cat]},'jeep').animals,[cat])
  for(const odd of [undefined,'x',{},5])assert.deepEqual(readLook({paint,animals:odd},'jeep').animals,[])
  // Nobody has more than four aboard, so a long list is not even read.
  let read=0
  const endless=new Proxy([],{get:(list,key)=>key==='length'?1000:typeof key==='string'&&/^\d+$/.test(key)?(read++,0):list[key],has:()=>true})
  assert.deepEqual(readLook({paint,animals:endless,toJSON:()=>({})},'jeep').animals,[])
  assert.ok(read<=4,`${read} read`)
  // The colour of the seat must not cost a car its animals.
  const coloured=inSeatColor(look,'#123456')
  assert.equal(coloured.paint.colors.body,'#123456')
  assert.deepEqual(coloured.animals,look.animals)
})
test('players take their seats and the computer keeps the rest',()=>{
  for(const config of [chaosConfig(3,2,{model:'standard',part:0}),solo(3,1,4,2)]){
    const mine={model:'duck',part:2,tuning:{},partSeed:77}
    const seated=seatPlayers(config,[undefined,undefined,mine])
    assert.deepEqual(seated.cars[2],mine)
    for(const i of [0,1,3])assert.deepEqual(seated.cars[i],config.cars[i])
    assert.notDeepEqual(config.cars[2],mine)
    assert.ok(finish(seated).done)
    assert.throws(()=>seatPlayers(config,Array(9).fill(mine)),RangeError)
  }
})
test('a single player can drive for the other team, and the record remembers it',()=>{
  const config=chaosConfig(3,1,{model:'jeep',part:2}),moved=moveSeat(config,4)
  assert.deepEqual([moved.cars[4],moved.cars[0]],[config.cars[0],config.cars[4]])
  for(const i of [1,2,3,5,6,7])assert.deepEqual(moved.cars[i],config.cars[i])
  const look=defaultPaint('jeep',starterId('jeep')),lineup=soloLineup(look,undefined,4)
  const record=JSON.parse(JSON.stringify(createRecord(moved,finish(moved),new Date(),look,lineup))),read=parseRecord(record)
  assert.equal(read.players,undefined)
  assert.deepEqual(lineupOf(read),lineup)
  // A damaged seat is the first car, as in old records.
  for(const me of [8,-1,1.5,'4',null])assert.equal(lineupOf(parseRecord({...record,me})).me,0)
})
test('a record remembers who drove, and drops damaged players',()=>{
  const config=solo(5,1,4,1)
  config.cars[2]={...config.cars[2],model:'jeep'}
  const race=finish(config),look=defaultPaint('jeep',starterId('jeep'))
  const lineup={me:2,names:['小明','<b>阿凱</b>','阿德','葡萄'],looks:[undefined,undefined,{paint:look}],humans:[true,true,true,false]}
  const record=JSON.parse(JSON.stringify(createRecord(config,race,new Date(),look,lineup)))
  const read=parseRecord(record)
  assert.deepEqual(lineupOf(read),lineup)
  for(const players of ['x',{},{...record.players,me:4},{...record.players,me:1.5},{...record.players,names:['a']},{...record.players,names:['a','b','c','']},
    {...record.players,names:['a','b','c',5]},{...record.players,humans:[1,1,1,1]}]){
    const kept=parseRecord({...record,players})
    assert.equal(kept.players,undefined)
    assert.deepEqual(lineupOf(kept).names,names)
    assert.equal(kept.results.length,4)
  }
  // A spectator has no car, and old records are the player in car 0.
  const watched=parseRecord(JSON.parse(JSON.stringify(createRecord(config,race,new Date(),undefined,{...lineup,me:-1,looks:[]}))))
  assert.deepEqual([lineupOf(watched).me,watched.look],[-1,undefined])
  const old=createRecord(config,race)
  assert.equal('players' in old,false)
  assert.deepEqual(lineupOf(parseRecord(old)),soloLineup())
})
