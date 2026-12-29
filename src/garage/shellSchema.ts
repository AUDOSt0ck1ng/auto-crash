import type {Skin,ShellPart} from './looks.ts'

export type ShellReference={ref:string}&Partial<Pick<ShellPart,'at'|'rotate'|'mirror'>>
type CustomPart=Pick<ShellPart,'at'|'rotate'|'mirror'|'rings'|'sides'|'opacity'|'texture'|'leak'>&{
  partId?:string
  motion?:Exclude<ShellPart['motion'],{kind:'couplingRod'}>
}
export type ShellEntry=CustomPart|ShellReference

// Only concrete parts enter the table. Each entry produces exactly one legacy
// part (one mirrored pair at most), and every use pays its own track cost.
export function parseShell(raw:unknown,zones:readonly string[],body:Skin['body'],textureCount=0):ShellPart[]{
  const bounded=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=4
  const vector=(v:unknown):v is ShellPart['at']=>Array.isArray(v)&&v.length===3&&v.every(bounded)
  if(!Array.isArray(raw)||!raw.length||raw.length>32)throw Error('模型部件數量無效')
  const parts=new Map<string,ShellPart>()
  let links=0
  return raw.map(entry=>{
    if(!entry||typeof entry!=='object'||Array.isArray(entry))throw Error('模型部件格式錯誤')
    const {partId,ref}=entry
    if(partId!==undefined&&(typeof partId!=='string'||!/^[A-Za-z0-9_-]{1,64}$/.test(partId)||parts.has(partId)))
      throw Error('模型部件名稱無效或重複')
    let part=entry
    if(ref!==undefined){
      const base=parts.get(ref)
      if(!base||Object.keys(entry).some(key=>!['ref','at','rotate','mirror'].includes(key)))
        throw Error('模型部件引用無效')
      part={...base,...entry}
    }
    const {at,rotate,mirror,rings,sides,opacity,texture}=part
    if(texture!==undefined&&(!Number.isInteger(texture)||texture<0||texture>=textureCount))throw Error('部件貼圖編號無效')
    if(!vector(at)||!vector(rotate)||typeof mirror!=='boolean'||
      !Array.isArray(rings)||rings.length<3||rings.length>48)throw Error('模型部件格式錯誤')
    if(sides!==undefined && (!Number.isInteger(sides)||sides<3||sides>16))throw Error('模型截面邊數無效')
    if(opacity!==undefined && !(bounded(opacity)&&opacity>=.05&&opacity<1))throw Error('模型透明度無效')
    for(const ring of rings){
      if(!Array.isArray(ring)||ring.length!==5||!ring.slice(0,4).every(bounded)||
        ring[2]<0||ring[3]<0||![...zones,'black','white'].includes(ring[4]))throw Error('模型截面格式錯誤')
    }
    const {leak}=part
    if(leak!==undefined){
      const pose=(v:unknown)=>v===null||Array.isArray(v)&&v.length===4&&v.every(bounded)&&v[2]>0&&v[3]>0
      if(body!=='duck'||leak!=='fixed'&&(!Array.isArray(leak)||leak.length!==5||!leak.every(pose)))
        throw Error('模型漏氣階段無效')
    }
    let motion:ShellPart['motion']
    if(part.motion!==undefined){
      const {kind,radius,halfLength,count,pivot,axis,angle}=part.motion??{}
      if(body==='duck')throw Error('這種車身不支援會動的部件')
      if(kind==='stride'){
        const {strideLength,lift,phase,fast}=part.motion
        if(!vector(pivot)||!bounded(angle)||angle<=0||angle>Math.PI/2||!bounded(lift)||lift<0||
          (fast!==undefined&&typeof fast!=='boolean')||!Number.isFinite(strideLength)||strideLength<.5||strideLength>32||!bounded(phase)||phase<0||phase>=1)
          throw Error('模型踏步無效')
        motion={kind,pivot:[...pivot],angle,lift,strideLength,phase,...(fast!==undefined&&{fast})}
      }else if(kind==='hinge'){
        if(!vector(pivot)||!['x','y','z'].includes(axis)||!bounded(angle)||!angle||Math.abs(angle)>Math.PI)
          throw Error('模型鉸鏈無效')
        motion={kind,pivot:[...pivot],axis,angle}
      }else if(!bounded(radius)||radius<.05)throw Error('模型轉動半徑無效')
      else if(kind==='wheel'){
        const {rigidChassis}=part.motion
        if(rigidChassis!==undefined&&typeof rigidChassis!=='boolean')throw Error('模型底盤設定無效')
        motion={kind,radius,...(rigidChassis!==undefined&&{rigidChassis})}
      }
      else if(kind==='spin'&&Number.isInteger(part.motion.blades)&&part.motion.blades>=1&&part.motion.blades<=32)
        motion={kind,radius,blades:part.motion.blades}
      else if(kind==='track'&&bounded(halfLength)&&halfLength>0&&Number.isInteger(count)&&count>=4){
        links+=count
        if(links>64||rings.length>16)throw Error('履帶模型過於複雜')
        motion={kind,radius,halfLength,count}
      }else throw Error('模型動作無效')
    }
    const parsed:ShellPart={...(leak!==undefined&&{leak:structuredClone(leak)}),...(texture!==undefined&&{texture}),at:[...at],rotate:[...rotate],mirror,
      rings:rings.map((ring:ShellPart['rings'][number])=>[...ring]),
      ...(motion?{motion}:{}),...(sides===undefined?{}:{sides}),...(opacity===undefined?{}:{opacity})}
    if(partId!==undefined)parts.set(partId,parsed)
    return parsed
  })
}
