import bike from './motorcycleShell.json' with {type:'json'}
import train from './growthShell.json' with {type:'json'}
import {modelIds} from '../game/modelIds.ts'
import {growthRules,models,looks,type CarConfig} from '../game/vehicles.ts'

// Appearance only. Nothing here changes how a car races, so none of it belongs to a ruleset:
// models and skins can be added or recoloured without opening a new ruleset.

export type Model=CarConfig['model']
export const zoneLabels={body:'車身',roof:'車頂',stripe:'條紋',wing:'尾翼',wingLight:'尾翼燈',rim:'輪框',glass:'車窗',frame:'框線',bill:'鴨嘴',blush:'腮紅',beak:'鳥嘴',head:'頭部',neck:'頸圈',feathers:'翅膀',tail:'尾羽'} as const
export type Zone=keyof typeof zoneLabels
// The car bodies the scene can draw. A skin with a mesh of its own adds its body here.
export type Body=typeof looks[Model]

// A colouring template: the body drawn, the zones the player may paint, in editor order,
// and the colour each zone starts with. Every template lists body and rim.
export type Template={readonly body:Body,readonly paintable:readonly Zone[],readonly defaults:Readonly<Partial<Record<Zone,string>>>}
// An inflatable shell is assembled from elliptical cross sections along local Y.
// Each ring gives height, centre Z, X/Z radii and the colour at that section.
export type Stride={kind:'stride',pivot:[number,number,number],angle:number,lift:number,strideLength:number,phase:number,fast?:boolean}
export type Footprint={kind:'bird'|'rex',scale:number,color:string,fade:number}
// How far the body rocks with its steps. See waddle in inflatableShell.ts.
export type Sway={roll:number,shift:number,twist:number,bob:number}
export type SkinTexture={width:number,height:number,palette:string[],pixels:string}
// Each leak pose transforms the whole group around the vehicle origin.
export type LeakPose=[dy:number,dz:number,width:number,height:number]
export type ShellPart={
  leak?:'fixed'|(LeakPose|null)[]
  texture?:number
  sides?:number
  smoothSides?:number
  // Below 1 the part is see-through, like a glass canopy.
  opacity?:number
  outline?:[number,number][]
  motion?:{kind:'wheel',radius:number,rigidChassis?:boolean}|{kind:'track',radius:number,halfLength:number,count:number}
    |Stride
    |{kind:'hinge',pivot:[number,number,number],axis:'x'|'y'|'z',angle:number}
    |{kind:'couplingRod',radius:number,offset:number}
    |{kind:'spin',radius:number,blades:number}
  at:[number,number,number],rotate:[number,number,number],mirror:boolean,
  rings:[number,number,number,number,Zone|'black'|'white'][]
}
// Smoke that trails from a pipe while the car moves. A mirrored one has a second pipe across the middle.
export type Smoke={position:[number,number,number],mirror?:boolean,scale?:number}
type DuckPose={at:ShellPart['at'],rotate:ShellPart['rotate'],scale:ShellPart['at']}
export type StockDuck={full:DuckPose,empty:DuckPose}
export type Skin=Template & {
  readonly stockDuck?:StockDuck
  readonly rider?:import('./riders.ts').Seat
  readonly textures?:SkinTexture[]
  readonly shell?:ShellPart[]
  // What each skill looks like on top of its usual effects, chosen separately. See chargeFx.ts.
  readonly dashEffect?:'charge'
  readonly warpEffect?:'charge'
  readonly footprint?:Footprint
  readonly sway?:Sway
  readonly smoke?:Smoke
  readonly id:string,readonly model:Model,readonly name:string
  readonly author?:string,readonly description?:string
}

const red='#ff492f',cream='#fffbea',glass='#19334e',frame='#182035'

// Shown when the car wears no skin.
const descriptions:Record<Model,{starter:string,note:string,template:Omit<Template,'body'>}>={
  motorcycle:{starter:'夜隼',note:'車身窄、變道快，容易穿過車陣。車重輕，碰撞時更容易失速。可選配動物駕駛。',
    template:{paintable:['body', 'rim', 'roof', 'frame', 'stripe', 'wing', 'glass', 'wingLight'],
    defaults:{'body': '#008e96', 'rim': '#ff6025', 'roof': '#142131', 'frame': '#b3c4ce', 'stripe': '#f3b442', 'wing': '#35495b', 'glass': '#143d56', 'wingLight': '#ff183c'} }},
  growth:{starter:'暮嶺號',note:`長車身，隨賽程進度提升極速、動力和抗撞能力。跑完總距離的 ${growthRules.fullAt*100}% 時滿級，被撞後退不降級。`,
    template:{paintable:['body','rim','roof','stripe','glass','frame'],
    defaults:{body:'#24272c',rim:'#85878a',roof:'#10141a',stripe:'#f4ad50',glass:'#354f62',frame:'#515864'}}},
  standard:{starter:'烈焰紅',note:'直線極速高，變道表現居中。適合當作比較其他車款的基準。',
    template:{paintable:['body','rim','roof','stripe','glass','frame'],
    defaults:{body:red,rim:cream,roof:red,stripe:'#fffaf0',glass,frame}}},
  agile:{starter:'紅黑疾風',note:'彎速最高，變道損失低。直線極速較低，側擦也更吃虧。',
    template:{paintable:['body','rim','roof','wing','wingLight','glass','frame'],
    defaults:{body:red,rim:cream,roof:'#172338',wing:'#182035',wingLight:'#d5ff46',glass,frame}}},
  duck:{starter:'檸檬黃',note:'側擦不掉速，氣越飽動力越強。氣量低於 55% 時無法發動技能。',
    template:{paintable:['body','rim','bill'],
    defaults:{body:'#ffcc08',rim:cream,bill:'#ff5519'}}},
  jeep:{starter:'森林綠',note:'四輪驅動，不主動甩尾，較難打滑且恢復較快。猛烈撞擊仍會失控。重量與成長型相同，橫向移動較慢。',
    template:{paintable:['body','rim','roof','stripe','glass','frame'],
    defaults:{body:'#5e6b3a',rim:cream,roof:'#5e6b3a',stripe:'#d9cfa8',glass,frame}}}
}

function byModel<T>(value:(id:Model)=>T):Readonly<Record<Model,T>>{
  return Object.freeze(Object.fromEntries(modelIds.map(id=>[id,value(id)])) as Record<Model,T>)
}
export const formatLoss=new Intl.NumberFormat('zh-TW',{style:'percent',maximumFractionDigits:2}).format
export const statKeys=['top','turn','power','mass','lanePenalty','sideLoss'] as const
type Stat=typeof statKeys[number]
function stats(value:(key:Stat)=>number){
  return Object.freeze(Object.fromEntries(statKeys.map(key=>[key,value(key)])) as Record<Stat,number>)
}
const maxima=stats(key=>Math.max(...modelIds.map(id=>models[id][key])))
export const starterId=(model:Model)=>'starter-'+model
export const growthShell=train as ShellPart[]
export const bodyShell:Partial<Record<Body,ShellPart[]>>={growth:growthShell,motorcycle:bike as ShellPart[]}
const bikeSeat:Skin['rider']={position:[0,1.265,-.164],scale:1,pose:'motorcycle'}
export const modelCatalog=byModel(model=>{
  const {starter,note,template:paint}=descriptions[model]
  const template={body:looks[model],...paint}
  const spec=models[model]
  const ratios=stats(key=>maxima[key]?spec[key]/maxima[key]:0)
  return {spec,note,ratios,template,skin:{...template,...(model==='motorcycle'?{rider:bikeSeat}:{}),model,id:starterId(model),name:starter}}
})
export const modelLooks=byModel(model=>modelCatalog[model].template)
export const skins:Skin[]=modelIds.map(model=>modelCatalog[model].skin)
const starterIds=new Set(skins.map(s=>s.id))
export const isStarter=(id:string)=>starterIds.has(id)

export const skinsFor=(model:Model)=>skins.filter(s=>s.model===model)
export const findSkin=(id:string)=>skins.find(s=>s.id===id)
// The only gate for wearing a skin: it must exist and belong to this model.
export const fits=(id:string,model:Model)=>findSkin(id)?.model===model

// The template in use: the skin's own when it fits the model, else the model's.
export function template(model:Model,skin?:string):Template{
  const found=skin===undefined?undefined:findSkin(skin)
  return found && found.model===model?found:modelLooks[model]
}

const bodies=new Set(Object.values(looks))
// Problems with the templates and skins, as messages; tests require none. Defaults must list
// exactly the paintable zones, so every zone a player can paint starts with a colour.
export function problems(list:readonly Skin[]=skins){
  const found:string[]=[]
  const check=(name:string,t:Template)=>{
    if(!bodies.has(t.body))found.push(`${name}：沒有這種車身 ${t.body}`)
    for(const zone of ['body','rim'] as const)if(!t.paintable.includes(zone))found.push(`${name}：可著色清單缺少 ${zone}`)
    if(new Set(t.paintable).size!==t.paintable.length)found.push(`${name}：可著色清單重複`)
    for(const zone of t.paintable){
      if(!Object.hasOwn(zoneLabels,zone))found.push(`${name}：沒有這種部位 ${zone}`)
      if(!/^#[0-9a-f]{6}$/.test(t.defaults[zone]??''))found.push(`${name}：${zone} 缺少預設色`)
    }
    for(const zone of Object.keys(t.defaults))if(!t.paintable.includes(zone as Zone))found.push(`${name}：${zone} 有預設色卻不在清單`)
  }
  for(const model of modelIds)check(model,modelLooks[model])
  const ids=new Set<string>()
  for(const s of list){
    if(!/^[a-z0-9-]+$/.test(s.id))found.push(`造型 ${s.id}：id 只能用小寫英數與 -`)
    if(ids.has(s.id))found.push(`造型 ${s.id}：id 重複`)
    ids.add(s.id)
    if(!Object.hasOwn(modelLooks,s.model))found.push(`造型 ${s.id}：沒有所屬車款`)
    check(`造型 ${s.id}`,s)
  }
  return found
}
