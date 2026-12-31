import type {Race} from '../../game/race'
import type {Box3,Object3D} from 'three'
import type {ShellPart,SkinTexture,StockDuck,Sway} from '../../garage/looks'
import type {Paint} from '../../garage/paint'

type Palette=Paint['colors']
export interface VehicleVisual {
  root?:Object3D
  pending?:boolean
  rollingShell?:{parts:ShellPart[],pitch:number,rigidChassis:boolean,readonly strideBonus:number,roll(distance:number,dash?:number,reset?:boolean):void,waddle(sway:Sway|undefined,dt:number):void,swing(target:number,dt:number,reset?:boolean):void}
  dress(parts:ShellPart[]|undefined,palette:Palette,textures?:SkinTexture[],stockDuck?:StockDuck):Box3|undefined
  update?(car:Race['cars'][number],tick:number,time:number,dt:number,index:number):void
  undress():void
  dispose?():void
}

export function paintedBody(root:Object3D & {repaint(colors:Palette):void}):VehicleVisual{
  return {root,dress(_,palette){root.repaint(palette);return undefined},undress(){}}
}

// A replacement shell can share a mount across models. Inflatable bodies
// keep their own mount so that deformation also applies to custom skins.
export function visualSlot(){
  let active:VehicleVisual|undefined
  return (next:VehicleVisual,parts:ShellPart[]|undefined,palette:Palette,textures?:SkinTexture[],stockDuck?:StockDuck)=>{
    if(active!==next){
      active?.root?.removeFromParent()
      active?.undress()
    }
    active=next
    return next.dress(parts,palette,textures,stockDuck)
  }
}

export type BodySource=
  | {renderer:'road',source:'standard'|'agile',spoiler?:typeof import('./bodies/agile.json')}
  | {renderer:'assembly',source:typeof import('./jeep').jeepBody}
  | {renderer:'inflatable',source:string}
  | {renderer:'shell',source:ShellPart[]}

export function lazy<T>(create:()=>T){
  let value:T|undefined
  return ()=>value??=create()
}

// Share one in-flight request and allow a later selection to retry failures.
export function sharedAsset<T>(load:()=>Promise<T>){
  let value:T|undefined,request:Promise<T>|undefined
  return {
    get current(){return value},
    load:()=>request??=load().then(result=>value=result).catch(error=>{
      request=undefined
      throw error
    })
  }
}
