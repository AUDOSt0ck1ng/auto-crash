// 柴犬: orange coat, white cheeks and chest, pale eyebrows, open smile and a tail curled over the back.
// Run with: node tools/pets/shiba.mjs
import * as T from 'three'
import {ball,chunk,clip,cube,hull,mirror,paint,tint,writePet} from './petParts.mjs'

const both=geometry=>[geometry,mirror(geometry)]

// White face and chest, laid just above the coat. It climbs the cheeks outside the eyes.
const front=p=>p.z-(.08+.3*Math.max(0,p.y-.3))
const mask=[
  clip(cube(.008),[front,p=>.47-p.x,p=>p.x,p=>.55-p.y]),
  clip(cube(.008),[front,p=>p.x-.47,p=>.55+2*(p.x-.47)-p.y])
].flatMap(part=>both(tint(part,'white',-.5,.75)))

const ear=hull([
  [.14,1.13,.47],[.55,1.04,.44],[.18,1.12,.16],[.55,1.02,.16],
  [.2,1.27,.46],[.52,1.24,.43],[.32,1.43,.42],[.43,1.42,.41],[.34,1.4,.28],[.43,1.38,.28]
])
const inner=hull([[.23,1.16,.485],[.47,1.13,.47],[.34,1.36,.452],[.405,1.355,.45],[.25,1.25,.476],[.46,1.23,.462],[.35,1.2,.38]])

const brow=ball(.17,.1,.05).rotateX(-.59).rotateZ(-.18).translate(.2,1.01,.583)

const muzzle=ball(.52,.27,.42,2).translate(0,.49,.66)
const jaw=ball(.4,.2,.3,2).translate(0,.2,.65)
const mouth=ball(.38,.34,.3,2).translate(0,.335,.69)
const tongue=ball(.23,.2,.14,2).rotateX(.35).translate(0,.275,.795)
const nose=hull([
  [-.1,.6,.84],[.1,.6,.84],[-.06,.64,.8],[.06,.64,.8],[-.035,.53,.88],[.035,.53,.88],
  [-.07,.6,.9],[.07,.6,.9],[0,.55,.74]
])

const leg=[
  paint(chunk(.35,.3,.35).translate(0,-.05,0),'orange'),
  paint(chunk(.375,.17,.385).translate(0,-.215,.005),'white')
]

// Sweep a round, tapered tube along a curl.
function curl(from,to){
  const center=t=>{
    const a=-2+t*5.1,r=.25-.08*t
    return new T.Vector3(.05*t,.3+r*Math.sin(a),-.17-r*Math.cos(a))
  }
  const rings=[],sides=9,steps=Math.round(14*(to-from))
  for(let i=0;i<=steps;i++){
    const t=from+(to-from)*i/steps,c=center(t),ahead=center(t+.01).sub(c).normalize()
    const side=new T.Vector3(1,0,0),up=ahead.clone().cross(side).normalize()
    const radius=.165*Math.sqrt(Math.max(.02,1-Math.abs(2*t-.9)**4/1.6))
    rings.push(Array.from({length:sides},(_,k)=>{
      const a=2*Math.PI*k/sides
      return c.clone().addScaledVector(side,radius*Math.cos(a)).addScaledVector(up,radius*Math.sin(a))
    }))
  }
  const out=[]
  const face=(...points)=>out.push(...points.flatMap(p=>p.toArray()))
  for(let i=0;i<steps;i++)for(let k=0;k<sides;k++){
    const a=rings[i][k],b=rings[i][(k+1)%sides],c=rings[i+1][k],d=rings[i+1][(k+1)%sides]
    face(a,b,c)
    face(b,d,c)
  }
  for(const [ring,flip] of [[rings[0],false],[rings[steps],true]]){
    const middle=ring.reduce((sum,p)=>sum.add(p),new T.Vector3()).divideScalar(sides)
    ring.forEach((p,k)=>flip?face(middle,p,ring[(k+1)%sides]):face(middle,ring[(k+1)%sides],p))
  }
  return new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(out,3))
}

writePet('shiba',{
  body:[
    tint(cube(),'orange',0,1.25),...mask,
    ...both(paint(ear,'orange',{low:.6,high:1.43})),...both(paint(inner,'cream')),...both(paint(brow,'cream')),
    paint(muzzle,'white',{low:.1}),paint(jaw,'white',{low:0}),paint(mouth,'red'),paint(tongue,'pink'),paint(nose,'dark')
  ],
  leg,
  tail:{at:[0,.62,-.47],parts:[
    paint(curl(0,.62),'orange',{low:-.3,high:.7,crease:80}),paint(curl(.62,1),'white',{low:-.3,high:.6,crease:80})
  ]}
})
