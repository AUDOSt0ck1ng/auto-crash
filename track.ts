import definition from './tracks/forest-circuit.json' with {type:'json'}

// Ruleset 12 has exactly one homologated circuit. Do not silently change old replays.
export function validateOval(value:unknown){
  const t=value as typeof definition
  if(t?.id!=='forest-circuit'||t.version!==1||t.defaultLaps!==3||
    !Number.isSafeInteger(t.decorationSeed)||!Array.isArray(t.segments)||t.segments.length!==4||
    !t.segments.every((s,i)=>i%2?s?.type==='curve'&&s.radius===36&&s.angle===180:s?.type==='straight'&&s.length===132))
    throw new RangeError('Incompatible ruleset 12 oval')
  return t
}
const oval=validateOval(definition)
export const straight=oval.segments[0].length!,radius=oval.segments[1].radius!
export const half=straight+Math.PI*radius,length=half*2
export const lanes=Object.freeze([-4.8,-1.6,1.6,4.8])
export const forest=Object.freeze({id:oval.id,version:oval.version,name:oval.name,defaultLaps:oval.defaultLaps,
  decorationSeed:oval.decorationSeed,width:15,edge:5.65,length,straightFraction:straight*2/length})
export function gap(d:number){return d-Math.round(d/length)*length}
export function runway(d:number){
  const t=d%half
  return straight-(t<0?t+half:t)
}
export function isBend(d:number){return runway(d)<=0}
export function progressScale(offset:number){return radius/(radius+offset)}
export function sample(d:number,offset=0){
  const m=d%length,s=m<0?m+length:m
  const t=s%half,sign=s<half?1:-1
  const a=Math.max(0,t-straight)/radius
  const nx=sign*Math.cos(a),nz=sign*Math.sin(a)
  return {x:nx*(radius+offset)-radius,z:sign*(Math.min(t,straight)-straight/2)+nz*(radius+offset),
    yaw:-a+(sign<0?Math.PI:0),nx,nz,tx:-nz,tz:nx,curvature:t>=straight?1/radius:0}
}
export function gridPosition(d:number){return d-2.4*Math.max(0,1-d/straight)}
