import * as T from 'three'
import type {Paint,Zone} from '../../garage/paint'

import base from './bodies/standard.json' with {type:'json'}
import sport from './bodies/agile.json' with {type:'json'}

const {profile,steps,fractions,arch:wheel,nose,rear}=base
type Point=['fixed'|'roof'|'width',number,'fixed'|'top'|'edge'|'side'|'bottom',number]
const curves=profile[0].map((_,column)=>new T.CatmullRomCurve3(
  profile.map((row,i)=>new T.Vector3(i,row[column],0)),false,'catmullrom'))

function section(t:number){
  const [z,w,h,top,roof]=curves.map(curve=>curve.getPoint(t).y)
  const dz=Math.abs(z)-wheel.center
  const arch=Math.sqrt(Math.max(0,wheel.radius**2-dz**2))
  const bottom=Math.min(h-wheel.clearance,wheel.floor+Math.min(1,arch*wheel.blend)*(wheel.lift+arch))
  const edge=Math.max(h,bottom+wheel.edge)
  const scales={fixed:1,roof,width:w},levels={fixed:0,top,edge,bottom}
  const points=(base.section as Point[]).map(([axis,x,level,y])=>[
    scales[axis]*x,level==='side'?T.MathUtils.lerp(bottom,edge,y):levels[level]+y
  ])
  // Flatten the transverse sections into the rear bumper.
  const row=t*(profile.length-1)
  const face=T.MathUtils.smoothstep(rear.end-row,0,rear.blend)

  return points.map(([x,y],j)=>{
    // Wrap the hood around the nose without folding the wheel arch into the lights.
    if(row>=nose.start){
      const blend=T.MathUtils.smoothstep(row,nose.start,nose.end)
      const u=fractions[j]
      const depth=z-nose.depth*blend*Math.min(u,1)**4
      const taper=1-nose.taper*T.MathUtils.smoothstep(row,nose.taperStart,nose.last)
      if(j<=7){
        return new T.Vector3(T.MathUtils.lerp(x,w*u,blend),
          T.MathUtils.lerp(y,top-nose.drop*taper*(u*u+u**8),blend),depth)
      }
      const base=nose.base
      const floor=T.MathUtils.lerp(bottom,base,T.MathUtils.smoothstep(row,nose.floorStart,nose.end))
      const lowerZ=T.MathUtils.lerp(depth,nose.lowerZ,T.MathUtils.smoothstep(row,nose.end,nose.last))
      if(j===8)return new T.Vector3(x,T.MathUtils.lerp(y,T.MathUtils.lerp(floor,top-nose.lipDrop*taper,nose.lipHeight),blend),depth)
      return new T.Vector3(x,j===11?base:floor,lowerZ)
    }
    if(j===points.length-1){
      const end=fractions[j-1]
      return new T.Vector3(T.MathUtils.lerp(x,w*end,face),
        T.MathUtils.lerp(y,top-rear.drop*end*end,face),
        z-Math.sign(z)*face*(rear.depth*end**4+rear.corner*4))
    }
    const f=fractions[j]
    const corner=Math.max(0,j-6)
    return new T.Vector3(
      T.MathUtils.lerp(x,w*f,face),
      T.MathUtils.lerp(y,top-rear.drop*f*f,face),
      z-Math.sign(z)*face*(rear.depth*f**4+rear.corner*corner))
  })
}

const [rearBumper,rearShoulder,rearArch]=[rear.start,rear.shoulder,rear.end].map(row=>section(row/(profile.length-1)))

function shapeRearArch(points:T.Vector3[],row:number){
  // Bridge the bumper and rear arch without folding the lip back over the tire.
  if(row>rear.start && row<rear.end){
    const t=(row-rear.start)/(rear.end-rear.start)
    const lip=points[9], shoulder=points[7]
    if(row>rear.shoulder){
      const u=(row-rear.shoulder)/(rear.end-rear.shoulder)
      shoulder.y=T.MathUtils.lerp(rearShoulder[7].y,rearArch[7].y,u)+rear.bulge*u*(1-u)
    }
    for(const j of [9,10,11]){
      points[j].lerpVectors(rearBumper[j],rearArch[j],t)
      points[j].z-=rear.inset*t*(1-t)
      points[j].y+=rear.lift*t*(1-t)
    }
    points[8].lerpVectors(shoulder,lip,rear.slope)
    points[8].x+=rear.offset
  }
}

// Lower the canopy and stretch the nose, leaving the wheel openings in place.
function agileSection(points:T.Vector3[],row:number){
  const {canopy,nose,lip}=sport
  const sweep=T.MathUtils.smoothstep(row,nose.rows[0],nose.rows[1])
  const flare=T.MathUtils.smoothstep(row,lip.rows[0],lip.rows[1])
  for(const p of points){
    p.y-=canopy.drop*T.MathUtils.smoothstep(p.y,canopy.range[0],canopy.range[1])
    p.z+=sweep*(nose.stretch-nose.sweep*p.x*p.x)
    p.y-=sweep*(nose.drop-nose.slope*p.x*p.x)*T.MathUtils.smoothstep(profile.length-1-row,0,nose.fade)
    p.x*=1+nose.flare*sweep
    p.z+=lip.stretch*flare
    p.x*=1+lip.flare*flare
  }
}

type Rule=[number,number,number,number,Zone|'trim'|'headlamp'|`#${string}`]
const standardRules=base.finishes as Rule[]
const agileRules=[...sport.finishes as Rule[],...standardRules.filter(rule=>!sport.omit.includes(rule[4]))]

function shell(paint:string,agile:boolean){
  const rules=agile?agileRules:standardRules
  const defaults:Partial<Record<Zone,string>>={...base.defaults,...(agile?sport.defaults:{})}
  const faces=new Map<Zone,number[]>()
  const positions:number[]=[],indices:number[]=[],colors:number[]=[]
  const detailUV:number[]=[]
  const rows=(profile.length-1)*steps
  for(let i=0;i<=rows;i++){
    const half=section(i/rows)
    shapeRearArch(half,i/steps)
    if(agile)agileSection(half,i/steps)
    const ring=[...half.slice(1).reverse().map(p=>new T.Vector3(-p.x,p.y,p.z)),...half]
    for(const p of ring)positions.push(p.x,p.y,p.z)
    if(!i)continue
    for(let j=0;j<ring.length-1;j++){
      const a=(i-1)*ring.length+j,b=a+ring.length
      indices.push(a,b,a+1,b,b+1,a+1)
      const col=Math.floor(Math.abs(j-(ring.length-2)/2))
      const row=(i-1)/steps
      const rule=rules.find(([from,to,left,right])=>row>=from&&row<to&&col>=left&&col<=right)
      const finish=rule?.[4]??'body'
      const standardHeadlight=finish==='headlamp'
      const sideWindow=finish==='glass'&&col===4
      const zone=finish==='trim'?parseInt(base.trim.slice(1),16):standardHeadlight?'body':
        finish.startsWith('#')?parseInt(finish.slice(1),16):finish as Zone
      // Map each lens as one rectangle, following the curved corners of the shell.
      if(sideWindow){
        // Project onto the side elevation so uneven mesh rows cannot kink the frame.
        for(const index of [a,b,a+1,b,b+1,a+1]){
          // Scale the lower agile canopy about the sill to share the rounded outline.
          const y=positions[index*3+1]
          detailUV.push(10+positions[index*3+2],agile?sport.canopy.sill+(y-sport.canopy.sill)*sport.canopy.windowScale:y)
        }
      }else if(zone==='glass'){
        // U from 6 to 7 spans a full window, including both halves of a windshield.
        const u=6.5+(j-half.length+1)/8, next=u+1/8
        const v=row-Math.floor(row), end=v+1/steps
        detailUV.push(u,v,u,end,next,v,u,end,next,end,next,v)
      }else if(standardHeadlight||typeof zone==='number'&&finish!=='trim'){
        const start=rule![0]
        const height=(rule![1]-start)*steps
        // Negative V selects the standard headlight over a repaintable body panel.
        const v=(i-1-start*steps)/height-(standardHeadlight?2:0), end=v+1/height
        const u=Math.abs(j-half.length+1)-3, next=Math.abs(j-half.length+2)-3
        detailUV.push(u,v,u,end,next,v,u,end,next,end,next,v)
      }else{
        for(let k=0;k<6;k++)detailUV.push(2,.5)
      }
      if(typeof zone==='string'){
        if(!faces.has(zone))faces.set(zone,[])
        faces.get(zone)!.push(colors.length/3)
      }
      const color=new T.Color(typeof zone==='number'?zone:defaults[zone]??paint)
      for(let k=0;k<6;k++)colors.push(color.r,color.g,color.b)
    }
  }
  const surface=new T.BufferGeometry()
  surface.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  surface.setIndex(indices)
  surface.computeVertexNormals()
  const result=surface.toNonIndexed()
  result.setAttribute('uv',new T.Float32BufferAttribute(detailUV,2))
  const attribute=new T.Float32BufferAttribute(colors,3)
  result.setAttribute('color',attribute)
  function repaint(palette:Paint['colors']){
    for(const [zone,starts] of faces){
      const c=new T.Color(palette[zone]!)
      for(const start of starts)for(let i=start;i<start+6;i++)attribute.setXYZ(i,c.r,c.g,c.b)
    }
    attribute.needsUpdate=true
  }
  return {result,repaint}
}

function shellMaterial(bodyColor:T.Color,frame:T.Color){
  const enamel=new T.MeshPhongMaterial({vertexColors:true,shininess:38,specular:0x353535,side:T.DoubleSide})

  enamel.onBeforeCompile=shader=>{
    shader.vertexShader='#define USE_UV\n'+shader.vertexShader
    shader.uniforms.bodyColor={value:bodyColor}
    shader.uniforms.detailTrim={value:frame}
    shader.uniforms.headlamp={value:new T.Color(base.headlamp)}
    shader.fragmentShader=`
      #define USE_UV
      uniform vec3 detailTrim, headlamp, bodyColor;
      float roundedInset(float a, float b, float radius) {
        float h = max(radius - abs(a - b), 0.);
        return min(a, b) - h * h / (4. * radius);
      }
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 edge = min(vUv, vec2(4., 1.) - vUv);
      float d = min(edge.x - .20, edge.y - .12);
      float aa = max(fwidth(d) * .5, .001);
      if (vUv.x >= 8.) {
        float z = vUv.x - 10.;
        float y = vUv.y;
        float roof = 1.855 - .30 * (z + .14) * (z + .14) - y;
        float sill = y - 1.30 - .09 * z * z;
        float front = (.20 + 1.08 * (1.78 - y) - z) * .68;
        float rear = (z + .56 + .40 * (1.78 - y)) * .93;
        float inset = roundedInset(min(roof, sill), front, .17);
        inset = roundedInset(inset, rear, .13);
        float blur = max(fwidth(inset) * .5, .001);
        vec3 pane = mix(detailTrim, diffuseColor.rgb, smoothstep(.035-blur, .035+blur, inset));
        diffuseColor.rgb = mix(bodyColor, pane, smoothstep(-blur, blur, inset));
      } else if (vUv.x >= 6.) {
        vec2 pane = vUv - vec2(6., 0.);
        vec2 border = min(pane, 1. - pane);
        float inset = min(border.x * 1.35, border.y * .55);
        float blur = max(fwidth(inset) * .5, .001);
        diffuseColor.rgb = mix(detailTrim, diffuseColor.rgb, smoothstep(.035-blur, .035+blur, inset));
      } else if (vUv.y < 0.) {
        // Match the uneven spacing of the four panels across the nose.
        float x = dot(clamp(vUv.x - vec4(0., 1., 2., 3.), 0., 1.), vec4(.38, .31, .21, .10));
        float y = vUv.y + 2.;
        float top = y - (.35 - .32 * x);
        float bottom = .98 - .35 * x - y;
        float inner = 1.7 * x + .72 * y - .70;
        float outer = 1.7 * (.98 - x);
        // Round the lower outside corner while keeping the inner bevel straight.
        vec2 corner = vec2(outer, bottom) - .42;
        float lens = .42 - length(min(corner, 0.));
        lens = min(lens, min(top, inner) * .92);
        float blur = max(fwidth(lens) * .5, .001);
        vec3 lightColor = mix(detailTrim, headlamp, smoothstep(.10-blur, .10+blur, lens));
        diffuseColor.rgb = mix(diffuseColor.rgb, lightColor, smoothstep(-blur, blur, lens));
      } else {
        diffuseColor.rgb = mix(detailTrim, diffuseColor.rgb, smoothstep(-aa, aa, d));
      }
    `)
  }
  return enamel
}
export function carShell(paint:string,model:'standard'|'agile'){
  const {result,repaint}=shell(paint,model==='agile')
  const bodyColor=new T.Color(paint),frame=new T.Color(base.frame)
  return Object.assign(new T.Mesh(result,shellMaterial(bodyColor,frame)),{repaint(colors:Paint['colors']){
    bodyColor.set(colors.body!)
    frame.set(colors.frame??base.frame)
    repaint(colors)
  }})
}
