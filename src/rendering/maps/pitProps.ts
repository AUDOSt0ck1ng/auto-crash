import * as T from 'three'
import {instanceFixtures,loadModels} from './loadModels.ts'
import {garageFloor,garageStep,officeFront} from './raceOffice.ts'

const assets=import.meta.glob<string>('../../../assets/art/car/{ambulance,box,cone,debris-*,delivery-flat,van,wheel-*}.glb',{eager:true,query:'?url',import:'default'})
// Kit cars are about 3 m long. This brings them, and their wheels, to the size of the racing cars.
const scale=1.7,wheelWidth=.4*scale,wheelRadius=.3*scale,ground=.05,west=-Math.PI/2
// Racing cars drive through the pit lane. Nothing may stand closer to the track than this.
const clear=17

// Tyres, spare parts and service vehicles around the open garages, centred at the given distances.
export async function buildPitProps(scene:T.Scene,straight:number,bays:readonly number[]){
  const models=await loadModels(assets),fixtures:T.Group[]=[]
  // x is metres left of the track centre, d metres past the start line.
  function put(name:string,x:number,d:number,yaw=0,y=ground,tilt=0){
    if(x<clear)throw new Error(`${name} stands in the pit lane`)
    const model=models.get(name)!.clone()
    model.scale.setScalar(scale)
    model.rotation.set(0,yaw,tilt,'YXZ')
    const indoors=x>officeFront+garageStep && bays.some(bay=>Math.abs(d-bay)<4)
    model.position.set(x,indoors?y+garageFloor-ground:y,d-straight/2)
    scene.add(model)
    fixtures.push(model)
  }
  const stack=(name:string,x:number,d:number,count:number)=>{
    for(let i=0;i<count;i++)put(name,x+(i%2)*.06,d,i*.7,ground+wheelWidth*(i+.5),Math.PI/2)
  }
  const standing=(name:string,x:number,d:number,yaw=0)=>put(name,x,d,yaw,ground+wheelRadius)

  // Each garage has two doors. Cars use the far one, so parts fill the near one.
  const [tyres,repair,parcels,parts]=bays
  stack('wheel-racing',24.6,tyres-2.8,3)
  stack('wheel-racing',24.6,tyres-1.6,2)
  stack('wheel-default',24.6,tyres+1.6,3)
  stack('wheel-racing',24.6,tyres+2.8,2)
  standing('wheel-racing',21.2,tyres-2.2,.4)
  put('debris-drivetrain',25.2,repair-2,west)
  put('debris-nut',20.8,repair-2.8,.5)
  put('debris-bolt',20.9,repair-1.8,.2)
  put('box',24.4,parcels-2.7)
  put('box',24.4,parcels-1.4,.15)
  put('box',24.4,parcels-2,.5,ground+.71*scale)
  put('box',21.4,parcels-2.6,-.2)
  put('debris-door-window',23.6,parts-2.8,.1)
  put('debris-spoiler-b',21.4,parts-2,west)
  put('debris-plate-b',24.4,parts-1.4,.4)
  // Ready sets between the garages, where the crew can reach them.
  for(const d of bays.slice(1).map(d=>d-4.5)){
    stack('wheel-racing',21,d,3)
    put('cone',18.4,d)
  }
  for(const d of [tyres-4.5,parts+4.5])for(const x of [18.4,20.2])put('cone',x,d)
  // The rescue vehicles wait under the tents, facing the lane. The nearest tent keeps old tyres.
  put('ambulance',22,86,west)
  put('delivery-flat',22,94,west)
  stack('debris-tire',23.4,76.7,3)
  stack('debris-tire',23.4,78,4)
  stack('debris-tire',23.4,79.3,2)
  standing('debris-tire',21.6,79.2,.6)
  // Staff parking behind the first house.
  put('van',35.4,14,west)
  put('van',35.4,18.4,west)
  instanceFixtures(scene,fixtures)
}
