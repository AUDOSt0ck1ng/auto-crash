import test from 'node:test'
import assert from 'node:assert/strict'
import * as sim from '../rulesets/v26/rules.ts'
import {IncidentDetector,detect,partsOf} from '../src/game/incidents.ts'
import {reportFor,hintText} from '../src/game/incidentReport.ts'
import {seekTarget,incidentMarks,showAll,HintFeed,leadIn,hintLife} from '../src/game/incidentHints.ts'

const {Race,solo,hz}=sim
const names=['赤焰','阿肥','芒果','葡萄']
const at=(t,carId,kind,otherId,causes=['luck'])=>({t,tick:Math.round(t*hz),carId,kind,...(otherId===undefined?{}:{otherId}),causes})
const parts=[{name:'香蕉皮輪胎',penalty:12},{name:'零件',penalty:0},{name:'零件',penalty:0},{name:'零件',penalty:0}]

test('a report entry jumps to 3 s before it, never before the start',()=>{
  assert.equal(leadIn,3)
  assert.equal(seekTarget(42.5),39.5)
  assert.equal(seekTarget(3),0)
  assert.equal(seekTarget(1.2),0)
  assert.equal(seekTarget(0),0)
  assert.equal(seekTarget(1,-3),-2)
})

test('the seek bar has one incident mark per report entry, at its time',()=>{
  const config=solo(1,3)
  const report=reportFor(sim,config,names,0)
  const marks=incidentMarks(report)
  assert.ok(report.entries.length>0)
  assert.equal(marks.length,report.entries.length)
  assert.deepEqual(marks.map(m=>m.t),report.entries.map(e=>e.t))
  assert.deepEqual(marks.map(m=>m.kind),report.entries.map(e=>e.kind))
  marks.forEach((m,i)=>{
    assert.equal(m.seek,seekTarget(m.t))
    assert.ok(m.title.includes(report.entries[i].stamp) && m.title.includes(report.entries[i].text))
  })
  assert.deepEqual(incidentMarks(reportFor(sim,config,names,0)),marks)
  assert.deepEqual(incidentMarks({entries:[]}),[])
})

test('players see their own car by default, spectators every car, and a stored choice wins',()=>{
  assert.equal(showAll(0,null),false)
  assert.equal(showAll(2,null),false)
  assert.equal(showAll(-1,null),true)
  assert.equal(showAll(0,'1'),true)
  assert.equal(showAll(-1,'0'),false)
})

test('hints tell only the followed car unless all are shown, and name the car then',()=>{
  const turbo=at(12,0,'turbo'),spin=at(20,2,'spin',undefined,['banana'])
  const own=new HintFeed(names,parts)
  assert.equal(own.take(turbo,0,false).text,'渦輪增壓 發動！')
  assert.equal(own.take(spin,0,false),undefined)
  const all=new HintFeed(names,parts)
  assert.equal(all.take(turbo,0,true).text,'赤焰：渦輪增壓 發動！')
  assert.equal(all.take(spin,0,true).text,'芒果：零件→原地轉圈')
  assert.equal(hintText(at(9,0,'spin',undefined,['overload','worn']),names,parts),'抓地力透支→原地轉圈')
  assert.equal(hintText(at(9,0,'spin',undefined,['banana']),names,parts),'香蕉皮輪胎→原地轉圈')
  assert.equal(hintText(at(9,0,'rearEnded',3),names,parts),'被 葡萄 追撞')
})

test('hints are rate limited: repeats, the other side of a crash, drifts, the grid and too many at once',()=>{
  const feed=new HintFeed(names,parts)
  const told=list=>list.map(i=>feed.take(i,0,true)?.text).filter(Boolean)
  assert.deepEqual(told([at(2,0,'pass',1),at(3,0,'drift')]),[])
  assert.deepEqual(told([at(10,0,'rearHit',1),at(10,1,'rearEnded',0),at(11,0,'rearHit',1)]),['赤焰：追撞 阿肥'])
  assert.deepEqual(told([at(20,0,'spin'),at(20.2,1,'spin'),at(20.4,2,'spin'),at(20.6,3,'spin')]).length,3)
  assert.equal(told([at(20+hintLife+.1,3,'spin')]).length,1)
})

test('after a seek only incidents from the target on are told, the same each time',()=>{
  const config=solo(5,3)
  const run=()=>{
    const feed=new HintFeed(names,partsOf(new Race(structuredClone(config))))
    const hints=[]
    const detector=new IncidentDetector()
    let quiet=false
    detector.onIncident=i=>{if(!quiet){const h=feed.take(i,0,true);if(h)hints.push(h)}}
    // Played a while, then sought back to 20 s: the race is built again and fast-forwarded quietly.
    let race=new Race(structuredClone(config))
    detector.attach(race,hz,config)
    while(!race.done && race.tick<30*hz){race.step();detector.sample()}
    const before=hints.length
    race=new Race(structuredClone(config))
    detector.attach(race,hz,config)
    feed.reset(20)
    quiet=true
    while(!race.done && race.tick<20*hz){race.step();detector.sample()}
    quiet=false
    while(!race.done){race.step();detector.sample()}
    return {before,after:hints.slice(before),order:race.order.map(c=>c.id)}
  }
  const first=run()
  assert.ok(first.before>0)
  assert.ok(first.after.length>0)
  assert.ok(first.after.every(h=>h.t>=20))
  assert.deepEqual(run(),first)
  // Watching changes nothing in the race.
  assert.deepEqual(first.order,detect(sim,config).order)
})
