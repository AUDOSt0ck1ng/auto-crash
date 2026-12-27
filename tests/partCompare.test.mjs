import {test} from 'node:test'
import assert from 'node:assert/strict'
import {compareCar,noSkillBonus,statsHtml} from '../src/garage/partCompare.ts'
import {models,parts,resolveCar,rollPart,turbo} from '../src/game/vehicles.ts'
import {solo,equipmentSeed} from '../src/game/race.ts'
import {chaosConfig} from '../src/game/chaos.ts'
import {formatLoss} from '../src/garage/looks.ts'

const pct=(before,after)=>before?Math.round((after/before-1)*1000)/10:0

test('after values are what the ruleset resolves for the car, with the right percentage',()=>{
  for(const model of ['standard','duck','agile','jeep','motorcycle'])for(const seed of [1,19,123456789])for(let part=0;part<parts.length;part++){
    const car={model,tuning:{},part,partSeed:equipmentSeed(seed,0)}
    const spec=resolveCar(car),base=models[model],rows=Object.fromEntries(compareCar(car).map(r=>[r.key,r]))
    assert.deepEqual(Object.values(rows).map(r=>r.label),[...parts[part].stat==='boost'?['出彎動力','直道極速']:[],'極速','加速/馬力','彎速','煞車','變道損失','側擦損失','胎耗'])
    for(const key of ['top','power','turn','brake','lanePenalty','sideLoss']){
      assert.equal(rows[key].before,base[key])
      assert.equal(rows[key].after,spec[key])
      assert.equal(rows[key].pct,pct(base[key],spec[key]))
    }
    assert.equal(rows.wear.before,1)
    assert.equal(rows.wear.after,rollPart(part,car.partSeed,model).wearRate)
    assert.equal(rows.wear.after,spec.equipment.wearRate)
  }
})

test('tuning points count toward the after values',()=>{
  const car={model:'standard',tuning:{engine:2,grip:1,handling:1},part:1,partSeed:7}
  const spec=resolveCar(car),rows=Object.fromEntries(compareCar(car).map(r=>[r.key,r]))
  assert.equal(rows.top.after,spec.top)
  assert.equal(rows.brake.after,spec.brake)
  assert.equal(rows.lanePenalty.after,spec.lanePenalty)
  assert.ok(rows.brake.pct>0)
})

test('changes are marked better or worse, and the text shows before, after and percentage',()=>{
  // Banana tyres: big top speed bonus, a cornering penalty and less tyre wear.
  const car={model:'standard',tuning:{},part:3,partSeed:5}
  const rows=Object.fromEntries(compareCar(car).map(r=>[r.key,r]))
  const spec=resolveCar(car)
  assert.equal(rows.top.change,'better')
  assert.equal(rows.top.text,`${(models.standard.top*3.6).toFixed(1)} → ${(spec.top*3.6).toFixed(1)}（+${rows.top.pct}%）`)
  assert.equal(rows.turn.change,'worse')
  assert.match(rows.turn.text,/（−\d+(\.\d)?%）$/)
  assert.equal(rows.brake.change,'same')
  assert.equal(rows.brake.text,'25 → 25（±0%）')
  // Lower tyre wear is good news.
  assert.equal(rows.wear.change,'better')
  assert.equal(rows.wear.text,'100% → 68%（−32%）')
  assert.equal(rows.lanePenalty.text,`${formatLoss(.02)} → ${formatLoss(.02)}（±0%）`)
  const html=statsHtml(compareCar(car),true,true)
  assert.match(html,/class="better"/)
  assert.match(html,/class="worse"/)
  assert.match(html,/無技能加成/)
  assert.doesNotMatch(statsHtml(compareCar(car),true,false),/無技能加成/)
  // Before a part is chosen: the bare numbers and nothing about the part.
  assert.doesNotMatch(statsHtml(compareCar(car),false,true),/→|better|worse|無技能加成/)
  // The panel keeps its height whichever part is shown.
  for(let part=0;part<parts.length;part++)assert.equal(statsHtml(compareCar({...car,part}),true,true).match(/<div/g).length,7)
})

test('a duck loses nothing to side scrapes, before or after',()=>{
  const rows=Object.fromEntries(compareCar({model:'duck',tuning:{},part:0,partSeed:3}).map(r=>[r.key,r]))
  assert.equal(rows.sideLoss.pct,0)
  assert.equal(rows.sideLoss.change,'same')
})

test('the turbo shows what it does out of a bend, and for how long',()=>{
  const car={model:'standard',tuning:{},part:4,partSeed:3}
  const spec=resolveCar(car),list=compareCar(car),rows=Object.fromEntries(list.map(r=>[r.key,r]))
  assert.equal(rows.boostPower.after,spec.power*spec.boost)
  assert.equal(rows.boostPower.pct,spec.equipment.bonus)
  assert.equal(rows.boostPower.change,'better')
  assert.equal(rows.boostTop.pct,turbo.topPct)
  assert.equal(rows.top.change,'same')
  assert.ok(statsHtml(list,true,true).includes(`出彎後 ${turbo.seconds} 秒`))
  assert.doesNotMatch(statsHtml(compareCar({...car,part:0}),true,true),/出彎/)
})

test('the no-skill note follows the race config',()=>{
  const config=solo(9,2,4,3)
  assert.equal(noSkillBonus(config),true)
  config.cars[0].skill='warp'
  assert.equal(noSkillBonus(config),false)
  // Chaos races do not hand out the no-skill bonus.
  assert.equal(noSkillBonus(chaosConfig(9,3,{model:'standard',part:2})),false)
})
