import * as T from 'three'

// Every shop sign shares one texture and one draw call.
// Signs stay unlit, so they read by day and glow after dark.
export function signBoards(){
  const size=2048,cell=64
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=size
  const c=canvas.getContext('2d')!
  c.textAlign='center'
  c.textBaseline='middle'
  const cells=new Map<string,[number,number,number,number]>()
  const positions:number[]=[],uv:number[]=[],indices:number[]=[]
  let across=0,down=0
  function draw(text:string,color:string,ink:string,vertical:boolean){
    const key=text+color+vertical
    const known=cells.get(key)
    if(known)return known
    const long=Math.max(2,text.length)*cell
    // Upright signs fill the lower half of the sheet, wide ones the upper half.
    const w=vertical?cell:long,h=vertical?long:cell
    let x:number,y:number
    if(vertical){
      x=down%size
      y=size/2+Math.floor(down/size)*320
      down+=cell
    }else{
      if(across%size+w>size)across+=size-across%size
      x=across%size
      y=Math.floor(across/size)*cell
      across+=w
    }
    c.fillStyle=color
    c.fillRect(x,y,w,h)
    c.strokeStyle=ink
    c.lineWidth=3
    c.strokeRect(x+4,y+4,w-8,h-8)
    c.fillStyle=ink
    c.font='900 46px "Noto Sans TC","Microsoft JhengHei",sans-serif'
    ;[...text].forEach((ch,i)=>{
      const along=(i+.5)*long/text.length
      c.fillText(ch,vertical?x+w/2:x+along,vertical?y+along+2:y+h/2+2)
    })
    const box:[number,number,number,number]=[x/size,1-(y+h)/size,(x+w)/size,1-y/size]
    cells.set(key,box)
    return box
  }
  // yaw 0 faces +Z. Both faces carry the text.
  function sign(text:string,color:string,x:number,y:number,z:number,height:number,yaw:number,vertical=false,ink='#fff8df'){
    const [u0,v0,u1,v1]=draw(text,color,ink,vertical)
    const long=height*Math.max(2,text.length)
    const w=(vertical?height:long)/2,h=(vertical?long:height)/2
    for(const face of [0,Math.PI]){
      const angle=yaw+face,n=positions.length/3
      for(const [a,b,u,v] of [[-w,-h,u0,v0],[w,-h,u1,v0],[w,h,u1,v1],[-w,h,u0,v1]]){
        positions.push(x+a*Math.cos(angle)+.12*Math.sin(angle),y+b,z-a*Math.sin(angle)+.12*Math.cos(angle))
        uv.push(u,v)
      }
      indices.push(n,n+1,n+2,n,n+2,n+3)
    }
  }
  function finish(world:T.Group){
    const map=new T.CanvasTexture(canvas)
    map.colorSpace=T.SRGBColorSpace
    map.anisotropy=8
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
    g.setIndex(indices)
    world.add(new T.Mesh(g,new T.MeshBasicMaterial({map})))
  }
  return {sign,finish}
}
