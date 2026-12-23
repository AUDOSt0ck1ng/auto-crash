// Percentage points per second, except for a full lane width and a new rear impact.
export const wear={straight:.1,curve:.3,braking:.8,dash:3,lane:.3,impact:1}
const grip=[.55,.70,.85,.95,1,1]
const corner=[.70,.80,.90,.97,1,1]
const brake=[.60,.75,.88,.95,1,1]

function interpolate(values:number[],remaining:number){
  const x=Math.max(0,Math.min(100,remaining))/20
  const i=Math.min(4,Math.floor(x))
  return values[i]+(values[i+1]-values[i])*(x-i)
}
export function freshTires(){
  return {tire:100,temperature:25}
}
export function temperatureState(t:number){
  return t<65?'冷胎':t>95?'過熱':'適溫'
}
// Celsius. Rolling heats cold rubber, airflow cools it toward cruising equilibrium.
export function heatRate(speed:number,t:number,curve:boolean,dash:boolean,braking:boolean,skidding:boolean){
  const rolling=Math.min(1,speed/20)
  return (25-t)*.18+rolling*(7.6+(curve?4:0)+(dash?15:0)+(braking?6:0)+(skidding?12:0))
}
export function tireFactors(remaining:number,t=80){
  const penalty=Math.min(.18,Math.max(0,(65-t)*.0025,(t-95)*.005))
  return {grip:interpolate(grip,remaining)*(1-penalty),
    turn:interpolate(corner,remaining)*(1-penalty*.5),brake:interpolate(brake,remaining)*(1-penalty)}
}
