import test from 'node:test'
import assert from 'node:assert/strict'
import {parseAnimalCard,riderOf,sameAnimal} from '../src/garage/animalCard.ts'

const good={version:1,kind:'animal',id:'corgi',revision:1,name:'柯基',author:'小明',description:'短腿',sway:true,glb:'H4sI'}

test('an animal card is plain, small and complete',()=>{
  assert.deepEqual(parseAnimalCard({...good,name:' 柯基 ',extra:1}),{...good,name:'柯基'})
  assert.equal(riderOf(good),'pet:corgi@1')
  const {author,description,sway,...least}=good
  assert.ok(author&&description&&sway)
  assert.deepEqual(parseAnimalCard(least),{...least,author:'',description:''})
  for(const bad of [{version:2},{id:'A b'},{revision:0},{revision:1e9},{name:' '},{name:'長'.repeat(41)},{author:'長'.repeat(41)},
    {description:'長'.repeat(201)},{sway:'yes'},{glb:''},{glb:'不是 base64'},{glb:5}])assert.throws(()=>parseAnimalCard({...good,...bad}),JSON.stringify(bad).slice(0,40))
  for(const bad of [null,[],'x',{}])assert.throws(()=>parseAnimalCard(bad),/動物卡/)
  assert.throws(()=>parseAnimalCard({...good,glb:'A'.repeat(80*1024)}),/80 KB/)
})

test('another kind of card says where it belongs',()=>{
  assert.throws(()=>parseAnimalCard({version:2,name:'車',model:'duck',skin:{id:'starter-duck'}}),/車輛卡/)
  assert.throws(()=>parseAnimalCard({version:1,id:'x',model:'duck',body:'duck',paintable:[],defaults:{}}),/造型/)
  assert.throws(()=>parseAnimalCard({type:'caster',version:1,name:'主播',persona:'',gags:[]}),/主播/)
})

test('the same animal is told by everything on its card',()=>{
  assert.ok(sameAnimal(good,structuredClone(good)))
  for(const other of [{glb:'H4sJ'},{name:'別隻'},{sway:undefined}])assert.equal(sameAnimal(good,parseAnimalCard({...good,...other})),false)
})
