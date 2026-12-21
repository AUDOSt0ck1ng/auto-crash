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
export function tireFactors(remaining:number){
  return {grip:interpolate(grip,remaining),turn:interpolate(corner,remaining),brake:interpolate(brake,remaining)}
}
