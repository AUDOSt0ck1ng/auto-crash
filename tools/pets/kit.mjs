// Builds riders in the style of Kenney Cube Pets: same body cube, eyes, palette texture and node names.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import * as T from 'three'
import {ConvexGeometry} from 'three/examples/jsm/geometries/ConvexGeometry.js'
import {petFolder} from './folder.mjs'

const pets=new URL('../../public/pets/',import.meta.url)
const v=(x,y,z)=>new T.Vector3(x,y,z)

// Columns of Textures/colormap.png: [u, top v, bottom v]. Shaded ones darken towards the bottom.
export const colors={
  white:[.094,.51,.70],cream:[.281,.8,.8],orange:[.469,.76,.97],
  dark:[.844,.76,.97],pink:[.031,.8,.8],red:[.594,.8,.97],
  // Our own, in the row the kit leaves empty.
  rust:[.031,.01,.24],bark:[.094,.01,.24],ink:[.156,.01,.24],mist:[.219,.01,.24],ivory:[.281,.01,.24]
}

// Smooth shading weighted by face area, with hard edges past the crease angle.
function shade(geometry,crease=62){
  const g=geometry.index?geometry.toNonIndexed():geometry
  const p=g.attributes.position,normals=new Float32Array(p.count*3),faces=[],around=new Map()
  const at=i=>v().fromBufferAttribute(p,i)
  const key=i=>[p.getX(i),p.getY(i),p.getZ(i)].map(n=>Math.round(n*1e4)).join()
  for(let i=0;i<p.count;i+=3){
    const a=at(i),face=at(i+1).sub(a).cross(at(i+2).sub(a))
    faces.push(face)
    for(let k=i;k<i+3;k++)around.set(key(k),[...around.get(key(k))??[],face])
  }
  const limit=Math.cos(crease*Math.PI/180)
  for(let i=0;i<p.count;i++){
    const face=faces[Math.floor(i/3)],unit=face.clone().normalize(),sum=v()
    for(const other of around.get(key(i)))if(other.clone().normalize().dot(unit)>=limit)sum.add(other)
    sum.normalize().toArray(normals,i*3)
  }
  g.setAttribute('normal',new T.BufferAttribute(normals,3))
  return g
}

// Paint a shape one palette column, shaded by height between low and high.
export function paint(geometry,color,{crease,low,high}={}){
  const g=shade(geometry,crease),p=g.attributes.position,[u,top,bottom]=colors[color]
  g.computeBoundingBox()
  low??=g.boundingBox.min.y
  high??=g.boundingBox.max.y
  const uv=new Float32Array(p.count*2)
  for(let i=0;i<p.count;i++)uv.set([u,T.MathUtils.mapLinear(T.MathUtils.clamp(p.getY(i),low,high),low,high,bottom,top)],2*i)
  g.setAttribute('uv',new T.BufferAttribute(uv,2))
  return g
}

export const hull=points=>new ConvexGeometry(points.map(p=>v(...p)))
// A box with its corners cut off, like the feet of the kit.
export function chunk(w,h,d,cut=.3){
  const points=[]
  for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1])for(const flat of [0,1,2]){
    points.push([x,y,z].map((s,i)=>s*[w,h,d][i]/2*(i===flat?1:1-cut)))
  }
  return hull(points)
}
export const ball=(w,h,d,detail=1)=>new T.IcosahedronGeometry(1,detail).scale(w/2,h/2,d/2)
export function mirror(geometry){
  const g=geometry.clone().scale(-1,1,1)
  // Mirroring turns triangles inside out, so swap two corners back.
  for(const {array,itemSize:n} of Object.values(g.attributes))for(let i=0;i<array.length;i+=3*n){
    for(let k=0;k<n;k++)[array[i+n+k],array[i+2*n+k]]=[array[i+2*n+k],array[i+n+k]]
  }
  return g
}

// Tapered tube through [y,z,rx,ry] stops, running from tail to head.
export function loft(stops,steps=26,sides=18){
  const line=new T.CatmullRomCurve3(stops.map(([y,z])=>new T.Vector3(0,y,z)))
  const size=new T.CatmullRomCurve3(stops.map(([,,a,b])=>new T.Vector3(a,b,0)))
  const rings=[],mid=[]
  for(let i=0;i<=steps;i++){
    const t=i/steps,c=line.getPoint(t),r=size.getPoint(t),ahead=line.getTangent(t),up=new T.Vector3(0,ahead.z,-ahead.y)
    mid.push(c)
    rings.push(Array.from({length:sides},(_,k)=>{
      const a=2*Math.PI*k/sides
      return c.clone().add(new T.Vector3(r.x*Math.cos(a),0,0)).addScaledVector(up,r.y*Math.sin(a))
    }))
  }
  const out=[],face=(...p)=>out.push(...p.flatMap(q=>q.toArray()))
  for(let i=0;i<steps;i++)for(let k=0;k<sides;k++){
    const n=(k+1)%sides,a=rings[i][k],b=rings[i][n],c=rings[i+1][k],d=rings[i+1][n]
    face(a,b,c);face(b,d,c)
  }
  rings[0].forEach((p,k)=>face(mid[0],rings[0][(k+1)%sides],p))
  rings[steps].forEach((p,k)=>face(mid[steps],p,rings[steps][(k+1)%sides]))
  return new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(out,3))
}
// The kit's body cube: 24 corners of a rounded block standing on y=0.
export function cube(grow=0){
  const points=[]
  for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){
    for(const [a,b,c] of [[.625,.3125,.3125],[.5,.5,.5],[.3125,.625,.3125],[.3125,.3125,.625]]){
      const scale=1+grow/.625
      points.push([x*a*scale,.625+y*b*scale,z*c*scale])
    }
  }
  return shade(hull(points),100)
}
// Keep the part of a shape where every test is positive. Used to lay a marking on the body.
export function clip(geometry,tests){
  const g=geometry.index?geometry.toNonIndexed():geometry
  let faces=[]
  const {position:p,normal:n}=g.attributes
  for(let i=0;i<p.count;i+=3)faces.push([0,1,2].map(k=>({p:v().fromBufferAttribute(p,i+k),n:v().fromBufferAttribute(n,i+k)})))
  for(const test of tests){
    faces=faces.flatMap(face=>{
      const out=[]
      face.forEach((a,i)=>{
        const b=face[(i+1)%face.length],da=test(a.p),db=test(b.p)
        if(da>=0)out.push(a)
        if(da*db<0){
          const t=da/(da-db)
          out.push({p:a.p.clone().lerp(b.p,t),n:a.n.clone().lerp(b.n,t).normalize()})
        }
      })
      return out.length>2?[out]:[]
    })
  }
  const list=faces.flatMap(f=>f.slice(2).flatMap((_,i)=>[f[0],f[i+1],f[i+2]]))
  const out=new T.BufferGeometry()
  out.setAttribute('position',new T.Float32BufferAttribute(list.flatMap(q=>q.p.toArray()),3))
  out.setAttribute('normal',new T.Float32BufferAttribute(list.flatMap(q=>q.n.toArray()),3))
  return out
}
// Colour a shape without touching its normals.
export function tint(geometry,color,low,high){
  const normal=geometry.attributes.normal.clone(),g=paint(geometry,color,{low,high})
  return g.setAttribute('normal',normal)
}

// Eyes come straight from the kit, so every pet keeps the same look.
function kitEyes(height){
  const bytes=readFileSync(new URL('fox.glb',pets)),length=bytes.readUInt32LE(12)
  const data=JSON.parse(bytes.subarray(20,20+length)),bin=bytes.subarray(28+length)
  function read(id){
    const a=data.accessors[id],view=data.bufferViews[a.bufferView]
    const size={SCALAR:1,VEC2:2,VEC3:3}[a.type]
    const Type={5121:Uint8Array,5123:Uint16Array,5126:Float32Array}[a.componentType]
    const start=(view.byteOffset??0)+(a.byteOffset??0)
    const stride=view.byteStride??size*Type.BYTES_PER_ELEMENT
    const out=new Type(a.count*size)
    for(let i=0;i<a.count;i++){
      const from=start+i*stride
      out.set(new Type(bin.buffer.slice(bin.byteOffset+from,bin.byteOffset+from+size*Type.BYTES_PER_ELEMENT)),i*size)
    }
    return new T.BufferAttribute(out,size)
  }
  function node(name){
    const {mesh,translation}=data.nodes.find(n=>n.name===name)
    const {attributes,indices}=data.meshes[mesh].primitives[0],g=new T.BufferGeometry()
    g.setAttribute('position',read(attributes.POSITION))
    g.setAttribute('normal',read(attributes.NORMAL))
    g.setAttribute('uv',read(attributes.TEXCOORD_0))
    g.setIndex(read(indices))
    return {name,at:translation,parts:[g.toNonIndexed()]}
  }
  const eyes=node('eyes')
  if(height)eyes.at=[eyes.at[0],height,eyes.at[2]]
  return {...eyes,children:[node('pupil-left'),node('pupil-right')]}
}

// Merge equal corners, so the file stays as small as the kit's own.
function pack(parts){
  const seen=new Map(),position=[],normal=[],uv=[],index=[]
  for(const {attributes:a} of parts)for(let i=0;i<a.position.count;i++){
    const p=[a.position.getX(i),a.position.getY(i),a.position.getZ(i)]
    const n=[a.normal.getX(i),a.normal.getY(i),a.normal.getZ(i)],t=[a.uv.getX(i),a.uv.getY(i)]
    const key=[...p,...n,...t].map(x=>Math.round(x*1e4)).join()
    if(!seen.has(key)){
      seen.set(key,seen.size)
      position.push(...p);normal.push(...n);uv.push(...t)
    }
    index.push(seen.get(key))
  }
  return {position,normal,uv,index}
}

// Write <id>.glb where petFolder says. The game needs a node named body, and swings one named tail.
// Birds stand on two legs. eyeHeight moves the eyes up to make room for a big bill.
export function encodePet(id,{body,leg,tail,twoLegs=false,eyeHeight,kitFace=true,print}){
  const nodes=[],meshes=[],accessors=[],bufferViews=[],chunks=[]
  let size=0
  function store(values,type,Type,componentType,target){
    const array=new Type(values),width={SCALAR:1,VEC2:2,VEC3:3}[type],count=array.length/width
    const bytes=Buffer.alloc(Math.ceil(array.byteLength/4)*4)
    Buffer.from(array.buffer).copy(bytes)
    const accessor={bufferView:bufferViews.length,componentType,count,type}
    if(type==='VEC3'&&target===34962){
      const axis=k=>Array.from({length:count},(_,i)=>array[3*i+k])
      accessor.min=[0,1,2].map(k=>Math.min(...axis(k)))
      accessor.max=[0,1,2].map(k=>Math.max(...axis(k)))
    }
    bufferViews.push({buffer:0,byteOffset:size,byteLength:array.byteLength,target})
    chunks.push(bytes)
    size+=bytes.length
    return accessors.push(accessor)-1
  }
  function add({name,at,parts,children=[],material=0}){
    const node={name}
    const index=nodes.push(node)-1
    if(at)node.translation=at
    if(parts){
      const {position,normal,uv,index:order}=pack(parts)
      node.mesh=meshes.push({name,primitives:[{material,attributes:{
        POSITION:store(position,'VEC3',Float32Array,5126,34962),
        NORMAL:store(normal,'VEC3',Float32Array,5126,34962),
        TEXCOORD_0:store(uv,'VEC2',Float32Array,5126,34962)
      },indices:store(order,'SCALAR',Uint16Array,5123,34963)}]})-1
    }
    if(children.length)node.children=children.map(add)
    return index
  }
  const legs=(twoLegs?[['front-right',-1,0],['front-left',1,0]]:[['back-right',-1,-1],['front-right',-1,1],['front-left',1,1],['back-left',1,-1]])
    .map(([name,x,z])=>({name:'leg-'+name,at:[x*.25,.3,z*.25],parts:leg}))
  add({name:'animal-'+id,children:[{name:'root',children:[
    ...legs,{name:'body',at:[0,.18125,0],parts:body,children:[...(kitFace?[kitEyes(eyeHeight)]:[]),
      ...(print?[{name:'print',parts:[print.geometry],material:1}]:[]),...(tail?[{name:'tail',...tail}]:[])]}
  ]}]})
  const data={
    asset:{version:'2.0',generator:'auto-crash tools/pets'},scene:0,scenes:[{name:'animal-'+id,nodes:[0]}],
    nodes,meshes,accessors,bufferViews,buffers:[{byteLength:size}],
    materials:[{name:'colormap',doubleSided:true,pbrMetallicRoughness:{baseColorTexture:{index:0},metallicFactor:0}}],
    textures:[{source:0,sampler:0}],samplers:[{minFilter:9987}],images:[{uri:'Textures/colormap.png',name:'colormap'}]
  }
  if(print){
    const bytes=Buffer.alloc(Math.ceil(print.png.length/4)*4)
    bytes.set(print.png)
    data.images.push({mimeType:'image/png',bufferView:bufferViews.length})
    bufferViews.push({buffer:0,byteOffset:size,byteLength:print.png.length})
    chunks.push(bytes)
    size+=bytes.length
    data.buffers[0].byteLength=size
    data.textures.push({source:1,sampler:0})
    data.materials.push({name:'print',pbrMetallicRoughness:{baseColorTexture:{index:1},metallicFactor:0}})
  }
  const text=JSON.stringify(data),json=Buffer.from(text.padEnd(text.length+(4-Buffer.byteLength(text)%4)%4))
  const word=(...values)=>Buffer.from(new Uint32Array(values).buffer)
  const total=28+json.length+size
  return Buffer.concat([word(0x46546c67,2,total,json.length,0x4e4f534a),json,word(size,0x4e4942),...chunks])
}

export function writePet(id,options){
  const file=encodePet(id,options)
  mkdirSync(petFolder(id),{recursive:true})
  writeFileSync(new URL(id+'.glb',petFolder(id)),file)
  console.log(`${id}.glb ${(file.length/1024).toFixed(0)} KB`)
}
