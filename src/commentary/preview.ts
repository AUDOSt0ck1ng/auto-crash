import type {Simulator} from '../../rulesets/index.ts'
import type {RaceConfig} from '../game/race.ts'
import type {Driving} from '../game/driving.ts'
import {cityTracks} from '../game/cityTracks.ts'
import {currentTrack} from '../game/track.ts'
import {modelCatalog} from '../garage/looks.ts'
import {carFits,fitRuleset,fitWords,partFit} from '../garage/trackFit.ts'
import type {CarIntro} from '../garage/carStory.ts'
import type {Digest} from './commentary.ts'

// What a caster can know before the start: the circuit, what each car and part is like, and how well
// they suit the place, in the words the garage uses.
const trackNotes:Record<NonNullable<RaceConfig['track']>|'forest',string>={
  forest:'森林裡的橢圓賽道，兩條長直線接兩個 180 度大彎，平坦、單純',
  'industrial-a':'高台上的工業港，發車後分成上環和髮夾彎兩條路，匯流後下坡過大橋，彎多又急，高低差 13 公尺',
  'coast-b':'白天的海岸，發車後分成海岸公路和漁村老街兩條路，老街連續直角彎，匯流後上懸崖高架，再接沙灘旁的大彎和濱海長直線',
  'night-market-c':'港邊的夜市，從北岸過港口大橋和陸橋，在夜市前分成兩條路，再過大橋繞回來，橋多、彎多'
}
const drivingNotes:Record<Driving,string>={
  aggressive:'瘋狗：晚煞車、愛甩尾、硬擠超車、撐到快沒胎才換，容易打滑',
  safe:'保險：早煞車、少甩尾、車多不硬擠、早換胎'
}
// The player's car, with what its card says of it.
export type OwnCar={id:number}&CarIntro
export function withPreview(digest:Digest,sim:Simulator,config:RaceConfig,own?:OwnCar):Digest{
  const id=config.track??'forest' as const,place={track:id,laps:config.laps}
  const cars=new sim.Race(structuredClone(config)).cars
  // The grades were measured under one ruleset; a race from another may have gone differently.
  const graded=config.version===fitRuleset,fits=graded?carFits(place):[]
  return {...digest,
    track:{name:config.track?cityTracks[config.track].name:currentTrack.name,note:trackNotes[id]},
    cars:digest.cars.map(car=>{
      const {model,part,driving}=config.cars[car.id],{quality,effect}=cars[car.id].spec.equipment
      const fit=fits.find(f=>f.model===model)
      return {...car,...own?.id===car.id&&own,note:modelCatalog[model].note,partQuality:quality,partEffect:effect,
        ...driving&&{driving:drivingNotes[driving]},
        ...fit&&{carFit:fitWords[fit.grade-1],partFit:fitWords[partFit(place,model,part)-1]}}
    })}
}
