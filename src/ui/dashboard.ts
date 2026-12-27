// The race dashboard at the bottom centre: speed, tires and skill as LED-segmented 270° rings, and a
// row of warning lights under them. The SVG is built once per race screen; each frame only sets the
// attributes and text that changed.

// One frame of what the dashboard shows. Tones are theme colour names: good, warn, bad, info, gold.
export type DashView={
  speed:number,speedRatio:number,speedTone:string,status:string,statusTone:string,
  tire:number,tireTone:string,tireText:string,
  skillRatio:number,skillTone:string,skillValue:string,skillText:string,
  lights:string[],team?:string,
}
// Key, label, tone. Only lit lights are shown.
export const dashLights:[string,string,string][]=[
  ['draft','尾流','good'],['drift','甩尾','info'],['skid','打滑','warn'],['leak','漏氣','bad'],['wall','撞牆','bad'],
  ['pit','進站','info'],['free','免等','good'],['rocket','衝鋒','warn'],['air','撞飛','bad'],
]

const W=230,H=146,sweep=270
const point=(cx:number,cy:number,a:number,r:number)=>{
  const t=(a-90)*Math.PI/180
  return [cx+r*Math.cos(t),cy+r*Math.sin(t)]
}
const f=(n:number)=>n.toFixed(1)
function arc(cx:number,cy:number,r:number){
  const [x0,y0]=point(cx,cy,-sweep/2,r),[x1,y1]=point(cx,cy,sweep/2,r)
  return `M${f(x0)} ${f(y0)}A${r} ${r} 0 1 1 ${f(x1)} ${f(y1)}`
}
// The dark track, the lit part, and over both a dashed stroke in the housing colour that cuts the LEDs apart.
function ring(cx:number,cy:number,r:number,w:number,key:string,segments:number){
  const d=arc(cx,cy,r),gap=1,seg=100/segments-gap
  return `<path class="track" d="${d}" stroke-width="${w}"/>`
    +`<path class="lit" data-ring="${key}" d="${d}" stroke-width="${w}" pathLength="100" stroke-dasharray="0 100"/>`
    +`<path class="gaps" d="${d}" stroke-width="${w+2}" pathLength="100" stroke-dasharray="${gap} ${f(seg)}" stroke-dashoffset="${f(gap/2)}"/>`
}
const S={cx:115,cy:52,r:42},L={cx:38,cy:74,r:22},R={cx:192,cy:74,r:22}
// Wide low body, raised in the middle for the speed ring.
const housing='M8 62 Q8 44 26 44 H62 Q66 6 115 4 Q164 6 168 44 H204 Q222 44 222 62 V130 Q222 142 210 142 H20 Q8 142 8 130Z'

export function dashboardHtml(){
  const svg=`<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><path class="housing" d="${housing}"/>`
    +ring(S.cx,S.cy,S.r,8,'speed',28)
    +`<text class="speed" x="${S.cx}" y="${S.cy+9}">0</text><text class="unit" x="${S.cx}" y="${S.cy+21}">km/h</text>`
    +`<text class="status" x="${S.cx}" y="${S.cy+45}"></text>`
    +ring(L.cx,L.cy,L.r,5,'tire',16)
    +`<text class="small tireV" x="${L.cx}" y="${L.cy+5}"></text><text class="sub tireT" x="${L.cx}" y="${L.cy+31}"></text>`
    +ring(R.cx,R.cy,R.r,5,'skill',16)
    +`<text class="small skillV" x="${R.cx}" y="${R.cy+5}"></text><text class="sub skillT" x="${R.cx}" y="${R.cy+31}"></text></svg>`
  const lights=dashLights.map(([key,text,tone])=>`<span data-light="${key}" data-tone="${tone}" hidden>${text}</span>`).join('')
  return `<div id="dash" role="group" aria-label="儀表板">${svg}<div class="lights">${lights}</div></div>`
}

// What was last written, so unchanged values are not written again.
const written=new WeakMap<Element,Map<string,string>>()
function set(node:Element,name:string,value:string){
  let seen=written.get(node)
  if(!seen)written.set(node,seen=new Map())
  if(seen.get(name)===value)return
  seen.set(name,value)
  if(name==='text')node.textContent=value
  else if(name==='hidden')node.toggleAttribute('hidden',value==='1')
  else node.setAttribute(name,value)
}
const fill=(ratio:number)=>`${f(Math.max(0,Math.min(1,ratio))*100)} 100`

export function updateDashboard(box:HTMLElement,v:DashView){
  const q=(s:string)=>box.querySelector(s)!
  set(box,'data-team',v.team?'1':'')
  if(v.team && box.style.getPropertyValue('--team')!==v.team)box.style.setProperty('--team',v.team)
  for(const [key,ratio,tone] of [['speed',v.speedRatio,v.speedTone],['tire',v.tire/100,v.tireTone],['skill',v.skillRatio,v.skillTone]] as const){
    const lit=q(`[data-ring=${key}]`)
    set(lit,'stroke-dasharray',fill(ratio))
    set(lit,'data-tone',tone)
  }
  set(q('.speed'),'text',String(v.speed))
  const status=q('.status')
  set(status,'text',v.status)
  set(status,'data-tone',v.statusTone)
  const tire=q('.tireV')
  set(tire,'text',Math.round(v.tire)+'%')
  set(tire,'data-tone',v.tireTone)
  set(q('.tireT'),'text',v.tireText)
  const skill=q('.skillV')
  set(skill,'text',v.skillValue)
  set(skill,'data-tone',v.skillTone)
  // Words rather than a number get a smaller size to stay inside the ring.
  set(skill,'data-long',/^[\d.]+(%|s)?$/.test(v.skillValue) || v.skillValue.length<3?'':'1')
  set(q('.skillT'),'text',v.skillText)
  for(const light of box.querySelectorAll('[data-light]'))set(light,'hidden',v.lights.includes((light as HTMLElement).dataset.light!)?'':'1')
}

// The speed ring's full scale: 15% over the car's top speed, rounded up to 20 km/h.
export function speedScale(topKmh:number){
  return Math.ceil(topKmh*1.15/20)*20
}
export function speedTone(kmh:number,topKmh:number){
  return kmh>=topKmh?'bad':kmh>=topKmh*.8?'warn':'info'
}
