import {section} from '../../rulesets/v26/cityRoad.ts'
import {coastLoop as loop,line,straight} from '../../rulesets/v26/coastLoop.ts'
import {nightMarket} from './nightMarket.ts'

export {bridges} from '../../rulesets/v26/coastLoop.ts'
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
  guestDrive:straight([1146,-328.5],[1146,-294],8),
  hotelRoad:section([1085,-184],[[[1096,-184],[1101,-177],[1101,-166]],line([1101,-166],[1101,-110])],8)
}
export const coastLoop={...loop,closed,lighthousePath}
