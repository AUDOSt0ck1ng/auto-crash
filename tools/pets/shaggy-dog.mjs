// 白色長毛狗: shaggy cream coat, dark folded ears, tongue out and a watch on the collar.
// Run with: node tools/pets/shaggy-dog.mjs
import * as T from 'three'
import {ball,chunk,clip,cube,hull,mirror,paint,tint,writePet} from './petParts.mjs'

const both=geometry=>[geometry,mirror(geometry)]

// A lock of fur: a wedge lying against the coat that lifts and narrows to a point. Its shade follows
// the height on the body, so locks melt into the coat and only their edges show.
const lock=(w,l)=>hull([
  [-w/2,.06,-.03],[w/2,.06,-.03],[-w*.4,.02,.03],[w*.4,.02,.03],[-w*.42,-l*.5,.075],[w*.42,-l*.5,.075],
  [-w*.45,-l*.45,-.03],[w*.45,-l*.45,-.03],[w*.12,-l,.1]])
const fur=(w,l,[x,y,z],turn=[0,0,0],color='ivory')=>
  paint(lock(w,l).applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...turn,'YXZ'))).translate(x,y,z),color,{crease:75,low:color==='ivory'?-.1:undefined,high:color==='ivory'?1.2:undefined})

const coat=[
  // Fringe over the brow, parted in the middle
  ...both(fur(.3,.3,[.13,1.15,.5],[-.35,0,.5])),...both(fur(.3,.3,[.34,1.13,.47],[-.35,.25,.75])),
  // Cheeks, sweeping out past the face
  ...both(fur(.3,.42,[.5,.66,.52],[0,.6,.55])),...both(fur(.3,.36,[.5,.4,.53],[0,.6,.4])),
  // Two rows down each flank and the back, the lower one hanging past the belly
  ...[.36,.06,-.24,-.48].flatMap((z,k)=>[
    ...both(fur(.36,.4+.05*(k%2),[.62-(k===3?.04:0),.78-.05*(k%2),z],[-.05,1.57,.12])),
    ...both(fur(.38,.44-.06*(k%2),[.6-(k===3?.05:0),.4,z-.06],[.05,1.57,-.1]))]),
  ...[-.36,0,.36].flatMap((x,k)=>[
    fur(.4,.42+.05*(k%2),[x,.82-.05*(k%2),-.62],[-.05,Math.PI,.1]),
    fur(.4,.42,[x,.42,-.59],[.05,Math.PI,-.1])]),
  // Tousled crown
  ...[[0,1.27,.3,-1.1,0],[.17,1.26,.18,-1.2,.7],[-.17,1.26,.18,-1.2,-.7],[.06,1.27,.02,-1.35,2.4]].map(([x,y,z,a,b])=>fur(.26,.26,[x,y,z],[a,b,0]))
]

// Ears fold over at the top and hang beside the face.
const ear=hull([
  [.36,1.24,.3],[.4,1.25,-.02],[.55,1.29,.3],[.57,1.29,0],[.72,1.2,.32],[.75,1.19,.02],
  [.66,1.04,.38],[.8,1.0,.34],[.83,.98,.04],[.7,1.02,.0],[.75,.8,.3],[.84,.8,.26],[.84,.79,.12],[.77,.79,.1]])

const muzzle=ball(.56,.32,.46,2).translate(0,.5,.66)
const beard=[fur(.24,.2,[0,.37,.72],[.1,0,0],'white'),...both(fur(.28,.3,[.2,.47,.78],[.1,.45,.45],'white')),...both(fur(.2,.2,[.11,.66,.8],[-.5,.4,1.1],'white'))]
const mouth=ball(.32,.2,.2,2).translate(0,.355,.79)
const tongue=ball(.21,.24,.1,2).rotateX(-.25).translate(0,.29,.87)
const nose=ball(.23,.16,.15,2).translate(0,.6,.89)

// Collar with a round digital watch
const collar=clip(cube(.025),[p=>p.y-.17,p=>.255-p.y])
const disc=(r,d,sides=16)=>new T.CylinderGeometry(r,r,d,sides).rotateX(Math.PI/2)
const watch=[
  paint(disc(.15,.07).translate(0,.1,.68),'mist',{crease:40}),paint(disc(.115,.03).translate(0,.1,.72),'ink',{crease:40}),
  ...[-.05,0,.05].map(x=>paint(new T.BoxGeometry(.032,.07,.02).translate(x,.1,.733),'orange',{crease:20}))]

writePet('shaggy-dog',{
  body:[
    tint(cube(),'ivory',0,1.25),...coat,...both(paint(ear,'bark',{low:.6,high:1.3,crease:70})),
    paint(muzzle,'white',{low:.1}),...beard,paint(mouth,'red'),paint(tongue,'pink'),paint(nose,'ink'),
    tint(collar,'ink',-.5,.4),...watch
  ],
  leg:[paint(chunk(.36,.3,.36).translate(0,-.05,0),'ivory',{low:-.4,high:.5}),paint(chunk(.4,.18,.42).translate(0,-.21,.015),'white')],
  // A plume held up behind
  tail:{at:[0,.72,-.55],parts:[
    paint(hull([[-.1,-.08,.08],[.1,-.08,.08],[-.1,.1,.08],[.1,.1,.08],[-.17,.1,-.24],[.17,.1,-.24],[-.2,.36,-.2],[.2,.36,-.2],[-.16,.34,-.42],[.16,.34,-.42],[.05,.66,-.38],[0,.16,-.4]]),'ivory',{crease:75}),
    fur(.26,.3,[0,.3,-.36],[-.3,Math.PI,.15]),...both(fur(.24,.28,[.15,.32,-.28],[-.2,1.57,.2]))
  ]}
})
