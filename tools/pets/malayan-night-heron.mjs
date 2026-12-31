// 黑冠麻鷺: one warm brown coat, a black swept crest, folded dark wings and a big blunt bill with a frown.
// Run with: node tools/pets/malayan-night-heron.mjs
import {chunk,cube,hull,loft,mirror,paint,tint,writePet} from './petParts.mjs'

const both=geometry=>[geometry,mirror(geometry)]
const soft=(g,color,o={})=>paint(g,color,{crease:100,...o})
// Half a blunt bill; mirrored, the lower edges meet in a frown
const bill=hull([
  [0,.73,.58],[0,.57,.58],[.13,.71,.58],[.31,.57,.58],[.33,.45,.58],[.25,.39,.58],
  [0,.7,.8],[0,.56,.8],[.11,.68,.8],[.23,.56,.8],[.23,.44,.8],[.17,.41,.8],
  [0,.6,1.1],[0,.49,1.1],[.05,.59,1.1],[.08,.54,1.1],[.075,.48,1.1]])
// One feather of the crest, swept back from the forehead
const lobe=(s,l)=>loft([[1.1,.6,.07,.04],[1.21,.43,.16,.1],[1.29,.08,.2,.12],[1.27,-.36,.17,.1],[1.17,-.8,.05,.04]].map(([y,z,a,b])=>[y,.5+(z-.5)*l,a*s,b*s]),8,9)
const side=lobe(.85,.78).translate(0,-.05,-.03).rotateY(-.22).translate(.24,0,0)
const wing=loft([[.66,.27,.04,.07],[.6,.12,.1,.2],[.55,-.15,.12,.24],[.47,-.45,.09,.17],[.42,-.72,.04,.06]],8,9).translate(.62,0,0)

writePet('malayan-night-heron',{
  twoLegs:true,eyeHeight:.83,
  body:[tint(cube(),'rust',0,1.25),...both(paint(bill,'mist',{low:.36,high:.72})),soft(lobe(1,1),'ink'),...both(soft(side,'ink')),...both(soft(wing,'bark',{low:.2,high:.9}))],
  leg:[paint(chunk(.37,.36,.42).translate(0,-.12,.03),'mist')],
  tail:{at:[0,.4,-.52],parts:[soft(loft([[.1,-.42,.12,.04],[.05,-.25,.2,.08],[0,.1,.2,.12]],6,9),'bark')]}
})
