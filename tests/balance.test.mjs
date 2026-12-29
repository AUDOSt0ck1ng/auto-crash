import test from 'node:test'
import assert from 'node:assert/strict'
import {options,simulate,scenarios,tireObserver} from '../tools/balance.mjs'
import {solo,parts} from '../src/game/race.ts'
import {models} from '../src/game/vehicles.ts'

test('paired solo reports replay with the same seed',()=>{
  const settings=options(['--runs','10','--seed','42'])
  const result=simulate(settings)
  assert.deepEqual(simulate(settings),result)
  assert.equal(result.races,10*Object.keys(models).length)
  assert.ok(result.rows.filter(r=>r.group==='車款').every(r=>r.n===10))
  for(const {cfg,slot} of scenarios(settings)){
    assert.equal(slot,0)
    assert.deepEqual(cfg,solo(cfg.seed,cfg.cars[0].part))
  }
})
test('refreshing for a preferred part preserves opponent rolls',()=>{
  const args=['--runs','50','--seed','13']
  const initial=[...scenarios(options(args))]
  const refreshed=[...scenarios(options([...args,'--prefer','2','--refresh','50']))]
  assert.ok(initial.some(s=>s.cfg.cars[0].part!==1))
  refreshed.forEach(({cfg},i)=>{
    assert.equal(cfg.cars[0].part,1)
    assert.deepEqual(cfg.cars.slice(1),initial[i].cfg.cars.slice(1))
  })
})
test('grid enumerates every ordered loadout and slot once',()=>{
  const rows=[...scenarios(options(['--mode','grid']))]
  const keys=rows.map(({cfg,slot})=>[slot,...cfg.cars.map(c=>c.part)].join('/'))
  assert.equal(new Set(keys).size,4*parts.length**4)
  assert.equal(keys.length,new Set(keys).size)
  assert.throws(()=>options(['--mode','grid','--seed','1']))
  assert.throws(()=>options(['--runs','0']))
})

test('grid accepts four position offsets and delays only within bounds',()=>{
  const args=['--mode','grid']
  assert.deepEqual(options([...args,'--delay','0,0.125,0.25,0.3']).delay,[0,.125,.25,.3])
  assert.deepEqual(options([...args,'--lead','6,4,2,0']).lead,[6,4,2,0])
  assert.throws(()=>options([...args,'--delay','0,0,0,2']))
  assert.throws(()=>options([...args,'--lead','3,2,1']))
  assert.throws(()=>options(['--delay','0,0,0,0']))
})
test('warp reports count triggered races once and keep the same draws',()=>{
  const args=['--seed','42','--runs','10']
  const plain=options(args),warp=options([...args,'--warp'])
  assert.deepEqual([...scenarios(plain)],[...scenarios(warp)])
  const {rows,races}=simulate(warp)
  const count=g=>rows.filter(r=>r.group===g).reduce((sum,r)=>sum+r.n,0)
  assert.equal(count('跳躍'),races)
  assert.equal(count('骰點'),rows.find(r=>r.label==='已發動').n)
  assert.throws(()=>options(['--mode','grid','--warp']))
})
test('a strategy only changes the tested car, on the same draws',()=>{
  const args=['--seed','42','--runs','3','--rotate','--model','agile','--laps','8']
  const plain=options(args),safe=options([...args,'--driving','safe'])
  assert.deepEqual([...scenarios(plain)],[...scenarios(safe)])
  assert.notDeepEqual(simulate(plain).rows,simulate(safe).rows)
  for(const bad of [['--driving','fast'],['--mode','duel','--driving','safe']])assert.throws(()=>options(bad))
})
test('duel balances both skills across slots and awards exactly one win per race',()=>{
  const r=simulate(options(['--mode','duel','--runs','2','--seed','42']))
  assert.equal(r.races,2*6*Object.keys(models).length)
  const rows=r.rows.filter(row=>row.group==='總計')
  assert.equal(rows.length,2)
  assert.equal(rows[0].wins+rows[1].wins,r.races)
  for(const row of rows)assert.equal(row.n,2*r.races)
  for(const part of parts){
    const pair=r.rows.filter(row=>row.group===part.name)
    if(pair.length)assert.equal(pair[0].n,pair[1].n)
  }
})
test('duel duration is converted to simulation ticks and limits actual dashes',()=>{
  const args=['--mode','duel','--runs','1','--seed','42','--dash-seconds']
  const result=simulate(options([...args,'0.5']))
  assert.equal(result.dashRules.duration,result.hz/2)
  assert.ok(result.rows.filter(row=>row.dashSeconds!==null).every(row=>row.dashSeconds<=.5))
  assert.throws(()=>options([...args,'0']))
})
test('duck comparison rotates each skill through all slots with matched opponents',()=>{
  const result=simulate(options(['--mode','duel','--duck-match','--seed','42','--runs','1']))
  assert.equal(result.races,48)
  const totals=result.rows.filter(r=>!r.group.includes('×'))
  assert.equal(totals.length,4)
  assert.ok(totals.every(r=>r.n===12))
})
test('duck field rotates the tested slot against unskilled standard cars',()=>{
  for(const n of [2,3,4]){
    const args=['--mode','duel','--duck-match','--duck-field',String(n),'--seed','42','--runs','2','--leak-step','1']
    const result=simulate(options(args))
    assert.equal(result.races,4*n)
    const totals=result.rows.filter(r=>!r.group.includes('×'))
    assert.equal(totals.length,2)
    assert.ok(totals.every(r=>r.skill==='無技能' && r.n===2*n && !r.casts))
    assert.equal(totals.find(r=>r.group==='標準型').wins,2)
  }
  assert.throws(()=>options(['--duck-field','2']))
})

test('selecting one model preserves paired scenarios and its full-run result',()=>{
  const args=['--runs','3','--seed','42']
  const all=simulate(options(args))
  const one=simulate(options([...args,'--model','growth']))
  assert.equal(one.races,3)
  const row=r=>r.group==='車款' && r.label===models.growth.name
  assert.deepEqual(one.rows.find(row),all.rows.find(row))
  assert.equal(options(['--mode','grid','--model','growth']).model,'growth')
  assert.throws(()=>options(['--model','unknown']),/model/)
  assert.throws(()=>options(['--mode','duel','--model','growth']),/model/)
})


test('rotating solo pairs all four grid slots with identical draws',()=>{
  const args=['--seed','42','--runs','3','--model','growth']
  const settings=options([...args,'--rotate'])
  const fixed=[...scenarios(options(args))]
  const rotated=[...scenarios(settings)]
  assert.equal(rotated.length,12)
  rotated.forEach(({cfg,slot},i)=>{
    assert.deepEqual(cfg,fixed[Math.floor(i/4)].cfg)
    assert.equal(slot,i%4)
  })
  const report=simulate(settings)
  assert.equal(report.races,12)
  assert.deepEqual(report.rows.filter(r=>r.group==='起跑位').map(r=>r.n),[3,3,3,3])
  for(const mode of ['grid','duel'])assert.throws(()=>options(['--mode',mode,'--rotate']),/rotate/)
})

test('tire observer separates contact, segment boundaries and the 180 tick cutoff',()=>{
  const c={dashCount:1,dashLeft:0,time:Infinity,hits:0,walls:0,slips:0,v:30,tire:0}
  const stats={},step=tireObserver(c,stats)
  for(let i=0;i<180;i++)step()
  c.slips++
  step()
  assert.equal(stats.empty.skids,0)
  assert.equal(stats.straight.n,1)
  assert.equal(stats.straight.skids,0)
  c.curve=true
  c.hits++
  step()
  c.slips++
  step()
  assert.deepEqual(stats.bend,{n:1,skids:1,contact:1,contactSkids:1,short:0})
})
