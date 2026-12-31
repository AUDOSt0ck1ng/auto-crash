import type {Paint} from '../../garage/paint'
import * as T from 'three'

// Keep the original GLB shared. Each car can repaint its own feather gradients.
const variants=new WeakMap<T.Mesh,{duck:T.BufferGeometry,pigeon:T.BufferGeometry,bands?:T.DataTexture}>()

function taperBill(g:T.BufferGeometry){
  const p=g.getAttribute('position')
  for(let i=0;i<p.count;i++){
    const tip=T.MathUtils.smoothstep(p.getZ(i),1.15,1.7)
    const width=.56-.41*tip
    p.setXYZ(i,p.getX(i)*width,p.getY(i)-.085*tip,1.1+(p.getZ(i)-1.1)*.76)
    // Relative shape keys carry the bill with the head. Keep that translation
    // and taper the symmetric width change along with the base mesh.
    for(const delta of g.morphAttributes.position??[])delta.setX(i,delta.getX(i)*width)
  }
  g.computeVertexNormals()
}

// Sample stripes in the inflated wing's coordinates so they fold with the vinyl.
function wingBands(g:T.BufferGeometry){
  const p=g.getAttribute('position'),uv=new T.BufferAttribute(new Float32Array(p.count*2),2)
  for(let i=0;i<p.count;i++)uv.setXY(i,(p.getZ(i)+.32*(p.getY(i)-1.15)+1.5)/2.5,.5)
  g.setAttribute('uv',uv)
  const map=new T.DataTexture(new Uint8Array(256*4),256,1)
  map.colorSpace=T.SRGBColorSpace
  map.magFilter=map.minFilter=T.LinearFilter
  return map
}

export function paintBird(mesh:T.Mesh<T.BufferGeometry,T.MeshLambertMaterial>,colors:Paint['colors']){
  const mat=mesh.material,name=mat.name
  const bill=name==='UpperBill'||name==='LowerBill',wing=name.startsWith('Wing.')
  if(!bill&&!wing&&name!=='Body'&&name!=='Tail')return
  let pair=variants.get(mesh)
  if(colors.beak&&!pair){
    const pigeon=mesh.geometry.clone()
    if(bill)taperBill(pigeon)
    pair={duck:mesh.geometry,pigeon,bands:wing?wingBands(pigeon):undefined}
    variants.set(mesh,pair)
  }
  if(pair)mesh.geometry=colors.beak?pair.pigeon:pair.duck
  if(wing&&pair?.bands){
    const map=colors.beak?pair.bands:null
    if(mat.map!==map){
      mat.map=map
      mat.needsUpdate=true
    }
    if(map){
      const data=map.image.data as Uint8Array
      for(let i=0;i<256;i++){
        const d=i/256*2.5-1.5
        const hex=Math.min(Math.abs(d+.65),Math.abs(d+.24))<.105?colors.stripe!:colors.feathers!
        const c=parseInt(hex.slice(1),16)
        data.set([c>>16,c>>8&255,c&255,255],i*4)
      }
      map.needsUpdate=true
      mat.color.set(0xffffff)
      return
    }
  }
  const gradient=!!colors.beak&&name==='Body'
  if(mat.vertexColors!==gradient){
    mat.vertexColors=gradient
    mat.needsUpdate=true
  }
  if(!colors.beak){
    mat.color.set(bill?colors.bill!:colors.body).multiplyScalar(name==='UpperBill'?.65:wing?.91:1)
    return
  }
  if(bill){
    mat.color.set(colors.beak).multiplyScalar(name==='UpperBill'?.36:1)
    return
  }
  if(name==='Tail'){
    mat.color.set(colors.tail!)
    return
  }
  mat.color.set(0xffffff)
  const g=mesh.geometry,p=g.getAttribute('position')
  if(!g.hasAttribute('color'))g.setAttribute('color',new T.BufferAttribute(new Float32Array(p.count*3),3))
  const rgb=g.getAttribute('color'),tint=new T.Color()
  const base=new T.Color(colors.body),head=new T.Color(colors.head)
  const neck=new T.Color(colors.neck),band=new T.Color(colors.stripe)
  const blush=new T.Color(colors.blush)
  const smooth=T.MathUtils.smoothstep
  for(let i=0;i<p.count;i++){
    const y=p.getY(i),z=p.getZ(i)
    const h=y-.18*z
    tint.copy(base).lerp(band,smooth(h,1.25,1.53)).lerp(neck,smooth(h,1.49,1.79)).lerp(head,smooth(h,1.8,2.08))
    const cheek=Math.hypot((Math.abs(p.getX(i))-.68)/.22,(y-2.14)/.17,(z-.84)/.28)
    tint.lerp(blush,1-smooth(cheek,.52,1.13))
    rgb.setXYZ(i,tint.r,tint.g,tint.b)
  }
  rgb.needsUpdate=true
}

export function releaseBird(mesh:T.Mesh){
  const pair=variants.get(mesh)
  pair?.bands?.dispose()
  pair?.pigeon.dispose()
  variants.delete(mesh)
}
