import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type {Paint} from '../garage/paint'

const trim=0x182035
type Finish='body'|'roof'|'glass'|'frame'|'stripe'|number
function buildGeometry(){
  const parts=new Map<Finish,T.BufferGeometry[]>()
  function add(key:Finish,g:T.BufferGeometry){
    if(!parts.has(key))parts.set(key,[])
    parts.get(key)!.push(g.index?g.toNonIndexed():g)
  }
  function block(key:Finish,x:number,y:number,z:number,w:number,h:number,d:number,r=.03,tilt=0){
    add(key,new RoundedBoxGeometry(w,h,d,1,r).rotateX(tilt).translate(x,y,z))
  }
  function disc(key:Finish,x:number,y:number,z:number,r:number,d:number){
    add(key,new T.CylinderGeometry(r,r,d,20).rotateX(Math.PI/2).translate(x,y,z))
  }

  // Forward is +Z. Keep the lower tub narrow between the oversized tires.
  block(trim,0,.82,0,1.26,.36,3.55,.1)
  block('body',0,1.23,0,1.52,.83,3.66,.12)
  block('body',0,1.98,-.54,1.53,.94,2.43,.12)
  // A continuous dark backing keeps the seals flush around all six panes.
  const pillars=[-1.68,-.65,.6],pillarWidth=.12,seal=.035
  const sill=1.74,roofBase=2.32,windowY=(sill+roofBase)/2
  const glassHeight=roofBase-sill-2*seal
  block('frame',0,windowY,-.54,1.55,roofBase-sill,2.46,.018)
  for(const s of [-1,1]){
    block('glass',0,windowY,-.54+s*1.23,1.39-2*seal,glassHeight,.014,.006)
    for(let i=1;i<pillars.length;i++){
      const a=pillars[i-1],b=pillars[i]
      block('glass',s*.775,windowY,(a+b)/2,.014,glassHeight,b-a-pillarWidth-2*seal,.006)
    }
  }
  block('roof',0,2.41,-.54,1.7,.18,2.63,.085)
  block('body',0,1.62,1.21,1.62,.16,1.31,.07)
  for(let i=-3;i<=3;i++)block(trim,i*.135,1.36,1.83,.077,.43,.04)
  for(const s of [-1,1]){
    for(const z of pillars)block('body',s*.745,2.04,z,.1,.7,pillarWidth)
    block('stripe',s*.39,1.7,1.27,.13,.02,1.08)
    block('stripe',s*.763,1.48,-.34,.025,.09,2.8)
    block(trim,s*.79,1.57,-.39,.06,.06,.22)
    block(trim,s*.93,1.86,.54,.36,.09,.09)
    block('body',s*1.06,1.95,.54,.21,.26,.17,.06)
    block(trim,s*.88,.72,0,.39,.13,.83)
    for(const z of [-1.17,1.17]){
      block(trim,s*.97,1.89,z,.6,.13,1.05,.06)
      for(const end of [-1,1])
        block(trim,s*.97,1.735,z+end*.65,.59,.13,.48,.05,end*.8)
    }
    disc('frame',s*.59,1.41,1.83,.16,.08)
    disc(0xfff2bd,s*.59,1.41,1.88,.122,.055)
    block(0xff972b,s*.59,1.14,1.84,.19,.085,.05)
    block('frame',s*.85,1.34,-1.82,.32,.33,.17)
    block(0xf43428,s*.9,1.34,-1.915,.19,.24,.06)
    block(trim,0,.94,s*1.87,1.76,.21,.25,.065)
    block(0x849095,0,.91,s*2,.87,.15,.05)
    block(trim,s*.59,2.54,-.54,.085,.1,2.1)
  }

  // Batch fixed details and share the geometry across all cars.
  return Array.from(parts,([key,list])=>({key,shape:mergeGeometries(list)}))
}
let geometry:ReturnType<typeof buildGeometry>|undefined
export function jeepBody(color:string){
  const group=new T.Group()
  const paints=new Map<Exclude<Finish,number>,T.MeshLambertMaterial>()
  for(const {key,shape} of geometry??=buildGeometry()){
    const mat=new T.MeshLambertMaterial({color:typeof key==='number'?key:key==='frame'?trim:key==='glass'?0x19334e:key==='stripe'?0xd9cfa8:color})
    if(typeof key==='string')paints.set(key,mat)
    group.add(new T.Mesh(shape,mat))
  }
  return Object.assign(group,{repaint(colors:Paint['colors']){
    paints.forEach((mat,key)=>mat.color.set(key==='frame'?colors.frame??trim:colors[key]!))
  }})
}
