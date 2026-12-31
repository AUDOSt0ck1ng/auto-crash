import {CatmullRomCurve3,LatheGeometry,TubeGeometry,Vector2,Vector3} from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {ball,chunk,colors,hull,mirror,paint,tint} from './petParts.mjs'

colors.gold=[.656,.51,.72]

export function humanoidParts(png,{outfit='hoodie',color='ink'}={}){
  if(!['hoodie','penguin'].includes(outfit))throw Error('服裝請選 hoodie 或 penguin')
  if(!Object.hasOwn(colors,color))throw Error('可用顏色 '+Object.keys(colors).join(', '))
  const body=[]
  const box=(w,h,d,r=0,n=1)=>!r?chunk(w,h,d,.25):new RoundedBoxGeometry(w,h,d,n,r)
  const profile=(points,d)=>hull(points.flatMap(([x,y])=>[[x,y,0],[x,y,d]]))
  function add(g,color,x,y,z,paired=false){
    g.translate(x,y,z)
    const part=g.isBoxGeometry?tint(g,color,y-g.parameters.height/2,y+g.parameters.height/2):paint(g,color)
    body.push(part)
    if(paired)body.push(mirror(part))
  }

  // Hood, inset face and bob
  add(box(1.23,.966,1.01,.22,2),color,0,.98,-.101)
  add(box(1.18,.814,.44,.124),color,0,.939,.246)
  const rim=[]
  for(let i=0;i<4;i++){
    const x=(i===0||i===3) ? .382 : -.382,y=i<2?1.16:.74
    for(let j=0;j<=3;j++){
      const a=(i+j/3)*Math.PI/2
      rim.push(new Vector3(x+.161*Math.cos(a),y+.161*Math.sin(a),.532))
    }
  }
  add(new TubeGeometry(new CatmullRomCurve3(rim,true),28,.052,6,true).toNonIndexed().translate(0,0,-.532).scale(1,1,1.85).translate(0,0,.5),color,0,0,0)

  // Rounded chin and an elliptical cylinder behind the fringe.
  const rings=[[0,.579],[.242,.583],[.361,.598],[.431,.63],[.47,.707],[.47,1.275],[.38,1.313],[0,1.313]]
  const face=new LatheGeometry(rings.map(([x,y])=>new Vector2(x,y)),24).toNonIndexed()
  // Project the painted face onto the cylinder. glTF UVs start at the top.
  const {position,uv}=face.attributes
  for(let i=0;i<position.count;i++)uv.setXY(i,.5+position.getX(i),(1.3-position.getY(i))/.75)
  face.scale(1,1,.6).translate(0,0,.319)

  // Give the face more height while keeping the hood seated on the bow.
  for(const part of [...body,face])part.translate(0,-.52,0).scale(.98,1.105,1).translate(0,.52,0)

  add(box(.826,.613,.739,.176,1),color,0,.278,0)
  const base={print:{geometry:face,png},body,twoLegs:true,kitFace:false}
  if(outfit==='hoodie'){
    add(box(.183,.485,.238,.075).rotateZ(.39),color,.461,.318,.02,true)
    add(box(.158,.144,.19,.057),'cream',.542,.113,.035,true)
    add(box(.47,.184,.107,.05),color,0,.15,.357)
    add(box(.024,.18,.028).rotateZ(.15),'white',.083,.36,.385,true)
    return {...base,leg:[paint(box(.274,.16,.32,.048).translate(0,-.219,.09),'white')]}
  }

  add(ball(.204,.485,.247).rotateZ(.91),color,.498,.368,.042,true)
  const bibStart=body.length
  // Bib, phone and pocket
  add(box(.634,.426,.19,.095),'white',0,.221,.565)
  add(box(.254,.25,.052).rotateZ(.13),'pink',0,.203,.68)
  add(ball(.147,.159,.024),'ink',0,.197,.709)
  add(ball(.101,.097,.021),'white',0,.18,.719)
  add(ball(.043,.022,.017),'gold',0,.216,.727)
  add(box(.417,.145,.105),'ivory',0,.117,.705)
  add(profile([[0,.035],[.16,.095],[.185,.066],[.177,-.079],[.14,-.088],[0,-.03]],.085),'pink',.012,.418,.675,true)
  add(box(.101,.104,.111),'pink',0,.418,.726)
  for(const part of body.slice(bibStart))part.translate(0,.025,-.258)
  return {...base,
    leg:[paint(box(.275,.154,.3).translate(0,-.222,.105),'gold')],
    tail:{at:[0,.136,-.298],parts:[paint(box(.25,.123,.24).rotateX(.38).translate(0,.044,-.096),color)]}
  }
}
