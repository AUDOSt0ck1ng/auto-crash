import {Race,solo} from '../../rulesets/v13/race.ts'
const cfg=solo(42,2,4,6)
cfg.cars.forEach((c,i)=>{c.skill=i%2?'warp':'dash';c.model=['standard','duck','agile','standard'][i]})
const r=new Race(cfg),events=[]
for(const name of ['OnCollision','OnSkillCharge','OnSkillActivate','OnSkillEnd'])r.events.on(name,e=>events.push(e))
while(!r.done && r.tick<50000)r.step()
export const record={events,results:r.order.map(({id,time,hits})=>({id,time,hits}))}