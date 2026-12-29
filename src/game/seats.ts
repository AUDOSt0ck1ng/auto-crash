import type {RaceConfig} from './race.ts'
import type {CarConfig} from './vehicles.ts'

// The race the settings describe, with the players' cars in their seats.
export function seatPlayers(config:RaceConfig,seats:readonly (CarConfig|undefined)[]):RaceConfig{
  if(seats.length>config.cars.length)throw new RangeError('玩家比車多')
  return {...structuredClone(config),cars:config.cars.map((car,i)=>structuredClone(seats[i]??car))}
}
// The same race with the first car, the player's, in another seat. Whoever sat there takes the first.
export function moveSeat(config:RaceConfig,seat:number):RaceConfig{
  const cars=structuredClone(config.cars)
  ;[cars[0],cars[seat]]=[cars[seat],cars[0]]
  return {...structuredClone(config),cars}
}
