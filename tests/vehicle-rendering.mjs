import assert from 'node:assert/strict'
import {benchmark} from '../tools/bench-vehicles.mjs'

const {rows,cycles,requests,earlyGlb,startup}=await benchmark(5)
const baseline={
  standard:[47,9010],duck:[60,19362],agile:[53,10810],
  jeep:[64,11690],growth:[34,17954],motorcycle:[33,14018]
}
assert.deepEqual(Object.fromEntries(rows.map(r=>[r.model,[r.meshes,r.triangles]])),baseline)
for(const row of rows){
  assert.ok(row.builders.split(',').includes(row.model),row.model+' builder missing, check instrumentation')
}
for(const cycle of cycles.slice(2)){
  assert.equal(cycle.attached,cycles[1].attached,'attached resources changed')
  assert.equal(cycle.live,cycles[1].live,'resources without dispose increased')
}
assert.equal(requests.filter(path=>path.endsWith('/duck.glb')).length,1,'expected one duck download')
if(process.argv.includes('--lazy')){
  assert.equal(earlyGlb,0,'duck downloaded before selection')
  assert.ok(startup.every(model=>model==='standard'),'unused body built during startup')
  for(const row of rows)assert.equal(row.builders,row.model,'unexpected builders for '+row.model)
}
console.log('Vehicle regression passed', {earlyGlb,requests,first:cycles[0],last:cycles.at(-1)})
