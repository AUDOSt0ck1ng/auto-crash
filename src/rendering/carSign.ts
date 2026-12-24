import * as T from 'three'

// A sign floating over a car, such as 我抗議！ or 進站！
// share draws a bar below the words that fills up from 0 to 1.
export type SignLook={text:string,ink:string,paper?:string,edge?:string,tilt?:number,share?:number}
const height=192,letters=84
// Metres per pixel.
const scale=1.125/height
// Letters the web font has already brought.
const loaded=new Set<string>()

export function carSign(width=512){
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  const pen=canvas.getContext('2d')!
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  const sprite=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthTest:false}))
  sprite.renderOrder=95
  const size=(times=1)=>{sprite.scale.set(width*scale*times,height*scale*times,1)}
  size()
  const font=(px:number)=>`900 ${px}px "Noto Sans TC",sans-serif`
  let latest:SignLook|undefined
  function paint({text,ink,paper='#fff',edge=ink,tilt=0,share}:SignLook){
    pen.resetTransform()
    pen.clearRect(0,0,width,height)
    pen.translate(width/2,height/2)
    pen.rotate(tilt)
    // Long words get a wider board first, then smaller letters.
    const room=width-68
    pen.font=font(letters)
    const wide=pen.measureText(text).width,px=Math.min(letters,letters*(room-50)/wide)
    const w=Math.min(room,Math.max(444,wide+50)),h=share===undefined?116:150
    pen.fillStyle=paper
    pen.strokeStyle=edge
    pen.lineWidth=14
    pen.beginPath()
    pen.roundRect(-w/2,-h/2,w,h,20)
    pen.fill()
    pen.stroke()
    pen.fillStyle=ink
    pen.font=font(px)
    pen.textAlign='center'
    pen.textBaseline='middle'
    pen.fillText(text,0,share===undefined?5:-12)
    if(share!==undefined){
      const long=w-60
      pen.globalAlpha=.2
      pen.fillRect(-long/2,40,long,16)
      pen.globalAlpha=1
      pen.fillRect(-long/2,40,long*share,16)
    }
    map.needsUpdate=true
  }
  return {
    sprite,size,
    draw(look:SignLook){
      latest=look
      paint(look)
      // The web font comes in pieces, so letters not used before arrive later. fonts.check() says yes too early.
      const fresh=[...look.text].filter(letter=>!loaded.has(letter))
      if(!fresh.length)return
      void document.fonts.load(font(letters),fresh.join('')).then(()=>{
        for(const letter of fresh)loaded.add(letter)
        if(latest===look)paint(look)
      },()=>{})
    }
  }
}
