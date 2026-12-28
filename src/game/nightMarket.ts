import {section} from './cityRoad.ts'
import {industrialLoop} from './industrialLoop.ts'
import {nightMarketLoop} from '../../rulesets/v26/nightMarketLoop.ts'

export {bridges} from '../../rulesets/v26/nightMarketLoop.ts'
// The links and service roads around district C's circuit. Races never use them.
type Curves=Parameters<typeof section>[1]
const fork=[890,-336] as const,start=[540,0] as const,pitOut=[532,-336] as const
function straight(from:readonly [number,number],to:readonly [number,number],width=15){
  const at=(t:number)=>[from[0]+t*(to[0]-from[0]),from[1]+t*(to[1]-from[1])] as const
  return section(from,[[at(1/3),at(2/3),to]],width)
}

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

// City blocks east of the B–C viaduct, as [west, north, east, south]. Districts B and C both show them.
export const eastBlocks={
  shops:[985,21,1079,108],
  coldStore:[985,138,1079,176],
  warehouses:[985,192,1079,232],
  landing:[985,274,1079,319],
  southeast:[985,354,1079,424]
} as const
// Where district B's circuit leaves the ends of the B–C viaduct. Tight enough to clear the city blocks.
const quarter=22.1 // Bezier handle for a 40 m radius.
const closed={
  ...drives,
  bendToB:section([960,-112],[
    [[960,-88],[960,-64],[960,-40]],[[960,-40+quarter],[1000-quarter,0],[1000,0]],[[1020,0],[1040,0],[1060,0]]
  ]),
  bendFromB:section([1030,-336],[
    [[1020,-336],[1010,-336],[1000,-336]],[[1000-quarter,-336],[960,-296-quarter],[960,-296]],[[960,-282],[960,-268],[960,-254]]
  ]),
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
export const nightMarket={...nightMarketLoop,closed}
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
