import {section} from './cityRoad.ts'

// District C's racing roads, in the same [z, x] metres as district A. North is +x.
type Curves=Parameters<typeof section>[1]
const fork=[890,-336] as const,merge=[636,-336] as const
const start=[540,0] as const
const westBank=[449,-254] as const,westHead=[449,-112] as const
const eastHead=[960,-112] as const,eastBank=[960,-254] as const
function twoLane(from:Parameters<typeof section>[0],curves:Curves){
  return {...section(from,curves,8),lanes:[-1.6,1.6]}
}
function straight(from:readonly [number,number],to:readonly [number,number],width=15){
  const at=(t:number)=>[from[0]+t*(to[0]-from[0]),from[1]+t*(to[1]-from[1])] as const
  return section(from,[[at(1/3),at(2/3),to]],width)
}

const grid=straight(start,[690,0])
const harbour=straight([690,0],[832,0])
const shore=straight([832,0],[860,0])
const east=section([860,0],[[[922,0],[960,-42],eastHead]])
const eastBridge=straight(eastHead,eastBank)
const landing=section(eastBank,[[[960,-304],[940,-336],fork]])

// The old street crosses the market on a hairpin. The jump skips it.
const launch=[788,-300] as const,touchdown=[738,-300] as const
const streetIn:Curves=[[[862,-336],[862,-300],[826,-300]],[[813,-300],[801,-300],launch]]
const hairpin:Curves=[[[767,-300],[789,-326],[763,-326]],[[737,-326],[759,-300],touchdown]]
const streetOut:Curves=[[[725,-300],[713,-300],[700,-300]],[[664,-300],[664,-336],merge]]
const market=twoLane(fork,[...streetIn,...hairpin,...streetOut])
const jump=twoLane(launch,[[[771,-300],[755,-300],touchdown]])
const shortcut=[twoLane(fork,streetIn),jump,twoLane(touchdown,streetOut)]
const ring=twoLane(fork,[
  [[840,-336],[865,-410],[811,-410]],[[779,-410],[747,-410],[715,-410]],[[661,-410],[686,-336],merge]
])

const pitIn=[625,-336] as const,pitOut=[532,-336] as const
const merged=straight(merge,pitIn)
const main=straight(pitIn,pitOut)
const pit=section(pitIn,[
  [[610,-336],[610,-359],[593,-359]],[[584,-359],[574,-359],[564,-359]],[[547,-359],[547,-336],pitOut]
],8)
// Both ends of the A–C bridge share their first bend with district A, then part from it.
const west=section(pitOut,[[[504,-336],[481,-333],[481,-303]],[[481,-278],[449,-279],westBank]])
const westBridge=straight(westBank,westHead)
const north=section(westHead,[[[449,-82],[482,-82],[482,-50]],[[482,-12],[491,0],[512,0]],[[521,0],[531,0],start]])

const roads={grid,harbour,shore,east,eastBridge,landing,market,ring,merged,main,pit,west,westBridge,north}
type Leg=ReturnType<typeof section>
function lap(branch:Leg[],service=false){
  return [grid,harbour,shore,east,eastBridge,landing,...branch,merged,service?pit:main,west,westBridge,north]
}
// All three share district A's deck profile. The middle one is a viaduct over land.
export const bridges=[harbour,eastBridge,westBridge]
export const nightMarketLoop={
  roads,jump,station:pit.sample(pit.length/2),finish:610,
  laps:[lap([ring]),lap([market],true),lap([ring]),lap(shortcut)]
}
