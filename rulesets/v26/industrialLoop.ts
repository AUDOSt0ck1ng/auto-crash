import {industrialA} from './industrialA.ts'
import {section} from './cityRoad.ts'

// Only the single-district circuit turns south at the connector.
const {entry,upper,middle,approach}=industrialA.roads
const connector=approach.sample(approach.length)
const turn=section([connector.z,connector.x],[
  [[444,0],[482,-12],[482,-50]],
  [[482,-82],[449,-82],[449,-112]]
])
const bridge=section([449,-112],[[[449,-159],[449,-207],[449,-254]]])
// Horizontal distance remains the preview clock. Both banks meet level ground.
export const bridgeRise=8
export const rampLength=35
export function bridgeProfile(distance:number){
  const run=Math.min(distance,bridge.length-distance)
  if(run<=0)return {height:0,pitch:0}
  if(run>=rampLength)return {height:bridgeRise,pitch:0}
  // Ease into a constant grade and level out before the towers.
  const ease=6,grade=bridgeRise/(rampLength-ease)
  const edge=Math.min(run,rampLength-run)
  const rise=edge<ease?grade*edge*edge/(2*ease):grade*(edge-ease/2)
  const height=run<rampLength/2?rise:bridgeRise-rise
  const direction=distance<bridge.length/2?1:-1
  return {height,pitch:Math.atan(direction*grade*Math.min(1,edge/ease))}
}
// The landing leads around a freight apron before rejoining the waterfront road.
const apron=section([449,-254],[
  [[449,-279],[481,-278],[481,-303]],
  [[481,-330],[456,-336],[430,-336]],
  [[396,-336],[393,-295],[359,-295]]
])
const quay=section([359,-295],[
  [[318,-295],[308,-272],[274,-272]],[[268,-272],[262,-272],[256,-272]]
])
const main=section([256,-272],[[[225,-272],[194,-272],[163,-272]]])
const pit=section([256,-272],[
  [[241,-272],[241,-295],[224,-295]],[[215,-295],[205,-295],[195,-295]],
  [[178,-295],[178,-272],[163,-272]]
],8)
const home=section([163,-272],[
  [[134,-272],[105,-272],[82,-272]],[[37,-272],[-42,-191],[-42,-136]],
  [[-42,-90],[-42,-70],[-42,-42]],[[-42,-19],[-23,0],[0,0]]
])
// These links remain visible behind the barricades, outside the A lap graph.
const through=industrialA.roads
const closed={
  toB:through.main,serviceB:through.pit,departureB:through.departure,
  beyondB:section([510,0],[[[530,0],[550,0],[575,0]]]),
  fromC:section([575,-336],[[[525,-336],[480,-336],[430,-336]]])
}
const roads={entry,upper,middle,approach,turn,bridge,apron,quay,main,pit,home}
function lap(branch:ReturnType<typeof section>[],service=false){
  return [entry,...branch,approach,turn,bridge,apron,quay,service?pit:main,home]
}
export const industrialLoop={
  roads,closed,jump:industrialA.jump,station:pit.sample(pit.length/2),
  laps:[lap([upper]),lap([middle],true),lap([upper]),lap(industrialA.shortcut)]
}
