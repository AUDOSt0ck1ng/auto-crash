import {Matrix4,Quaternion,Vector3} from 'three'
import {parseAnimalCard,type AnimalCard} from './animalCard.ts'

// Animals come from strangers, so the model is checked before anything loads it.
const most={bytes:256*1024,triangles:5000,vertices:6000,nodes:32,pieces:32,reach:3}
const palette='Textures/colormap.png',extension='KHR_texture_transform'

type Primitive={attributes:Record<string,number>,indices?:number,mode?:number,targets?:unknown}
type Node={name?:string,children?:number[],mesh?:number,matrix?:number[],translation?:number[],rotation?:number[],scale?:number[]}
type Accessor={bufferView?:number,byteOffset?:number,componentType:number,count:number,type:string,sparse?:unknown}
type Gltf={
  asset?:{version?:string},scene?:number,scenes:{nodes:number[]}[],nodes:Node[],meshes:{primitives:Primitive[]}[],accessors:Accessor[],
  bufferViews:{buffer:number,byteOffset?:number,byteLength:number,byteStride?:number}[],buffers:{uri?:string,byteLength:number}[],
  images?:{uri?:string,bufferView?:number,mimeType?:string}[],extensionsUsed?:string[],extensionsRequired?:string[],animations?:unknown[],skins?:unknown[],cameras?:unknown[]
}
const componentBytes:Record<number,number>={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4}
const parts:Record<string,number>={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}
const whole=(n:unknown,below=Infinity)=>Number.isSafeInteger(n)&&(n as number)>=0&&(n as number)<below

function chunks(glb:Uint8Array):[Gltf,DataView]{
  const view=new DataView(glb.buffer,glb.byteOffset,glb.byteLength),bad=()=>Error('動物模型不是完整的 GLB 2.0 檔案')
  if(glb.length<28||view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||view.getUint32(8,true)!==glb.length)throw bad()
  const json=view.getUint32(12,true),start=28+json
  if(view.getUint32(16,true)!==0x4e4f534a||start>glb.length||view.getUint32(start-4,true)!==0x4e4942||start+view.getUint32(start-8,true)!==glb.length)throw bad()
  try{
    return [JSON.parse(new TextDecoder().decode(glb.subarray(20,20+json))),new DataView(glb.buffer,glb.byteOffset+start,glb.length-start)]
  }catch{throw bad()}
}

// Extensions can hide anywhere in the file.
function checkExtensions(value:unknown){
  if(!value||typeof value!=='object')return
  for(const [key,inner] of Object.entries(value)){
    if(key==='extensions'&&Object.keys(inner??{}).some(name=>name!==extension))throw Error('動物模型使用了不支援的擴充功能')
    checkExtensions(inner)
  }
}

// One optional static PNG. Bound its decoded dimensions before handing it to the browser.
function checkImages(gltf:Gltf,bin:DataView){
  const images=gltf.images
  const bad=()=>Error('動物貼圖限內建調色盤及一張內嵌 PNG（最大 512 × 512）')
  if(!Array.isArray(images)||images.length<1||images.length>2||images[0]?.uri!==palette||images[0].bufferView!==undefined)throw bad()
  if(images.length===1)return
  const image=images[1]
  if(image?.uri!==undefined||image?.mimeType!=='image/png'||!whole(image.bufferView,gltf.bufferViews.length))throw bad()
  const view=gltf.bufferViews[image.bufferView!],start=view.byteOffset??0,end=start+view.byteLength
  if(view.buffer!==0||!whole(start)||!whole(view.byteLength)||end>bin.byteLength||view.byteLength<45||
    bin.getUint32(start)!==0x89504e47||bin.getUint32(start+4)!==0x0d0a1a0a||
    bin.getUint32(start+8)!==13||bin.getUint32(start+12)!==0x49484452)throw bad()
  for(const offset of [16,20]){
    const size=bin.getUint32(start+offset)
    if(!size||size>512)throw bad()
  }
  let pixels=false
  for(let at=start+33;at+12<=end;){
    const length=bin.getUint32(at),kind=bin.getUint32(at+4)
    at+=12+length
    if(kind===0x49454e44&&length===0&&at===end&&pixels)return
    if(kind===0x49444154)pixels=true
    else if(kind!==0x504c5445&&kind!==0x74524e53&&kind!==0x70485973)throw bad()
  }
  throw bad()
}

function inspect(glb:Uint8Array){
  if(glb.length>most.bytes)throw Error('動物模型解壓縮後上限為 256 KB')
  const [gltf,bin]=chunks(glb)
  if([...gltf.extensionsUsed??[],...gltf.extensionsRequired??[]].some(name=>name!==extension))throw Error('動物模型使用了不支援的擴充功能')
  checkExtensions(gltf)
  checkImages(gltf,bin)
  if(gltf.buffers?.length!==1||gltf.buffers[0].uri!==undefined||gltf.buffers[0].byteLength>bin.byteLength)throw Error('動物模型的資料必須內嵌在檔案裡')
  if(gltf.animations?.length)throw Error('動物模型不能包含動畫')
  if(gltf.skins?.length)throw Error('動物模型不能包含骨架')
  if(gltf.cameras?.length)throw Error('動物模型不能包含相機')
  if(gltf.accessors.some(a=>a.sparse!==undefined))throw Error('動物模型不支援 sparse accessor')

  const broken=()=>Error('動物模型的資料不完整')
  // Where an accessor's values are, after making sure they are all in the file.
  function values(index:unknown,type:string,kinds:number[]){
    const accessor=gltf.accessors[index as number],view=gltf.bufferViews[accessor?.bufferView as number]
    if(!accessor||!view||view.buffer!==0||accessor.type!==type||!kinds.includes(accessor.componentType))throw broken()
    const size=componentBytes[accessor.componentType]*parts[type],stride=view.byteStride??size
    const offset=accessor.byteOffset??0,from=view.byteOffset??0,{count}=accessor
    if(![count,offset,from,view.byteLength].every(n=>whole(n))||!count||!whole(stride,253)||stride<size||
      from+view.byteLength>bin.byteLength||offset+stride*(count-1)+size>view.byteLength)throw broken()
    return {count,at:(i:number)=>from+offset+stride*i,kind:accessor.componentType}
  }
  let triangles=0,vertices=0,pieces=0
  const point=new Vector3()
  function draw(primitive:Primitive,world:Matrix4){
    if(++pieces>most.pieces)throw Error('動物模型最多由 32 個零件組成')
    if((primitive.mode??4)!==4||primitive.targets!==undefined)throw Error('動物模型只能由三角面組成')
    const {POSITION,...rest}=primitive.attributes
    const position=values(POSITION,'VEC3',[5126])
    for(const [name,index] of Object.entries(rest)){
      const type={NORMAL:'VEC3',TANGENT:'VEC4',TEXCOORD_0:'VEC2'}[name]
      if(!type||values(index,type,[5126]).count!==position.count)throw broken()
    }
    const order=primitive.indices===undefined?undefined:values(primitive.indices,'SCALAR',[5121,5123,5125])
    vertices+=position.count
    triangles+=(order??position).count/3
    if(triangles>most.triangles||vertices>most.vertices)throw Error('動物模型太複雜，上限為 5,000 個三角面與 6,000 個頂點')
    if((order??position).count%3)throw broken()
    if(order)for(let i=0;i<order.count;i++){
      const at=order.at(i),index=order.kind===5121?bin.getUint8(at):order.kind===5123?bin.getUint16(at,true):bin.getUint32(at,true)
      if(index>=position.count)throw broken()
    }
    for(let i=0;i<position.count;i++){
      const at=position.at(i)
      point.set(bin.getFloat32(at,true),bin.getFloat32(at+4,true),bin.getFloat32(at+8,true)).applyMatrix4(world)
      // Written so that NaN fails as well.
      if(![point.x,point.y,point.z].every(n=>Math.abs(n)<=most.reach))throw Error('動物模型超出範圍，每軸須在 ±3 以內')
    }
  }
  const tree=()=>Error('動物模型的節點必須是單一根節點的樹，最多 32 個')
  // The loader builds every scene, so the one checked here has to be the only one.
  const scene=gltf.scenes[0]
  if(gltf.scenes.length!==1||(gltf.scene??0)!==0||gltf.nodes.length>most.nodes||scene?.nodes?.length!==1)throw tree()
  const seen=new Set<number>()
  let hasBody=false
  function walk(index:number,parent:Matrix4){
    const node=gltf.nodes[index]
    if(!node||seen.has(index))throw tree()
    seen.add(index)
    hasBody||=node.name==='body'
    const local=node.matrix?new Matrix4().fromArray(node.matrix):new Matrix4().compose(new Vector3().fromArray(node.translation??[0,0,0]),
      new Quaternion().fromArray(node.rotation??[0,0,0,1]),new Vector3().fromArray(node.scale??[1,1,1]))
    const world=parent.clone().multiply(local)
    // Animals sit on their body and swing around their tail, wherever those are anchored.
    if(![world.elements[12],world.elements[13],world.elements[14],local.elements[13]].every(n=>Math.abs(n)<=most.reach))
      throw Error('動物模型超出範圍，每軸須在 ±3 以內')
    if(node.mesh!==undefined)for(const primitive of gltf.meshes[node.mesh].primitives)draw(primitive,world)
    for(const child of node.children??[])walk(child,world)
  }
  const root=gltf.nodes[scene.nodes[0]]
  // The seat puts its own size and place on the root.
  if(root&&(root.matrix||root.translation||root.rotation||root.scale))throw Error('動物模型的根節點不能縮放、移動或旋轉，請套用在 body 上')
  walk(scene.nodes[0],new Matrix4())
  if(!hasBody)throw Error('動物模型缺少名為 body 的節點')
}
export function checkAnimal(glb:Uint8Array){
  try{inspect(glb)}
  // A file with fields missing trips over itself.
  catch(error){throw error instanceof TypeError||error instanceof RangeError?Error('動物模型的資料損壞'):error}
}

// Unpacks a card's model and checks it. A small card can unpack to gigabytes, so it stops at the limit.
export async function openAnimal(card:Pick<AnimalCard,'glb'>):Promise<Uint8Array<ArrayBuffer>>{
  const chunks:Uint8Array[]=[]
  let size=0
  try{
    const packed=Uint8Array.from(atob(card.glb),c=>c.charCodeAt(0))
    const reader=new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip')).getReader()
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      chunks.push(value)
      size+=value.length
      if(size>most.bytes){
        void reader.cancel().catch(()=>{})
        break
      }
    }
  }catch{throw Error('動物模型的壓縮資料損壞')}
  if(size>most.bytes)throw Error('動物模型解壓縮後上限為 256 KB')
  const glb=new Uint8Array(size)
  let at=0
  for(const chunk of chunks){
    glb.set(chunk,at)
    at+=chunk.length
  }
  checkAnimal(glb)
  return glb
}

export async function packAnimal(glb:Uint8Array<ArrayBuffer>,fields:Omit<AnimalCard,'version'|'kind'|'glb'>):Promise<AnimalCard>{
  checkAnimal(glb)
  const stream=new Blob([glb]).stream().pipeThrough(new CompressionStream('gzip'))
  const packed=new Uint8Array(await new Response(stream).arrayBuffer())
  let text=''
  for(const byte of packed)text+=String.fromCharCode(byte)
  return parseAnimalCard({version:1,kind:'animal',...fields,glb:btoa(text)})
}
