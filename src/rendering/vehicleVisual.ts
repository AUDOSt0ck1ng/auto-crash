import type {Race} from '../game/race'
import type {Box3,Object3D} from 'three'
import type {Body,ShellPart} from '../garage/looks'
import type {Paint} from '../garage/paint'

type Palette=Paint['colors']
export interface VehicleVisual {
  root?:Object3D
  dress(parts:ShellPart[]|undefined,palette:Palette):Box3|undefined
  update?(car:Race['cars'][number],tick:number,time:number,dt:number,index:number):void
  undress():void
}

export function paintedBody(root:Object3D & {repaint(colors:Palette):void}):VehicleVisual{
  return {root,dress(_,palette){root.repaint(palette);return undefined},undress(){}}
}

// A replacement shell can share a mount across models. Inflatable bodies
// keep their own mount so that deformation also applies to custom skins.
export function visualSlot(){
  let active:VehicleVisual|undefined
  return (next:VehicleVisual,parts:ShellPart[]|undefined,palette:Palette)=>{
    if(active!==next)active?.undress()
    active=next
    return next.dress(parts,palette)
  }
}

export type BodyVisuals=Record<Body,{stock:VehicleVisual,replacement:VehicleVisual}>
