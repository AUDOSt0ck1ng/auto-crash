// Writes four standard races for a ruleset to golden/vN.json; tests replay them on every run.
// Usage: npm run golden -- 24   An existing file is refused: those results are the reference.
import {existsSync,writeFileSync} from 'node:fs'
import {simulator} from './index.ts'
import {random,solo,hz} from '../src/game/race.ts'
import {createRecord} from '../src/history/history.ts'

for(const arg of process.argv.slice(2)){
  const version=Number(arg)
  const file=new URL(`./golden/v${version}.json`,import.meta.url)
  if(existsSync(file)){console.error(`golden/v${version}.json 已存在，不覆寫`);process.exitCode=1;continue}
  const sim=await simulator(version),records=[]
  // A mix of field sizes, lap counts, models and skills, so collisions and skills are exercised.
  for(let i=1;i<=4;i++){
    const r=random(version*101+i)
    const config={...solo(version*1009+i*17,i%5,[4,3,4,2][i-1],[3,2,1,3][i-1]),version}
    if(version>=24)config.grid.reverse()
    const models=Object.keys((await import('../src/game/vehicles.ts')).models).filter(m=>version>=17 || m!=='jeep')
    config.cars.forEach((car,id)=>{
      car.model=models[(id+i)%models.length]
      const roll=r()
      if(roll<.35)car.skill='warp'
      else if(roll<.7)car.skill='dash'
    })
    const race=new sim.Race(structuredClone(config))
    while(!race.done && race.tick<600*hz)race.step()
    if(!race.done)throw Error(`v${version} 的標準比賽沒有跑完`)
    records.push(createRecord(config,race,new Date(Date.UTC(2026,11,21))))
  }
  writeFileSync(file,JSON.stringify(records,null,1)+'\n')
  console.log(`已寫入 golden/v${version}.json`)
}
