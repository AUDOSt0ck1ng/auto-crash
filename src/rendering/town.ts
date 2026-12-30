import * as T from 'three'
import type {blockBatch} from './feeder'
import type {signBoards} from './signBoards'

// City blocks shared by the districts: shop terraces, their yards and the trees around them.
const palettes=import.meta.glob<string>('../../assets/art/commercial/Textures/variation-*.png',{eager:true,import:'default',query:'?url'})

const navy=0x243d54,white=0xf6f4df
// Compass bearings a front can face. A model's front looks along +Z, which is east.
export const east=0,south=-Math.PI/2,north=Math.PI/2
export const unit=14 // metres per City Kit unit, matching district A's factories

// The shop kits reuse names from the industrial kit, so theirs keep the folder.
export function modelName(path:string){
  const [folder,file]=path.split('/').slice(-2),name=file.slice(0,-4)
  return folder==='commercial'||folder==='shop'?folder+'/'+name:name
}
// Repeatable scatter. The scene never draws from the race's random numbers.
export function noise(i:number){
  const s=Math.sin(i*127.1+311.7)*43758.5453
  return s-Math.floor(s)
}

export async function addPalettes(models:Map<string,T.Group>){
  // The kit ships two warmer palettes. Each variant needs its own geometry to be batched apart.
  await Promise.all(Object.entries(palettes).map(async ([path,url])=>{
    const palette=await new T.TextureLoader().loadAsync(url),suffix=path.slice(-6,-4)
    palette.flipY=false
    palette.colorSpace=T.SRGBColorSpace
    for(const [name,model] of [...models]){
      if(!/^commercial\/building-[a-z]+(-[a-e])?$/.test(name))continue
      const copy=model.clone()
      copy.traverse(node=>{
        if(!(node instanceof T.Mesh))return
        node.geometry=node.geometry.clone()
        node.material=node.material.clone()
        node.material.map=palette
      })
      models.set(name+suffix,copy)
    }
  }))
}

type Block=ReturnType<typeof blockBatch>['block']
// A refrigerated fish truck, nose toward yaw.
export function truck(block:Block,z:number,y:number,yaw:number,color:number,floor=0){
  const at=(along:number,up:number,l:number,h:number,w:number,c:number)=>
    block(c,z+along*Math.cos(yaw),floor+up,-y+along*Math.sin(yaw),l,h,w,0,yaw)
  at(0,1,10,1.2,3.2,navy)
  at(4,2.4,2.6,3,3.3,white)
  at(4.4,3,2.2,1.1,3.4,0x315472)
  at(-1.6,3,7.6,3.2,3.5,color)
  for(const wheel of [-3.4,3.4])at(wheel,.65,1.3,1.3,3.9,0x22272e)
}

type Kit={
  extent:(name:string)=>T.Vector3
  put:(name:string,z:number,y:number,scale:number,yaw:number)=>T.Group
  block:Block,boards:ReturnType<typeof signBoards>
  floors:[number,number,number,number,number][],solids:T.Box3[]
  floorAt:(z:number,y:number)=>number
  shops?:number // Signs already used up by blocks off this map, so that shared blocks keep their names.
}
const names=['船具行','海產店','釣具行','魚丸店','五金行','海味乾貨','船員旅社','冰果室','漁網行','報關行','早餐店','柴油行','活海鮮','潛水用品','雜貨店','香鋪']
export const inks=['#d8402f','#1f7a5c','#2b5fa8','#c9771b','#7a3f8f','#b0305c']
export function createTown({extent,put,block,boards,floors,solids,floorAt,shops=0}:Kit){
  function lot(a:number,b:number,c:number,d:number,top=.4,color=0xb9b4aa){
    floors.push([a,b,c,d,top])
    block(0xd9d5c8,(a+c)/2,top/2-.1,-(b+d)/2,c-a,top-.2,d-b)
    block(color,(a+c)/2,top/2,-(b+d)/2,c-a-1.6,top,d-b-1.6)
  }
  let shopCount=shops
  // A row of shops shoulder to shoulder, fronts aligned on y.
  function terrace(from:number,to:number,front:number,face:number,kinds:string[],signed=true,warm=false){
    const sizes=kinds.map(kind=>extent('commercial/building-'+kind).multiplyScalar(unit))
    const gap=(to-from-sizes.reduce((sum,s)=>sum+s.x,0))/kinds.length
    let z=from+gap/2
    kinds.forEach((kind,i)=>{
      const {x:w,z:deep}=sizes[i],away=face===south?-1:1
      const centre=z+w/2,y=front+away*deep/2
      const pick=Math.floor(noise(centre+front)*(warm?2:4))
      const group=put('commercial/building-'+kind+(['-a','-b'][pick]??''),centre,y,unit,face)
      group.updateMatrixWorld(true)
      solids.push(new T.Box3().setFromObject(group))
      if(signed){
        const n=shopCount++,edge=-front+(face===south?-1:1)*1.3,floor=floorAt(centre,y)
        boards.sign(names[n%names.length],inks[n%inks.length],edge,floor+7.6,z+1.6,1.7,0,true)
        if(n%2===0)boards.sign(names[(n+5)%names.length],inks[(n+3)%inks.length],
          -front+(face===south?-1:1)*.35,floor+4.6,centre,1.8,face)
      }
      z+=w+gap
    })
  }
  // A paved lane through the yard behind the shops. A drive that ends at its west end climbs a ramp over the lot's rim.
  function yardLane(z0:number,z1:number,y:number,width=8,drive=true){
    if(drive){
      const run=2.8,rise=.43
      block(0x38495b,z0+.2-run/2,.42-rise/2,-y,width,.1,Math.hypot(run,rise),Math.atan2(rise,run),-Math.PI/2)
    }
    block(0x38495b,(z0+z1)/2,.42,-y,z1-z0,.1,width)
    for(let z=z0+4;z<z1-3;z+=7)block(0xffca50,z,.44,-y,3,.1,.23)
  }
  return {lot,terrace,yardLane,put}
}
type Town=Pick<ReturnType<typeof createTown>,'lot'|'terrace'|'yardLane'|'put'>

// The block south of the A–C bridge lies in both districts.
export const southLot=[398,356,530,424] as const
export function southBlock({lot,terrace,yardLane,put}:Town){
  lot(...southLot)
  terrace(400,528,360,north,['k','c','e','i','b','a'])
  terrace(400,528,422,south,['l','j','n','m'],false)
  yardLane(398.8,526,387)
  put('delivery',470,385,2.6,Math.PI)
}
type Grove=readonly [number,number,number,number,number]
export const southTrees:Grove[]=[
  [545,250,640,325,26],[395,232,440,325,16],[500,232,547,300,18],[400,432,535,486,40],[545,410,648,486,34]
]
// Each grove is a rectangle and a tree count. The caller refuses spots that are taken.
export function scatter(groves:readonly (readonly number[])[],tree:(z:number,y:number,size:number)=>void){
  for(const [z0,y0,z1,y1,n] of groves)for(let i=0;i<n;i++)
    tree(z0+noise(i+z0)*(z1-z0),y0+noise(i+y0+77)*(y1-y0),3+2.2*noise(i+z1))
}
