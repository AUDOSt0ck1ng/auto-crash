import test from 'node:test'
import assert from 'node:assert/strict'
import {drawGrid} from '../src/garage/gridDraw.ts'
import {Race,solo} from '../src/game/race.ts'
import {createRecord,parseRecord,checkRecord} from '../src/history/history.ts'

test('only tied groups reroll and the highest roll gets the first slot',()=>{
  let ties=0
  for(let count=1;count<=4;count++)for(let seed=0;seed<100;seed++){
    const {grid,rolls}=drawGrid(seed,count)
    assert.deepEqual(drawGrid(seed,count),{grid,rolls})
    assert.deepEqual([...grid].sort(),grid.map((_,i)=>i))
    for(const [id,dice] of rolls.entries()){
      if(dice.length>1)ties++
      for(const [i,face] of dice.entries()){
        assert.ok(face>=1 && face<=6)
        if(i)assert.ok(rolls.some((other,j)=>j!==id && other.slice(0,i).join()===dice.slice(0,i).join()))
      }
      assert.equal(grid[id],rolls.filter(other=>other.join('')>dice.join('')).length)
    }
  }
  assert.ok(ties>0)
})

test('a replay uses the saved slots without moving car identities or saving dice',async()=>{
  const config=solo(7,1,4,1)
  const original=new Race(config)
  config.grid=[2,0,3,1]
  const race=new Race(config)
  assert.deepEqual(race.order.map(c=>c.id),[1,3,0,2])
  for(const [id,c] of race.cars.entries()){
    const slot=original.cars[config.grid[id]]
    assert.deepEqual([c.id,c.part,c.x,c.aim,c.startTick],[id,original.cars[id].part,slot.x,slot.x,slot.startTick])
  }
  while(!race.done)race.step()
  const record=await checkRecord(parseRecord(JSON.parse(JSON.stringify(createRecord(config,race)))))
  assert.deepEqual(record.config,config)
  assert.ok(!('rolls' in record.config))
  const replay=new Race(record.config)
  while(!replay.done)replay.step()
  assert.deepEqual(replay.order,race.order)
})

test('v24 requires one valid slot per car and rejects older configs',()=>{
  const config=solo(1,0,3)
  for(const grid of [undefined,[],[0,1],[0,1,1],[0,1,3],[0,1,-1],[0,1,1.5]]){
    assert.throws(()=>new Race({...config,grid}),/Invalid starting grid/)
  }
  assert.throws(()=>new Race({...config,version:23}),/Incompatible/)
})
