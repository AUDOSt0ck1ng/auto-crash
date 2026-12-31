import * as T from 'three'
import {hz,type Race} from '../../game/race'
import {pitSigns,type PitSign} from '../../game/pitSign'
import {carSign,type SignLook} from './carSign'

// The sign over a car in the pits: coming in, the time left, and the part it drew.
const looks:Record<PitSign['kind'],Omit<SignLook,'text'>>={
  in:{ink:'#e8590c'},free:{ink:'#fff',paper:'#15924a'},stop:{ink:'#1971c2'},done:{ink:'#15924a',tilt:-.05}
}
export function pitScene(group:T.Group){
  const signOf=pitSigns(),signs:({text:string}&ReturnType<typeof carSign>)[]=[]
  // heights are the metres above each car where its sign goes.
  return (race:Race,roots:T.Object3D[],heights:readonly number[])=>{
    signs.forEach(({sprite})=>{sprite.visible=false})
    race.cars.forEach((c,i)=>{
      const now=signOf(race,c)
      if(!now)return
      const sign=signs[i]??={text:'',...carSign(880)},{sprite}=sign
      if(!sprite.parent)group.add(sprite)
      if(sign.text!==now.text){
        sign.text=now.text
        sign.draw({...looks[now.kind],text:now.text,share:now.kind==='stop'?now.share:undefined})
      }
      sprite.visible=true
      sprite.position.copy(roots[i].position)
      sprite.position.y+=heights[i]
      if(now.kind==='in'||now.kind==='free')sprite.position.y+=.18*Math.abs(Math.sin(race.tick/hz*8))
      // A stamp lands: large first, then its size.
      sign.size(now.kind==='done'?1+2*Math.max(0,1-now.age*6):1)
    })
  }
}
