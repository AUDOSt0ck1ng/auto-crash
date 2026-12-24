import {section} from './cityRoad.ts'
import {industrialLoop} from './industrialLoop.ts'

// District C, in the same [z, x] metres as district A. North is +x.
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
const hairpin:Curves=[[[767,-300],[789,-342],[763,-342]],[[737,-342],[759,-300],touchdown]]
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

// A two-way drive off the nearest road at y = from, turning east into the block's yard at y = to.
function drive(z:number,from:number,to:number){
  const bend=to-12*Math.sign(to-from),run=bend-from
  return section([z,-from],[
    [[z,-from-run/3],[z,-from-run*2/3],[z,-bend]],[[z,-to+(to-bend)/3],[z+3,-to],[z+9.5,-to]]
  ],8)
}
// Where C's roads leave the two bends that it shares with district A. A shows them closed.
export const joins=[
  section([482,-50],[[[482,-12],[491,0],[512,0]],[[521,0],[531,0],start]]),
  section(pitOut,[[[504,-336],[481,-333],[481,-303]]])
]

// The first part of a bezier, up to parameter t.
function upTo(from:readonly [number,number],[b,c,d]:Curves[number],t:number):Curves[number]{
  const mix=(p:readonly [number,number],q:readonly [number,number])=>[p[0]+t*(q[0]-p[0]),p[1]+t*(q[1]-p[1])] as const
  const ab=mix(from,b),bc=mix(b,c),abc=mix(ab,bc)
  return [ab,abc,mix(abc,mix(bc,mix(c,d)))]
}
const drives={
  driveStart:drive(538,-7,-44),driveEast:drive(978.5,7,65),driveLanding:drive(978.5,329,281),
  driveSoutheast:drive(978.5,343,387),driveSouthwest:drive(391.5,322,387),
  driveTowers:section([781.5,-415],[[[781.5,-419],[781.5,-423],[781.5,-427]]],8)
}

const closed={
  ...drives,
  fromA:straight([373,0],start),
  bridgeA:section([389,0],[[[444,0],[482,-12],[482,-50]]]),
  serviceA:industrialLoop.closed.serviceB,
  toB:straight([860,0],[1085,0]),
  fromB:straight([1085,-336],fork),
  // District A's road bends away beyond the junction. The map edge cuts it short.
  toA:section(pitOut,[[[498,-336],[464,-336],[430,-336]],upTo([430,-336],[[396,-336],[393,-295],[359,-295]],.95)]),
  // Two-way street from the main road, beside the harbour shops and into their car park.
  shopStreet:section([581.5,-7],[
    [[581.5,-38],[581.5,-69],[581.5,-100]],[[581.5,-108],[586,-112.5],[593,-112.5]]
  ],8),
  // Freight road from the city, under the B–C viaduct and along the basin to the fish market.
  freight:section([1085,-184],[
    [[1045,-184],[1005,-184],[965,-184]],[[954,-184],[945,-175],[945,-164]],[[945,-161],[945,-159],[945,-156]],
    [[945,-135],[928,-118],[907,-118]],[[905,-118],[902,-118],[900,-118]]
  ],8),
  apronA:section([481,-303],[[[481,-330],[456,-336],[430,-336]]])
}
const roads={grid,harbour,shore,east,eastBridge,landing,market,ring,merged,main,pit,west,westBridge,north}
type Leg=ReturnType<typeof section>
function lap(branch:Leg[],service=false){
  return [grid,harbour,shore,east,eastBridge,landing,...branch,merged,service?pit:main,west,westBridge,north]
}
// All three share district A's deck profile. The middle one is a viaduct over land.
export const bridges=[harbour,eastBridge,westBridge]
export const nightMarket={
  roads,closed,jump,station:pit.sample(pit.length/2),finish:610,
  laps:[lap([ring]),lap([market],true),lap([ring]),lap(shortcut)]
}
export const bridgeLength=industrialLoop.roads.bridge.length

// Fish trucks turn round on the landing quay, between the two lanes of the freight road.
export const freightLane=2
export const freightTurn=section([900,-116],[
  [[893,-116],[889,-108],[880,-108]],[[864,-108],[864,-122],[880,-122]],[[889,-122],[893,-120],[900,-120]]
],0)

// Inbound track of the feeder: open sea, harbour bridge, turning basin, A–C bridge, district A.
export const fairway=section([761,230],[
  [[761,117],[761,3],[761,-110]],[[761,-150.3],[728.3,-183],[688,-183]],[[530,-183],[373,-183],[215,-183]]
],0)
