import {section} from './cityRoad.ts'
import {nightMarket} from './nightMarket.ts'

// District B's planned circuit, in the same [z, x] metres as districts A and C. North is +x.
// It runs clockwise and comes home north over the B–C viaduct, against district C's direction.
type Curves=Parameters<typeof section>[1]
type Point=readonly [number,number]
const bridgeFoot:Point=[960,-254],bridgeHead:Point=[960,-112]
// Both ends of the split head east. The race course draws the pair apart sideways there.
const fork:Point=[1190,0],merge:Point=[1444,0]
function line(from:Point,to:Point):Curves[number]{
  const at=(t:number)=>[from[0]+t*(to[0]-from[0]),from[1]+t*(to[1]-from[1])] as const
  return [at(1/3),at(2/3),to]
}
const straight=(from:Point,to:Point,width=15)=>section(from,[line(from,to)],width)
const twoLane=(from:Point,curves:Curves)=>({...section(from,curves,8),lanes:[-1.6,1.6]})
// A quarter circle that leaves along z when `first` is 'z', otherwise along x.
function corner(from:Point,to:Point,first:'z'|'x'):Curves[number]{
  const k=.5523,dz=to[0]-from[0],dx=to[1]-from[1]
  return first==='z'?[[from[0]+k*dz,from[1]],[to[0],to[1]-k*dx],to]:[[from[0],from[1]+k*dx],[to[0]-k*dz,to[1]],to]
}

const grid=straight([1060,0],fork)
// The coast road rounds the fishing harbour's slip. The jump flies straight over the boats.
const launch:Point=[1290,66],touchdown:Point=[1350,66]
const coastIn:Curves=[[[1232,0],[1228,66],[1270,66]],line([1270,66],launch)]
const slip:Curves=[
  corner(launch,[1304,52],'z'),line([1304,52],[1304,38]),
  corner([1304,38],[1320,22],'x'),corner([1320,22],[1336,38],'z'),
  line([1336,38],[1336,52]),corner([1336,52],touchdown,'x')
]
const coastOut:Curves=[line(touchdown,[1376,66]),[[1418,66],[1402,0],merge]]
const coast=twoLane(fork,[...coastIn,...slip,...coastOut])
const jump=twoLane(launch,[line(launch,touchdown)])
const village=twoLane(fork,[
  [[1232,0],[1225,-56],[1262,-56]],line([1262,-56],[1275,-56]),
  corner([1275,-56],[1293,-74],'z'),line([1293,-74],[1293,-92]),corner([1293,-92],[1311,-110],'x'),
  line([1311,-110],[1350,-110]),corner([1350,-110],[1368,-92],'z'),line([1368,-92],[1368,-62]),
  corner([1368,-62],[1386,-44],'x'),[[1416,-44],[1410,0],merge]
])

// A ridge falls straight into the sea here, so the road runs on piers just off the shore.
const leave=section(merge,[[[1486,0],[1515,-42],[1515,-100]]])
const cliff=straight([1515,-100],[1515,-242])
// One wide bend beside the sand, then straight back along district C's link.
const headland=section([1515,-242],[[[1515,-296],[1458,-336],[1390,-336]]])
const pitIn:Point=[1378,-336],pitOut:Point=[1285,-336]
const merged=straight([1390,-336],pitIn)
const main=straight(pitIn,pitOut)
const pit=section(pitIn,[
  [[1363,-336],[1363,-359],[1346,-359]],line([1346,-359],[1317,-359]),[[1300,-359],[1300,-336],pitOut]
],8)
const beach=straight(pitOut,[1030,-336])
const foot=nightMarket.closed.bendFromB
const viaduct=straight(bridgeFoot,bridgeHead)
const head=nightMarket.closed.bendToB

// The links to district C, and the way under the viaduct. Races on this circuit never use them.
// A lane leads from the bend to the viewpoint's car park. From there a footpath winds up to the lighthouse.
const viewpointLane=section([1464,-1],[line([1464,-1],[1464,38])],6)
const lighthousePath=section([1486,60],[
  [[1486,68],[1480,72],[1473,74]],[[1463,77],[1460,85],[1465,91]],[[1470,97],[1478,92],[1482,96]],
  [[1486,101],[1474,106],[1478,112]],[[1481,116],[1488,115],[1492,110]]
],2.4)
const closed={viewpointLane,fromC:straight([900,0],[1060,0]),toC:straight([1030,-336],[900,-336]),
  // District C's own bends at the viaduct, its side streets, and its freight road, which carries on to the hotels.
  eastC:nightMarket.roads.east,landingC:nightMarket.roads.landing,
  streetEast:nightMarket.closed.driveEast,streetLanding:nightMarket.closed.driveLanding,streetSoutheast:nightMarket.closed.driveSoutheast,
  freight:nightMarket.closed.freight,
  hotelRoad:section([1085,-184],[[[1096,-184],[1101,-177],[1101,-166]],line([1101,-166],[1101,-110])],8)
}
const roads={grid,coast,village,leave,cliff,headland,merged,main,pit,beach,foot,viaduct,head}
type Leg=ReturnType<typeof section>
const lap=(branch:Leg[],service=false)=>[grid,...branch,leave,cliff,headland,merged,service?pit:main,beach,foot,viaduct,head]
export const coastLoop={
  roads,closed,lighthousePath,jump,station:pit.sample(pit.length/2),finish:1130,
  laps:[lap([coast]),lap([village],true),lap([village]),lap([twoLane(fork,coastIn),jump,twoLane(touchdown,coastOut)])]
}
